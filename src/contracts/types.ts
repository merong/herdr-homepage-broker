export const roles = ["pm", "developer", "designer"] as const;
export type Role = (typeof roles)[number];
// Display roles in a native PM's milestone report. These never grant an
// assignment, create a worker, or change who can report for the task.
export const workRoles = [
  ...roles,
  "image",
  "look",
  "seo",
  "security",
] as const;
export type WorkRole = (typeof workRoles)[number];
// One role's work at a milestone, written by the PM for the person who asked
// for the site. Display only, like the roles themselves.
export interface Activity {
  role: WorkRole;
  doing: string; // what is being worked on now
  thought?: string; // the decision behind it, and why
  done?: number; // countable work: 3 of 8 images
  total?: number;
}
export type Status =
  | "queued"
  | "starting"
  | "running"
  | "waiting_input"
  | "retrying"
  | "paused"
  | "cancelling"
  | "review_pending"
  | "failed"
  | "cancelled"
  | "superseded";
export const terminal = new Set<Status>([
  "review_pending",
  "failed",
  "cancelled",
  "superseded",
]);
// 제작 방식. A run without `engine` is a claude run; one run never changes it.
export const engines = ["claude", "agy"] as const;
export type Engine = (typeof engines)[number];
// The only models an agy run may use; the suffix is the reasoning effort.
export const agyModels = [
  "gemini-4-neon-low",
  "gemini-4-neon-medium",
  "gemini-4-neon-high",
  "gemini-4-neon-xhigh",
] as const;
export type AgyModel = (typeof agyModels)[number];
export const agyModes = ["auto", "accept-edits"] as const;
export type AgyMode = (typeof agyModes)[number];
export type Effort = "low" | "medium" | "high" | "xhigh";
export const agyEffort = (model: string) =>
  model.slice("gemini-4-neon-".length) as Effort;
export const AGY_DEFAULTS: { model: AgyModel; mode: AgyMode } = {
  model: "gemini-4-neon-high",
  mode: "auto",
};
// Spending limits of the paid image API (all projects together). They count
// only once an operator has registered a key (src/media/nanobanana.ts).
export const IMAGE_DEFAULTS = { dailyUsd: 3, monthlyUsd: 10 };
export const engineOf = (r: { engine?: Engine }): Engine =>
  r.engine ?? "claude";
