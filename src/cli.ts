#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import {
  config,
  brokerSocket,
  actionGuard,
  stateDir,
  herdrPathWarning,
} from "./config.js";
import { poolRoot } from "./pool/manager.js";
import { Broker } from "./broker/broker.js";
import { request } from "./broker/client.js";
import { command } from "./contracts/validate.js";
import { Fault, engines, fail, terminal } from "./contracts/types.js";
import { recoverLock, processStart } from "./storage/store.js";
import {
  initializeProject,
  initializedRequest,
  projectFiles,
  sample,
} from "./projects/manage.js";
import { Herdr } from "./herdr/transport.js";
import { detectMcp, Mcp } from "./media/mcp.js";
import { board } from "./ui/board.js";
import { studioDoctor } from "./agents/studio.js";
import { extensionStatus, syncExtensions } from "./agents/extensions.js";
import { engineStatus } from "./agents/engines.js";
import {
  imageView,
  registerImageKey,
  removeImageKey,
  serveImages,
} from "./media/nanobanana.js";
import { poolLines, withShots } from "./pool/view.js";
const exec = promisify(execFile);
// Projects whose work an update stop would interrupt: a held slot, a run in
// flight, an unresolved external operation, or an agent pane not yet settled.
// A finished run's pane reported `unknown` (its PM exited or the terminal was
// replaced) has nothing left to interrupt, so it no longer blocks the stop.
export function stopBlockers(projects: any[]): string[] {
  return projects
    .filter(
      (p) =>
        p.slot ||
        ![
          "review_pending",
          "failed",
          "cancelled",
          "superseded",
          "queued",
          "paused",
        ].includes(p.status) ||
        p.operations.some((o: any) =>
          ["dispatching", "unknown"].includes(o.status),
        ) ||
        p.agents.some(
          (a: any) =>
            a.herdr.pane_id &&
            !["idle", "done", "stopped"].includes(a.runtime.status) &&
            !(terminal.has(p.status) && a.runtime.status === "unknown"),
        ),
    )
    .map((p) => p.project_id);
}
export async function main(argv = process.argv.slice(2)) {
  const opt = (name: string) => {
    const i = argv.indexOf(name);
    if (i < 0) return undefined;
    if (!argv[i + 1]) fail("usage", `${name} requires value`);
    const v = argv[i + 1];
    argv.splice(i, 2);
    return v;
  };
  // Started by agy in a PM pane, whose environment need not name this
  // broker's config: everything it needs is in its own arguments.
  if (argv[0] === "images" && argv[1] === "serve") {
    process.exitCode = await serveImages({
      stateRoot: opt("--state-root") ?? "",
      project: opt("--project-dir") ?? "",
      uvx: opt("--uvx") ?? "",
      daily: Number(opt("--daily")),
      monthly: Number(opt("--monthly")),
    });
    return;
  }
  const configPath = opt("--config") ?? process.env.HOMEPAGE_CONFIG;
  const c = await config(configPath);
  const socket = opt("--socket") ?? brokerSocket(c);
  const file = opt("--file");
  const id = opt("--project");
  const engine = opt("--engine");
  if (engine !== undefined && !(engines as readonly string[]).includes(engine))
    fail("usage", `--engine must be one of ${engines.join(", ")}`);
  const projectsRoot = opt("--projects-root");
  if (projectsRoot) {
    if (!path.isAbsolute(projectsRoot))
      fail("usage", "--projects-root must be absolute");
    c.projectsRoot = path.resolve(projectsRoot);
  }
  const mode = argv[0] ?? "help";
  const output = (v: any) => console.log(JSON.stringify(v, null, 2));
  if (mode === "project") {
    if (argv[1] === "sample") {
      output(sample);
      return;
    }
    if (argv[1] === "init") {
      if (!file)
        fail("usage", "project init --file init.json (or - for stdin)");
      const input =
        file === "-" ? await stdin() : await fs.readFile(file, "utf8");
      output(await initializeProject(c, JSON.parse(input)));
      return;
    }
    if (argv[1] === "readiness") {
      if (!id) fail("usage", "project readiness requires --project ID");
      output(
        await request(socket, {
          schema_version: 1,
          command_id: randomUUID(),
          type: "execution-status",
          project_id: id,
          payload: {},
        }),
      );
      return;
    }
    if (!id) fail("usage", "project submit|state requires --project ID");
    if (argv[1] === "submit") {
      // claude is the default and is sent exactly as before (no engine key).
      const req = await initializedRequest(c, id);
      if (engine && engine !== "claude") req.payload.engine = engine;
      output(await request(socket, req));
      return;
    }
    if (argv[1] === "state") {
      const status = await request(socket, {
        schema_version: 1,
        command_id: randomUUID(),
        type: "status",
        project_id: id,
        payload: {},
      });
      output(await projectFiles(status.projects[0]));
      return;
    }
    fail("usage", "project init|submit|state|readiness|sample");
  }
  // 풀: status (the pool view with each seated run's newest screenshot),
  // ensure (fill it now), screen (one slot's visible screen, read only).
  if (mode === "pool") {
    const ask = (type: string, payload: any = {}) =>
      request(socket, {
        schema_version: 1,
        command_id: randomUUID(),
        type,
        payload,
      });
    if (argv[1] === "status") {
      const status = await ask("status");
      output(
        await withShots(
          status.pool,
          (project: string) =>
            status.projects.find((p: any) => p.project_id === project)
              ?.directory,
        ),
      );
      return;
    }
    if (argv[1] === "summary") {
      // Plain lines (the board's), for `builderctl status` and the like.
      console.log(poolLines((await ask("status")).pool).join("\n"));
      return;
    }
    if (argv[1] === "ensure") {
      output(await ask("pool-ensure"));
      return;
    }
    if (argv[1] === "screen") {
      const slot = opt("--slot");
      if (!slot) fail("usage", "pool screen --slot <slot_id>");
      output(await ask("pool-screen", { slot_id: slot }));
      return;
    }
    fail("usage", "pool status|summary|ensure|screen --slot <slot_id>");
  }
  // migrate pool: makes runs from before the pane pool fit it. The broker
  // does the work (single writer); nothing is edited in the state file here.
  if (mode === "migrate") {
    const flag = (name: string) => {
      const i = argv.indexOf(name);
      if (i >= 0) argv.splice(i, 1);
      return i >= 0;
    };
    const dry = flag("--dry-run"),
      all = flag("--all");
    const commandId = opt("--command-id");
    const ids = id ? [id] : [];
    for (let more = opt("--project"); more; more = opt("--project"))
      ids.push(more);
    if (argv[1] !== "pool" || all === ids.length > 0)
      fail(
        "usage",
        "migrate pool [--dry-run] (--project ID [--project ID …] | --all) [--command-id ID]",
      );
    output(
      await request(
        socket,
        command({
          schema_version: 1,
          command_id: commandId ?? randomUUID(),
          type: "migrate-pool",
          payload: { dry_run: dry, ...(all ? { all } : { projects: ids }) },
        }),
      ),
    );
    return;
  }
  if (["broker", "plugin"].includes(mode) && argv[1] === "stop") {
    if (mode === "plugin") actionGuard(c);
    const status = await request(socket, {
      schema_version: 1,
      command_id: randomUUID(),
      type: "status",
      payload: {},
    });
    const busy = stopBlockers(status.projects);
    if (busy.length)
      fail(
        "broker_busy",
        `Active work must be settled before stopping for an update: ${busy.join(", ")}`,
      );
    if (socket !== brokerSocket(c))
      fail("socket_mismatch", "Stop requires the configured broker socket");
    const owner = JSON.parse(
      await fs.readFile(path.join(stateDir(c), "lock/owner.json"), "utf8"),
    );
    if (!owner.start || (await processStart(owner.pid)) !== owner.start)
      fail("owner_mismatch", "Broker process identity changed");
    process.kill(owner.pid, "SIGTERM");
    for (let i = 0; i < 100; i++) {
      try {
        await fs.stat(path.join(stateDir(c), "lock"));
      } catch (e: any) {
        if (e.code === "ENOENT") {
          output({ stopped: true });
          return;
        }
        throw e;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    fail(
      "stop_pending",
      "Broker shutdown is still pending; no force kill was sent",
    );
  }
  if (mode === "help" || mode === "--help") {
    console.log(
      `herdr-webjobs — homepage session broker\n\nbroker start|ensure|stop|status|recover [--config file]\nproject init --file init.json | submit [--engine claude|agy] |state|readiness --project ID | sample\nsubmit|variant|answer|apply-inputs|feedback|resume|execute|cancel|report --file command.json\nmedia request|status --file command.json\npreview start|stop --file command.json\nreconcile --file command.json\nstatus [--project id] [--socket path]\npool status|summary|ensure|screen --slot ID\nmigrate pool [--dry-run] (--project ID … | --all)\nweb open|status\nboard | doctor | plugin start|stop|board|status|web|web-status\nextensions sync [--best-effort] | status\nimages key|status|remove-key\n\nAll writes require schema_version:1, command_id, type, payload and explicit target IDs.\nSubmit additionally requires project_id, payload.directory and payload.inputs.prd/design {path,sha256}.\nNo shell interpolation, model fallback, automatic auth approval or non-homepage session fallback.`,
    );
    return;
  }
  if (mode === "extensions" && argv[1] === "status") {
    output(await extensionStatus());
    return;
  }
  if (mode === "extensions" && argv[1] === "sync") {
    // --best-effort keeps the Herdr plugin install going without network;
    // readiness and doctor then report the missing extensions.
    const result = await syncExtensions();
    output(result);
    const failed = result.results.filter((r) => r.status === "failed");
    if (failed.length && !argv.includes("--best-effort"))
      fail(
        "extension_sync_failed",
        failed.map((r) => `${r.name}: ${r.detail}`).join(" "),
      );
    return;
  }
  // 유료 이미지 API(Nano Banana 3)의 키. It is read from the terminal without
  // echo or from stdin, never from an argument (shell history, `ps`).
  if (mode === "images") {
    if (argv.length > 2)
      fail(
        "usage",
        "키를 명령 뒤에 적지 마세요. images key 만 실행한 뒤 입력합니다.",
      );
    if (argv[1] === "status") output(await imageView(c));
    else if (argv[1] === "key")
      output(
        await registerImageKey(
          c,
          process.stdin.isTTY
            ? await secret("Gemini API 키 (화면에 보이지 않습니다): ")
            : await stdin(),
        ),
      );
    else if (argv[1] === "remove-key") output(await removeImageKey(c));
    else fail("usage", "images status|key|remove-key");
    return;
  }
  if (mode === "doctor") {
    let host: any;
    try {
      host = await new Herdr(c).doctor();
    } catch (e: any) {
      host = { available: false, code: e.code };
    }
    let claude: any;
    try {
      claude = {
        version: (await exec("claude", ["--version"])).stdout.trim(),
        model: c.model,
        effort: c.effort,
        provider_execution_verified: false,
      };
    } catch {
      claude = { available: false };
    }
    let mcp: any = { configured: !!c.mcp, usable: false };
    if (c.mcp) {
      const transport = new Mcp(c.mcp);
      try {
        await transport.connect();
        mcp.usable = true;
      } catch (e: any) {
        mcp.code = e.code ?? "mcp_unavailable";
      } finally {
        transport.close();
      }
    }
    const pathWarning = herdrPathWarning();
    if (pathWarning) host = { ...host, warning: pathWarning };
    // 풀: what is configured and, when the broker answers, what a person has
    // to do for it (the folder to trust is named here and in `pool status`).
    const pool: any = { configured: c.pool ?? null, root: poolRoot(c) };
    try {
      const view = (
        await request(socket, {
          schema_version: 1,
          command_id: randomUUID(),
          type: "status",
          payload: {},
        })
      ).pool;
      pool.slots = view.slots.length;
      pool.stale = view.stale;
      pool.error = view.error;
      // One warning per reason: the folder trust prompt, and standby agents
      // that could not be started (their codes are in `pool status`).
      const waiting = view.slots.filter((s: any) => s.reason);
      pool.warnings = [...new Set(waiting.map((s: any) => s.reason))].map(
        (detail) => {
          const slots = waiting.filter((s: any) => s.reason === detail);
          return {
            code:
              slots[0].error === "trust_required"
                ? "trust_required"
                : "standby_start_failed",
            slots: slots.map((s: any) => s.slot_id),
            detail,
          };
        },
      );
    } catch {
      pool.broker = "not_running";
    }
    output({
      node: process.version,
      node24_verified: process.versions.node.startsWith("24."),
      herdr: host,
      pool,
      claude,
      higgsfield: {
        transport: c.mcp ? "broker-stdio" : "claude-installed",
        registration: await detectMcp(),
        ...(c.mcp ? { broker: mcp } : {}),
      },
      studio: await studioDoctor(),
      extensions: await extensionStatus(),
      engines: await engineStatus(c),
      images: await imageView(c),
      state_dir: stateDir(c),
      execution_enabled: c.allowExecution,
    });
    return;
  }
  if (mode === "broker" && argv[1] === "recover") {
    await recoverLock(c);
    output({ recovered: true });
    return;
  }
  if (mode === "broker" && argv[1] === "start") {
    const b = new Broker(c);
    await b.start();
    output({ ready: true, socket, pid: process.pid, web: b.status().web });
    const close = () => {
      void b.close().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    };
    process.once("SIGINT", close);
    process.once("SIGTERM", close);
    return;
  }
  if (mode === "plugin") actionGuard(c);
  if (
    mode === "web" ||
    (mode === "plugin" && ["web", "web-status"].includes(argv[1]))
  ) {
    const open = mode === "web" ? argv[1] === "open" : argv[1] === "web";
    if (mode === "web" && !["open", "status"].includes(argv[1]))
      fail("usage", "Use web open|status");
    const status = await request(socket, {
      schema_version: 1,
      command_id: randomUUID(),
      type: "status",
      payload: {},
    });
    if (status.session !== "homepage")
      fail("session_mismatch", "Expected homepage broker");
    const web = status.web ?? {
      enabled: false,
      url: null,
      error: "broker_upgrade_required",
    };
    if (open) {
      if (!web.url)
        fail(
          "web_unavailable",
          `Web UI unavailable (${web.error ?? "disabled"}); check web settings and broker version`,
        );
      const url = new URL(web.url);
      if (
        url.protocol !== "http:" ||
        url.hostname !== "127.0.0.1" ||
        !url.port ||
        url.username ||
        url.password ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
      )
        fail("invalid_web_url", "Expected the local broker Web UI address");
      await exec("open", [url.href]);
    }
    output(web);
    return;
  }
  if (
    (mode === "broker" && argv[1] === "ensure") ||
    (mode === "plugin" && argv[1] === "start")
  ) {
    try {
      output(
        await request(socket, {
          schema_version: 1,
          command_id: randomUUID(),
          type: "status",
          payload: {},
        }),
      );
      return;
    } catch (e: any) {
      if (!["ENOENT", "ECONNREFUSED"].includes(e.code)) throw e;
    }
    await fs.mkdir(stateDir(c), { recursive: true, mode: 0o700 });
    const log = await fs.open(path.join(stateDir(c), "broker.log"), "a", 0o600);
    const args = [fileURLToPath(import.meta.url), "broker", "start"];
    if (configPath) args.push("--config", path.resolve(configPath));
    const child = spawn(process.execPath, args, {
      detached: true,
      stdio: ["ignore", log.fd, log.fd],
      env: process.env,
    });
    child.unref();
    await log.close();
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 100));
      try {
        const status = await request(socket, {
          schema_version: 1,
          command_id: randomUUID(),
          type: "status",
          payload: {},
        });
        if (status.web?.enabled && !status.web.url && !status.web.error)
          continue;
        output(status);
        return;
      } catch {}
    }
    fail(
      "broker_start_failed",
      "Broker did not become ready; inspect broker.log",
    );
  }
  if (mode === "plugin" && argv[1] === "board") {
    const workspace = process.env.HERDR_WORKSPACE_ID,
      pane = process.env.HERDR_PANE_ID;
    if (!workspace || !pane) fail("missing_context", "Open from a workspace");
    const h = new Herdr(c);
    const result = await h.cli(["pane", "list", "--workspace", workspace]);
    const existing = result.panes?.find(
      (p: any) => p.label === "Homepage jobs",
    );
    if (existing) {
      await h.cli(["tab", "focus", existing.tab_id]);
      await h.cli(["plugin", "pane", "focus", existing.pane_id]);
    } else
      await h.cli([
        "plugin",
        "pane",
        "open",
        "--plugin",
        "herdr-homepage-broker",
        "--entrypoint",
        "board",
        "--placement",
        "split",
        "--target-pane",
        pane,
        "--focus",
      ]);
    return;
  }
  if (mode === "board") {
    await board(socket, c);
    return;
  }
  if (
    mode === "status" ||
    (mode === "broker" && argv[1] === "status") ||
    (mode === "plugin" && argv[1] === "status")
  ) {
    output(
      await request(socket, {
        schema_version: 1,
        command_id: randomUUID(),
        type: "status",
        ...(id ? { project_id: id } : {}),
        payload: {},
      }),
    );
    return;
  }
  if (!file) fail("usage", "A JSON command --file is required for mutations");
  const text =
    file === "-"
      ? await new Promise<string>((resolve) => {
          let input = "";
          process.stdin.setEncoding("utf8");
          process.stdin.on("data", (s) => (input += s));
          process.stdin.on("end", () => resolve(input));
        })
      : await fs.readFile(file, "utf8");
  const value = command(JSON.parse(text));
  const expected = ["media", "preview"].includes(mode)
    ? `${mode}-${argv[1]}`
    : mode;
  if (value.type !== expected)
    fail("command_mismatch", "Subcommand and JSON type differ");
  output(await request(socket, value));
}
// One line from the terminal, not shown while it is typed or pasted.
async function secret(label: string) {
  const input = process.stdin;
  process.stderr.write(label);
  input.setRawMode(true);
  input.setEncoding("utf8");
  let value = "";
  try {
    for await (const chunk of input)
      for (const ch of String(chunk)) {
        if (ch === "\r" || ch === "\n") return value;
        if (ch === "\u0003" || ch === "\u0004")
          fail("cancelled", "취소했습니다. 저장하지 않았습니다.");
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " " && value.length < 1024) value += ch;
      }
    return value;
  } finally {
    input.setRawMode(false);
    input.pause();
    process.stderr.write("\n");
  }
}
async function stdin() {
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
    if (Buffer.byteLength(input) > 256 * 1024)
      fail("input_too_large", "Input exceeds 256 KiB");
  }
  return input;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  main().catch((e) => {
    console.error(
      JSON.stringify({
        error: { code: e.code ?? "error", message: e.message },
      }),
    );
    process.exitCode = e instanceof Fault ? 2 : 1;
  });
