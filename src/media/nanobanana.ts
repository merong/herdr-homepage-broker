import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Config, IMAGE_DEFAULTS, Project, fail } from "../contracts/types.js";
import { atomic } from "../storage/store.js";
import { findCommand } from "../agents/studio.js";

const exec = promisify(execFile);

// agy 방식의 이미지: 유료 Gemini API 키로 Nano Banana 3 를 부르는 MCP 서버
// (zhongweili/nanobanana-mcp-server, MIT). 운영자가 `images key` 로 키를
// 등록했을 때만 연결하고, 없으면 agy 내장 도구를 그대로 쓴다.
//
// The version is pinned and its dependencies are resolved as of `before`, so
// a later release never starts by itself. 0.7.0 was compared with its GitHub
// tag file by file (2026-12-23).
export const IMAGE_SERVER = {
  name: "nanobanana",
  package: "nanobanana-mcp-server",
  version: "0.7.0",
  before: "2026-12-20T00:00:00Z",
  model: "gemini-nano-banana-3",
  tier: "nb3",
  tools: ["generate_image", "edit_image"],
} as const;
// What one call may cost without anyone being asked; the PM passes it along.
export const CALL_USD = 0.3;

// Test seams: the uvx lookup and the address the key is checked against.
export const imageTools = {
  find: (): Promise<string | undefined> => findCommand("uvx"),
  api: "https://generativelanguage.googleapis.com",
};

export const imageKeyFile = (c: Pick<Config, "stateRoot">) =>
  path.join(c.stateRoot, "images/gemini-api-key");
export const imageLimits = (c: Config) => ({
  ...IMAGE_DEFAULTS,
  ...c.agy?.images,
});

const KEY = /^[A-Za-z0-9_.-]{20,256}$/;

// The key itself leaves this function only for the server process and the
// check with Google. undefined: none registered.
async function readKey(file: string): Promise<string | undefined> {
  let st;
  try {
    st = await fs.lstat(file);
  } catch (e: any) {
    if (e.code === "ENOENT") return undefined;
    throw e;
  }
  const key =
    st.isFile() && !(st.mode & 0o077) && st.size <= 1024
      ? (await fs.readFile(file, "utf8")).trim()
      : "";
  if (!KEY.test(key))
    fail(
      "image_key_invalid",
      "등록된 나노바나나 API 키 파일을 쓸 수 없습니다. 서버에서 images key 를 다시 실행해 등록하세요.",
    );
  return key;
}

export interface ImageStatus {
  // off: no key, the built-in tool is used as before.
  state: "off" | "ready" | "broken";
  code: string | null;
  reason: string | null;
  uvx?: string;
}

// Never blocks a run: with a broken connection the run uses agy's own tool.
export async function imageStatus(c: Config): Promise<ImageStatus> {
  const broken = (code: string, reason: string): ImageStatus => ({
    state: "broken",
    code,
    reason: `${reason} 그때까지는 agy 내장 이미지 도구(한도가 작음)로 만듭니다.`,
  });
  try {
    if (!(await readKey(imageKeyFile(c))))
      return { state: "off", code: null, reason: null };
  } catch (e: any) {
    return broken(
      "image_key_invalid",
      e.code === "image_key_invalid"
        ? e.message
        : "등록된 나노바나나 API 키 파일을 읽지 못했습니다.",
    );
  }
  const uvx = await imageTools.find().catch(() => undefined);
  if (!uvx)
    return broken(
      "image_server_missing",
      "나노바나나 API 키는 있지만 이미지 서버를 실행할 uvx 가 이 서버에 없습니다. uv 를 설치하세요.",
    );
  return { state: "ready", code: null, reason: null, uvx };
}

const serverArgs = [
  "--exclude-newer",
  IMAGE_SERVER.before,
  "--from",
  `${IMAGE_SERVER.package}==${IMAGE_SERVER.version}`,
  IMAGE_SERVER.package,
];

