import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { Config, Fault, engines, fail } from "../contracts/types.js";
import { ENGINE_LABELS, engineStatus, engineView } from "../agents/engines.js";
import { projectDirectory, projectFiles, sample } from "../projects/manage.js";
import { projectCli } from "./actions.js";
import { Herdr } from "../herdr/transport.js";
import { defaultConfigFile } from "../config.js";
import type { AddressInfo } from "node:net";
import type { Broker } from "../broker/broker.js";
import { McpHealth } from "../media/health.js";
import { VERSION } from "../version.js";
import { readEvents } from "../storage/events.js";
import { DEFAULT_STALL_MINUTES } from "../domain/stall.js";
import { listAssets, listShots, resolveImage, runDir } from "./files.js";
import { listNotes } from "./notes.js";
import { showcase } from "./showcase.js";
import {
  PoolView,
  SlotView,
  emptyPool,
  publicPool,
  withShots,
} from "../pool/view.js";
import { Concepts, type Live } from "../concept/store.js";
import {
  ATTACHMENT_LIMITS,
  declaredFormat,
  sizeLimit,
} from "../concept/attach.js";

type Snapshot = ReturnType<Broker["status"]>;
const SLOT_ROUTE =
  /^\/api\/pool(?:\/(screens)|\/((?:claude|neon)-[1-9])\/terminal)?$/;

// HTTP gets only display fields. Never forward operation receipts, credentials,
// agent capabilities, arbitrary files or broker command envelopes to the browser.
export function webSnapshot(s: Snapshot) {
  return {
    schema_version: 1,
    source: "broker-checkpoint.json",
    session: s.session,
    revision: s.revision,
    observed_at: new Date().toISOString(),
    execution_enabled: s.execution_enabled,
    projection_pending: s.projection_pending,
    storage_fault: s.storage_fault,
    runtime_error: s.runtime_error,
    // 풀 현황 without Herdr identifiers; Dashboard.snapshot() adds the shots.
    pool: publicPool(s.pool ?? emptyPool()),
    projects: s.projects.map((p) => ({
      project_id: p.project_id,
      // The pool pane this run works in, if any.
      slot_id: p.slot_id ?? null,
      run_id: p.run_id,
      revision: p.revision,
      directory: p.directory,
      status: p.status,
      slot: p.slot,
      resume_required: p.resume_required,
      execution_requested: p.execution_requested,
      reason: p.reason ?? null,
      workspace_id: p.herdr.workspace_id,
      orchestration: p.orchestration ?? null,
      // 제작 방식과 요청 묶음: runs of one request share request_id.
      engine: p.engine ?? "claude",
      request_id: p.variant?.request_id ?? p.project_id,
      variant: p.variant
        ? {
            request_id: p.variant.request_id,
            seq: p.variant.seq,
            source_project_id: p.variant.source.project_id,
          }
        : null,
      input_required: p.input_required,
      created_at: p.created_at,
      stall: p.stall,
      preview: {
        status: p.preview.status,
        url: previewUrl(p.preview.status, p.preview.url),
        error: p.preview.error ?? null,
      },
      agents: p.agents.map((a) => ({
        agent_id: a.agent_id,
        role: a.role,
        model: a.model,
        effort: a.effort,
        status: a.status,
        waiting_reason: a.waiting_reason,
        task_id: a.task_id,
        pane_id: a.herdr.pane_id ?? null,
        terminal_id: a.herdr.terminal_id ?? null,
        runtime: {
          status: a.runtime.status ?? "unknown",
          fresh: a.runtime.fresh === true,
          observed_at: a.runtime.observed_at ?? null,
          changed_at: a.runtime.changed_at ?? null,
          interactive_ready: a.runtime.interactive_ready === true,
        },
      })),
      tasks: p.tasks.map((t) => ({
        task_id: t.task_id,
        title: t.title,
        role: t.role,
        status: t.status,
        attempt: t.attempt,
        active_roles: t.status === "running" ? t.active_roles : undefined,
        activity: t.status === "running" ? t.activity : undefined,
        media_active:
          t.status === "running" && p.active_media_tasks.includes(t.task_id),
        depends_on: t.depends_on,
        writes: t.writes,
        result: t.result ?? null,
        updated_at: t.updated_at ?? null,
      })),
      input_requests: p.input_requests.map((q) => ({
        request_id: q.request_id,
        agent_id: q.agent_id,
        task_id: q.task_id,
        kind: q.kind,
        question: q.question,
        status: q.status,
        response_schema: q.response_schema,
      })),
      unknown_operations: p.operations
        .filter((o) => o.status === "unknown")
        .map((o) => ({ operation_id: o.operation_id, kind: o.kind })),
      active_operations: p.operations
        .filter((o) => ["prepared", "dispatching"].includes(o.status))
        .map((o) => ({ kind: o.kind, created_at: o.created_at })),
    })),
  };
}

async function readJson(req: http.IncomingMessage, limit: number) {
  let text = "";
  req.setEncoding("utf8");
  for await (const chunk of req) {
    text += chunk;
    if (Buffer.byteLength(text) > limit)
      fail("input_too_large", `Request exceeds ${limit / 1024} KiB`);
  }
  return JSON.parse(text);
}

// An upload's bytes as sent. Past the limit the rest is read and dropped
// (stopping mid-body would cut the connection before the 413 reaches the
// browser); a body far past it is cut.
async function readBytes(req: http.IncomingMessage, limit: number) {
  const length = Number(req.headers["content-length"]);
  const big = () =>
    fail(
      "attachment_too_large",
      `이미지는 ${ATTACHMENT_LIMITS.image_bytes / 1024 / 1024}MB, 글 파일은 ${ATTACHMENT_LIMITS.text_bytes / 1024}KB까지 올릴 수 있습니다.`,
    );
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
    else if (size > 8 * limit) big();
  }
  if (size > limit || (Number.isFinite(length) && length > limit)) big();
  return Buffer.concat(chunks);
}

