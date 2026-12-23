/**
 * RPC contract of the env-loader plugin: names-only session status, a manual
 * reload, a `values` map for programmatic consumers (other plugins, clients),
 * and an `updated` event so TUI, GUI and other clients can reflect refreshes
 * live. Diagnostics payloads name keys only, never values; `values` is the one
 * method that carries values, and only for keys that were actually applied.
 */
import { Rpc } from "@opencode/plugin/rpc";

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

const statusSchema = {
  type: "object",
  properties: {
    applied: { type: "array", items: { type: "string" } },
    sources: {
      type: "object",
      additionalProperties: { type: "string", enum: ["user", "extra", "project"] },
    },
    overridden: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          from: { type: "string", enum: ["user", "extra", "project"] },
          to: { type: "string", enum: ["user", "extra", "project"] },
        },
        required: ["key", "from", "to"],
        additionalProperties: false,
      },
    },
    skipped: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          reason: { type: "string", enum: ["denied", "existing"] },
        },
        required: ["key", "reason"],
        additionalProperties: false,
      },
    },
    problems: { type: "array", items: { type: "string" } },
    filesRead: { type: "number" },
    user: { type: "string", enum: ["loaded", "missing"] },
    project: { type: "string", enum: ["approved", "declined", "pending", "missing", "disabled"] },
  },
  required: ["applied", "sources", "overridden", "skipped", "problems", "filesRead", "user", "project"],
  additionalProperties: false,
} as const;

const emptyInput = { type: "object", additionalProperties: false } as const;

const valuesSchema = {
  type: "object",
  additionalProperties: { type: "string" },
} as const;

/** RPC methods and events exposed by the server part. */
export const EnvLoader = Rpc.define({
  id: "env-loader",
  methods: {
    status: { input: emptyInput, output: statusSchema },
    reload: { input: emptyInput, output: statusSchema },
    values: { input: emptyInput, output: valuesSchema },
  },
  events: {
    updated: { schema: statusSchema },
  },
});
