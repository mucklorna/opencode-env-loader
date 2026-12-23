import { describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineEnvLoader, normalizeOptions, type McpEditorView } from "../src/index.ts";
import type { EnvStatus } from "../src/rpc.ts";

const noCommands = () => {
  throw new Error("no commands expected");
};

const waitFor = async (fn: () => boolean, timeoutMs = 2000) => {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeoutMs) throw new Error("condition not met within timeout");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

type AnyRecord = Record<string, unknown>;

type McpServerView = { type: string; environment?: Record<string, string>; headers?: Record<string, string> };

function fakeEditor(list: [string, McpServerView][]) {
  const updates: [string, McpServerView][] = [];
  return {
    updates,
    list: (): readonly [string, McpServerView][] => list,
    update: (name: string, edit: (draft: McpServerView) => void) => {
      const entry = list.find(([candidate]) => candidate === name);
      if (!entry) throw new Error(`unknown server ${name}`);
      const draft = structuredClone(entry[1]);
      edit(draft);
      updates.push([name, draft]);
    },
  };
}

function fakeCtx(locationDir: string, options: Record<string, unknown> = {}) {
  const state: {
    shellHook?: (event: { env: Record<string, string | undefined> }) => void;
    mcpTransform?: (editor: McpEditorView) => void;
    mcpReloads: number;
    asserts: AnyRecord[];
    assertBehavior: "resolve" | "reject" | "hang";
    subscribeBehavior: "stream" | "reject";
    failNextEmit: boolean;
    emitted: EnvStatus[];
    queue: AnyRecord[];
    disposed: number;
  } = {
    mcpReloads: 0,
    asserts: [],
    assertBehavior: "resolve",
    subscribeBehavior: "stream",
    failNextEmit: false,
    emitted: [],
    queue: [],
    disposed: 0,
  };
  const ctx = {
    options,
    location: {
      directory: locationDir,
      project: { id: "p", directory: locationDir, canonical: locationDir },
    },
    shell: {
      hook: async (_name: string, callback: never) => {
        state.shellHook = callback;
      },
    },
    mcp: {
      transform: async (callback: never) => {
        state.mcpTransform = callback;
      },
      reload: async () => {
        state.mcpReloads++;
      },
    },
    permission: {
      assert: async (input: AnyRecord) => {
        state.asserts.push(input);
        if (state.assertBehavior === "reject") throw new Error("rejected");
        if (state.assertBehavior === "hang") await new Promise<never>(() => {});
      },
    },
    event: {
      subscribe: (opts: { signal: AbortSignal }) => {
        if (state.subscribeBehavior === "reject") throw new Error("stream failed");
        return {
          async *[Symbol.asyncIterator]() {
            while (!opts.signal.aborted) {
              const next = state.queue.shift();
              if (next) {
                yield next;
                continue;
              }
              await new Promise((resolve) => setTimeout(resolve, 5));
            }
          },
        };
      },
    },
    rpc: {
      register: async (_definition: unknown, impl: unknown) => {
        state.rpcImpl = impl;
        return {
          events: {
            emit: async (_name: string, data: EnvStatus) => {
              if (state.failNextEmit) {
                state.failNextEmit = false;
                throw new Error("emit failed");
              }
              state.emitted.push(data);
            },
          },
          dispose: async () => {
            state.disposed++;
          },
        };
      },
    },
  };
  return { ctx, state } as {
    ctx: Parameters<ReturnType<typeof defineEnvLoader>["setup"]>[0];
    state: typeof state;
  };
}

