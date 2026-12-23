/**
 * Shared status types of the env-loader plugin. Pure: no OpenCode imports, so
 * both the RPC contract and the GUI half can import them without pulling the
 * server or effect type graph into the GUI typecheck.
 */

/** How the approved project `.env` was resolved for this location. */
export type ProjectState = "approved" | "declined" | "pending" | "missing" | "disabled";

/** Whether the global user `.env` exists and was read. */
export type UserState = "loaded" | "missing";

/** Which configured file provided an applied key. */
export type Origin = "user" | "extra" | "project";

/** Current loader status, safe to display: key names and diagnostics only. */
export type EnvStatus = {
  readonly applied: readonly string[];
  readonly sources: Readonly<Record<string, Origin>>;
  readonly overridden: readonly { key: string; from: Origin; to: Origin }[];
  readonly skipped: readonly { key: string; reason: "denied" | "existing" }[];
  readonly problems: readonly string[];
  readonly filesRead: number;
  readonly user: UserState;
  readonly project: ProjectState;
};
