import fs from "node:fs";
import { agyModels, engines, poolStates } from "../dist/src/contracts/types.js";
import {
  activeRolesSchema,
  activitySchema,
  fullCommandSchema,
} from "../dist/src/contracts/validate.js";
const common = {
  schema_version: { const: 1 },
  revision: { type: "integer", minimum: 1 },
  project_id: { type: "string" },
  run_id: { type: "string" },
};
const schema = (title, extra, required) => ({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title,
  type: "object",
  required: [...Object.keys(common), ...required],
  properties: { ...common, ...extra },
});
const role = (name) => ({
  type: "object",
  required: ["role"],
  properties: { role: { const: name } },
});
const statuses = [
  "queued",
  "starting",
  "running",
  "waiting_input",
  "retrying",
  "paused",
  "cancelling",
  "review_pending",
  "failed",
  "cancelled",
  "superseded",
];
const outputs = {
  command: fullCommandSchema,
  meta: schema(
    "Project read projection",
    {
      status: { enum: statuses },
      input_required: { type: "boolean" },
      input_requests: { type: "array" },
      herdr: {
        type: "object",
        required: ["session_name", "socket_path", "workspace_id"],
        properties: {
          session_name: { const: "homepage" },
          socket_path: { type: "string" },
          workspace_id: { type: ["string", "null"] },
        },
      },
      artifacts: { type: "object" },
      resume_required: { type: "boolean" },
      // Optional: absent on claude runs and on a request's original project.
      engine: { enum: engines },
      variant: {
        type: "object",
        required: ["request_id", "seq", "source"],
        properties: {
          request_id: { type: "string" },
          seq: { type: "integer", minimum: 1 },
          source: {
            type: "object",
            required: ["project_id", "run_id"],
            properties: {
              project_id: { type: "string" },
              run_id: { type: "string" },
            },
          },
        },
      },
      orchestration: {
        oneOf: [
          { type: "null" },
          {
            type: "object",
            additionalProperties: false,
            required: ["mode"],
            properties: { mode: { const: "claude-native" } },
          },
          {
            type: "object",
            additionalProperties: false,
            required: [
              "mode",
              "team_requested",
              "requested_by",
              "requested_at",
            ],
            properties: {
              mode: { const: "pm-led" },
              team_requested: { type: "boolean" },
              requested_by: { type: ["string", "null"] },
              requested_at: { type: ["string", "null"] },
            },
          },
        ],
      },
    },
    [
      "status",
      "input_required",
      "input_requests",
      "artifacts",
      "herdr",
      "resume_required",
    ],
  ),
  task: schema(
    "Task read projection",
    {
      tasks: {
        type: "array",
        items: {
          type: "object",
          required: [
            "task_id",
            "role",
            "status",
            "attempt",
            "depends_on",
            "writes",
            "assignment_id",
          ],
          properties: {
            task_id: { type: "string" },
            active_roles: activeRolesSchema,
            activity: activitySchema,
            role: { enum: ["pm", "developer", "designer"] },
            status: {
              enum: [
                "pending",
                "running",
                "waiting_input",
                "retrying",
                "completed",
                "failed",
                "cancelled",
              ],
            },
            attempt: { type: "integer", minimum: 0 },
            depends_on: { type: "array", items: { type: "string" } },
            writes: { type: "array", items: { type: "string" } },
            assignment_id: { type: ["string", "null"] },
          },
        },
      },
    },
    ["tasks"],
  ),
  agents: {
    ...schema(
      "Agent read projection",
      {
        orchestration_mode: { enum: ["claude-native", "pm-led", "legacy"] },
        engine: { enum: engines },
        agents: {
          type: "array",
          items: {
            type: "object",
            required: [
              "agent_id",
              "role",
              "model",
              "effort",
              "herdr",
              "runtime",
              "status",
              "waiting_reason",
            ],
            properties: {
              role: { enum: ["pm", "developer", "designer"] },
              // Narrowed per engine by the allOf below.
              model: { enum: ["claude-opus-5-5", ...agyModels] },
              effort: { enum: ["low", "medium", "high", "xhigh"] },
              status: {
                enum: ["ready", "working", "waiting", "stopped", "failed"],
              },
              token: false,
            },
          },
          // One native PM, or the fixed three-role pm-led/legacy team.
          oneOf: [
            { minItems: 1, maxItems: 1, prefixItems: [role("pm")] },
            {
              minItems: 3,
              maxItems: 3,
              allOf: ["pm", "developer", "designer"].map((r) => ({
                contains: role(r),
                minContains: 1,
                maxContains: 1,
              })),
            },
          ],
        },
      },
      ["agents"],
    ),
    if: {
      required: ["orchestration_mode"],
      properties: { orchestration_mode: { const: "claude-native" } },
    },
    then: { properties: { agents: { maxItems: 1 } } },
    else: {
      if: { required: ["orchestration_mode"] },
      then: { properties: { agents: { minItems: 3 } } },
    },
    // Fixed per engine: Claude Opus 5.5 high, or a listed Neon model whose
    // suffix is its effort (an agy run is one PM).
    allOf: [
      {
        if: {
          required: ["engine"],
          properties: { engine: { const: "agy" } },
        },
        then: {
          properties: {
            orchestration_mode: { const: "claude-native" },
            agents: {
              items: {
                oneOf: agyModels.map((model) => ({
                  properties: {
                    model: { const: model },
                    effort: { const: model.slice("gemini-4-neon-".length) },
                  },
                })),
              },
            },
          },
        },
        else: {
          properties: {
            agents: {
              items: {
                properties: {
                  model: { const: "claude-opus-5-5" },
                  effort: { const: "high" },
                },
              },
            },
          },
        },
      },
    ],
  },
  checkpoint: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Broker checkpoint (additional invariants enforced by checkpoint())",
    type: "object",
    additionalProperties: false,
    required: [
      "schema_version",
      "revision",
      "queue_seq",
      "projects",
      "commands",
    ],
    properties: {
      schema_version: { const: 1 },
      revision: { type: "integer", minimum: 0 },
      queue_seq: { type: "integer", minimum: 0 },
      projects: { type: "object" },
      commands: { type: "object" },
      // Pane pool (0.14.0); absent until it is first filled.
      pool: {
        type: "object",
        additionalProperties: false,
        required: ["workspace_id", "slots"],
        properties: {
          workspace_id: { type: "string", minLength: 1 },
          slots: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "slot_id",
                "engine",
                "seq",
                "pane_id",
                "tab_id",
                "terminal_id",
                "state",
                "generation",
              ],
              properties: {
                slot_id: { type: "string", pattern: "^(claude|neon)-[1-9]$" },
                engine: { enum: engines },
                seq: { type: "integer", minimum: 1 },
                pane_id: { type: "string" },
                tab_id: { type: "string" },
                terminal_id: { type: "string" },
                state: { enum: poolStates },
                project_id: { type: "string" },
                run_id: { type: "string" },
                generation: { type: "integer", minimum: 0 },
                agent_session: { type: "string" },
                since: { type: "string" },
                changed_at: { type: "string" },
                error: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
  // 풀 현황: `pool status`, GET /api/pool and the snapshot's `pool`. The web
  // leaves out the Herdr identifiers (workspace_id, pane_id, tab_id,
  // terminal_id, generation) and both error codes (the pool's and a slot's).
  pool: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Pane pool view",
    type: "object",
    required: ["max_parallel", "running", "queue", "engines", "slots", "stale"],
    properties: {
      workspace_id: { type: ["string", "null"] },
      error: { type: ["string", "null"] },
      stale: { type: "boolean" },
      max_parallel: { type: "integer", minimum: 1, maximum: 16 },
      running: { type: "integer", minimum: 0 },
      queue: {
        type: "object",
        additionalProperties: false,
        required: ["waiting", "by_engine"],
        properties: {
          waiting: { type: "integer", minimum: 0 },
          by_engine: {
            type: "object",
            additionalProperties: false,
            required: engines,
            properties: Object.fromEntries(
              engines.map((e) => [e, { type: "integer", minimum: 0 }]),
            ),
          },
        },
      },
      engines: {
        type: "object",
        additionalProperties: false,
        required: engines,
        properties: Object.fromEntries(
          engines.map((e) => [
            e,
            {
              type: "object",
              additionalProperties: false,
              required: ["available", "reason", "size", "configured"],
              properties: {
                available: { type: "boolean" },
                reason: { type: ["string", "null"] },
                size: { type: "integer", minimum: 0, maximum: 8 },
                configured: { type: "integer", minimum: 0, maximum: 8 },
              },
            },
          ]),
        ),
      },
      slots: {
        type: "array",
        items: {
          type: "object",
          required: [
            "slot_id",
            "engine",
            "seq",
            "state",
            "display",
            "agent_status",
            "project_id",
            "run_id",
            "run_status",
            "task",
            "since",
            "changed_at",
            "shot",
            "reason",
          ],
          properties: {
            slot_id: { type: "string", pattern: "^(claude|neon)-[1-9]$" },
            engine: { enum: engines },
            seq: { type: "integer", minimum: 1 },
            state: { enum: poolStates },
            display: {
              enum: [
                "idle",
                "resetting",
                "working",
                "needs_input",
                "stalled",
                "stopped",
              ],
            },
            agent_status: { type: "string" },
            project_id: { type: ["string", "null"] },
            run_id: { type: ["string", "null"] },
            run_status: { type: ["string", "null"] },
            task: {
              oneOf: [
                { type: "null" },
                {
                  type: "object",
                  additionalProperties: false,
                  required: ["task_id", "title"],
                  properties: {
                    task_id: { type: "string" },
                    title: { type: "string" },
                  },
                },
              ],
            },
            since: { type: ["string", "null"] },
            changed_at: { type: ["string", "null"] },
            reason: { type: ["string", "null"] },
            shot: {
              oneOf: [
                { type: "null" },
                {
                  type: "object",
                  additionalProperties: false,
                  required: ["path", "mtime"],
                  properties: {
                    path: { type: "string" },
                    mtime: { type: "string" },
                  },
                },
              ],
            },
          },
        },
      },
    },
  },
};
fs.mkdirSync("schemas", { recursive: true });
for (const [name, value] of Object.entries(outputs))
  fs.writeFileSync(
    `schemas/${name}.schema.json`,
    JSON.stringify(value, null, 2) + "\n",
  );