function tempWorkspace(): { configDir: string; projectDir: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), "env-loader-wiring-"));
  const configDir = join(root, "config");
  const projectDir = join(root, "project");
  mkdirSync(configDir, { recursive: true });
  mkdirSync(projectDir, { recursive: true });
  return { configDir, projectDir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

describe("normalizeOptions", () => {
  test("defaults apply to an empty or unknown-shaped config", () => {
    expect(normalizeOptions(undefined)).toEqual({
      project: "ask",
      verbose: false,
      files: [],
      approvalTimeout: 60_000,
    });
    expect(normalizeOptions({ project: "bogus", verbose: "yes", files: "not-a-list" })).toEqual({
      project: "ask",
      verbose: false,
      files: [],
      approvalTimeout: 60_000,
    });
  });

  test("valid values pass through and invalid ones fall back", () => {
    expect(
      normalizeOptions({
        project: "always",
        verbose: true,
        files: ["a.env", 42, null, "b.env"],
        approvalTimeout: 500,
      }),
    ).toEqual({ project: "always", verbose: true, files: ["a.env", "b.env"], approvalTimeout: 500 });
    expect(normalizeOptions({ approvalTimeout: -1 }).approvalTimeout).toBe(60_000);
    expect(normalizeOptions({ approvalTimeout: Number.NaN }).approvalTimeout).toBe(60_000);
  });
});

describe("env-loader wiring", () => {
  test("shell creation injects values missing from the shell env, leaving the input object alone", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "A=file\nB=1\n");
    const { ctx, state } = fakeCtx(projectDir);
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: { A: "real" }, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const originalEnv = { A: "real" } as Record<string, string | undefined>;
      const event = { env: originalEnv };
      state.shellHook!(event);
      expect(event.env).toMatchObject({ A: "real", B: "1" });
      expect(originalEnv).toEqual({ A: "real" });
      expect(event.env).not.toBe(originalEnv);
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("shell env values that differ only by case count as existing", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "KEY=fromfile\n");
    const { ctx, state } = fakeCtx(projectDir);
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: { key: "real" }, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const event = { env: { key: "real" } as Record<string, string | undefined> };
      state.shellHook!(event);
      expect(event.env).toEqual({ key: "real" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("mcp transform adds missing values to local servers and lets explicit config win", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "A=1\nB=2\n");
    const { ctx, state } = fakeCtx(projectDir);
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const editor = fakeEditor([
        ["srv", { type: "local", command: ["x"], environment: { B: "config" } }],
        ["srv-no-env", { type: "local", command: ["y"] }],
        ["remote", { type: "remote", url: "https://example.com" }],
      ]);
      state.mcpTransform!(editor);
      expect(editor.updates).toHaveLength(2);
      const [, updated] = editor.updates[0];
      expect(updated.environment).toEqual({ B: "config", A: "1" });
      const [, added] = editor.updates[1];
      expect(added.environment).toEqual({ A: "1", B: "2" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("mcp transform fills empty remote headers from the store and never adds headers", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "CONTEXT7_API_KEY=ctx7sk-test\nA=1\n");
    const { ctx, state } = fakeCtx(projectDir);
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const editor = fakeEditor([
        [
          "context7",
          {
            type: "remote",
            url: "https://mcp.context7.com/mcp",
            headers: { CONTEXT7_API_KEY: "", LITERAL: "keep" },
          },
        ],
      ]);
      state.mcpTransform!(editor);
      expect(editor.updates).toHaveLength(1);
      const [, updated] = editor.updates[0];
      expect(updated.headers).toEqual({ CONTEXT7_API_KEY: "ctx7sk-test", LITERAL: "keep" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("mcp transform leaves a remote server alone when no header matches an applied key", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "A=1\n");
    const { ctx, state } = fakeCtx(projectDir);
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const editor = fakeEditor([
        ["context7", { type: "remote", url: "https://mcp.context7.com/mcp" }],
        ["other", { type: "remote", url: "https://example.com", headers: { UNRELATED: "" } }],
      ]);
      state.mcpTransform!(editor);
      expect(editor.updates).toHaveLength(0);
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("mcp transform fills an empty local environment value from the store", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "A=1\nAPI_KEY=from-env\n");
    const { ctx, state } = fakeCtx(projectDir);
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const editor = fakeEditor([
        ["srv", { type: "local", command: ["x"], environment: { API_KEY: "" } }],
      ]);
      state.mcpTransform!(editor);
      expect(editor.updates).toHaveLength(1);
      const [, updated] = editor.updates[0];
      expect(updated.environment).toEqual({ API_KEY: "from-env", A: "1" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("project mode always loads the project file without asking", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    mkdirSync(join(projectDir, ".opencode"), { recursive: true });
    writeFileSync(join(projectDir, ".opencode", ".env"), "PROJECT_KEY=p\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "always" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const before = state.emitted.length;
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > before);
      expect(state.asserts).toHaveLength(0);
      expect(state.emitted.at(-1)).toMatchObject({ project: "approved", filesRead: 2 });
      expect(state.emitted.at(-1)!.applied).toEqual(["PROJECT_KEY", "USER_KEY"]);
      expect(state.mcpReloads).toBe(1);
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("project mode ask asks through the session's permission rules and loads on approval", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    mkdirSync(join(projectDir, ".opencode"), { recursive: true });
    writeFileSync(join(projectDir, ".opencode", ".env"), "PROJECT_KEY=p\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "ask" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(state.asserts).toHaveLength(1);
      expect(state.asserts[0]).toMatchObject({
        sessionID: "ses_1",
        action: "read",
        resources: [join(projectDir, ".opencode", ".env")],
        save: [join(projectDir, ".opencode", ".env")],
      });
      expect(state.emitted.at(-1)).toMatchObject({ project: "approved" });
      expect(state.emitted.at(-1)!.applied).toContain("PROJECT_KEY");
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("a missing project file is reported as missing and never prompts", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "ask" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      expect((await state.rpcImpl.status()).project).toBe("missing");
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(state.asserts).toHaveLength(0);
      expect(state.emitted.at(-1)).toMatchObject({ project: "missing", filesRead: 1 });
      expect(state.emitted.at(-1)!.applied).toEqual(["USER_KEY"]);
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("a project file created after startup is prompted on the next session", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "ask" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(state.asserts).toHaveLength(0);
      expect(state.emitted.at(-1)).toMatchObject({ project: "missing" });

      mkdirSync(join(projectDir, ".opencode"), { recursive: true });
      writeFileSync(join(projectDir, ".opencode", ".env"), "PROJECT_KEY=p\n");
      state.queue.push({ type: "session.created", data: { sessionID: "ses_2" } });
      await waitFor(() => state.emitted.length > 1);
      expect(state.asserts).toHaveLength(1);
      expect(state.emitted.at(-1)).toMatchObject({ project: "approved", filesRead: 2 });
      expect(state.emitted.at(-1)!.applied).toContain("PROJECT_KEY");
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("the status reports the origin of every applied key", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\nSHARED=from-user\n");
    mkdirSync(join(projectDir, ".opencode"), { recursive: true });
    writeFileSync(join(projectDir, ".opencode", ".env"), "PROJECT_KEY=p\nSHARED=from-project\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "ask" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(state.emitted.at(-1)).toMatchObject({
        project: "approved",
        filesRead: 2,
        sources: { USER_KEY: "user", SHARED: "project", PROJECT_KEY: "project" },
      });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("the values RPC exposes applied values once the project file is approved", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=user-secret\n");
    mkdirSync(join(projectDir, ".opencode"), { recursive: true });
    writeFileSync(join(projectDir, ".opencode", ".env"), "PROJECT_KEY=project-secret\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "ask" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      expect(await state.rpcImpl.values({})).toEqual({ USER_KEY: "user-secret" });
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(await state.rpcImpl.values({})).toEqual({ USER_KEY: "user-secret", PROJECT_KEY: "project-secret" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("the status reports keys overridden by a later file", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "SHARED=from-user\n");
    mkdirSync(join(projectDir, ".opencode"), { recursive: true });
    writeFileSync(join(projectDir, ".opencode", ".env"), "SHARED=from-project\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "ask" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(state.emitted.at(-1)).toMatchObject({
        overridden: [{ key: "SHARED", from: "user", to: "project" }],
      });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("the status reports the user file as loaded when it exists", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    const { ctx, state } = fakeCtx(projectDir);
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      expect((await state.rpcImpl.status()).user).toBe("loaded");
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("the status reports the user file as missing when it does not exist", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    const { ctx, state } = fakeCtx(projectDir);
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      expect((await state.rpcImpl.status()).user).toBe("missing");
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("a rejected project read is declined and fails closed", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    mkdirSync(join(projectDir, ".opencode"), { recursive: true });
    writeFileSync(join(projectDir, ".opencode", ".env"), "PROJECT_KEY=p\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "ask" });
    state.assertBehavior = "reject";
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(state.emitted.at(-1)).toMatchObject({ project: "declined", filesRead: 1 });
      expect(state.emitted.at(-1)!.applied).toEqual(["USER_KEY"]);
      const event = { env: {} as Record<string, string | undefined> };
      state.shellHook!(event);
      expect(event.env).toEqual({ USER_KEY: "u" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("project mode never keeps the project file out and skips the prompt", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    mkdirSync(join(projectDir, ".opencode"), { recursive: true });
    writeFileSync(join(projectDir, ".opencode", ".env"), "PROJECT_KEY=p\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "never" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(state.asserts).toHaveLength(0);
      expect(state.emitted.at(-1)).toMatchObject({ project: "disabled" });
      expect(state.emitted.at(-1)!.applied).toEqual(["USER_KEY"]);
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("each session start refreshes user values and re-runs !command", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    const userFile = join(configDir, ".env");
    writeFileSync(userFile, "T=!next\n");
    let runs = 0;
    const { ctx, state } = fakeCtx(projectDir, { project: "never" });
    const plugin = defineEnvLoader({
      opencodeDir: configDir,
      baseEnv: {},
      runCommand: () => String(++runs),
    });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const first = { env: {} as Record<string, string | undefined> };
      state.shellHook!(first);
      expect(first.env).toMatchObject({ T: "1" });
      writeFileSync(userFile, "T=!next\nEXTRA=1\n");
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      const second = { env: {} as Record<string, string | undefined> };
      state.shellHook!(second);
      expect(second.env).toMatchObject({ T: "2", EXTRA: "1" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("status reports names only, never values", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "SECRET_VALUE_NAME=hushhush\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "never" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const reported = await state.rpcImpl.status();
      expect(reported.applied).toEqual(["SECRET_VALUE_NAME"]);
      expect(JSON.stringify(reported)).not.toContain("hushhush");
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("cleanup disposes the RPC registration", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    const { ctx, state } = fakeCtx(projectDir, { project: "never" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    await cleanupFn();
    expect(state.disposed).toBe(1);
    cleanup();
  });

  test("relative files option paths resolve from the project directory", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(projectDir, "extra.env"), "EXTRA_KEY=1\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "never", files: ["./extra.env"] });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const event = { env: {} as Record<string, string | undefined> };
      state.shellHook!(event);
      expect(event.env).toEqual({ EXTRA_KEY: "1" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("verbose logging reports the summary and problems surface as warnings", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "A=1\nnot a pair\n");
    const info = spyOn(console, "info");
    const warn = spyOn(console, "warn");
    const { ctx, state } = fakeCtx(projectDir, { project: "never", verbose: true });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      const messages = info.mock.calls.map(([message]) => message);
      expect(messages.some((message) => message.includes("applied 1 key(s)"))).toBe(true);
      expect(
        warn.mock.calls.some(([message]) => message.includes("not a KEY=VALUE pair")),
      ).toBe(true);
    } finally {
      info.mockRestore();
      warn.mockRestore();
      await cleanupFn();
      cleanup();
    }
  });

  test("the reload RPC re-reads the files and returns fresh status", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    const userFile = join(configDir, ".env");
    writeFileSync(userFile, "A=1\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "never" });
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      writeFileSync(userFile, "A=2\nB=3\n");
      const reported = await state.rpcImpl.reload();
      expect(reported.applied).toEqual(["A", "B"]);
      const event = { env: {} as Record<string, string | undefined> };
      state.shellHook!(event);
      expect(event.env).toEqual({ A: "2", B: "3" });
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("the project approval times out and fails closed", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    mkdirSync(join(projectDir, ".opencode"), { recursive: true });
    writeFileSync(join(projectDir, ".opencode", ".env"), "PROJECT_KEY=p\n");
    const { ctx, state } = fakeCtx(projectDir, { project: "ask", approvalTimeout: 25 });
    state.assertBehavior = "hang";
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() => state.emitted.length > 0);
      expect(state.emitted.at(-1)).toMatchObject({ project: "declined", filesRead: 1 });
      expect(state.asserts).toHaveLength(1);
    } finally {
      await cleanupFn();
      cleanup();
    }
  });

  test("a failed session refresh logs a warning and keeps watching", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    writeFileSync(join(configDir, ".env"), "USER_KEY=u\n");
    const warn = spyOn(console, "warn");
    const { ctx, state } = fakeCtx(projectDir, { project: "never" });
    state.failNextEmit = true;
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      state.queue.push({ type: "session.created", data: { sessionID: "ses_1" } });
      await waitFor(() =>
        warn.mock.calls.some(([message]) => String(message).includes("session refresh failed")),
      );
      expect(state.emitted).toHaveLength(0);

      state.queue.push({ type: "session.created", data: { sessionID: "ses_2" } });
      await waitFor(() => state.emitted.length === 1);
      expect(state.emitted.at(-1)!.applied).toEqual(["USER_KEY"]);
    } finally {
      warn.mockRestore();
      await cleanupFn();
      cleanup();
    }
  });

  test("a failed session watch logs a warning instead of crashing setup", async () => {
    const { configDir, projectDir, cleanup } = tempWorkspace();
    const warn = spyOn(console, "warn");
    const { ctx, state } = fakeCtx(projectDir, { project: "never" });
    state.subscribeBehavior = "reject";
    const plugin = defineEnvLoader({ opencodeDir: configDir, baseEnv: {}, runCommand: noCommands });
    const cleanupFn = await plugin.setup(ctx);
    try {
      await waitFor(() =>
        warn.mock.calls.some(([message]) => String(message).includes("session watch failed")),
      );
    } finally {
      warn.mockRestore();
      await cleanupFn();
      cleanup();
    }
  });
});
