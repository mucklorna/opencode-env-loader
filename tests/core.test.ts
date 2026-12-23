import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DENIED_KEYS,
  envFilesFor,
  expandValue,
  formatReport,
  loadEnvFiles,
  parseEnv,
  resolveOpenCodeDir,
  unwrapValue,
} from "../src/core/index.ts";

describe("parseEnv", () => {
  test("parses key=value, ignores comments and blanks", () => {
    const { entries, problems } = parseEnv("# c\n\nA=1\nexport B=two\n");
    expect(entries.map((e) => [e.key, e.raw])).toEqual([
      ["A", "1"],
      ["B", "two"],
    ]);
    expect(problems).toEqual([]);
  });

  test("keeps '=' inside the value", () => {
    expect(parseEnv("URL=https://x/?a=1").entries[0]).toMatchObject({
      key: "URL",
      raw: "https://x/?a=1",
    });
  });

  test("reports a malformed line with its number", () => {
    const { problems } = parseEnv("OK=1\nnot a pair\n");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("2");
  });

  test("a BOM at the start of the file does not break the first key", () => {
    expect(parseEnv("\uFEFFA=1")).toEqual({ entries: [{ key: "A", raw: "1", line: 1 }], problems: [] });
  });

  test("CR-only and CRLF line endings parse the same as LF", () => {
    expect(parseEnv("A=1\rB=2\r\nC=3").entries.map((e) => e.key)).toEqual(["A", "B", "C"]);
  });

  test("export with a tab or several spaces is accepted", () => {
    const { entries, problems } = parseEnv("export\tA=1\nexport   B=2\n");
    expect(entries.map((e) => e.key)).toEqual(["A", "B"]);
    expect(problems).toEqual([]);
  });

  test("indented comments and keys are trimmed", () => {
    expect(parseEnv("  # c\n  A = 1  \n")).toEqual({
      entries: [{ key: "A", raw: "1", line: 2 }],
      problems: [],
    });
  });

  test("a key with a hyphen is reported, not silently dropped", () => {
    const { entries, problems } = parseEnv("MY-KEY=1");
    expect(entries).toEqual([]);
    expect(problems).toHaveLength(1);
  });

  test("leading underscore is valid and a leading digit is rejected", () => {
    expect(parseEnv("_A=1").entries).toEqual([{ key: "_A", raw: "1", line: 1 }]);
    expect(parseEnv("1A=1").problems).toHaveLength(1);
  });
});

describe("unwrapValue", () => {
  test("double quotes expand, single quotes do not", () => {
    expect(unwrapValue('"a b"')).toEqual({ value: "a b", expand: true });
    expect(unwrapValue("'a ${X}'")).toEqual({ value: "a ${X}", expand: false });
  });

  test("unquoted is trimmed and expands", () => {
    expect(unwrapValue("  x  ")).toEqual({ value: "x", expand: true });
  });
});

describe("expandValue", () => {
  test("substitutes known names and reports missing ones", () => {
    const lookup = (n: string) => (n === "A" ? "1" : undefined);
    expect(expandValue("${A}-${B}", lookup)).toEqual({ value: "1-", missing: ["B"] });
  });

  test("reports each missing name once", () => {
    expect(expandValue("${B}-${B}", () => undefined)).toEqual({ value: "-", missing: ["B"] });
  });
});

describe("DENIED_KEYS / envFilesFor", () => {
  test("denylist is checked case-insensitively by the loader", () => {
    expect(DENIED_KEYS.has("PATH")).toBe(true);
    expect(DENIED_KEYS.has("NODE_OPTIONS")).toBe(true);
  });

  test("denylist blocks OpenCode config and loader-path variables", () => {
    expect([...DENIED_KEYS].sort()).toEqual([
      "BASH_ENV",
      "DYLD_FALLBACK_LIBRARY_PATH",
      "DYLD_INSERT_LIBRARIES",
      "DYLD_LIBRARY_PATH",
      "ENV",
      "LD_AUDIT",
      "LD_LIBRARY_PATH",
      "LD_PRELOAD",
      "NODE_OPTIONS",
      "NODE_PATH",
      "OPENCODE_CONFIG",
      "OPENCODE_CONFIG_DIR",
      "PATH",
      "PROMPT_COMMAND",
    ]);
  });

  test("without the project there are only the user and extra files", () => {
    expect(envFilesFor("/config/opencode", ["/x.env"], "/proj", false)).toEqual([
      join("/config/opencode", ".env"),
      "/x.env",
    ]);
  });

  test("an approved project adds the project file last", () => {
    expect(envFilesFor("/config/opencode", [], "/proj", true)).toEqual([
      join("/config/opencode", ".env"),
      join("/proj", ".opencode", ".env"),
    ]);
  });
});

