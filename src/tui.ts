/**
 * env-loader — TUI part. Shows loader problems as toasts and exposes the
 * `/env` slash command with a names-only status dialog. Values never reach
 * the UI; the server part already guarantees that.
 */
import { Plugin } from "@opencode/plugin/tui";
import { EnvLoader, type EnvStatus } from "./rpc.ts";

const MAX_TOAST_PROBLEMS = 2;

/**
 * RPC clients reject with plain failure objects ({ _tag, type, message }),
 * not Error instances; render every shape without losing the reason.
 */
function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const failure = error as { _tag?: unknown; type?: unknown; message?: unknown };
    const parts: string[] = [];
    if (typeof failure.type === "string") parts.push(failure.type);
    else if (typeof failure._tag === "string") parts.push(failure._tag);
    if (typeof failure.message === "string") parts.push(failure.message);
    if (parts.length > 0) return parts.join(": ");
    try {
      return JSON.stringify(error);
    } catch {
      return "[unserializable error]";
    }
  }
  return String(error);
}

/** The TUI part definition: `/env` status command and warning toasts. */
export default Plugin.define({
  id: "env-loader.tui",
  async setup(context) {
    const loader = context.client.rpc(EnvLoader);
    const location = context.location?.directory;

    const unsubscribe = loader.events.on("updated", (event) => {
      if (location && event.location?.directory && event.location.directory !== location) return;
      const data = event.data as EnvStatus;
      if (data.problems.length === 0) return;
      const shown = data.problems.slice(0, MAX_TOAST_PROBLEMS);
      const suffix = data.problems.length > shown.length ? `; ... and ${data.problems.length - shown.length} more` : "";
      context.ui.toast.show({ message: `env-loader: ${shown.join("; ")}${suffix}`, variant: "warning" });
    });

    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "env-loader.status",
          title: "Env loader: show status",
          group: "Env",
          palette: true,
          slash: { name: "env", aliases: ["envstatus"] },
          enabled: () => true,
          run: async () => {
            try {
              const status = (await loader.status?.({})) as EnvStatus | undefined;
              if (!status) {
                await context.ui.dialog.alert({
                  title: "Env loader",
                  message: "Status unavailable: the env-loader server part is not active.",
                });
                return;
              }
              const byOrigin = (origin: string) =>
                status.applied.filter((key) => (status.sources[key] ?? "extra") === origin);
              const groups: [string, string[]][] = [
                ["User file", byOrigin("user")],
                ["Extra files", byOrigin("extra")],
                ["Project file", byOrigin("project")],
              ];
              const lines = [`User .env: ${status.user}`, `Project .env: ${status.project}`];
              for (const [label, keys] of groups) {
                if (keys.length > 0) lines.push(`${label} (${keys.length}): ${keys.join(", ")}`);
              }
              if (groups.every(([, keys]) => keys.length === 0)) lines.push("Applied: none");
              if (status.overridden.length > 0) {
                lines.push(
                  `Overridden: ${status.overridden
                    .map((entry) => `${entry.key} (${entry.from} → ${entry.to})`)
                    .join(", ")}`,
                );
              }
              lines.push(`Files read: ${status.filesRead}`);
              if (status.skipped.length > 0) {
                lines.push(
                  `Skipped: ${status.skipped
                    .map((entry: { key: string; reason: string }) => `${entry.key} (${entry.reason})`)
                    .join(", ")}`,
                );
              }
              lines.push(status.problems.length > 0 ? `Problems: ${status.problems.join("; ")}` : "Problems: none");
              await context.ui.dialog.alert({ title: "Env loader", message: lines.join("\n") });
            } catch (error) {
              await context.ui.dialog.alert({
                title: "Env loader",
                message: `Status unavailable: ${describeError(error)}`,
              });
            }
          },
        },
      ],
      bindings: ["env-loader.status"],
    }));

    return () => {
      unsubscribe();
    };
  },
});
