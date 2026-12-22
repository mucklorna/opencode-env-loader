/**
 * Names-only diagnostics formatting: problems always surface, the routine
 * summary hides behind `verbose`. Values never appear in any notification.
 */
import type { LoadResult } from "./load.ts";

/** One user-facing diagnostics line: a level and a message without any value. */
export interface Notification {
  readonly level: "info" | "warning";
  readonly message: string;
}

const MAX_REPORTED_PROBLEMS = 5;

/**
 * Format a load outcome as notifications without ever echoing a value.
 * Problems are always shown (at most {@link MAX_REPORTED_PROBLEMS} per line);
 * the routine summary and skipped keys are behind `verbose`, so a clean
 * session stays quiet.
 */
export function formatReport(result: LoadResult, verbose = false): Notification[] {
  const notifications: Notification[] = [];
  if (result.problems.length > 0) {
    const shown = result.problems.slice(0, MAX_REPORTED_PROBLEMS);
    const hidden = result.problems.length - shown.length;
    const suffix = hidden > 0 ? `; ... and ${hidden} more` : "";
    notifications.push({ level: "warning", message: `env-loader: ${shown.join("; ")}${suffix}` });
  }
  if (!verbose) return notifications;
  const skipped = new Map<string, LoadResult["skipped"][number]["reason"]>();
  for (const entry of result.skipped) skipped.set(entry.key, entry.reason);
  if (skipped.size > 0) {
    const names = [...skipped].map(([key, reason]) => `${key} (${reason})`).join(", ");
    notifications.push({ level: "info", message: `env-loader: skipped ${names}` });
  }
  const applied = new Set(Object.keys(result.values)).size;
  notifications.push({
    level: "info",
    message: `env-loader: applied ${applied} key(s) from ${result.filesRead} file(s)`,
  });
  return notifications;
}