const conceptStatus: Record<string, number> = {
  invalid_request: 400,
  invalid_attachments: 400,
  attachment_empty: 400,
  attachment_type: 415,
  attachment_mismatch: 415,
  attachment_text_invalid: 415,
  attachment_too_large: 413,
  attachment_limit: 409,
  attachment_sent: 409,
  unknown_attachment: 404,
  concept_conflict: 409,
  input_too_large: 413,
  unknown_concept: 404,
  invalid_answer: 400,
  concept_busy: 409,
  concept_turn_limit: 409,
  concept_not_ready: 409,
  concept_stale_answer: 409,
  concept_not_running: 409,
  concept_stopped: 409,
  concept_capacity: 503,
  stream_limit: 503,
  concept_claude_missing: 503,
  concept_login_required: 503,
  concept_timeout: 504,
  concept_failed: 502,
  concept_output_invalid: 502,
};

function conceptError(e: unknown) {
  return e instanceof Fault
    ? { code: e.code, message: e.message }
    : {
        code: "concept_failed",
        message: "대화를 처리하지 못했습니다. 다시 시도하세요.",
      };
}

// 새 실행 만들기: fixed Korean messages; an engine_unavailable reason comes
// from the broker's own Korean text (engines.ts) and holds no path.
const variantErrors: Record<string, string> = {
  invalid_request: "요청 형식이 올바르지 않습니다.",
  invalid_project: "프로젝트 ID 형식이 올바르지 않습니다.",
  invalid_command: "요청 형식이 올바르지 않습니다.",
  unknown_project: "프로젝트를 찾을 수 없습니다.",
  command_conflict:
    "같은 요청 ID 로 다른 내용이 이미 접수됐습니다. 새로 고친 뒤 다시 시도하세요.",
  source_conflict: "새 실행의 폴더가 다른 프로젝트와 겹칩니다.",
  storage_unknown:
    "브로커 상태 저장에 문제가 있어 새 실행을 만들 수 없습니다. 브로커를 점검하세요.",
  receipt_unknown:
    "접수 여부를 확인하지 못했습니다. 같은 요청을 다시 보내면 중복 없이 결과를 확인합니다.",
  ECONNREFUSED: "브로커에 연결하지 못했습니다. 브로커 실행 상태를 확인하세요.",
  ENOENT: "브로커에 연결하지 못했습니다. 브로커 실행 상태를 확인하세요.",
};

const answerErrors: Record<string, [number, string]> = {
  invalid_request: [400, "답변 요청 형식이 올바르지 않습니다."],
  invalid_project: [400, "프로젝트 ID 형식이 올바르지 않습니다."],
  invalid_command: [400, "답변 요청 형식이 올바르지 않습니다."],
  input_too_large: [413, "답이 너무 깁니다. 64KB 이하로 줄여 주세요."],
  unknown_project: [404, "프로젝트를 찾을 수 없습니다."],
  invalid_answer: [
    422,
    "답이 질문의 형식에 맞지 않습니다. 필수 항목과 고른 값을 확인하세요.",
  ],
  terminal_action_required: [
    422,
    "PM pane에서 인증·권한 요청을 먼저 처리한 뒤 확인란을 체크하세요.",
  ],
  stale_question: [
    409,
    "이미 답했거나 더 이상 열려 있지 않은 질문입니다. 최신 상태를 확인하세요.",
  ],
  stale_run: [
    409,
    "프로젝트의 run이 바뀌었습니다. 최신 상태에서 다시 확인하세요.",
  ],
  run_closed: [409, "이미 끝난 작업이라 답을 받을 수 없습니다."],
  command_conflict: [
    409,
    "같은 요청 ID로 다른 답이 이미 접수됐습니다. 최신 상태를 확인한 뒤 다시 보내세요.",
  ],
  storage_unknown: [
    503,
    "브로커 상태 저장에 문제가 있어 답을 받을 수 없습니다. 브로커를 점검하세요.",
  ],
  receipt_unknown: [
    502,
    "접수 여부를 확인하지 못했습니다. 같은 답을 다시 보내면 중복 없이 결과를 확인합니다.",
  ],
  ECONNREFUSED: [
    503,
    "브로커에 연결하지 못했습니다. 브로커 실행 상태를 확인하세요.",
  ],
  ENOENT: [503, "브로커에 연결하지 못했습니다. 브로커 실행 상태를 확인하세요."],
};

export function previewUrl(status: string, raw?: string): string | null {
  if (status !== "ready" || !raw) return null;
  try {
    const u = new URL(raw);
    if (
      u.protocol !== "http:" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ||
      u.username ||
      u.password
    )
      return null;
    return u.href;
  } catch {
    return null;
  }
}

export class Dashboard {
  private server?: http.Server;
  private pending?: Promise<ReturnType<typeof webSnapshot>>;
  url: string | null = null;
  private csrf = randomBytes(32).toString("hex");
  private checks?: Promise<any>;
  private streams = new Set<http.ServerResponse>();
  private streamTimer?: NodeJS.Timeout;
  private broadcasting = false;
  private mcp: McpHealth;
  private herdr?: Herdr;
  private panes = new Map<string, { at: number; read: Promise<string> }>();
  private concepts?: Concepts;
  private conceptStreams = 0;
  constructor(
    private read: () => Promise<Snapshot>,
    private config?: Config,
    mcp?: McpHealth,
    herdr?: Herdr,
  ) {
    this.mcp = mcp ?? new McpHealth(config?.mcp);
    this.herdr = herdr ?? (config ? new Herdr(config) : undefined);
    if (config)
      this.concepts = new Concepts(
        path.join(config.stateRoot, "concepts"),
        async (id) => {
          // Anything but "not there" (invalid ID, unreadable) counts as taken.
          try {
            await fs.lstat(projectDirectory(config, id));
          } catch (e: any) {
            return e?.code !== "ENOENT";
          }
          return true;
        },
      );
  }

  // Who holds each pane ID right now. Herdr numbers workspaces and panes from
  // 1 again in a recreated session, so an ID kept in the checkpoint can name
  // another project's pane. One read-only snapshot per ~second serves every
  // viewer.
  private live?: {
    at: number;
    read: Promise<Map<string, { terminal_id?: string; workspace_id?: string }>>;
  };
  private livePanes() {
    if (this.live && Date.now() - this.live.at < 900) return this.live.read;
    const read = this.herdr!.snapshot().then(
      (s: any) =>
        new Map<string, { terminal_id?: string; workspace_id?: string }>(
          [...(s.panes ?? []), ...(s.agents ?? [])].map((x: any) => [
            x.pane_id,
            x,
          ]),
        ),
    );
    this.live = { at: Date.now(), read };
    read.catch(() => {
      if (this.live?.read === read) this.live = undefined;
    });
    return read;
  }
  // True only when Herdr shows this pane ID under another terminal. A pane
  // that is gone, or a Herdr that does not answer, is left for the caller's
  // own Herdr call to report.
  private async foreign(pane: string, terminal?: string | null) {
    try {
      const x = (await this.livePanes()).get(pane);
      return !!x && !!terminal && x.terminal_id !== terminal;
    } catch {
      return false;
    }
  }