// agy reads <workspace>/.agents/mcp_config.json, for that folder only; the
// user's global ~/.gemini files are never touched. The entry starts this CLI,
// which adds the key to the server's environment, so the key is in no project
// file and in no argument list.
export interface ImageRoute {
  daily_usd: number;
  monthly_usd: number;
}
export async function connectImages(
  c: Config,
  p: Project,
): Promise<ImageRoute | null> {
  const status = await imageStatus(c);
  const file = path.join(p.directory, ".agents/mcp_config.json");
  let text: string | undefined;
  try {
    text = await fs.readFile(file, "utf8");
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
  let settings: any = {};
  try {
    if (text?.trim()) settings = JSON.parse(text);
  } catch {
    settings = null;
  }
  const map = (v: any) => v && typeof v === "object" && !Array.isArray(v);
  if (
    !map(settings) ||
    (settings.mcpServers !== undefined && !map(settings.mcpServers))
  )
    fail(
      "project_settings_invalid",
      `프로젝트 agy MCP 설정을 읽지 못했습니다: ${file}. JSON을 고치거나 파일을 지운 뒤 다시 실행하세요.`,
    );
  const servers = { ...settings.mcpServers };
  const { dailyUsd, monthlyUsd } = imageLimits(c);
  if (status.state === "ready")
    servers[IMAGE_SERVER.name] = {
      command: process.execPath,
      args: [
        fileURLToPath(new URL("../cli.js", import.meta.url)),
        "images",
        "serve",
        "--state-root",
        c.stateRoot,
        "--project-dir",
        p.directory,
        "--uvx",
        status.uvx!,
        "--daily",
        String(dailyUsd),
        "--monthly",
        String(monthlyUsd),
      ],
      // One picture can take minutes; a call cut short may still be billed.
      timeoutSeconds: 360,
      enabledTools: [...IMAGE_SERVER.tools],
      tools: Object.fromEntries(
        IMAGE_SERVER.tools.map((t) => [t, { eager: true }]),
      ),
    };
  else delete servers[IMAGE_SERVER.name];
  const next = { ...settings, mcpServers: servers };
  if (!Object.keys(servers).length) delete next.mcpServers;
  if (!Object.keys(next).length) {
    if (text !== undefined) await fs.rm(file);
  } else {
    const value = JSON.stringify(next, null, 2) + "\n";
    if (value !== text) await atomic(file, value);
  }
  return status.state === "ready"
    ? { daily_usd: dailyUsd, monthly_usd: monthlyUsd }
    : null;
}

// `images serve`: what the entry above runs, inside the PM's agy. Input and
// output belong to MCP, so nothing is printed here.
export async function serveImages(o: {
  stateRoot: string;
  project: string;
  uvx: string;
  daily: number;
  monthly: number;
}) {
  for (const f of [o.stateRoot, o.project, o.uvx])
    if (!path.isAbsolute(f)) fail("usage", "images serve needs absolute paths");
  // The server reads 0 as "no limit".
  if (!(o.daily > 0) || !(o.monthly > 0))
    fail("usage", "images serve needs spending limits above 0");
  const key = await readKey(imageKeyFile(o));
  if (!key) fail("image_key_missing", "나노바나나 API 키가 없습니다.");
  // One store for every project: its ledger is what the limits count.
  const store = path.join(o.stateRoot, "images/store");
  await fs.mkdir(store, { recursive: true, mode: 0o700 });
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env))
    if (
      !/^(GEMINI|GOOGLE|GCP|GCLOUD|NANOBANANA|FASTMCP|HERDR|HOMEPAGE|PYTHON|LOG)_|^(PYTHON\w*|IMAGE_OUTPUT_DIR|RETURN_FULL_IMAGE)$/.test(
        name,
      )
    )
      env[name] = value;
  const child = spawn(o.uvx, serverArgs, {
    // Not the project: uv and Python would read settings files from there.
    cwd: store,
    stdio: "inherit",
    env: {
      ...env,
      GEMINI_API_KEY: key,
      NANOBANANA_AUTH_METHOD: "api_key",
      NANOBANANA_MODEL: IMAGE_SERVER.tier,
      NANOBANANA_DAILY_BUDGET_USD: String(o.daily),
      NANOBANANA_MONTHLY_BUDGET_USD: String(o.monthly),
      NANOBANANA_ALLOWED_DIRS: o.project,
      NANOBANANA_TASKS: "off",
      NANOBANANA_PREVIEW: "none",
      NANOBANANA_RETENTION_DAYS: "30",
      IMAGE_OUTPUT_DIR: store,
      LOG_LEVEL: "WARNING",
      FASTMCP_CHECK_FOR_UPDATES: "off",
      FASTMCP_SHOW_SERVER_BANNER: "false",
    },
  });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.on(signal, () => child.kill(signal));
  return await new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

// What a person may see: no key, no path.
export async function imageView(c: Config) {
  const { state, code, reason } = await imageStatus(c);
  const { dailyUsd, monthlyUsd } = imageLimits(c);
  return {
    state,
    code,
    reason,
    model: IMAGE_SERVER.model,
    server: `${IMAGE_SERVER.package} ${IMAGE_SERVER.version}`,
    daily_usd: dailyUsd,
    monthly_usd: monthlyUsd,
  };
}

// `images key`: checked with Google first (reading a model's description is
// free), then kept in a file only this account can read.
export async function registerImageKey(c: Config, input: string) {
  const key = input.trim();
  if (!KEY.test(key))
    fail(
      "image_key_invalid",
      "Gemini API 키 형식이 아닙니다. 저장하지 않았습니다.",
    );
  let verified = false;
  let status = 0;
  try {
    status = (
      await fetch(`${imageTools.api}/v1beta/models/${IMAGE_SERVER.model}`, {
        headers: { "x-goog-api-key": key },
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      })
    ).status;
  } catch {}
  if ([400, 401, 403].includes(status))
    fail(
      "image_key_rejected",
      "Google 이 이 API 키를 받지 않았습니다. 키와 키의 사용 제한을 확인하세요. 저장하지 않았습니다.",
    );
  if (status === 404)
    fail(
      "image_model_missing",
      `이 API 키로는 ${IMAGE_SERVER.model} 모델을 쓸 수 없습니다. 저장하지 않았습니다.`,
    );
  if (status === 200) verified = true;
  await atomic(imageKeyFile(c), key + "\n");
  // Downloads the pinned server now, so the first run does not wait for it.
  let server_ready = false;
  const uvx = await imageTools.find().catch(() => undefined);
  if (uvx)
    try {
      const { stdout } = await exec(uvx, [...serverArgs, "--version"], {
        cwd: path.dirname(imageKeyFile(c)),
        timeout: 180_000,
      });
      server_ready = stdout.includes(IMAGE_SERVER.version);
    } catch {}
  return {
    registered: true,
    // false: Google could not be reached; the first picture will tell.
    verified,
    server_ready,
    ...(await imageView(c)),
  };
}

export async function removeImageKey(c: Config) {
  await fs.rm(imageKeyFile(c), { force: true });
  return { registered: false, ...(await imageView(c)) };
}
