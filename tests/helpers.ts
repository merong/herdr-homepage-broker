import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Config, Command, Fault } from "../src/contracts/types.js";
import { hash } from "../src/storage/store.js";
import { Herdr } from "../src/herdr/transport.js";
import { agyProbe, resetEngines } from "../src/agents/engines.js";
import { agyTools } from "../src/agents/agy.js";
import { imageTools } from "../src/media/nanobanana.js";
import { studioCache } from "../src/agents/studio.js";
// Tool checks are read again on every call; S18 turns the cache back on.
studioCache.okMs = studioCache.missingMs = 0;
// Studio tool discovery would otherwise run the developer's login shell.
delete process.env.SHELL;
// Extension checks would otherwise read the developer's installed store.
process.env.HOMEPAGE_EXTENSIONS_DIR = `/private/tmp/hp-no-extensions-${process.pid}`;
// The engine check would otherwise run the developer's agy and herdr.
// Default: no agy on this server. agyInstalled() makes it available.
agyProbe.find = async () => undefined;
// The agy look command names an absolute python3; fixed here so the generated
// guide and allow rules do not depend on the developer's machine.
export const TEST_PYTHON = "/opt/test/bin/python3";
agyTools.python = async () => TEST_PYTHON;
// No test looks for a real uvx or sends a key to Google.
imageTools.find = async () => undefined;
imageTools.api = "http://127.0.0.1:9";
export function agyInstalled(
  models = "gemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-xhigh\tGemini 4 Neon (XHigh)\n",
) {
  agyProbe.find = async () => "/opt/test/agy";
  agyProbe.models = async () => models;
  agyProbe.herdrKinds = async () =>
    "      --kind <KIND>\n          [possible values: pi, claude, codex, agy,\n          cline]\n";
  agyProbe.herdrIntegrations = async () =>
    "claude: current (v11) (/x)\nantigravity-cli: current (v4) (/y)\n";
  resetEngines();
  return () => {
    agyProbe.find = async () => undefined;
    resetEngines();
  };
}
export async function fixture() {
  const root = await fs.mkdtemp("/private/tmp/hp-");
  const config: Config = {
    stateRoot: root,
    projectsRoot: path.join(root, "projects"),
    session: "homepage",
    herdrBin: "herdr",
    socketPath: path.join(root, "sessions/homepage/herdr.sock"),
    model: "claude-opus-5-5",
    effort: "high",
    maxProjects: 2,
    maxPreviews: 2,
    skills: [],
    allowExecution: false,
    autoStart: true,
    web: { enabled: false, port: 0 },
  };
  await fs.writeFile(path.join(root, "prd.md"), "회사 홈페이지 요구사항 v1");
  await fs.writeFile(path.join(root, "design.md"), "레이아웃·이미지·모션");
  const inputs = {
    prd: {
      path: path.join(root, "prd.md"),
      sha256: hash(await fs.readFile(path.join(root, "prd.md"))),
    },
    design: {
      path: path.join(root, "design.md"),
      sha256: hash(await fs.readFile(path.join(root, "design.md"))),
    },
  };
  return {
    root,
    config,
    inputs,
    submit: (id = "A"): Command => ({
      schema_version: 1,
      command_id: randomUUID(),
      type: "submit",
      project_id: id,
      payload: { directory: path.join(root, "projects", id), inputs },
    }),
  };
}
export const cmd = (type: string, p: any, payload: any = {}): Command => ({
  schema_version: 1,
  command_id: randomUUID(),
  type,
  project_id: p.project_id,
  run_id: p.current_run_id,
  payload,
});
export const pmReport = (p: any, kind: string, extra: any = {}) => {
  const r = p.runs.find((r: any) => r.run_id === p.current_run_id);
  const a = r.agents.find((a: any) => a.role === "pm");
  const t = r.tasks.find((t: any) => t.task_id === "plan");
  return cmd("report", p, {
    agent_id: a.agent_id,
    token: a.token,
    task_id: t.task_id,
    assignment_id: t.assignment_id,
    attempt: t.attempt,
    sequence: a.seq + 1,
    event_id: randomUUID(),
    kind,
    ...extra,
  });
};
export class FakeHerdr extends Herdr {
  calls: string[][] = [];
  panes: any[] = [];
  workspaces: any[] = [];
  counter = 0;
  failPrompt = false;
  paneText = new Map<string, string>();
  reads: string[][] = [];
  // Pane pool double: tabs, socket API calls, and how agents in pool panes
  // (the ones made by tab.create and the pool workspace's first pane) behave.
  // Shapes follow Herdr 0.9.5 as the QA run recorded it: a pane at its shell
  // has no `agent` key and status "unknown", a new tab is labelled with its
  // number, `pane run` prints nothing, and no agent_session is reported
  // unless a test sets `sessions`.
  tabs: any[] = [];
  shells = new Set<string>(); // panes whose foreground process is modelled
  sessions = false; // agent start reports an agent_session (real Herdr: none)
  // Claude stops at its folder trust prompt: the start comes back not ready.
  trustPrompt = false;
  // A new tab's shell is not the foreground process until its pane has been
  // asked this many times (pane.process_info); an agent started before that
  // is refused with agent_pane_busy, as QA saw on Herdr 0.9.5.
  shellDelay = 0;
  booting = new Map<string, number>();
  // Codes the next standby starts ("hp-pool-…") fail with, one per start.
  startFails: string[] = [];
  // Herdr keeps the name of an agent that has just left for a moment: after
  // "/exit" the name stays taken for this many snapshots, and a start under
  // it is refused with agent_name_taken (QA, Herdr 0.9.5: 4 of 10 resets).
  nameHold = 0;
  heldNames = new Map<string, number>();
  apis: [string, any][] = [];
  exitWorks = true; // "/exit" returns the pane to its shell
  keepSession = false; // agent start reports the session of the agent before
  failApi = new Set<string>();
  // CLI and API calls in the order they were made: "agent start", "tab.create".
  trace: { name: string; pane?: string; args: any }[] = [];
  async text(args: string[]) {
    this.reads.push(args);
    const text = this.paneText.get(args[2]);
    if (text === undefined) throw new Error("pane not found");
    return text;
  }
  async api(method?: string, params: any = {}): Promise<any> {
    if (method) this.apis.push([method, params]);
    if (method && method !== "pane.process_info")
      this.trace.push({ name: method, pane: params.pane_id, args: params });
    if (method && this.failApi.has(method)) throw new Error(method + " lost");
    if (method === "tab.create") {
      const n = ++this.counter;
      const tab = {
        tab_id: `${params.workspace_id}:t${n}`,
        workspace_id: params.workspace_id,
        label: params.label ?? String(n),
      };
      const pane = {
        workspace_id: params.workspace_id,
        pane_id: `${params.workspace_id}:p${n}`,
        terminal_id: "term" + n,
        tab_id: tab.tab_id,
        cwd: params.cwd,
        agent_status: "unknown",
        interactive_ready: true,
      };
      this.tabs.push(tab);
      this.panes.push(pane);
      this.shells.add(pane.pane_id);
      if (this.shellDelay) this.booting.set(pane.pane_id, this.shellDelay);
      return { type: "tab_created", tab, root_pane: pane };
    }
    if (method === "tab.close") {
      this.tabs = this.tabs.filter((t) => t.tab_id !== params.tab_id);
      this.panes = this.panes.filter((p) => p.tab_id !== params.tab_id);
      return { type: "ok" };
    }
    if (method === "tab.rename") {
      const tab = this.tabs.find((t) => t.tab_id === params.tab_id);
      if (tab) tab.label = params.label;
      return { type: "ok" };
    }
    if (method === "pane.process_info") {
      const pane = this.panes.find((p) => p.pane_id === params.pane_id);
      // Only pool panes model their foreground process.
      if (pane && this.shells.has(pane.pane_id)) {
        const left = this.booting.get(pane.pane_id) ?? 0;
        if (left > 1) this.booting.set(pane.pane_id, left - 1);
        else this.booting.delete(pane.pane_id);
        const pid = pane.agent ? 2 : left ? 3 : 1;
        return {
          type: "pane_process_info",
          process_info: {
            pane_id: pane.pane_id,
            shell_pid: 1,
            foreground_process_group_id: pid,
            foreground_processes: [{ pid, name: pane.agent ?? "zsh" }],
          },
        };
      }
    }
    return { type: "workspace_metadata_updated" };
  }
  async doctor() {
    return {
      version: "test-double",
      protocol: 19,
      session: "homepage",
      socket: this.config.socketPath,
    };
  }
  async snapshot() {
    for (const [name, left] of this.heldNames)
      if (left > 1) this.heldNames.set(name, left - 1);
      else this.heldNames.delete(name);
    return {
      panes: this.panes,
      agents: this.panes,
      workspaces: this.workspaces,
      tabs: this.tabs,
    };
  }
  async cli(args: string[]): Promise<any> {
    this.calls.push(args);
    this.trace.push({
      name: args.slice(0, 2).join(" "),
      pane:
        args[0] === "agent" && args[1] === "start"
          ? args[args.indexOf("--pane") + 1]
          : args[2],
      args,
    });
    const n = ++this.counter;
    if (args[0] === "workspace" && args[1] === "create") {
      const workspace_id = "w" + n;
      const pane = {
        workspace_id,
        pane_id: workspace_id + ":p1",
        terminal_id: "term" + n,
        tab_id: workspace_id + ":t1",
        agent_status: "idle",
        interactive_ready: true,
      };
      const workspace = {
        workspace_id,
        label: args[args.indexOf("--label") + 1],
      };
      const tab = { tab_id: pane.tab_id, workspace_id, label: "1" };
      // The pool's own workspace starts as a plain shell, like a new tab.
      if (workspace.label === "homepage:pool") {
        pane.agent_status = "unknown";
        this.shells.add(pane.pane_id);
      }
      this.panes.push(pane);
      this.workspaces.push(workspace);
      this.tabs.push(tab);
      return { workspace, tab, root_pane: pane };
    }
    if (args[0] === "pane" && args[1] === "split") {
      const root = this.panes.find((x) => x.pane_id === args[2]);
      const pane = {
        ...root,
        pane_id: root.workspace_id + ":p" + n,
        terminal_id: "term" + n,
      };
      this.panes.push(pane);
      return { pane };
    }
    if (args[0] === "agent" && args[1] === "start") {
      const pane = this.panes.find(
        (x) => x.pane_id === args[args.indexOf("--pane") + 1],
      );
      if (pane && this.shells.has(pane.pane_id)) {
        const kind = args[args.indexOf("--kind") + 1];
        if (this.booting.has(pane.pane_id))
          throw new Fault("agent_pane_busy", "pane is busy");
        if (this.heldNames.has(args[2]))
          throw new Fault("agent_name_taken", "agent name is taken");
        if (args[2].startsWith("hp-pool-") && this.startFails.length)
          throw new Fault(this.startFails.shift()!, "standby start failed");
        if (this.trustPrompt && kind === "claude") {
          Object.assign(pane, {
            agent: kind,
            name: args[2],
            agent_status: "blocked",
            launch_pending: true,
          });
          this.paneText.set(
            pane.pane_id,
            " Accessing workspace:\n\n " +
              pane.cwd +
              "\n\n Quick safety check: Is this a project you created or one you trust?\n\n \u276f No, exit\n   Yes, I trust this folder\n\n enter to confirm \u00b7 esc to cancel",
          );
          throw new Fault("agent_not_ready", "agent did not become ready");
        }
        Object.assign(pane, {
          agent: kind,
          name: args[2],
          agent_status: "idle",
        });
        if (this.sessions)
          pane.agent_session =
            this.keepSession && pane.agent_session
              ? pane.agent_session
              : { source: "fake", agent: "x", kind: "id", value: "sess" + n };
      }
      return { agent: pane, argv: args.slice(args.indexOf("--") + 1) };
    }
    if (args[0] === "agent" && args[1] === "prompt") {
      if (this.failPrompt) throw new Error("provider accepted but reply lost");
      const pane = this.panes.find((x) => x.pane_id === args[2]);
      if (
        pane &&
        this.shells.has(pane.pane_id) &&
        args[3] === "/exit" &&
        this.exitWorks
      ) {
        if (this.nameHold && pane.name)
          this.heldNames.set(pane.name, this.nameHold);
        delete pane.agent;
        pane.agent_status = "unknown";
      }
      return { agent: pane };
    }
    if (args[0] === "pane" && args[1] === "run") {
      const pane = this.panes.find((x) => x.pane_id === args[2]);
      if (!pane) throw new Error("pane not found");
      const cd = /^cd '?([^']+?)'? && clear$/.exec(args[3]);
      if (cd) pane.cwd = cd[1];
      // Herdr prints nothing for a `pane run` that worked.
      return null;
    }
    if (args[0] === "notification" && args[1] === "show")
      return { type: "notification_shown" };
    if (args[0] === "workspace" && args[1] === "focus") {
      if (!this.workspaces.some((w) => w.workspace_id === args[2]))
        throw new Error("workspace not found");
      return { type: "workspace_focused" };
    }
    if (args[0] === "pane" && args[1] === "close") {
      this.panes = this.panes.filter((x) => x.pane_id !== args[2]);
      return { type: "pane_closed" };
    }
    throw new Error("Unhandled fake CLI " + args.slice(0, 2));
  }
}

// Persisted pre-0.7 runs retain the original PM-led three-pane contract.
export function legacyTeam(r: import("../src/contracts/types.js").Run) {
  const pm = r.agents[0];
  r.orchestration = {
    mode: "pm-led",
    team_requested: false,
    requested_by: null,
    requested_at: null,
  };
  r.agents = [
    pm,
    ...(["developer", "designer"] as const).map((role) => ({
      ...structuredClone(pm),
      agent_id: pm.agent_id + "-" + role,
      role,
      token: randomUUID(),
      status: "waiting" as const,
      waiting_reason: "orchestrator",
    })),
  ];
}