  // Several viewers (list thumbnail + detail mirror, more tabs) share one
  // `pane read` per pane per ~second instead of each spawning the Herdr CLI.
  private paneText(pane: string, ttl = 900) {
    const hit = this.panes.get(pane);
    if (hit && Date.now() - hit.at < ttl) return hit.read;
    const read = this.herdr!.text([
      "pane",
      "read",
      pane,
      "--source",
      "visible",
      "--format",
      "ansi",
    ]);
    this.panes.set(pane, { at: Date.now(), read });
    read.catch(() => this.panes.delete(pane));
    for (const [key, value] of this.panes)
      if (Date.now() - value.at > 60000) this.panes.delete(key);
    return read;
  }

  // The seated runs' newest look screenshot, looked up at most every 5 s
  // however many browsers poll.
  private shots?: { at: number; key: string; read: Promise<PoolView> };
  private poolView(s: Snapshot) {
    const view = s.pool ?? emptyPool();
    const key = view.slots.map((x) => `${x.slot_id}:${x.run_id}`).join();
    if (
      !this.shots ||
      this.shots.key !== key ||
      Date.now() - this.shots.at > 5000
    )
      this.shots = {
        at: Date.now(),
        key,
        read: withShots(
          view,
          (id) => s.projects.find((p) => p.project_id === id)?.directory,
        ),
      };
    // Live fields come from this snapshot; only the shots are cached.
    return this.shots.read.then((cached) => ({
      ...publicPool(view),
      slots: publicPool(view).slots.map((slot, i) => ({
        ...slot,
        shot: cached.slots[i]?.shot ?? null,
      })),
    }));
  }
  // One slot's visible screen. Slots that work are read every few seconds,
  // waiting ones twice a minute; a seated slot shares the cache of its
  // project's terminal route, so no pane is read by two paths.
  private async slotScreen(slot: SlotView, limit: number, ttl: number) {
    const base = {
      slot_id: slot.slot_id,
      project_id: slot.project_id,
      run_id: slot.run_id,
    };
    const off = (reason: string) => ({ ...base, available: false, reason });
    if (!this.herdr) return off("read_failed");
    if (!slot.pane_id) return off("no_pane");
    try {
      const live = (await this.livePanes()).get(slot.pane_id);
      if (!live) return off("no_pane");
      if (live.terminal_id !== slot.terminal_id) return off("pane_unverified");
    } catch {
      return off("read_failed");
    }
    try {
      const text = await this.paneText(slot.pane_id, ttl);
      return {
        ...base,
        available: true,
        text: text.slice(-limit),
        read_at: new Date(
          this.panes.get(slot.pane_id)?.at ?? Date.now(),
        ).toISOString(),
      };
    } catch (e: any) {
      return off(e.code ?? "read_failed");
    }
  }
  // 풀 현황 routes. Read only: nothing here sends input to a pane.
  private async poolRoute(
    route: string,
    req: http.IncomingMessage,
    json: (code: number, body: unknown) => void,
  ) {
    if (!/^\/api\/pool(?:[/?]|$)/.test(route)) return false;
    const m = route.match(SLOT_ROUTE);
    if (!m) {
      json(404, {
        error: /^\/api\/pool\/[^/?]+\/terminal$/.test(route)
          ? "unknown_slot"
          : "not_found",
      });
      return true;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      json(405, { error: "method_not_allowed" });
      return true;
    }
    let s: Snapshot;
    try {
      s = await this.read();
    } catch {
      json(503, { error: "status_unavailable" });
      return true;
    }
    const view = s.pool ?? emptyPool();
    if (!m[1] && !m[2]) {
      json(200, await this.poolView(s));
      return true;
    }
    if (m[1]) {
      json(200, {
        observed_at: new Date().toISOString(),
        screens: await Promise.all(
          view.slots.map((slot) =>
            this.slotScreen(
              slot,
              64 * 1024,
              slot.display === "idle" || slot.display === "stopped"
                ? 30000
                : 4000,
            ),
          ),
        ),
      });
      return true;
    }
    const slot = view.slots.find((x) => x.slot_id === m[2]);
    if (!slot) {
      json(404, { error: "unknown_slot" });
      return true;
    }
    const agent = s.projects
      .find((p) => p.project_id === slot.project_id)
      ?.agents.find((a) => a.herdr.pane_id === slot.pane_id);
    const { slot_id, project_id, run_id, ...screen } = await this.slotScreen(
      slot,
      256 * 1024,
      900,
    );
    json(200, {
      slot_id,
      project_id,
      run_id,
      agent_id: agent?.agent_id ?? null,
      panes: [],
      ...screen,
    });
    return true;
  }

  private async snapshot() {
    if (!this.pending) {
      const pending = this.read().then(async (s) => ({
        ...webSnapshot(s),
        pool: await this.poolView(s),
      }));
      this.pending = pending;
      void pending
        .finally(() => {
          if (this.pending === pending) this.pending = undefined;
        })
        .catch(() => {});
    }
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        this.pending,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("busy")), 5000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async broadcast() {
    if (this.broadcasting || !this.streams.size) return;
    this.broadcasting = true;
    let event;
    try {
      event = `event: status\ndata: ${JSON.stringify(await this.snapshot())}\n\n`;
    } catch {
      event = 'event: unavailable\ndata: {"error":"status_unavailable"}\n\n';
    }
    for (const res of this.streams) {
      if (res.writableLength > 256 * 1024) res.destroy();
      else res.write(event);
    }
    this.broadcasting = false;
  }

