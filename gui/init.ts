/**
 * env-loader — GUI window half for OpenCode Desktop. Shows the names-only
 * loader status in a session side panel; values never reach the UI.
 */
import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import type { EnvStatus } from "../src/types.ts";

export default plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server");
  const Layout = ctx.GetService("Layout");
  const changed = ctx.CreateSignal();
  let state: {
    tag: "loading" | "ready" | "error";
    attempt: number;
    status: EnvStatus | null;
    error: string;
  } = { tag: "loading", attempt: 0, status: null, error: "" };

  function store(result: { ok: boolean; json?: unknown; error?: string }, attempt: number): void {
    if (state.attempt !== attempt) return;
    const json = (result.json as { output?: unknown } | undefined)?.output;
    state = result.ok && json
      ? { tag: "ready", attempt, status: json as EnvStatus, error: "" }
      : { tag: "error", attempt, status: null, error: result.error ?? "Request failed" };
    changed.Fire();
  }

  function fetchStatus(attempt: number): void {
    task.spawn(async () => {
      const result = await Server.RpcAsync("env-loader", "status", {});
      store(result, attempt);
    });
  }

  function refresh(): void {
    const attempt = state.attempt + 1;
    state = { tag: "loading", attempt, status: state.status, error: "" };
    changed.Fire();
    fetchStatus(attempt);
  }

  refresh();

  Server.OnEvent("rpc.env-loader.updated", { allServers: true }).Connect(() => {
    const attempt = state.attempt + 1;
    state = { ...state, attempt };
    fetchStatus(attempt);
  });

  ctx.AddPanel({
    id: "main",
    title: "Env Loader",
    render: (view, _props) =>
      view.Memo("panel", `${state.attempt}:${state.tag}`, () => {
        if (state.tag !== "ready" || !state.status) {
          return ui.col({ pad: 16, gap: 8, fill: "bg-base" }, [
            ui.text(state.tag === "error" ? `Status unavailable: ${state.error}` : "Loading…", {
              color: "text-weak",
            }),
            ui.button({ text: "Retry", size: "small", onPress: view.Handler(() => refresh()) }),
          ]);
        }
        const status = state.status;
        const byOrigin = (origin: string) =>
          status.applied.filter((key) => (status.sources[key] ?? "extra") === origin);
        const groups: [string, string[]][] = [
          ["User file", byOrigin("user")],
          ["Extra files", byOrigin("extra")],
          ["Project file", byOrigin("project")],
        ];
        const rows = [
          ui.text(`User .env: ${status.user}`, { color: "text-weak" }),
          ui.text(`Project .env: ${status.project}`, { color: "text-weak" }),
          ui.text(`Applied (${status.applied.length})`, { weight: "semibold" }),
        ];
        for (const [label, keys] of groups) {
          if (keys.length > 0) {
            rows.push(ui.text(`${label} (${keys.length}): ${keys.join(", ")}`, { color: "text-weak" }));
          }
        }
        if (status.applied.length === 0) {
          rows.push(ui.text("—", { color: "text-weak" }));
        }
        if (status.overridden.length) {
          rows.push(
            ui.text(
              `Overridden: ${status.overridden
                .map((entry) => `${entry.key} (${entry.from} → ${entry.to})`)
                .join(", ")}`,
              { color: "text-weak" },
            ),
          );
        }
        rows.push(ui.text(`Files read: ${status.filesRead}`, { color: "text-weak" }));
        if (status.skipped.length > 0) {
          rows.push(
            ui.text(
              `Skipped: ${status.skipped.map((entry) => `${entry.key} (${entry.reason})`).join(", ")}`,
              { color: "text-weak" },
            ),
          );
        }
        if (status.problems.length > 0) {
          rows.push(ui.text(`Problems: ${status.problems.join("; ")}`, { color: "status-danger" }));
        }
        rows.push(ui.button({ text: "Refresh", size: "small", onPress: view.Handler(() => refresh()) }));
        return ui.col({ pad: 16, gap: 8, fill: "bg-base" }, rows);
      }),
  });

  ctx.AddCommand({
    id: "toggle",
    title: "Env Loader: toggle panel",
    bind: "mod+alt+e",
    slash: { name: "env" },
    run: () => Layout.TogglePanel("main"),
  });
});
