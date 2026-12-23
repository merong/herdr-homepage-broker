import fs from "node:fs/promises";
import path from "node:path";
import net from "node:net";
import { randomUUID } from "node:crypto";
import {
  Store,
  canonical,
  hash,
  atomic,
  readInputs,
} from "../storage/store.js";
import {
  Command,
  Config,
  Checkpoint,
  Project,
  Run,
  Operation,
  Engine,
  Fault,
  engineOf,
  fail,
  terminal,
  now,
} from "../contracts/types.js";
import { command, required } from "../contracts/validate.js";
import {
  current,
  target,
  mutate,
  readyTasks,
  canAssign,
  quiescent,
  unknown,
  authenticate,
  validateReplacement,
  requiredAgents,
  taskAgent,
} from "../domain/engine.js";
import { Herdr, HerdrRejected, Lines, Observer } from "../herdr/transport.js";
import { rolePrompt, claudeArgs, assignment } from "../agents/prompts.js";
import { studioPlugin } from "../agents/studio.js";
import { projectExtensions } from "../agents/extensions.js";
import { agyArgs, agyPrompt, agyRun, agyTools } from "../agents/agy.js";
import { connectImages } from "../media/nanobanana.js";
import {
  PoolManager,
  TRUST,
  followRun,
  poolRoot,
  pooled,
} from "../pool/manager.js";
import { dropDead, migratePool } from "../pool/migrate.js";
import { poolView } from "../pool/view.js";
import { engineStatus, requireEngine } from "../agents/engines.js";
import { initializeVariant, projectDirectory } from "../projects/manage.js";
import { Mcp, field } from "../media/mcp.js";
import {
  recheckPreview,
  startPreview,
  stopPreview,
  verifyPreview,
} from "../preview/manager.js";
import { syncTsk } from "../herdr/tsk.js";
import { brokerSocket } from "../config.js";
import { Dashboard } from "../web/server.js";
import { executionReadiness } from "./execution.js";
import { prepareRuntime } from "../projects/runtime.js";
import { appendEvents } from "../storage/events.js";
import { DEFAULT_STALL_MINUTES, Stall, stallOf } from "../domain/stall.js";
// The agy model a run was accepted with; a Claude run has one fixed model.
const recorded = (r: Run) =>
  engineOf(r) === "agy" && r.agents[0]
    ? { model: r.agents[0].model, effort: r.agents[0].effort }
    : undefined;