const reader = (files: Record<string, string>) => (path: string) => files[path];
const noCommands = () => {
  throw new Error("no commands expected");
};

function windowsEnv(initial: Record<string, string> = {}): Record<string, string | undefined> {
  const store = new Map(Object.entries(initial).map(([key, value]) => [key.toUpperCase(), value]));
  return new Proxy({} as Record<string, string | undefined>, {
    get: (_target, key: string) => store.get(key.toUpperCase()),
    set: (_target, key: string, value: string) => {
      store.set(key.toUpperCase(), value);
      return true;
    },
    deleteProperty: (_target, key: string) => {
      store.delete(key.toUpperCase());
      return true;
    },
  });
}

describe("loadEnvFiles", () => {
  test("loads new keys, expands ${VAR}, skips keys from the real environment", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: { REAL: "keep" },
      readFile: reader({ "/u/.env": "A=1\nB=${A}x\nREAL=nope\n" }),
      runCommand: noCommands,
    });
    expect(result.values).toMatchObject({ A: "1", B: "1x" });
    expect(result.values.REAL).toBeUndefined();
    expect(result.skipped).toEqual([{ key: "REAL", reason: "existing" }]);
  });

  test("a later file overrides an earlier one, but not the real environment", () => {
    const result = loadEnvFiles(["/u/.env", "/p/.env"], {
      baseEnv: { REAL: "keep" },
      readFile: reader({ "/u/.env": "K=user\nREAL=user\n", "/p/.env": "K=project\nREAL=project\n" }),
      runCommand: noCommands,
    });
    expect(result.values.K).toBe("project");
    expect(result.values.REAL).toBeUndefined();
    expect(result.problems).toEqual([]);
    expect(result.skipped).toEqual([
      { key: "REAL", reason: "existing" },
      { key: "REAL", reason: "existing" },
    ]);
  });

  test("denylisted keys are skipped case-insensitively", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "Path=/evil\nnode_options=--x\n" }),
      runCommand: noCommands,
    });
    expect("Path" in result.values).toBe(false);
    expect("node_options" in result.values).toBe(false);
    expect(result.problems).toEqual([]);
    expect(result.skipped).toEqual([
      { key: "Path", reason: "denied" },
      { key: "node_options", reason: "denied" },
    ]);
  });

  test("a later file overrides a loader-owned key by different case, applied last", () => {
    const result = loadEnvFiles(["/u/.env", "/p/.env"], {
      baseEnv: windowsEnv(),
      readFile: reader({ "/u/.env": "FOO=user\n", "/p/.env": "foo=project\n" }),
      runCommand: noCommands,
    });
    expect(result.values.FOO).toBe("user");
    expect(result.values.foo).toBe("project");
    expect(Object.keys(result.values)).toEqual(["FOO", "foo"]);
  });

  test("the real environment is never overridden regardless of case", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: windowsEnv({ REAL: "keep" }),
      readFile: reader({ "/u/.env": "real=file\n" }),
      runCommand: noCommands,
    });
    expect("real" in result.values).toBe(false);
    expect(result.skipped).toEqual([{ key: "real", reason: "existing" }]);
  });

  test("!command runs the trimmed command text and trims stdout", () => {
    const commands: string[] = [];
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "T=!  echo secret  \n" }),
      runCommand: (command) => {
        commands.push(command);
        return " secret \n";
      },
    });
    expect(commands).toEqual(["echo secret"]);
    expect(result.values.T).toBe("secret");
    expect(result.problems).toEqual([]);
  });

  test("!command runs with the real environment plus the values applied so far", () => {
    const seen: Record<string, string>[] = [];
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: { REAL: "keep" },
      readFile: reader({ "/u/.env": "A=1\nT=!cmd\n" }),
      runCommand: (command, env) => {
        expect(command).toBe("cmd");
        seen.push(env);
        return "done";
      },
    });
    expect(seen[0]).toMatchObject({ REAL: "keep", A: "1" });
    expect(result.values.T).toBe("done");
  });

  test("!command env keeps real values for keys the loader skipped", () => {
    const seen: Record<string, string>[] = [];
    loadEnvFiles(["/u/.env"], {
      baseEnv: { REAL: "keep" },
      readFile: reader({ "/u/.env": "REAL=no\nT=!cmd\n" }),
      runCommand: (_command, env) => {
        seen.push(env);
        return "done";
      },
    });
    expect(seen[0]).toMatchObject({ REAL: "keep" });
  });

  test("!command env drops undefined base entries and keeps owned file values", () => {
    const baseEnv: Record<string, string | undefined> = { GONE: undefined, REAL: "keep" };
    const seen: Record<string, string>[] = [];
    loadEnvFiles(["/u/.env"], {
      baseEnv,
      readFile: reader({ "/u/.env": "A=1\nB=2\nT=!cmd\n" }),
      runCommand: (_command, env) => {
        seen.push(env);
        return "done";
      },
    });
    expect("GONE" in seen[0]).toBe(false);
    expect(seen[0]).toMatchObject({ REAL: "keep", A: "1", B: "2" });
  });

  test("a failed !command is reported without echoing the command or its error text", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "T=!echo TOPSECRET\n" }),
      runCommand: () => {
        throw Object.assign(new Error("Command failed: echo TOPSECRET\nTOPSECRET"), { status: 3 });
      },
    });
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).not.toContain("TOPSECRET");
    expect(result.problems[0]).toContain("exit 3");
    expect("T" in result.values).toBe(false);
  });

  test("a failed !command without process details still hides its message", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "T=!boom\n" }),
      runCommand: () => {
        throw new Error("boom: SECRET_VALUE leaked");
      },
    });
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).not.toContain("SECRET_VALUE");
  });

  test("a timed-out !command is reported as a timeout, not as a generic signal", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "T=!sleep 99\n" }),
      runCommand: () => {
        throw Object.assign(new Error("Command failed: sleep 99"), {
          code: "ETIMEDOUT",
          signal: "SIGTERM",
          status: null,
        });
      },
    });
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("timed out");
    expect(result.problems[0]).not.toContain("sleep 99");
  });

  test("signal and code failures are described without the error message", () => {
    const signal = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "T=!boom\n" }),
      runCommand: () => {
        throw Object.assign(new Error("secret"), { signal: "SIGKILL" });
      },
    });
    expect(signal.problems[0]).toContain("signal SIGKILL");

    const code = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "T=!boom\n" }),
      runCommand: () => {
        throw Object.assign(new Error("secret"), { code: "ENOBUFS" });
      },
    });
    expect(code.problems[0]).toContain("ENOBUFS");
  });

  test("an empty !command is reported instead of applied", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "T=!\n" }),
      runCommand: noCommands,
    });
    expect("T" in result.values).toBe(false);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("empty !command");
  });

  test("!command inside quotes is a literal, not a command", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": 'T="!echo hi"\n' }),
      runCommand: noCommands,
    });
    expect(result.values.T).toBe("!echo hi");
  });

  test("!command is not run for keys skipped as existing or denied", () => {
    const commands: string[] = [];
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: { REAL: "keep" },
      readFile: reader({ "/u/.env": "REAL=!bad\nPATH=!bad\nGOOD=!ok\n" }),
      runCommand: (command) => {
        commands.push(command);
        return "done";
      },
    });
    expect(commands).toEqual(["ok"]);
    expect(result.values.GOOD).toBe("done");
  });

  test("unresolved ${VAR} becomes empty and is reported with file and line", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "X=${MISSING}\n" }),
      runCommand: noCommands,
    });
    expect(result.values.X).toBe("");
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].startsWith("/u/.env: line 1:")).toBe(true);
  });

  test("a malformed line problem names the file and line", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "OK=1\nnot a pair\n" }),
      runCommand: noCommands,
    });
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0].startsWith("/u/.env: line 2:")).toBe(true);
  });

  test("an unterminated quote is reported, not silently mangled", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": 'KEY="abc\n' }),
      runCommand: noCommands,
    });
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("unterminated");
  });

  test("trailing text after a closing quote is reported", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": 'KEY="a" # note\n' }),
      runCommand: noCommands,
    });
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("trailing text");
  });

  test("empty values are kept as empty strings", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "A=\nB=\"\"\nC=''\n" }),
      runCommand: noCommands,
    });
    expect(result.values).toMatchObject({ A: "", B: "", C: "" });
    expect(result.problems).toEqual([]);
  });

  test("duplicate keys in one file: the last one wins", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "A=1\nA=2\n" }),
      runCommand: noCommands,
    });
    expect(result.values.A).toBe("2");
  });

  test("escapes in double-quoted values are kept literally", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({
        "/u/.env": String.raw`A="a\nb"` + "\n" + String.raw`B="c\"d"` + "\n",
      }),
      runCommand: noCommands,
    });
    expect(result.values.A).toBe("a\\nb");
    expect(result.values.B).toBe('c\\"d');
  });

  test("CR-only files and a BOM are parsed", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "\uFEFFA=1\rB=2" }),
      runCommand: noCommands,
    });
    expect(result.values).toMatchObject({ A: "1", B: "2" });
  });

  test("a real-env key with an empty value is still treated as existing", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: { FOO: "" },
      readFile: reader({ "/u/.env": "FOO=x\n" }),
      runCommand: noCommands,
    });
    expect("FOO" in result.values).toBe(false);
    expect(result.skipped).toEqual([{ key: "FOO", reason: "existing" }]);
  });

  test("${VAR} resolves from real env, earlier !command, and self/forward references report missing", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: { REAL: "keep" },
      readFile: reader({
        "/u/.env": "X=${REAL}\nT=!token\nU=${T}\nA=${A}\nB=${LATER}\nLATER=1\n",
      }),
      runCommand: (command) => (command === "token" ? "tok" : noCommands()),
    });
    expect(result.values).toMatchObject({ X: "keep", T: "tok", U: "tok", A: "", B: "", LATER: "1" });
    expect(result.problems).toHaveLength(2);
    expect(result.problems[0]).toContain("references unset A");
    expect(result.problems[1]).toContain("references unset LATER");
  });

  test("missing files are ignored", () => {
    const result = loadEnvFiles(["/nope"], {
      baseEnv: {},
      readFile: () => undefined,
      runCommand: noCommands,
    });
    expect(result).toEqual({
      values: {},
      skipped: [],
      problems: [],
      filesRead: 0,
      sources: {},
      overridden: [],
    });
  });

  test("sources names the file index that provided each applied key", () => {
    const result = loadEnvFiles(["a.env", "b.env"], {
      baseEnv: {},
      readFile: (path) => (path === "a.env" ? "ONLY_A=1\nSHARED=a\n" : "SHARED=b\nONLY_B=2\n"),
      runCommand: noCommands,
    });
    expect(result.sources).toEqual({ ONLY_A: 0, SHARED: 1, ONLY_B: 1 });
    expect(result.values).toEqual({ ONLY_A: "1", SHARED: "b", ONLY_B: "2" });
  });

  test("overridden reports a key that a later file re-set, from first to final origin", () => {
    const result = loadEnvFiles(["a.env", "b.env", "c.env"], {
      baseEnv: {},
      readFile: (path) => (path === "a.env" ? "SHARED=a\n" : path === "b.env" ? "SHARED=b\n" : "SHARED=c\n"),
      runCommand: noCommands,
    });
    expect(result.overridden).toEqual([{ key: "SHARED", from: 0, to: 2 }]);
    expect(result.values).toEqual({ SHARED: "c" });
  });

  test("filesRead counts only files that existed", () => {
    const result = loadEnvFiles(["/nope", "/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "A=1\n" }),
      runCommand: noCommands,
    });
    expect(result.filesRead).toBe(1);
  });

  test("refreshing over the same files picks up edits and drops removed keys", () => {
    const files: Record<string, string> = { "/u/.env": "A=1\nB=2\nREAL=no\n" };
    const options = { baseEnv: { REAL: "keep" } as Record<string, string | undefined>, readFile: reader(files), runCommand: noCommands };

    const first = loadEnvFiles(["/u/.env"], options);
    expect(first.values).toMatchObject({ A: "1", B: "2" });

    files["/u/.env"] = "A=10\nREAL=no\n";
    const second = loadEnvFiles(["/u/.env"], options);
    expect(second.values).toMatchObject({ A: "10" });
    expect("B" in second.values).toBe(false);
    expect(second.skipped).toEqual([{ key: "REAL", reason: "existing" }]);
  });

  test("the default file reader reads an existing file and ignores a missing one", () => {
    const dir = mkdtempSync(join(tmpdir(), "env-loader-test-"));
    try {
      const file = join(dir, ".env");
      writeFileSync(file, "FROM_FILE=yes\n");
      const result = loadEnvFiles([file, join(dir, "missing.env")], { baseEnv: {}, runCommand: noCommands });
      expect(result.values.FROM_FILE).toBe("yes");
      expect(result.filesRead).toBe(1);
      expect(result.problems).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the default command runner executes a real shell command and trims stdout", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({ "/u/.env": "T=!echo hello\n" }),
    });
    expect(result.values.T).toBe("hello");
    expect(result.problems).toEqual([]);
  }, 15_000);

  test("a real failing !command reports the exit code without stderr or the command", () => {
    const result = loadEnvFiles(["/u/.env"], {
      baseEnv: {},
      readFile: reader({
        "/u/.env": `T=!node -e "console.error('SECRET'); process.exit(3)"\n`,
      }),
    });
    expect("T" in result.values).toBe(false);
    expect(result.problems).toHaveLength(1);
    // Windows runners report a killed child as `signal SIGTERM` or reach the
    // 10s execSync timeout on a cold runner; POSIX reports the exit code.
    // Either way the message must not echo the command, its stderr, or the
    // secret. The 15s per-test timeout covers slow CI spawns: bun's default
    // 5s expires before cmd.exe even starts node.
    expect(result.problems[0]).toMatch(/exit 3|signal [A-Z]+|timed out|command failed/);
    expect(result.problems[0]).not.toContain("node");
    expect(result.problems[0]).not.toContain("SECRET");
  }, 15_000);
});