  async start(port: number) {
    const assets = new Map<string, { body: Buffer; type: string }>();
    const js = "text/javascript; charset=utf-8",
      css = "text/css; charset=utf-8",
      html = "text/html; charset=utf-8";
    for (const [route, name, type] of [
      // `/` is the landing page; the dashboard moved to `/dashboard` and the
      // landing forwards old `/#/…` links there (legacy.js).
      ["/", "landing.html", html],
      ["/dashboard", "dashboard.html", html],
      ["/legacy.js", "legacy.js", js],
      ["/landing.css", "landing.css", css],
      ["/media/meeting.webm", "media/meeting.webm", "video/webm"],
      ["/media/meeting.webp", "media/meeting.webp", "image/webp"],
      ["/theme.js", "theme.js", js],
      ["/icons.js", "icons.js", js],
      ["/app.js", "app.js", js],
      ["/actions.js", "actions.js", js],
      ["/live.js", "live.js", js],
      ["/tokens.css", "tokens.css", css],
      ["/bundle.css", "bundle.css", css],
      ["/app.css", "app.css", css],
      ["/chat.css", "chat.css", css],
      ["/work.css", "work.css", css],
      // The living style guide: a static page over the same CSS, and the
      // reusable token package the build copies from docs/design-system/export.
      ["/design-system", "design-system.html", html],
      ["/design-system.css", "design-system.css", css],
      ["/design-system.js", "design-system.js", js],
      ["/design-system/tokens.css", "design-system/tokens.css", css],
      [
        "/design-system/tokens.json",
        "design-system/tokens.json",
        "application/json; charset=utf-8",
      ],
      ["/design-system/typography.css", "design-system/typography.css", css],
      ["/ui/components.js", "ui/components.js", js],
      // The chat kit's Tailwind output, built with the bundle (kit.css).
      ["/ui/chat-kit.css", "ui/chat-kit.css", css],
    ])
      try {
        assets.set(route, {
          body: await fs.readFile(new URL(`./public/${name}`, import.meta.url)),
          type,
        });
      } catch (e: any) {
        // The Vite outputs are optional: the shell renders without React parts.
        if (e.code !== "ENOENT" || !route.startsWith("/ui/")) throw e;
      }
    this.server = http.createServer((req, res) => {
      void this.handle(req, res, assets).catch(() => {
        if (!res.headersSent)
          res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "status_unavailable" }));
      });
    });
    this.server.requestTimeout = 10000;
    this.server.headersTimeout = 10000;
    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(port, "127.0.0.1", () => {
        this.server!.off("error", reject);
        resolve();
      });
    });
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  private async handle(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    assets: Map<string, { body: Buffer; type: string }>,
  ) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    const json = (code: number, body: unknown) => {
      res.writeHead(code, {
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(req.method === "HEAD" ? undefined : JSON.stringify(body));
    };
    const port = (this.server!.address() as AddressInfo | null)?.port;
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (
      !hosts.includes(req.headers.host ?? "") ||
      (req.headers.origin &&
        req.headers.origin !== `http://${req.headers.host}`) ||
      req.headers["sec-fetch-site"] === "cross-site"
    ) {
      json(403, { error: "local_origin_required" });
      return;
    }
    const route = req.url;
    const concept = route?.match(
      /^\/api\/concepts(?:\/([a-zA-Z0-9_-]{1,128})(\/messages|\/documents|\/stop|\/stream|\/attachments(?:\/([a-zA-Z0-9_-]{1,64}))?)?)?$/,
    );
    if (concept && this.concepts) {
      await this.conceptRoute(req, res, concept, json);
      return;
    }
    if (
      req.method === "POST" &&
      this.config &&
      route === "/api/projects/answer"
    ) {
      await this.answerRoute(req, json);
      return;
    }
    if (
      req.method === "POST" &&
      this.config &&
      route === "/api/projects/variant"
    ) {
      await this.variantRoute(req, json);
      return;
    }
    if (
      req.method === "POST" &&
      this.config &&
      [
        "/api/projects/init",
        "/api/projects/submit",
        "/api/projects/execute",
        "/api/projects/focus",
      ].includes(route ?? "")
    ) {
      if (!this.actionAllowed(req)) {
        json(403, { error: "action_token_required" });
        return;
      }
      try {
        const input = await readJson(req, 160 * 1024);
        if (!input || typeof input.project_id !== "string")
          fail("invalid_project", "project_id is required");
        projectDirectory(this.config, input.project_id);
        if (route === "/api/projects/focus") {
          if (Object.keys(input).some((key) => key !== "project_id"))
            fail("invalid_request", "focus accepts only project_id");
          const p = (await this.read()).projects.find(
            (p) => p.project_id === input.project_id,
          );
          if (!p) fail("unknown_project", "프로젝트를 찾을 수 없습니다.");
          const workspace = p.herdr.workspace_id;
          if (!workspace)
            fail("no_workspace", "아직 Herdr workspace가 없습니다.");
          // The workspace ID may now belong to another project (see
          // livePanes). Open it only while Herdr shows one of this project's
          // own panes there; a workspace with no pane yet is the broker's.
          const live = await this.livePanes().catch(() => null);
          const own = p.agents.filter((a) => a.herdr.pane_id);
          if (
            live &&
            own.length &&
            !own.some((a) => {
              const x = live.get(a.herdr.pane_id!);
              return (
                x?.terminal_id === a.herdr.terminal_id &&
                x?.workspace_id === workspace
              );
            })
          )
            fail(
              "workspace_gone",
              "이 프로젝트의 PM 화면이 Herdr에 남아 있지 않습니다.",
            );
          // Display only: switches the Herdr client view, never business state.
          // A seated run lives in one tab of the shared pool workspace.
          const tab = own.find((a) => a.herdr.slot_id)?.herdr.tab_id;
          try {
            await this.herdr!.cli(["workspace", "focus", workspace], 5000);
            if (tab) await this.herdr!.api("tab.focus", { tab_id: tab });
          } catch (e: any) {
            json(502, {
              error: e.code ?? "focus_failed",
              message: "Herdr에서 workspace를 열지 못했습니다.",
            });
            return;
          }
          json(200, { ok: true, workspace_id: workspace, session: "homepage" });
          return;
        }
        if (route === "/api/projects/execute") {
          if (
            Object.keys(input).some(
              (k) =>
                !["project_id", "run_id", "command_id", "action"].includes(k),
            ) ||
            typeof input.run_id !== "string" ||
            !input.run_id ||
            input.run_id.length > 128 ||
            typeof input.command_id !== "string" ||
            !/^[a-zA-Z0-9_-]{8,128}$/.test(input.command_id) ||
            !["start", "resume"].includes(input.action)
          )
            fail(
              "invalid_request",
              "execute requires project_id, run_id, command_id and action:start|resume",
            );
          const result = await projectCli(this.config, "execute", {
            schema_version: 1,
            command_id: input.command_id,
            type: "execute",
            project_id: input.project_id,
            run_id: input.run_id,
            payload: { action: input.action },
          });
          json(200, {
            ...result,
            transport: "broker-cli",
            execution_transport: "herdr-cli",
            session: "homepage",
          });
          return;
        }
        if (
          route === "/api/projects/submit" &&
          (Object.keys(input).some(
            (key) => !["project_id", "engine"].includes(key),
          ) ||
            (input.engine !== undefined && !engines.includes(input.engine)))
        )
          fail(
            "invalid_request",
            "submit accepts project_id and engine: claude | agy",
          );
        const result = await projectCli(
          this.config,
          route === "/api/projects/init" ? "init" : "submit",
          input,
        );
        json(200, {
          ...result,
          transport: "broker-cli",
          execution_transport: "herdr-cli",
          session: "homepage",
        });
      } catch (e: any) {
        json(e.code === "receipt_unknown" ? 502 : 409, {
          error: e.code ?? "invalid_request",
          message: e.code ? e.message : "Invalid JSON request",
        });
      }
      return;
    }
    if (!["GET", "HEAD"].includes(req.method ?? "")) {
      res.setHeader("Allow", "GET, HEAD");
      json(405, { error: "read_only" });
      return;
    }
    const asset = assets.get(route ?? "");
    if (asset) {
      const size = asset.body.length;
      // The studio film is a single local asset. Browsers request a slice
      // for metadata and seeking, even for short silent clips.
      if (asset.type === "video/webm") {
        res.setHeader("Accept-Ranges", "bytes");
        const range = req.method === "GET" && req.headers.range;
        const match = range && /^bytes=(\d*)-(\d*)$/.exec(range);
        if (match && (match[1] || match[2])) {
          const start = match[1]
            ? Number(match[1])
            : Math.max(0, size - Number(match[2]));
          const end =
            match[1] && match[2]
              ? Math.min(size - 1, Number(match[2]))
              : size - 1;
          if (start > end) {
            res.writeHead(416, { "Content-Range": `bytes */${size}` });
            res.end();
            return;
          }
          res.writeHead(206, {
            "Content-Type": asset.type,
            "Content-Range": `bytes ${start}-${end}/${size}`,
            "Content-Length": end - start + 1,
          });
          res.end(asset.body.subarray(start, end + 1));
          return;
        }
      }
      res.writeHead(200, {
        "Content-Type": asset.type,
        "Content-Length": size,
      });
      res.end(req.method === "HEAD" ? undefined : asset.body);
      return;
    }
    if (route === "/api/health") {
      json(200, {
        service: "herdr-homepage-broker",
        session: "homepage",
        read_only: !this.config,
        version: VERSION,
      });
      return;
    }
    if (route === "/api/bootstrap") {
      json(200, {
        session: "homepage",
        version: VERSION,
        projects_root: this.config?.projectsRoot ?? null,
        config_file: process.env.HOMEPAGE_CONFIG || defaultConfigFile(),
        can_submit: !!this.config,
        csrf: this.config ? this.csrf : null,
        stall_after_minutes:
          this.config?.stallAfterMinutes ?? DEFAULT_STALL_MINUTES,
        sample,
        repository: "merong/herdr-homepage-broker",
      });
      return;
    }
    if (route === "/api/showcase") {
      // Landing gallery: produced homepages and their look.py cover shots.
      // Images load through the per-project shots route below.
      try {
        const s = await this.read();
        json(
          200,
          await showcase(s.projects, previewUrl, s.pool?.max_parallel ?? 2),
        );
      } catch {
        json(503, { error: "status_unavailable" });
      }
      return;
    }
    if (route === "/api/engines") {
      // 제작 방식별 사용 가능 여부(약 60초 캐시). A read-only dashboard
      // cannot submit, so both are off there.
      try {
        json(200, { engines: await this.engines() });
      } catch {
        json(503, { error: "engines_unavailable" });
      }
      return;
    }
    if (route === "/api/mcp" || route === "/api/mcp?refresh=1") {
      json(
        200,
        this.mcp.snapshot(req.method === "GET" && route.endsWith("refresh=1")),
      );
      return;
    }
    if (route === "/api/events") {
      if (this.streams.size >= 20) {
        json(503, { error: "stream_limit" });
        return;
      }
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      res.flushHeaders();
      res.write("retry: 2000\n\n");
      this.streams.add(res);
      res.on("close", () => {
        this.streams.delete(res);
        if (!this.streams.size) {
          clearInterval(this.streamTimer);
          this.streamTimer = undefined;
        }
      });
      if (!this.streamTimer)
        this.streamTimer = setInterval(() => {
          void this.broadcast();
        }, 1000);
      void this.broadcast();
      return;
    }
    if (route === "/api/checks" && this.config) {
      if (!this.checks) {
        const c = this.config;
        this.checks = (async () => {
          let herdr;
          try {
            herdr = { available: true, ...(await new Herdr(c).doctor()) };
          } catch (e: any) {
            herdr = { available: false, code: e.code ?? "unavailable" };
          }
          const s = await this.read();
          return {
            version: VERSION,
            session: "homepage",
            broker: {
              available: true,
              execution_enabled: s.execution_enabled,
              storage_fault: s.storage_fault,
              projection_pending: s.projection_pending,
            },
            herdr,
            projects_root: c.projectsRoot,
            mcp: this.mcp.snapshot(),
            engines: await this.engines(),
            // 풀 요약: per engine, how many panes exist, wait and work.
            pool: {
              max_parallel: s.pool?.max_parallel ?? c.maxProjects,
              running: s.pool?.running ?? 0,
              waiting: s.pool?.queue.waiting ?? 0,
              engines: Object.fromEntries(
                (["claude", "agy"] as const).map((e) => {
                  const slots = (s.pool?.slots ?? []).filter(
                    (x) => x.engine === e,
                  );
                  return [
                    e,
                    {
                      configured: s.pool?.engines[e].configured ?? 0,
                      total: slots.length,
                      // The same count as the summary line and `display`:
                      // a pane whose standby agent is not ready is not idle.
                      idle: slots.filter(
                        (x) => x.display === "idle" && !x.project_id,
                      ).length,
                      in_use: slots.filter((x) => x.project_id).length,
                    },
                  ];
                }),
              ),
            },
            skills_count: c.skills.length,
            model: c.model,
            effort: c.effort,
            execution_configured: !!(
              s.execution_enabled &&
              herdr.available &&
              !s.storage_fault
            ),
            note: "MCP 검사는 메인 화면에서 자동 갱신됩니다. 접속 검사로 실제 생성 성공을 보장하지 않습니다.",
          };
        })();
        const pending = this.checks;
        void pending
          .finally(() => {
            if (this.checks === pending) this.checks = undefined;
          })
          .catch(() => {});
      }
      try {
        json(200, await this.checks);
      } catch {
        json(503, { error: "checks_unavailable" });
      }
      return;
    }
    const execution = route?.match(
      /^\/api\/projects\/([a-zA-Z0-9_-]+)\/execution$/,
    );
    if (execution && this.config) {
      try {
        const result = await projectCli(this.config, "readiness", {
          project_id: execution[1],
        });
        json(200, {
          ...result,
          config_file: process.env.HOMEPAGE_CONFIG || defaultConfigFile(),
        });
      } catch (e: any) {
        json(e.code === "unknown_project" ? 404 : 503, {
          error: e.code ?? "execution_check_failed",
          message: e.message,
        });
      }
      return;
    }
    if (await this.poolRoute(route ?? "", req, json)) return;
    if (await this.projectRoute(route ?? "", req, res, json)) return;
    const match = route?.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)\/state$/);
    if (match) {
      try {
        const s = await this.read();
        const p = s.projects.find((p) => p.project_id === match[1]);
        if (!p) {
          json(404, { error: "unknown_project" });
          return;
        }
        json(200, await projectFiles(p));
      } catch (e: any) {
        json(409, {
          error: e.code ?? "projection_unavailable",
          message:
            "프로젝트 JSON이 최신 상태와 일치하지 않습니다. 잠시 후 다시 확인하세요.",
        });
      }
      return;
    }
    if (route !== "/api/status") {
      json(404, { error: "not_found" });
      return;
    }
    // Coalesce readers while the broker is doing an external operation. A hung
    // operation must not accumulate a new queued read on every browser poll.
    try {
      const data = await this.snapshot();
      json(200, data);
    } catch {
      json(503, { error: "status_unavailable" });
    }
  }

  private async engines() {
    if (this.config) return engineView(await engineStatus(this.config));
    const off = (name: (typeof engines)[number], model: string) => ({
      available: false,
      reason: "읽기 전용 화면에서는 제작을 요청할 수 없습니다.",
      label: ENGINE_LABELS[name],
      model,
    });
    return {
      claude: off("claude", "claude-opus-5-5"),
      agy: off("agy", "gemini-4-neon-high"),
    };
  }

  // 새 실행 만들기: {project_id, engine, command_id} becomes the fixed
  // `variant --file -` subcommand's stdin. The new project is queued only;
  // starting it is the usual execute request on its own page.
  private async variantRoute(
    req: http.IncomingMessage,
    json: (code: number, body: unknown) => void,
  ) {
    if (!this.actionAllowed(req)) {
      json(403, { error: "action_token_required" });
      return;
    }
    try {
      let input;
      try {
        input = await readJson(req, 16 * 1024);
      } catch {
        fail("invalid_request", "Invalid variant request");
      }
      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        Object.keys(input).some(
          (k) => !["project_id", "engine", "command_id"].includes(k),
        ) ||
        typeof input.project_id !== "string" ||
        !engines.includes(input.engine) ||
        typeof input.command_id !== "string" ||
        !/^[a-zA-Z0-9_-]{8,128}$/.test(input.command_id)
      )
        fail("invalid_request", "Invalid variant request");
      projectDirectory(this.config!, input.project_id);
      const result = await projectCli(this.config!, "variant", {
        schema_version: 1,
        command_id: input.command_id,
        type: "variant",
        project_id: input.project_id,
        payload: { engine: input.engine },
      });
      json(200, {
        project_id: result.project_id,
        run_id: result.run_id,
        status: result.status,
        request_id: result.request_id,
        engine: result.engine,
        seq: result.seq,
      });
    } catch (e: any) {
      const code = e instanceof Fault ? e.code : "variant_failed";
      // These carry the broker's own fixed Korean sentence (no path in it).
      const own = [
        "engine_unavailable",
        "inputs_missing",
        "variant_id_too_long",
        "variant_folder_unavailable",
      ].includes(code);
      json(code === "receipt_unknown" ? 502 : 409, {
        error: code,
        message: own
          ? e.message
          : (variantErrors[code] ??
            "새 실행을 만들지 못했습니다. 상태를 새로 고친 뒤 다시 확인하세요."),
      });
    }
  }

  // Every browser write: same origin, the bootstrap token and a JSON body.
  private actionAllowed(req: http.IncomingMessage) {
    return (
      req.headers.origin === `http://${req.headers.host}` &&
      req.headers["x-homepage-token"] === this.csrf &&
      req.headers["content-type"]?.split(";")[0] === "application/json"
    );
  }

  // 질문 답변: the answer goes on stdin to the fixed `answer --file -`
  // subcommand, so the broker engine checks it against response_schema exactly
  // as a CLI answer. Only the receipt and a Korean message come back.
  private async answerRoute(
    req: http.IncomingMessage,
    json: (code: number, body: unknown) => void,
  ) {
    if (!this.actionAllowed(req)) {
      json(403, { error: "action_token_required" });
      return;
    }
    try {
      let input;
      try {
        input = await readJson(req, 64 * 1024);
      } catch (e: any) {
        if (e.code === "input_too_large")
          fail("input_too_large", "Answer exceeds 64 KiB");
        fail("invalid_request", "Invalid answer request");
      }
      const fields = [
        "project_id",
        "run_id",
        "request_id",
        "response",
        "command_id",
        "terminal_resolved",
      ];
      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        Object.keys(input).some((k) => !fields.includes(k)) ||
        typeof input.project_id !== "string" ||
        typeof input.run_id !== "string" ||
        !input.run_id ||
        input.run_id.length > 128 ||
        typeof input.request_id !== "string" ||
        !input.request_id ||
        input.request_id.length > 128 ||
        !("response" in input) ||
        typeof input.command_id !== "string" ||
        !/^[a-zA-Z0-9_-]{8,128}$/.test(input.command_id) ||
        !["undefined", "boolean"].includes(typeof input.terminal_resolved)
      )
        fail("invalid_request", "Invalid answer request");
      projectDirectory(this.config!, input.project_id);
      const result = await projectCli(this.config!, "answer", {
        schema_version: 1,
        command_id: input.command_id,
        type: "answer",
        project_id: input.project_id,
        run_id: input.run_id,
        payload: {
          request_id: input.request_id,
          response: input.response,
          ...(input.terminal_resolved === undefined
            ? {}
            : { terminal_resolved: input.terminal_resolved }),
        },
      });
      json(200, {
        request_id: result.request_id,
        status: result.status,
        revision: result.revision ?? null,
        transport: "broker-cli",
        session: "homepage",
      });
    } catch (e: any) {
      // Broker messages are English and may echo schema details; the browser
      // gets a fixed Korean message per code instead.
      const code = e instanceof Fault ? e.code : "answer_failed";
      const [status, message] = answerErrors[code] ?? [
        409,
        "답을 보내지 못했습니다. 상태를 새로 고친 뒤 다시 확인하세요.",
      ];
      json(status, { error: code, message });
    }
  }

  // Concept chat (대화로 만들기): create, send one message or answer, write
  // the documents, stop a reply, read for reload. Replies come from a
  // tool-less headless Claude (src/concept); the result is only a draft that
  // the user sends through init/submit as before. messages/documents answer
  // with one JSON view, or as server-sent events when the request accepts
  // text/event-stream; GET …/stream follows a call that is already running.
  private async conceptRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    [, id, action, aid]: RegExpMatchArray,
    json: (code: number, body: unknown) => void,
  ) {
    if (action?.startsWith("/attachments")) {
      await this.attachmentRoute(req, res, id, aid, json);
      return;
    }
    const allow = !id
      ? ["POST"]
      : !action
        ? ["GET", "HEAD"]
        : action === "/stream"
          ? ["GET"]
          : ["POST"];
    if (!allow.includes(req.method ?? "")) {
      res.setHeader("Allow", allow.join(", "));
      json(405, { error: "method_not_allowed" });
      return;
    }
    const post = req.method === "POST";
    if (post && !this.actionAllowed(req)) {
      json(403, { error: "action_token_required" });
      return;
    }
    const events = (req.headers.accept ?? "").includes("text/event-stream");
    try {
      if (action === "/stream") {
        const view = await this.concepts!.get(id);
        const live = this.concepts!.attach(id);
        await this.conceptStream(req, res, id, async (open) => {
          if (!live) return view;
          open(live);
          return live.done;
        });
        return;
      }
      if (!post) {
        json(200, await this.concepts!.get(id));
        return;
      }
      let input;
      try {
        input = await readJson(req, 32 * 1024);
      } catch (e: any) {
        if (e.code === "input_too_large")
          fail("input_too_large", "요청이 너무 큽니다.");
        fail("invalid_request", "요청 형식이 올바르지 않습니다.");
      }
      if (!id) {
        if (!input || typeof input !== "object" || Object.keys(input).length)
          fail("invalid_request", "새 대화 요청에는 내용을 보내지 않습니다.");
        json(200, await this.concepts!.create());
      } else if (action === "/stop")
        json(200, await this.concepts!.stop(id, input));
      else {
        const call = (open?: (live: Live) => void) =>
          action === "/documents"
            ? this.concepts!.compose(id, input, open)
            : this.concepts!.send(id, input, open);
        if (events) await this.conceptStream(req, res, id, call);
        else json(200, await call());
      }
    } catch (e: any) {
      // Fault messages are written for the user; anything else (file system,
      // spawn) may carry paths, so only a generic message leaves the server.
      const { code, message } = conceptError(e);
      json(conceptStatus[code] ?? 500, { error: code, message });
    }
  }

  // 첨부 파일: POST …/attachments takes the file's bytes as the body (the
  // declared type in Content-Type, the original name percent-encoded in
  // X-Attachment-Name) and answers {id, kind, name, size, width?, height?};
  // GET …/attachments/<aid> serves the bytes with the detected type; DELETE
  // removes a file not sent yet. Writes need the same origin and token as
  // the JSON routes. Files only ever reach the tool-less concept claude.
  private async attachmentRoute(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    id: string,
    aid: string | undefined,
    json: (code: number, body: unknown) => void,
  ) {
    const allow = aid ? ["GET", "HEAD", "DELETE"] : ["POST"];
    if (!allow.includes(req.method ?? "")) {
      res.setHeader("Allow", allow.join(", "));
      json(405, { error: "method_not_allowed" });
      return;
    }
    const write = req.method === "POST" || req.method === "DELETE";
    if (
      write &&
      (req.headers.origin !== `http://${req.headers.host}` ||
        req.headers["x-homepage-token"] !== this.csrf)
    ) {
      json(403, { error: "action_token_required" });
      return;
    }
    try {
      if (req.method === "POST") {
        const type = req.headers["content-type"];
        const bytes = await readBytes(req, sizeLimit(declaredFormat(type)));
        const name = req.headers["x-attachment-name"];
        json(
          200,
          await this.concepts!.upload(
            id,
            type,
            typeof name === "string" ? name : undefined,
            bytes,
          ),
        );
      } else if (req.method === "DELETE")
        json(200, await this.concepts!.removeAttachment(id, aid!));
      else {
        const file = await this.concepts!.attachment(id, aid!);
        res.writeHead(200, {
          "Content-Type":
            file.type === "text/plain"
              ? "text/plain; charset=utf-8"
              : file.type,
          "Content-Length": file.bytes.length,
          "Content-Disposition": "inline",
          // Only this dashboard may embed the user's files.
          "Cross-Origin-Resource-Policy": "same-origin",
        });
        res.end(req.method === "HEAD" ? undefined : file.bytes);
      }
    } catch (e: any) {
      const { code, message } = conceptError(e);
      json(conceptStatus[code] ?? 500, { error: code, message });
    }
  }

  // Server-sent events for one call. Errors before the call starts (origin,
  // token, input, busy, capacity) stay plain JSON responses; after that the
  // stream carries `start` (what has arrived so far), then state / delta /
  // reset / ask / stage, and ends with `view` — after `stopped` or `error`
  // when the call did not finish. A dropped connection leaves the call
  // running; the result is kept for a resend or another GET …/stream.
  private async conceptStream(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    id: string,
    run: (open: (live: Live) => void) => Promise<unknown>,
  ) {
    if (this.conceptStreams >= 20)
      fail("stream_limit", "연결이 너무 많습니다.");
    let opened = false,
      counted = false,
      off: (() => void) | undefined,
      ping: NodeJS.Timeout | undefined;
    // A connection counts toward the limit until it closes, even when the
    // call it followed goes on.
    const release = () => {
      off?.();
      clearInterval(ping);
      if (counted) this.conceptStreams--;
      counted = false;
    };
    const write = (event: string, data: unknown) => {
      if (!res.writableEnded && !res.destroyed)
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    const open = (live?: Live) => {
      if (opened) return;
      opened = true;
      counted = true;
      this.conceptStreams++;
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      ping = setInterval(() => {
        if (!res.writableEnded && !res.destroyed) res.write(": ping\n\n");
      }, 15000);
      if (live) {
        write("start", live.snapshot());
        off = live.listen((e) => write(e.event, e.data));
      }
    };
    res.on("close", release);
    try {
      const view = await run(open);
      open();
      write("view", view);
    } catch (e: any) {
      if (!opened) throw e;
      const { code, message } = conceptError(e);
      // The view is read first so the two events leave together.
      const view = await this.concepts!.get(id).catch(() => null);
      if (code === "concept_stopped") write("stopped", {});
      else write("error", { error: code, message });
      write("view", view);
    } finally {
      release();
      if (opened) res.end();
    }
  }

  // Per-project read routes: terminal mirror, timeline, screenshots, images.
  private async projectRoute(
    route: string,
    req: http.IncomingMessage,
    res: http.ServerResponse,
    json: (code: number, body: unknown) => void,
  ) {
    const m = route.match(
      /^\/api\/projects\/([a-zA-Z0-9_-]+)\/(terminal|events|notes|shots|assets)(\/[^?]*)?(?:\?(.*))?$/,
    );
    if (!m) return false;
    const [, id, kind, rest = "", query = ""] = m;
    const params = new URLSearchParams(query);
    const p = (await this.read()).projects.find((p) => p.project_id === id);
    if (!p) {
      json(404, { error: "unknown_project" });
      return true;
    }
    const r = { run_id: p.run_id, directory: p.directory };
    if (kind === "terminal" && !rest) {
      if (!this.herdr || [...params.keys()].some((k) => k !== "agent")) {
        json(404, { error: "not_found" });
        return true;
      }
      const agent =
        p.agents.find((a) => a.agent_id === params.get("agent")) ??
        p.agents.find((a) => a.role === "pm") ??
        p.agents[0];
      const pane = agent?.herdr.pane_id;
      const base = {
        project_id: id,
        run_id: r.run_id,
        agent_id: agent?.agent_id ?? null,
        pane_id: pane ?? null,
        panes: p.agents
          .filter((a) => a.herdr.pane_id)
          .map((a) => ({ agent_id: a.agent_id, role: a.role })),
      };
      if (!pane || agent.runtime.status === "stopped") {
        json(200, { ...base, available: false, reason: "no_pane" });
        return true;
      }
      if (await this.foreign(pane, agent.herdr.terminal_id)) {
        json(200, { ...base, available: false, reason: "pane_unverified" });
        return true;
      }
      try {
        const text = await this.paneText(pane);
        json(200, {
          ...base,
          available: true,
          text: text.slice(-256 * 1024),
          read_at: new Date().toISOString(),
        });
      } catch (e: any) {
        json(200, {
          ...base,
          available: false,
          reason: e.code ?? "read_failed",
        });
      }
      return true;
    }
    if (kind === "events" && !rest) {
      const before = params.get("before"),
        limit = params.get("limit");
      if (
        [...params.keys()].some((k) => !["before", "limit"].includes(k)) ||
        (before !== null && !/^\d{1,9}$/.test(before)) ||
        (limit !== null && !/^\d{1,3}$/.test(limit))
      ) {
        json(400, { error: "invalid_query" });
        return true;
      }
      json(200, {
        project_id: id,
        run_id: r.run_id,
        ...(await readEvents(r.directory, {
          run_id: r.run_id,
          before: before === null ? undefined : Number(before),
          limit: Math.min(Math.max(Number(limit ?? 200), 1), 500),
        })),
      });
      return true;
    }
    if (kind === "notes" && !rest && !query) {
      json(200, {
        project_id: id,
        run_id: r.run_id,
        notes: await listNotes(r.directory, r.run_id),
      });
      return true;
    }
    if (kind === "shots" && !rest && !query) {
      json(200, {
        project_id: id,
        run_id: r.run_id,
        rounds: await listShots(r.directory, r.run_id),
        assets: await listAssets(r.directory, r.run_id),
      });
      return true;
    }
    // Images: /shots/<run>/<round>/<file> and /assets/<run>/<file>. A `v`
    // cache-buster is the only accepted query.
    const segments = rest.split("/").slice(1);
    if (
      rest &&
      [...params.keys()].every((k) => k === "v") &&
      kind !== "notes" &&
      segments.length === (kind === "shots" ? 3 : 2)
    ) {
      const [run, ...file] = segments;
      const image = /^[a-zA-Z0-9_-]{1,128}$/.test(run)
        ? await resolveImage(
            path.join(
              runDir(r.directory, run),
              kind === "shots" ? "reports/look" : "assets",
            ),
            file,
          )
        : null;
      if (image) {
        res.writeHead(200, {
          "Content-Type": image.type,
          "Content-Length": image.size,
          // URLs carry ?v=<mtime>, so a cached copy is never stale.
          "Cache-Control": params.has("v")
            ? "private, max-age=86400, immutable"
            : "no-store",
        });
        res.end(
          req.method === "HEAD" ? undefined : await fs.readFile(image.file),
        );
        return true;
      }
    }
    json(404, { error: "not_found" });
    return true;
  }

  async close() {
    this.url = null;
    this.mcp.close();
    this.concepts?.close();
    clearInterval(this.streamTimer);
    for (const res of this.streams) res.end();
    this.streams.clear();
    if (!this.server?.listening) return;
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
  }
}