export class Broker {
  store: Store;
  herdr: Herdr;
  mcp?: Mcp;
  server?: net.Server;
  observer?: Observer;
  timer?: NodeJS.Timeout;
  tail: Promise<any> = Promise.resolve();
  busy = false;
  closing = false;
  runtimeError: string | null = null;
  dashboard?: Dashboard;
  webError: string | null = null;
  clients = new Set<net.Socket>();
  // run_id → stall already announced; in memory because restarts pause runs.
  stalls = new Map<string, Stall>();
  pool = new PoolManager(this);
  constructor(
    public config: Config,
    herdr?: Herdr,
  ) {
    this.store = new Store(config);
    this.herdr = herdr ?? new Herdr(config);
    if (config.mcp) this.mcp = new Mcp(config.mcp);
  }
  serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(fn);
    this.tail = result.catch(() => {});
    return result;
  }
  async start(observe = true) {
    await this.store.acquire();
    try {
      await this.store.load();
      const s = structuredClone(this.store.state);
      for (const p of Object.values(s.projects)) {
        if (!terminal.has(current(p).status))
          await prepareRuntime(
            this.config,
            p.directory,
            current(p).orchestration?.mode ?? "legacy",
            engineOf(current(p)),
            recorded(current(p)),
          );
        for (const r of p.runs) {
          for (const a of r.agents) a.runtime.fresh = false;
          for (const op of r.operations)
            if (op.status === "dispatching") op.status = "unknown";
          if (["ready", "starting"].includes(r.preview.status))
            r.preview.status = "unknown";
          if (!terminal.has(r.status)) {
            r.resume_required = true;
            r.status = "paused";
            r.reason = "broker_restarted";
            p.revision++;
          }
        }
      }
      await this.store.commit(s);
      // Warm the engine check so the first command does not wait for it.
      if (observe) void engineStatus(this.config).catch(() => {});
      const socket = brokerSocket(this.config);
      try {
        await fs.lstat(socket);
        fail(
          "stale_socket",
          "Use broker recover before removing a stale socket",
        );
      } catch (e: any) {
        if (e.code !== "ENOENT") throw e;
      }
      this.server = net.createServer((client) => {
        this.clients.add(client);
        client.on("error", () => {});
        client.on("close", () => this.clients.delete(client));
        client.setTimeout(60000, () => client.destroy());
        let count = 0;
        const lines = new Lines((v) => {
          if (++count > 1) {
            client.destroy();
            return;
          }
          const input = command(v);
          const response =
            input.type === "status"
              ? Promise.resolve(
                  this.status(input.project_id, this.store.published),
                )
              : input.type === "pool-screen"
                ? this.pool.screen(input.payload.slot_id)
                : this.probe(input).then(() =>
                    this.serial(() => this.handle(input)),
                  );
          void response.then(
            (result) => client.end(JSON.stringify({ ok: true, result }) + "\n"),
            (e) =>
              client.end(
                JSON.stringify({
                  ok: false,
                  error: {
                    code: e.code ?? "internal_error",
                    message: e.message,
                  },
                }) + "\n",
              ),
          );
        });
        client.on("data", (b) => {
          try {
            lines.push(b);
          } catch (e: any) {
            client.end(
              JSON.stringify({
                ok: false,
                error: { code: e.code ?? "invalid_json", message: e.message },
              }) + "\n",
            );
          }
        });
      });
      await new Promise<void>((resolve, reject) => {
        this.server!.once("error", reject);
        this.server!.listen(socket, () => resolve());
      });
      await fs.chmod(socket, 0o600);
      if (this.config.web?.enabled) {
        this.dashboard = new Dashboard(
          async () =>
            structuredClone(this.status(undefined, this.store.published)),
          this.config,
          undefined,
          this.herdr,
        );
        try {
          await this.dashboard.start(this.config.web.port);
        } catch (e: any) {
          this.webError = e.code ?? "web_start_failed";
          await this.dashboard.close();
        }
      }
      if (observe) {
        this.observer = new Observer(
          this.herdr,
          (snapshot) => this.serial(() => this.observe(snapshot)),
          () => {
            void this.serial(async () => {
              for (const p of Object.values(this.store.state.projects))
                for (const a of current(p).agents) a.runtime.fresh = false;
              this.runtimeError = "session_unavailable";
            });
          },
        );
        this.observer.start();
      }
      this.timer = setInterval(() => {
        if (this.busy || this.closing) return;
        this.busy = true;
        void this.serial(() => this.tick())
          .catch((e) => {
            this.runtimeError = e.code ?? e.message;
          })
          .finally(() => {
            this.busy = false;
          });
      }, 500);
    } catch (e) {
      await this.store.release();
      throw e;
    }
  }
  async save(p?: Project) {
    if (p) p.revision++;
    await this.store.commit(this.store.state);
  }
  async handle(c: Command): Promise<any> {
    c = command(c);
    if (c.type === "status") return this.status(c.project_id);
    if (c.type === "execution-status")
      return this.executionStatus(required(c, "project_id"));
    if (this.store.failed)
      fail(
        "storage_unknown",
        "Writer stopped after a storage failure; restart and reconcile",
      );
    const digest = hash(canonical(c));
    const old = this.store.state.commands[c.command_id];
    if (old) {
      if (old.hash !== digest)
        fail("command_conflict", "command_id reused with different content");
      if (old.result?.receipt === "pending")
        fail(
          "command_indeterminate",
          "Prior dispatch outcome requires reconciliation; it will not be resent",
        );
      return { ...old.result, projection_pending: this.store.pending };
    }
    let result: any;
    if (c.type === "pool-ensure") {
      // Not recorded: it only brings the pool to its configured shape, and
      // asking again must do the work again. Short enough for one IPC call;
      // the tick finishes whatever is left.
      const more = await this.pool.ensure(40000);
      return { more, pool: this.status().pool };
    }
    if (c.type === "migrate-pool") {
      result = await this.migrate(c, digest);
      return {
        ...result,
        projection_pending: this.store.pending,
        revision: this.store.state.revision,
      };
    }
    if (c.type === "variant") {
      result = await this.variant(c, digest);
      return {
        ...result,
        projection_pending: this.store.pending,
        revision: this.store.state.revision,
      };
    }
    if (c.type === "execute") {
      const { p, r } = target(this.store.state, c);
      await this.unseat(p, r);
      if (r.herdr.workspace_id) await this.observe(await this.herdr.snapshot());
      const readiness = await this.executionStatus(required(c, "project_id"));
      if (readiness.action !== c.payload.action)
        fail(
          "execution_state_changed",
          "프로젝트 상태가 변경됐습니다. 실행 준비를 다시 확인하세요.",
        );
      if (!readiness.ready)
        fail(
          "execution_not_ready",
          [
            ...readiness.blockers.map((v) => v.detail),
            ...readiness.checks
              .filter((v) => !v.ok)
              .map((v) => `${v.label}: ${v.detail}`),
          ].join("\n"),
        );
      // An agy run never uses the broker's Higgsfield connection.
      if (engineOf(r) !== "agy") await this.mcp?.connect();
      await prepareRuntime(
        this.config,
        this.store.state.projects[c.project_id!].directory,
        r.orchestration?.mode ?? "legacy",
        engineOf(r),
        recorded(r),
      );
      const next = structuredClone(this.store.state);
      if (c.payload.action === "resume")
        await mutate(next, { ...c, type: "resume", payload: {} }, this.config);
      const project = next.projects[c.project_id!];
      current(project).execution_requested = true;
      project.revision++;
      result = {
        project_id: c.project_id,
        run_id: c.run_id,
        status: "queued",
        action: c.payload.action,
        execution_requested: true,
      };
      next.commands[c.command_id] = { hash: digest, result };
      await this.store.commit(next);
      return {
        ...result,
        projection_pending: this.store.pending,
        revision: this.store.state.revision,
      };
    }
    if (["resume", "feedback", "apply-inputs"].includes(c.type)) {
      const { r } = target(this.store.state, c);
      if (r.herdr.workspace_id) await this.observe(await this.herdr.snapshot());
    }
    if (["feedback", "apply-inputs"].includes(c.type)) {
      const { p, r } = target(this.store.state, c);
      validateReplacement(r, c);
      await readInputs(c.payload.inputs);
      // Terminate the settled old role panes before a replacement starts its PM.
      for (const a of r.agents) {
        if (!a.herdr.pane_id || a.runtime.status === "stopped") continue;
        // A pool pane is never closed: the slot follows the project's next
        // run (followRun) and is reset when that run starts.
        if (a.herdr.slot_id) continue;
        await this.operation(
          p,
          r,
          "pane.close-for-replacement",
          { pane_id: a.herdr.pane_id },
          () => this.herdr.cli(["pane", "close", a.herdr.pane_id]),
          () => {
            a.status = "stopped";
            a.task_id = null;
            a.runtime = { status: "stopped", fresh: true };
          },
        );
      }
    }
    if (
      [
        "preview-start",
        "preview-stop",
        "media-request",
        "media-status",
        "reconcile",
      ].includes(c.type)
    ) {
      const { p, r } = target(this.store.state, c);
      // Reserve the command before any external effect. A lost receipt never triggers an implicit resend.
      this.store.state.commands[c.command_id] = {
        hash: digest,
        result: { receipt: "pending" },
      };
      await this.save();
      if (c.payload.agent_id) {
        const a = authenticate(r, c.payload);
        if (
          ["preview-start", "preview-stop"].includes(c.type) &&
          a.role !== "pm"
        )
          fail("report_owner", "Only PM manages preview");
        if (
          c.type === "media-request" &&
          a.role !==
            (r.orchestration?.mode === "claude-native" ? "pm" : "designer")
        )
          fail("report_owner", "Only the run media owner requests media");
      }
      if (c.type === "preview-stop") {
        await stopPreview(r.preview);
        await this.save(p);
        result = r.preview;
      } else if (c.type === "preview-start") {
        if (
          !["running", "review_pending"].includes(r.status) ||
          r.resume_required
        )
          fail("run_closed", "Preview needs active or review run");
        if (["ready", "starting", "unknown"].includes(r.preview.status))
          fail("preview_exists", "Stop or reconcile existing preview");
        await this.previewCapacity(r);
        result = await this.operation(
          p,
          r,
          "preview.start",
          { argv: c.payload.argv },
          async () => startPreview(p, r, c.payload.argv, () => this.save(p)),
          () => {},
        );
      } else if (c.type === "media-request") {
        if (!["running", "retrying"].includes(r.status) || r.resume_required)
          fail("run_closed", "Media needs active run");
        if (!this.mcp || !this.config.mcp)
          fail("mcp_unconfigured", "Configure broker MCP connection and tools");
        await this.mcp.connect();
        const item: any = { operation_id: "", status: "pending" };
        result = await this.operation(
          p,
          r,
          "media.generate",
          { arguments: c.payload.arguments },
          () => this.mcp!.generate(c.payload.arguments),
          (data, op) => {
            const job = field(data, this.config.mcp!.jobIdPath);
            if (typeof job !== "string" || !job)
              fail("mcp_response_schema", "Missing provider job ID");
            Object.assign(item, {
              operation_id: op.operation_id,
              job_id: job,
              status: "pending",
              agent_id: c.payload.agent_id ?? null,
              task_id:
                r.agents.find((a) => a.agent_id === c.payload.agent_id)
                  ?.task_id ?? null,
            });
            r.media.push(item);
          },
        );
      } else if (c.type === "media-status") {
        await this.pollMedia(p, r);
        result = r.media;
      } else {
        await this.observe(await this.herdr.snapshot());
        if (r.preview.status === "unknown" && (await verifyPreview(r.preview)))
          r.preview.status = "ready";
        if (c.payload.operation_id) {
          const op = r.operations.find(
            (o) => o.operation_id === c.payload.operation_id,
          );
          if (!op || op.status !== "unknown")
            fail("invalid_operation", "Unknown operation not found");
          if (c.payload.confirm_not_executed !== true)
            fail(
              "reconcile_required",
              "Inspect provider/Herdr first; explicitly confirm not executed",
            );
          op.status = "settled";
          op.error = "User confirmed external operation was not executed";
        }
        await this.save(p);
        result = {
          status: r.status,
          unknown_operations: r.operations.filter(
            (o) => o.status === "unknown",
          ),
        };
      }
      const next = structuredClone(this.store.state);
      next.commands[c.command_id] = { hash: digest, result };
      await this.store.commit(next);
    } else {
      // Refused before anything is written for a project this server cannot run.
      if (c.type === "submit" && c.payload.engine)
        await requireEngine(this.config, c.payload.engine);
      // Validate and mutate a clone so a refused command cannot leak partial state changes.
      const next = structuredClone(this.store.state);
      result = await mutate(next, c, this.config);
      if (["feedback", "apply-inputs"].includes(c.type))
        followRun(next, this.config, next.projects[c.project_id!]);
      if (["submit", "feedback", "apply-inputs"].includes(c.type))
        await prepareRuntime(
          this.config,
          next.projects[c.project_id!].directory,
          current(next.projects[c.project_id!]).orchestration?.mode ?? "legacy",
          engineOf(current(next.projects[c.project_id!])),
          recorded(current(next.projects[c.project_id!])),
        );
      next.commands[c.command_id] = { hash: digest, result };
      await this.store.commit(next);
    }
    return {
      ...result,
      projection_pending: this.store.pending,
      revision: this.store.state.revision,
    };
  }
  // A run of a pooled engine that still names a workspace of its own from
  // before the pool, whose agents never started and whose pane is gone or is
  // another terminal's by now, can only stop again on resume (보내기 전 확인
  // refuses that pane, rightly). Nothing is sent to the pane: the dead
  // references are dropped, exactly as `migrate pool` would, and the resume
  // is seated in a pool slot. A started agent, a run with an operation of
  // unknown outcome, a legacy run and an engine without a pool are left as
  // they are.
  private async unseat(p: Project, r: Run) {
    if (
      !pooled(this.config, r) ||
      this.pool.uses(r) ||
      terminal.has(r.status) ||
      unknown(r) ||
      r.agents.some((a) => a.herdr.started)
    )
      return;
    if (!dropDead(r, await this.herdr.snapshot()).changed) return;
    await this.save(p);
  }
  // `migrate pool`: see src/pool/migrate.ts. A dry run commits nothing and is
  // not recorded, so the same request can be sent again for real.
  // 방식 확인은 큐 밖에서. The engine check a command will make (a login
  // shell, `agy models`, two herdr calls) is done here, before the command
  // enters the single writer, so the tick and PM reports never wait for it.
  // Inside the queue the same check then reads the cache.
  private async probe(c: Command) {
    try {
      if (
        c.type === "variant" ||
        (c.type === "submit" && c.payload?.engine === "agy")
      )
        await engineStatus(this.config);
      else if (c.type === "execute" || c.type === "resume") {
        const p = this.store.state.projects[c.project_id ?? ""];
        const r = p && current(p);
        if (r && engineOf(r) === "agy")
          await engineStatus(this.config, false, agyRun(this.config, r).model);
      }
    } catch {
      /* The command reports its own failure. */
    }
  }
  async migrate(c: Command, digest: string) {
    // Exactly one target: every project, or the ones named.
    const named =
      Array.isArray(c.payload.projects) && c.payload.projects.length;
    if ((c.payload.all === true) === !!named)
      fail(
        "invalid_command",
        "재설정할 대상을 --all 또는 --project 중 하나로 지정하세요.",
      );
    let snapshot: any;
    try {
      snapshot = await this.herdr.snapshot();
    } catch {
      fail(
        "session_unavailable",
        "homepage 세션에 연결할 수 없어 예전 pane 이 남아 있는지 확인하지 못했습니다.",
      );
    }
    const next = structuredClone(this.store.state);
    const projects = migratePool(next, this.config, snapshot, {
      all: c.payload.all === true,
      projects: c.payload.projects,
    });
    const result = {
      dry_run: c.payload.dry_run === true,
      migrated: projects.filter((x) => x.action === "migrated").length,
      skipped: projects.filter((x) => x.action === "skipped").length,
      projects,
    };
    if (result.dry_run) return result;
    next.commands[c.command_id] = { hash: digest, result };
    await this.store.commit(next);
    return result;
  }
  // 새 실행(variant): another project from the same PRD/design, queued only.
  // The source project is read (its current run's input snapshots) and never
  // written; the new project's ID is `<request_id>--<engine>-<seq>` under
  // projectsRoot, where the original counts as claude 1.
  async variant(c: Command, digest: string) {
    const state = this.store.state;
    const source = state.projects[required(c, "project_id")];
    if (!source) fail("unknown_project", "프로젝트를 찾을 수 없습니다.");
    const engine: Engine = c.payload.engine;
    await requireEngine(this.config, engine);
    const from = current(source);
    let documents: Record<string, Buffer>;
    try {
      documents = await readInputs(from.inputs);
    } catch {
      fail(
        "inputs_missing",
        "원본 실행의 입력 문서 사본이 없거나 내용이 바뀌어 새 실행을 만들 수 없습니다.",
      );
    }
    const request_id = source.variant?.request_id ?? source.project_id;
    const taken = Object.values(state.projects)
      .filter(
        (p) =>
          (p.variant?.request_id ?? p.project_id) === request_id &&
          engineOf(current(p)) === engine,
      )
      .map((p) => p.variant?.seq ?? 1);
    let made: Awaited<ReturnType<typeof initializeVariant>> | undefined;
    let project_id = "";
    let seq = Math.max(0, ...taken);
    // A number whose ID or folder already belongs to something else is
    // skipped; a folder this same command made earlier is taken up again.
    for (let tries = 0; !made && tries < 50; tries++) {
      project_id = `${request_id}--${engine}-${++seq}`;
      if (state.projects[project_id]) continue;
      let directory = "";
      try {
        directory = projectDirectory(this.config, project_id);
      } catch {
        fail(
          "variant_id_too_long",
          "요청 ID 가 길어 새 실행의 ID 를 만들 수 없습니다(64자 제한). 더 짧은 요청 ID 로 새로 접수하세요.",
        );
      }
      try {
        made = await initializeVariant(this.config, {
          project_id,
          owner: c.command_id,
          documents,
        });
      } catch (e: any) {
        // A folder that is someone else's or holds other documents is never
        // written to; the next number is tried. So is a name that is a
        // symbolic link (also a dangling one). Any other unsafe path, such
        // as a projects root behind a link, fails on every number and stops.
        const link = await fs.lstat(directory).then(
          (s) => s.isSymbolicLink(),
          () => false,
        );
        if (!["directory_exists", "init_conflict"].includes(e.code) && !link)
          throw e;
      }
    }
    if (!made)
      fail(
        "variant_folder_unavailable",
        "새 실행의 폴더를 만들 수 없습니다. 프로젝트 폴더 위치에 같은 이름의 폴더가 너무 많이 남아 있습니다.",
      );
    const next = structuredClone(state);
    const submitted = await mutate(
      next,
      {
        schema_version: 1,
        command_id: c.command_id,
        type: "submit",
        project_id,
        payload: {
          directory: made.directory,
          inputs: made.inputs,
          ...(engine === "agy" ? { engine } : {}),
        },
      },
      this.config,
    );
    next.projects[project_id].variant = {
      request_id,
      seq,
      source: { project_id: source.project_id, run_id: from.run_id },
    };
    await prepareRuntime(this.config, made.directory, "claude-native", engine);
    const result = {
      project_id,
      run_id: submitted.run_id,
      status: submitted.status,
      request_id,
      engine,
      seq,
    };
    next.commands[c.command_id] = { hash: digest, result };
    await this.store.commit(next);
    return result;
  }
  async executionStatus(project: string) {
    const p = this.store.state.projects[project];
    if (!p) fail("unknown_project", "Project not found");
    return executionReadiness(this.config, p, current(p), this.herdr, {
      storage_fault: this.store.failed,
      projection_pending: this.store.pending,
      slots: Object.values(this.store.state.projects).filter(
        (p) => current(p).slot,
      ).length,
    });
  }
  status(project?: string, state: Checkpoint = this.store.state) {
    const ps = project
      ? [state.projects[project]].filter(Boolean)
      : Object.values(state.projects);
    if (project && !ps.length) fail("unknown_project", "Project not found");
    return {
      schema_version: 1,
      session: "homepage",
      revision: state.revision,
      projection_pending: this.store.pending,
      runtime_error: this.runtimeError,
      storage_fault: this.store.failed,
      execution_enabled: this.config.allowExecution,
      web: {
        enabled: this.config.web?.enabled ?? false,
        url: this.dashboard?.url ?? null,
        error: this.webError,
      },
      pool: poolView(state, this.config, {
        engines: this.pool.engines,
        live: this.pool.live,
        stallMinutes: this.stallMinutes,
        error: this.pool.error,
        stale: this.pool.stale,
        root: poolRoot(this.config),
      }),
      projects: ps.map((p) => {
        const r = current(p);
        return {
          project_id: p.project_id,
          slot_id:
            state.pool?.slots.find((s) => s.run_id === r.run_id)?.slot_id ??
            null,
          directory: p.directory,
          revision: p.revision,
          run_id: r.run_id,
          created_at: r.created_at,
          status: r.status,
          slot: r.slot,
          resume_required: r.resume_required,
          execution_requested: !!r.execution_requested,
          orchestration: r.orchestration ?? null,
          engine: engineOf(r),
          variant: p.variant ?? null,
          reason: r.reason,
          input_required: r.questions.some((q) => q.status !== "answered"),
          input_requests: r.questions,
          herdr: r.herdr,
          preview: r.preview,
          tasks: r.tasks,
          // Count only explicitly assigned, outstanding media work. No job
          // identifiers, request arguments or provider results go to the UI.
          active_media_tasks: r.media
            .filter(
              (j) =>
                j.task_id &&
                !j.poll_error &&
                ["pending", "running"].includes(j.status),
            )
            .map((j) => j.task_id as string),
          agents: r.agents.map(({ token, ...a }) => a),
          operations: r.operations.map(({ request, ...o }) => o),
          stall: stallOf(r, this.stallMinutes),
        };
      }),
    };
  }
  get stallMinutes() {
    return this.config.stallAfterMinutes ?? DEFAULT_STALL_MINUTES;
  }
  // Best effort like report_metadata: a stall warning never changes business
  // state, and each distinct stall is announced to Herdr exactly once.
  async checkStall(p: Project, r: Run) {
    const stall = stallOf(r, this.stallMinutes);
    const known = this.stalls.get(r.run_id);
    const same = (a: Stall, b: Stall) =>
      a.agent_id === b.agent_id && a.since === b.since;
    if (stall && !(known && same(known, stall))) {
      this.stalls.set(r.run_id, stall);
      await appendEvents(p.directory, [
        { at: now(), run_id: r.run_id, kind: "stall", ...stall },
      ]).catch(() => {});
      // `/` is the landing page; the project's detail lives in the dashboard.
      const page = this.dashboard?.url
        ? ` ${this.dashboard.url}/dashboard#/p/${encodeURIComponent(p.project_id)}`
        : "";
      await this.herdr
        .cli([
          "notification",
          "show",
          `홈페이지 ${p.project_id} 진행 멈춤`,
          "--body",
          `${stall.task_id} 태스크가 ${stall.minutes}분째 진행되지 않습니다. 대시보드에서 터미널을 확인하세요.${page}`,
          "--sound",
          "request",
        ])
        .catch(() => {});
    } else if (!stall && known) {
      this.stalls.delete(r.run_id);
      await appendEvents(p.directory, [
        {
          at: now(),
          run_id: r.run_id,
          kind: "stall_cleared",
          agent_id: known.agent_id,
          task_id: known.task_id,
          status: r.status,
        },
      ]).catch(() => {});
    }
  }
  async operation(
    p: Project,
    r: Run,
    kind: string,
    request: any,
    send: () => Promise<any>,
    apply: (value: any, op: Operation) => void,
  ) {
    const op: Operation = {
      operation_id: randomUUID(),
      kind,
      status: "prepared",
      request,
      created_at: now(),
    };
    r.operations.push(op);
    await this.save(p);
    op.status = "dispatching";
    await this.save(p);
    try {
      const result = await send();
      apply(result, op);
      op.result = result;
      op.status = "settled";
      await this.save(p);
      return result;
    } catch (e: any) {
      op.status = e instanceof HerdrRejected ? "settled" : "unknown";
      op.error = e.code ?? "dispatch_unknown";
      if (!terminal.has(r.status)) r.status = "paused";
      r.resume_required = true;
      r.reason = e instanceof HerdrRejected ? e.code : "operation_unknown";
      await this.save(p);
      throw e;
    }
  }
  async observe(snapshot: any) {
    this.runtimeError = null;
    let changed = false;
    for (const p of Object.values(this.store.state.projects)) {
      const r = current(p);
      for (const a of r.agents) {
        if (!a.herdr.pane_id) continue;
        const live =
          snapshot.agents?.find((x: any) => x.pane_id === a.herdr.pane_id) ??
          snapshot.panes.find((x: any) => x.pane_id === a.herdr.pane_id);
        if (!live) {
          a.runtime = { status: "stopped", fresh: true, observed_at: now() };
          if (
            a.herdr.started &&
            !terminal.has(r.status) &&
            r.status !== "cancelling"
          ) {
            r.status = "paused";
            r.resume_required = true;
            r.reason = "resource_missing";
          }
          changed = true;
          continue;
        }
        if (
          live.terminal_id !== a.herdr.terminal_id ||
          live.workspace_id !== r.herdr.workspace_id
        ) {
          // Another terminal under this pane ID means ours is gone: Herdr
          // numbers panes from 1 again in a recreated session. That agent is
          // stopped, like a pane that vanished, so a finished project can
          // take feedback. Our own terminal in another workspace stays
          // unverified. A run still in flight is paused either way.
          a.runtime =
            live.terminal_id !== a.herdr.terminal_id
              ? { status: "stopped", fresh: true, observed_at: now() }
              : { status: "unknown", fresh: false, observed_at: now() };
          // A cancellation goes on to its end; it is not turned into a
          // paused run that asks to be resumed.
          if (!terminal.has(r.status) && r.status !== "cancelling") {
            r.resume_required = true;
            r.status = "paused";
            r.reason = "resource_owner_mismatch";
          }
          changed = true;
          continue;
        }
        const prior = a.runtime;
        a.runtime = {
          status: live.agent_status,
          fresh: true,
          observed_at: now(),
          interactive_ready: live.interactive_ready ?? false,
        };
        if (!a.herdr.started && live.agent_status === "unknown") {
          try {
            if (await this.herdr.shellReady(a.herdr.pane_id))
              a.runtime.status = "idle";
          } catch {
            /* Keep unknown until the foreground process is verified. */
          }
        }
        // Stall detection measures how long Herdr has reported one status.
        a.runtime.changed_at =
          prior?.status === a.runtime.status && prior.changed_at
            ? prior.changed_at
            : a.runtime.observed_at;
        changed = true;
        if (
          live.agent_status === "blocked" &&
          !terminal.has(r.status) &&
          !r.questions.some(
            (q) =>
              q.agent_id === a.agent_id &&
              q.kind === "terminal_action" &&
              q.status !== "answered",
          )
        ) {
          r.questions.push({
            request_id: randomUUID(),
            run_id: r.run_id,
            agent_id: a.agent_id,
            task_id: a.task_id ?? "plan",
            kind: "terminal_action",
            question:
              "해당 pane의 권한·인증 요청을 직접 처리한 뒤 완료를 알려주세요. 비밀값을 응답에 넣지 마세요.",
            response_schema: { type: "string" },
            status: "open",
          });
        }
      }
      if (changed) p.revision++;
    }
    if (changed) await this.save();
  }
  async setup(p: Project, r: Run) {
    if (!this.config.allowExecution) return;
    // An agy run starts the agy CLI: no --plugin-dir, no project .claude and
    // no Higgsfield connection. It is refused here when agy cannot run.
    const agy = engineOf(r) === "agy";
    if (agy)
      await requireEngine(this.config, "agy", agyRun(this.config, r).model);
    // Checked before any Herdr dispatch; native PMs never launch without it.
    // An agy PM gets no plugin, but reads the same skill files by path.
    const files =
      r.orchestration?.mode === "claude-native"
        ? await studioPlugin()
        : undefined;
    const plugin = agy ? undefined : files;
    // The project .claude the native PM will read is prepared before Herdr too.
    if (plugin) await projectExtensions(p.directory);
    // So is the project's agy MCP entry: the paid image API when a key is
    // registered, else none (agy's own image tool).
    const images = agy ? await connectImages(this.config, p) : null;
    await this.herdr.doctor();
    await prepareRuntime(
      this.config,
      p.directory,
      current(p).orchestration?.mode ?? "legacy",
      engineOf(r),
      recorded(r),
    );
    // Explicit stdio remains supported; otherwise Claude reuses its installed MCP.
    if (!agy) await this.mcp?.connect();
    // A pooled run works in a slot's pane. It is seated (and that pane
    // reset) unless its own agent is already running there.
    let slot = this.pool.uses(r) ? this.pool.slotOf(r.run_id) : undefined;
    if (this.pool.uses(r)) {
      const snapshot = await this.herdr.snapshot();
      const pm = r.agents[0];
      if (
        !slot ||
        !pm.herdr.started ||
        pm.herdr.slot_id !== slot.slot_id ||
        pm.herdr.pane_id !== slot.pane_id ||
        !this.pool.pane(slot, snapshot)
      )
        slot = await this.pool.seat(p, r, snapshot);
    } else if (!r.herdr.workspace_id) {
      const label = `homepage:${p.project_id}:${r.run_id}`;
      await this.operation(
        p,
        r,
        "workspace.create",
        { label, cwd: p.directory },
        () =>
          this.herdr.cli([
            "workspace",
            "create",
            "--cwd",
            p.directory,
            "--label",
            label,
            "--no-focus",
          ]),
        (v) => {
          if (!v.workspace?.workspace_id || !v.root_pane?.terminal_id)
            fail("invalid_response", "Missing workspace/root pane IDs");
          r.herdr.workspace_id = v.workspace.workspace_id;
          r.agents[0].herdr = { ...v.root_pane, session_name: "homepage" };
        },
      );
    }
    // 보내기 전 확인. A pane ID kept in the checkpoint can name another
    // terminal by now (Herdr numbers panes from 1 again in a recreated
    // session, and pool panes pass from run to run). Nothing is split from
    // or started in a pane unless a fresh snapshot shows that ID under our
    // terminal in our workspace; otherwise the run stops with no Herdr call.
    const owned = async () => {
      const snapshot = await this.herdr.snapshot();
      for (const a of r.agents) {
        if (!a.herdr.pane_id) continue;
        const live = snapshot.panes.find(
          (x: any) => x.pane_id === a.herdr.pane_id,
        );
        if (!live)
          fail("resource_missing", "이 실행의 pane 이 Herdr 에 없습니다.");
        if (
          live.terminal_id !== a.herdr.terminal_id ||
          live.workspace_id !== r.herdr.workspace_id
        )
          fail(
            "resource_owner_mismatch",
            "이 실행의 pane ID 를 지금은 다른 터미널이 쓰고 있습니다.",
          );
      }
    };
    if (requiredAgents(r).some((a) => !a.herdr.pane_id)) await owned();
    for (const a of requiredAgents(r)) {
      if (!a.herdr.pane_id) {
        await this.operation(
          p,
          r,
          "pane.split",
          { role: a.role },
          () =>
            this.herdr.cli([
              "pane",
              "split",
              r.agents[0].herdr.pane_id,
              "--direction",
              "down",
              "--cwd",
              p.directory,
              "--no-focus",
            ]),
          (v) => {
            if (
              !v.pane?.terminal_id ||
              v.pane.workspace_id !== r.herdr.workspace_id
            )
              fail("invalid_response", "Missing or wrong pane");
            a.herdr = { ...v.pane, session_name: "homepage" };
          },
        );
      }
    }
    if (requiredAgents(r).some((a) => !a.herdr.started)) await owned();
    // Resolved once, so the guide and the allow rule name the same python3.
    const python = agy ? await agyTools.python() : null;
    for (const a of requiredAgents(r)) {
      if (a.herdr.started) continue;
      const prompt = agy
        ? await agyPrompt(this.config, p, r, python, images)
        : await rolePrompt(this.config, p, r, a);
      const systemFile = path.join(
        p.directory,
        ".herdr/runs",
        r.run_id,
        r.orchestration?.mode === "claude-native"
          ? "pm-instructions.md"
          : `${a.role}-system.md`,
      );
      await atomic(systemFile, prompt);
      const name = `hp-${hash(a.agent_id).slice(0, 12)}-${a.role}`;
      const launch = () =>
        this.operation(
          p,
          r,
          "agent.start",
          {
            agent_id: a.agent_id,
            herdr_name: name,
            pane_id: a.herdr.pane_id,
            model: a.model,
            effort: a.effort,
            requested_by:
              a.role !== "pm" && r.orchestration?.mode === "pm-led"
                ? r.orchestration.requested_by
                : null,
          },
          () =>
            this.herdr.cli([
              "agent",
              "start",
              name,
              "--kind",
              agy ? "agy" : "claude",
              "--pane",
              a.herdr.pane_id,
              "--timeout",
              "30000",
              "--",
              ...(agy
                ? agyArgs(this.config, p, r, python, images)
                : claudeArgs(
                    plugin ? undefined : systemFile,
                    !this.config.mcp,
                    plugin?.path,
                  )),
            ]),
          (v) => {
            if (
              !v.agent?.terminal_id ||
              v.agent.terminal_id !== a.herdr.terminal_id
            )
              fail("invalid_response", "Agent terminal mismatch");
            a.herdr = {
              ...a.herdr,
              ...v.agent,
              started: true,
              launch_argv: v.argv,
            };
            a.runtime = {
              status: v.agent.agent_status,
              fresh: true,
              observed_at: now(),
            };
            a.status = "ready";
            a.waiting_reason = null;
          },
        );
      // Claude can stop at its "trust this folder?" prompt for the project
      // folder. That is a person's to answer: the run stops with a reason
      // that says so, and nothing is sent again (the journal entry stays an
      // operation of unknown outcome, as for any start that did not confirm).
      const trusted = async (e: any): Promise<never> => {
        if (
          e?.code === "agent_not_ready" &&
          a.herdr.pane_id &&
          (await this.pool.trustAsked(a.herdr.pane_id))
        )
          fail(
            TRUST,
            "프로젝트 폴더의 신뢰 확인이 필요합니다. 이 서버 계정으로 그 폴더에서 claude 를 한 번 실행해 신뢰를 수락하세요.",
          );
        throw e;
      };
      let started = await launch().catch(trusted);
      // Nothing from the run before may reach this one. If Herdr reports the
      // agent session of the slot's last generation, that agent never left:
      // it gets no prompt, the tab is replaced and the agent started again.
      if (slot && !this.pool.confirm(slot, started)) {
        await this.pool.harden(p, r, slot);
        started = await launch().catch(trusted);
        if (!this.pool.confirm(slot, started)) {
          a.herdr.started = false;
          await this.save(p);
          fail(
            "pool_session_reused",
            "초기화한 뒤에도 이전 에이전트 세션이 남아 있습니다.",
          );
        }
      }
    }
    r.status = "running";
    r.reason = undefined;
    await this.save(p);
  }
  async previewCapacity(run: Run) {
    // A restart turns every ready preview into unknown, which counts as used
    // but is never evictable. Re-check those first so neither a dead preview
    // nor a live one left over from before the restart holds a slot for good.
    for (const p of Object.values(this.store.state.projects)) {
      const r = current(p);
      if (r.preview.status !== "unknown") continue;
      const status = await recheckPreview(r.preview);
      if (status === "unknown") continue;
      r.preview.status = status;
      await this.save(p);
    }
    const busy = Object.values(this.store.state.projects)
      .map((p) => ({ p, r: current(p) }))
      .filter((x) =>
        ["ready", "starting", "unknown"].includes(x.r.preview.status),
      );
    if (busy.length < this.config.maxPreviews) return;
    const candidate = busy
      .filter(
        (x) =>
          x.r !== run &&
          x.r.status === "review_pending" &&
          x.r.preview.status === "ready",
      )
      .sort((a, b) =>
        (a.r.preview.started_at ?? "").localeCompare(
          b.r.preview.started_at ?? "",
        ),
      )[0];
    if (!candidate) fail("preview_capacity", "No evictable review preview");
    await stopPreview(candidate.r.preview);
    await this.save(candidate.p);
  }
  async pollMedia(p: Project, r: Run) {
    if (!this.mcp || !this.config.mcp) return;
    for (const job of r.media) {
      if (
        ["succeeded", "failed", "unknown"].includes(job.status) ||
        Date.now() - (job.last_checked ?? 0) < 5000
      )
        continue;
      job.last_checked = Date.now();
      try {
        const data = await this.mcp.status(job.job_id);
        const status = field(data, this.config.mcp.statusPath);
        if (!["pending", "running", "succeeded", "failed"].includes(status))
          fail("mcp_response_schema", "Unsupported media status");
        if (status === "succeeded") {
          const asset = field(data, this.config.mcp.assetPath);
          if (typeof asset !== "string" || !asset)
            fail("mcp_response_schema", "Missing asset");
          job.asset = asset;
        }
        job.status = status;
        delete job.poll_error;
        job.updated_at = now();
      } catch (e: any) {
        job.poll_error = e.code ?? "mcp_unavailable";
      }
    }
    await this.save(p);
  }
  async tick() {
    if (this.closing || this.store.failed) return;
    if (this.store.pending) await this.store.projectAll();
    // Pool upkeep first: lost slots are noticed before anything is seated.
    // A failure there (the pool workspace cannot be made, Herdr refuses a
    // call) is kept for the pool view and must not stop the rest of the
    // tick: runs that do not use the pool are served all the same.
    try {
      await this.pool.maintain();
    } catch (e: any) {
      if (this.store.failed) return;
      this.pool.fault(e);
    }
    const entries = Object.values(this.store.state.projects).map((p) => ({
      p,
      r: current(p),
    }));
    // No external dispatch can bypass the durable two-slot reservation.
    for (const { p, r } of entries) {
      if (
        r.preview.status === "ready" &&
        Date.now() - ((r.preview as any).checked_at ?? 0) > 5000
      ) {
        (r.preview as any).checked_at = Date.now();
        if (!(await verifyPreview(r.preview))) {
          r.preview.status = "unknown";
          r.preview.error = "Preview no longer verified";
          await this.save(p);
        }
      }
      if (r.status === "cancelling") {
        if (r.media.some((m) => ["pending", "running"].includes(m.status)))
          await this.pollMedia(p, r);
        if (unknown(r)) continue;
        try {
          if (r.herdr.workspace_id)
            await this.observe(await this.herdr.snapshot());
          // A pool pane is not closed. The slot goes back to standby, and the
          // pool resets it only once a snapshot proves the pane is still ours.
          const held = this.pool.slotOf(r.run_id);
          if (held) {
            this.pool.release(held);
            for (const a of r.agents) a.status = "stopped";
          }
          for (const a of r.agents) {
            if (!a.herdr.pane_id || a.runtime.status === "stopped") continue;
            if (!a.runtime.fresh)
              fail("resource_owner_mismatch", "Cannot close unverified pane");
            await this.operation(
              p,
              r,
              "pane.close",
              { pane_id: a.herdr.pane_id },
              () => this.herdr.cli(["pane", "close", a.herdr.pane_id]),
              () => {
                a.runtime = { status: "stopped", fresh: true };
                a.status = "stopped";
              },
            );
          }
          await stopPreview(r.preview);
          r.status = "cancelled";
          r.slot = false;
          // A finished run asks for nothing.
          r.resume_required = false;
          r.tasks
            .filter((t) => t.status !== "completed")
            .forEach((t) => (t.status = "cancelled"));
          await this.save(p);
        } catch (e: any) {
          r.reason = e.code ?? "cancel_pending";
        }
        continue;
      }
      // The pool workspace is shared by every seated run; it carries no
      // per-project status.
      if (
        r.herdr.workspace_id &&
        r.herdr.workspace_id !== this.store.state.pool?.workspace_id &&
        r.reason !== "resource_owner_mismatch"
      ) {
        const display = JSON.stringify({
          status: r.status,
          input: r.questions.some((q) => q.status !== "answered"),
        });
        if ((r as any).metadata_signature !== display) {
          try {
            await this.herdr.api("workspace.report_metadata", {
              workspace_id: r.herdr.workspace_id,
              source: "homepage-broker",
              seq: p.revision,
              tokens: {
                homepage_status: r.status,
                input_required: String(
                  r.questions.some((q) => q.status !== "answered"),
                ),
                project_id: p.project_id,
              },
              ttl_ms: 30000,
            });
            (r as any).metadata_signature = display;
          } catch {
            /* Display failure does not alter business state. */
          }
        }
      }
      await this.checkStall(p, r);
      if (terminal.has(r.status) || r.resume_required || !r.slot) continue;
      if (r.media.some((m) => ["pending", "running"].includes(m.status)))
        await this.pollMedia(p, r);
      if (
        r.status === "starting" ||
        (["running", "retrying"].includes(r.status) &&
          requiredAgents(r).some((a) => !a.herdr.started))
      ) {
        try {
          await this.setup(p, r);
        } catch (e: any) {
          if (e.code === "pool_unavailable" && !unknown(r)) {
            // No pane to work in right now: back to the queue, not paused.
            r.status = "queued";
            r.slot = false;
            await this.save(p);
            continue;
          }
          r.status = "paused";
          r.resume_required = true;
          r.reason = e.code ?? "preflight_failed";
          if (!r.herdr.workspace_id && !unknown(r)) r.slot = false;
          await this.save(p);
        }
        continue;
      }
      if (!["running", "retrying"].includes(r.status)) continue;
      // An API observation is required before reusing a settled agent after its report.
      try {
        await this.observe(await this.herdr.snapshot());
      } catch {
        continue;
      }
      if (
        r.tasks.every((t) => t.status === "completed") &&
        r.preview.status === "ready" &&
        quiescent(r)
      ) {
        r.status = "review_pending";
        r.slot = false;
        await this.save(p);
        continue;
      }
      for (const job of r.media) {
        if (
          !["succeeded", "failed"].includes(job.status) ||
          job.notified ||
          !job.agent_id
        )
          continue;
        const a = r.agents.find((a) => a.agent_id === job.agent_id);
        if (
          !a ||
          a.task_id !== job.task_id ||
          !["idle", "done"].includes(a.runtime.status) ||
          !a.runtime.fresh
        )
          continue;
        try {
          await this.operation(
            p,
            r,
            "agent.media-result",
            { agent_id: a.agent_id, job_id: job.job_id },
            () =>
              this.herdr.cli([
                "agent",
                "prompt",
                a.herdr.pane_id,
                `Higgsfield job ${job.job_id}: ${job.status}. Asset: ${job.asset ?? "none"}. Continue your current assignment and report its result. No new generation without a new explicit need.`,
              ]),
            () => {
              job.notified = true;
              a.runtime = { status: "working", fresh: false };
            },
          );
        } catch {
          break;
        }
      }
      if (r.resume_required) continue;
      const ready = readyTasks(r);
      if (
        !ready.length &&
        !r.tasks.some((t) => t.status === "running") &&
        r.questions.some((q) => q.status !== "answered") &&
        quiescent(r)
      ) {
        r.status = "waiting_input";
        r.slot = false;
        await this.save(p);
        continue;
      }
      for (const t of ready) {
        if (
          !canAssign(r, t) ||
          r.questions.some(
            (q) => q.task_id === t.task_id && q.status !== "answered",
          )
        )
          continue;
        const a = taskAgent(r, t);
        if (!a.herdr.started) continue;
        if (t.attempt === 0 || t.status === "retrying") t.attempt++;
        t.assignment_id = randomUUID();
        delete t.active_roles;
        delete t.activity;
        t.status = "running";
        a.task_id = t.task_id;
        a.status = "working";
        a.waiting_reason = null;
        r.status = "running";
        await this.save(p);
        const text = await assignment(this.config, p, r, a, t);
        try {
          await this.operation(
            p,
            r,
            "agent.prompt",
            { agent_id: a.agent_id, assignment_id: t.assignment_id },
            () => this.herdr.cli(["agent", "prompt", a.herdr.pane_id, text]),
            () => {
              a.runtime = { status: "working", fresh: false };
            },
          );
        } catch {
          break;
        }
      }
    }
    if (this.config.allowExecution) {
      let slots = entries.filter((x) => x.r.slot).length;
      // Runs that hold a reservation but are not seated yet take a pane too.
      // Not a stopped run: it is seated only after a resume, which sends it
      // through this queue again.
      const seated = { claude: 0, agy: 0 };
      for (const { r } of entries)
        if (
          r.slot &&
          !r.resume_required &&
          this.pool.uses(r) &&
          !this.pool.slotOf(r.run_id)
        )
          seated[engineOf(r)]++;
      for (const { p, r } of entries
        .filter(
          (x) =>
            x.r.status === "queued" &&
            !x.r.resume_required &&
            (this.config.autoStart || x.r.execution_requested),
        )
        .sort((a, b) => a.r.queue_seq - b.r.queue_seq)) {
        if (slots >= this.config.maxProjects) break;
        // A pooled run also needs a pane of its engine: its own slot, a free
        // one, or one that can be reclaimed. Otherwise it keeps waiting while
        // runs of the other engine may start.
        // After a failed reset the same run waits before it is tried again.
        if (this.pool.uses(r) && !this.pool.ready(r)) continue;
        if (this.pool.uses(r) && !this.pool.slotOf(r.run_id)) {
          const engine = engineOf(r);
          if (this.pool.capacity(engine) - seated[engine] <= 0) continue;
          seated[engine]++;
        }
        r.slot = true;
        r.status = requiredAgents(r).every((a) => a.herdr.started)
          ? "running"
          : "starting";
        slots++;
        await this.save(p);
      }
    }
    for (const { p, r } of entries) {
      if (this.config.tsk) {
        try {
          const signature = hash(
            canonical({ status: r.status, run: r.run_id }),
          );
          if ((r as any).tsk_signature !== signature) {
            (r as any).tsk = await syncTsk(this.config, p, r);
            (r as any).tsk_signature = signature;
            await this.save(p);
          }
        } catch {
          (r as any).tsk_sync_pending = true;
        }
      }
    }
  }
  async close() {
    this.closing = true;
    if (this.timer) clearInterval(this.timer);
    this.observer?.close();
    await this.dashboard?.close();
    await this.tail;
    this.mcp?.close();
    for (const client of this.clients) client.destroy();
    if (this.server)
      await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    await fs.rm(brokerSocket(this.config), { force: true });
    await this.store.release();
  }
}