describe("resolveOpenCodeDir", () => {
  test("defaults to ~/.config/opencode", () => {
    expect(resolveOpenCodeDir({}, "/home/u")).toBe(join("/home/u", ".config", "opencode"));
  });

  test("an empty XDG_CONFIG_HOME means unset", () => {
    expect(resolveOpenCodeDir({ XDG_CONFIG_HOME: "" }, "/home/u")).toBe(join("/home/u", ".config", "opencode"));
  });

  test("XDG_CONFIG_HOME replaces the config root", () => {
    expect(resolveOpenCodeDir({ XDG_CONFIG_HOME: "/xdg" }, "/home/u")).toBe(join("/xdg", "opencode"));
  });
});

describe("formatReport", () => {
  test("problems are always shown as warnings", () => {
    expect(
      formatReport({
        values: {},
        skipped: [],
        problems: ["/u/.env: line 1: X references unset M"],
        filesRead: 1,
        sources: {},
        overridden: [],
      }),
    ).toEqual([{ level: "warning", message: "env-loader: /u/.env: line 1: X references unset M" }]);
  });

  test("verbose report counts unique keys and files actually read", () => {
    expect(
      formatReport(
        {
          values: { K: "1" },
          skipped: [
            { key: "X", reason: "existing" },
            { key: "X", reason: "existing" },
          ],
          problems: [],
          filesRead: 1,
          sources: {},
          overridden: [],
        },
        true,
      ),
    ).toEqual([
      { level: "info", message: "env-loader: skipped X (existing)" },
      { level: "info", message: "env-loader: applied 1 key(s) from 1 file(s)" },
    ]);
  });

  test("nothing is shown when there are no problems and verbose is off", () => {
    expect(formatReport({ values: { A: "1" }, skipped: [], problems: [], filesRead: 1, sources: {}, overridden: [] })).toEqual([]);
  });

  test("a long problem list is truncated with a count of the rest", () => {
    expect(
      formatReport({
        values: {},
        skipped: [],
        problems: ["p1", "p2", "p3", "p4", "p5", "p6", "p7"],
        filesRead: 1,
        sources: {},
        overridden: [],
      }),
    ).toEqual([{ level: "warning", message: "env-loader: p1; p2; p3; p4; p5; ... and 2 more" }]);
  });
});