export interface Command {
  schema_version: 1;
  command_id: string;
  type: string;
  project_id?: string;
  run_id?: string;
  payload: Record<string, any>;
}
export interface Inputs {
  prd: { path: string; sha256: string };
  design: { path: string; sha256: string };
}
export interface Question {
  request_id: string;
  run_id: string;
  agent_id: string;
  task_id: string;
  kind: "execution_choice" | "requirements_change" | "terminal_action";
  question: string;
  response_schema: Record<string, unknown>;
  status: "open" | "awaiting_documents" | "answered";
  response?: unknown;
  received_at?: string;
}
export interface Agent {
  agent_id: string;
  role: Role;
  model: string;
  effort: Effort;
  status: "ready" | "working" | "waiting" | "stopped" | "failed";
  waiting_reason: string | null;
  task_id: string | null;
  token: string;
  seq: number;
  herdr: Record<string, any>;
  runtime: Record<string, any>;
}
export interface Task {
  task_id: string;
  role: Role;
  title: string;
  depends_on: string[];
  writes: string[];
  status:
    | "pending"
    | "running"
    | "waiting_input"
    | "retrying"
    | "completed"
    | "failed"
    | "cancelled";
  attempt: number;
  assignment_id: string | null;
  active_roles?: WorkRole[];
  activity?: Activity[];
  result?: string;
  updated_at?: string;
  event_ids: Record<string, string>;
}
export interface Operation {
  operation_id: string;
  kind: string;
  status: "prepared" | "dispatching" | "acknowledged" | "settled" | "unknown";
  request: Record<string, any>;
  result?: any;
  error?: string;
  created_at: string;
}
export interface Preview {
  status:
    | "stopped"
    | "starting"
    | "ready"
    | "failed"
    | "unknown"
    | "waiting_resource";
  run_id: string;
  url?: string;
  pid?: number;
  process_start?: string;
  port?: number;
  argv?: string[];
  started_at?: string;
  error?: string;
}
export interface Run {
  run_id: string;
  status: Status;
  inputs: Inputs;
  queue_seq: number;
  slot: boolean;
  resume_required: boolean;
  execution_requested?: boolean;
  // Absent on claude runs, so their records stay exactly as before.
  engine?: Engine;
  orchestration?:
    | { mode: "claude-native" }
    | {
        mode: "pm-led";
        team_requested: boolean;
        requested_by: string | null;
        requested_at: string | null;
      };
  agents: Agent[];
  tasks: Task[];
  questions: Question[];
  operations: Operation[];
  preview: Preview;
  feedback?: string;
  created_at: string;
  reason?: string;
  herdr: {
    session_name: "homepage";
    socket_path: string;
    workspace_id: string | null;
  };
  media: Record<string, any>[];
}
export interface Project {
  project_id: string;
  directory: string;
  revision: number;
  current_run_id: string;
  runs: Run[];
  // Absent on the request's original project. A variant is another project
  // made from the same PRD/design: `<request_id>--<engine>-<seq>`.
  variant?: {
    request_id: string;
    seq: number;
    source: { project_id: string; run_id: string };
  };
}
// Pane pool: tabs made ahead of time in one Herdr workspace, one pane each.
// A slot is alive only while the snapshot has its pane_id together with its
// terminal_id in the pool workspace; a recreated session numbers panes from
// 1 again, so the pane ID alone identifies nothing.
export const poolStates = [
  "creating",
  "idle",
  "assigned",
  "resetting",
  "lost",
] as const;
export type PoolState = (typeof poolStates)[number];
export interface PoolSlot {
  slot_id: string; // "claude-1", "neon-3": the name people see
  engine: Engine;
  seq: number;
  pane_id: string; // "" while creating or lost
  tab_id: string;
  terminal_id: string;
  state: PoolState;
  project_id?: string; // the run it works for; with resetting: being prepared
  run_id?: string;
  generation: number; // +1 for every agent process started in the pane
  agent_session?: string; // Herdr agent_session.value of that generation
  since?: string; // when it took its run
  changed_at?: string;
  error?: string; // code of the last pool step that failed
}
export interface Pool {
  workspace_id: string;
  slots: PoolSlot[];
}
export const POOL_MAX = 8;
// "claude-1" … "neon-5": Neon is what people call the agy engine.
export const slotId = (engine: Engine, seq: number) =>
  `${engine === "agy" ? "neon" : "claude"}-${seq}`;
export interface Checkpoint {
  schema_version: 1;
  revision: number;
  queue_seq: number;
  projects: Record<string, Project>;
  commands: Record<string, { hash: string; result: any }>;
  // Absent until the pool is first filled; older checkpoints stay valid.
  pool?: Pool;
}
export interface Config {
  stateRoot: string;
  projectsRoot?: string;
  session: "homepage";
  herdrBin: string;
  socketPath: string;
  model: "claude-opus-5-5";
  effort: "high";
  maxProjects: number; // 1..16, default 2
  maxPreviews: number; // 1..8, default 2
  // Panes kept ready per engine (0..8 each). Absent or 0: that engine starts
  // every run in a workspace of its own, as before the pool.
  pool?: { claude: number; agy: number; warm: boolean };
  skills: string[];
  discoveredSkills?: string[];
  mcp?: {
    command: string;
    args: string[];
    env?: Record<string, string>;
    generateTool: string;
    statusTool: string;
    jobIdPath: string;
    statusPath: string;
    assetPath: string;
    statusArgument: string;
  };
  tsk?: { binary: string; stateDir: string };
  allowExecution: boolean;
  autoStart?: boolean;
  stallAfterMinutes?: number;
  web?: { enabled: boolean; port: number };
  agy?: {
    model: AgyModel;
    mode: AgyMode;
    images?: Partial<typeof IMAGE_DEFAULTS>;
  };
}
export class Fault extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function fail(code: string, message: string): never {
  throw new Fault(code, message);
}
export const now = () => new Date().toISOString();
