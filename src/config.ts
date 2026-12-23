import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import {
  AGY_DEFAULTS,
  Config,
  IMAGE_DEFAULTS,
  POOL_MAX,
  agyEffort,
  agyModels,
  agyModes,
  fail,
} from "./contracts/types.js";
// Five panes per engine wait in the homepage session; how many build at once
// is maxProjects, not the pool size.
// `warm` is off by default: the panes are made ahead and hold a shell only;
// an agent is started when a run is seated. Switching it on keeps a standby
// agent in every free pane (it shows that the CLI starts and is logged in).
export const POOL_DEFAULTS = { claude: 5, agy: 5, warm: false };
export const defaultConfigFile = () =>
  path.join(
    process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"),
    "herdr-homepage/config.json",
  );
// Herdr keeps a session's socket under $XDG_CONFIG_HOME/herdr whatever
// HERDR_CONFIG_PATH says (that variable moves the config file only), while
// this broker derives the socket path from HERDR_CONFIG_PATH. When the two
// point at different folders the socket API and the `herdr --session` CLI
// would talk to different sessions: `doctor` says so.
export function herdrPathWarning(env: NodeJS.ProcessEnv = process.env) {
  if (!env.HERDR_CONFIG_PATH) return null;
  const home = path.join(
    env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"),
    "herdr",
  );
  return path.dirname(path.resolve(env.HERDR_CONFIG_PATH)) === home
    ? null
    : "HERDR_CONFIG_PATH 는 Herdr 의 설정 파일만 옮깁니다. Herdr 는 세션 소켓을 XDG_CONFIG_HOME 아래 herdr 폴더에 두므로, 세션을 따로 두려면 XDG_CONFIG_HOME 도 그 상위 폴더로 함께 지정하세요. 지금 조합에서는 브로커의 소켓 호출과 herdr 명령이 서로 다른 세션을 볼 수 있습니다.";
}
export async function config(file?: string): Promise<Config> {
  const root =
    process.env.HOMEPAGE_STATE_DIR ??
    path.join(os.homedir(), ".local/state/herdr-homepage");
  const herdrRoot = process.env.HERDR_CONFIG_PATH
    ? path.dirname(path.resolve(process.env.HERDR_CONFIG_PATH))
    : path.join(
        process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"),
        "herdr",
      );
  let user: any = {};
  if (file) user = JSON.parse(await fs.readFile(file, "utf8"));
  else {
    try {
      user = JSON.parse(await fs.readFile(defaultConfigFile(), "utf8"));
    } catch (e: any) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  if (user.session && user.session !== "homepage")
    fail("session_mismatch", "Only homepage is supported");
  if (user.model && user.model !== "claude-opus-5-5")
    fail("model_mismatch", "Claude Opus 5.5 is required");
  if (user.effort && user.effort !== "high")
    fail("effort_mismatch", "high effort is required");
  const c: Config = {
    stateRoot: path.resolve(root),
    herdrBin: process.env.HERDR_BIN_PATH ?? "herdr",
    socketPath: path.join(herdrRoot, "sessions/homepage/herdr.sock"),
    skills: [],
    allowExecution: true,
    autoStart: false,
    projectsRoot:
      process.env.HOMEPAGE_PROJECTS_ROOT ??
      path.join(os.homedir(), "herdr-homepages"),
    ...user,
    session: "homepage",
    model: "claude-opus-5-5",
    effort: "high",
    maxProjects: user.maxProjects ?? 2,
    maxPreviews: user.maxPreviews ?? 2,
    pool: { ...POOL_DEFAULTS, ...user.pool },
    web: { enabled: true, port: 7318, ...user.web },
    agy: { ...AGY_DEFAULTS, ...user.agy },
  };
  const whole = (v: unknown, min: number, max: number) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
  if (!whole(c.maxProjects, 1, 16) || !whole(c.maxPreviews, 1, 8))
    fail(
      "invalid_config",
      "maxProjects must be an integer 1..16 and maxPreviews an integer 1..8",
    );
  if (
    (user.pool !== undefined &&
      (!user.pool ||
        typeof user.pool !== "object" ||
        Array.isArray(user.pool) ||
        Object.keys(user.pool).some(
          (key) => !["claude", "agy", "warm"].includes(key),
        ))) ||
    !whole(c.pool!.claude, 0, POOL_MAX) ||
    !whole(c.pool!.agy, 0, POOL_MAX) ||
    typeof c.pool!.warm !== "boolean"
  )
    fail(
      "invalid_config",
      `pool accepts claude: 0..${POOL_MAX}, agy: 0..${POOL_MAX} and warm: boolean`,
    );
  // Only the listed Neon models and modes; a typo never becomes a fallback.
  if (
    (user.agy !== undefined &&
      (!user.agy ||
        typeof user.agy !== "object" ||
        Array.isArray(user.agy) ||
        Object.keys(user.agy).some(
          (key) => !["model", "mode", "images"].includes(key),
        ))) ||
    !agyModels.includes(c.agy!.model) ||
    !agyModes.includes(c.agy!.mode)
  )
    fail(
      "invalid_config",
      `agy accepts model: ${agyModels.join(" | ")}, mode: ${agyModes.join(" | ")} and images`,
    );
  // The image server reads 0 as "no limit", so 0 is refused here.
  const images = user.agy?.images;
  const usd = { ...IMAGE_DEFAULTS, ...images };
  if (
    images !== undefined &&
    (!images ||
      typeof images !== "object" ||
      Array.isArray(images) ||
      Object.keys(images).some(
        (key) => !["dailyUsd", "monthlyUsd"].includes(key),
      ) ||
      [usd.dailyUsd, usd.monthlyUsd].some(
        (v) => typeof v !== "number" || !(v > 0 && v <= 1000),
      ))
  )
    fail(
      "invalid_config",
      "agy.images accepts dailyUsd and monthlyUsd, each above 0 and at most 1000",
    );
  if (
    (user.web !== undefined &&
      (!user.web ||
        typeof user.web !== "object" ||
        Array.isArray(user.web) ||
        Object.keys(user.web).some(
          (key) => !["enabled", "port"].includes(key),
        ))) ||
    typeof c.web!.enabled !== "boolean" ||
    !Number.isInteger(c.web!.port) ||
    c.web!.port < 0 ||
    c.web!.port > 65535
  )
    fail(
      "invalid_config",
      "web accepts enabled:boolean and port:0..65535; host is always 127.0.0.1",
    );
  if (
    typeof c.allowExecution !== "boolean" ||
    typeof c.autoStart !== "boolean" ||
    !Array.isArray(c.skills) ||
    c.skills.some((s) => typeof s !== "string" || !path.isAbsolute(s))
  )
    fail(
      "invalid_config",
      "allowExecution and autoStart must be boolean; skills must be absolute paths",
    );
  if (
    c.stallAfterMinutes !== undefined &&
    (!Number.isInteger(c.stallAfterMinutes) ||
      c.stallAfterMinutes < 1 ||
      c.stallAfterMinutes > 120)
  )
    fail("invalid_config", "stallAfterMinutes must be an integer 1..120");
  if (c.mcp) {
    for (const key of [
      "command",
      "generateTool",
      "statusTool",
      "jobIdPath",
      "statusPath",
      "assetPath",
      "statusArgument",
    ] as const)
      if (typeof c.mcp[key] !== "string" || !c.mcp[key])
        fail("invalid_config", `mcp.${key} is required`);
    if (
      !Array.isArray(c.mcp.args) ||
      c.mcp.args.some((a) => typeof a !== "string")
    )
      fail("invalid_config", "mcp.args must be a string array");
  }
  c.stateRoot = path.resolve(c.stateRoot);
  if (typeof c.projectsRoot !== "string" || !path.isAbsolute(c.projectsRoot))
    fail("invalid_config", "projectsRoot must be an absolute path");
  c.projectsRoot = path.resolve(c.projectsRoot);
  c.socketPath = path.resolve(c.socketPath);
  if (
    path.basename(c.socketPath) !== "herdr.sock" ||
    path.basename(path.dirname(c.socketPath)) !== "homepage" ||
    path.basename(path.dirname(path.dirname(c.socketPath))) !== "sessions"
  )
    fail(
      "session_mismatch",
      "Socket must address sessions/homepage/herdr.sock",
    );
  // Explicit skills stay in c.skills; only legacy runs fall back to discovery.
  c.discoveredSkills = c.skills.length ? [] : await discoverHomepageSkills();
  return c;
}
export const claudeRoot = () =>
  process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude");
export const injectedSkills = (
  c: Config,
  mode: "claude-native" | "pm-led" | "legacy",
) =>
  mode === "claude-native" || c.skills.length
    ? c.skills
    : (c.discoveredSkills ?? []);
export async function discoverHomepageSkills(root = claudeRoot()) {
  // Only the homepage skill is selected; unrelated installed skills stay disabled.
  for (const name of ["higgsfield-websites", "higgsfield-website-builder"]) {
    const file = path.join(root, "skills", name, "SKILL.md");
    try {
      if ((await fs.stat(file)).isFile()) {
        await fs.access(file, fs.constants.R_OK);
        return [file];
      }
    } catch {}
  }
  return [];
}
export function actionGuard(c: Config) {
  if (
    process.env.HERDR_SESSION !== "homepage" ||
    (process.env.HERDR_SOCKET_PATH &&
      path.resolve(process.env.HERDR_SOCKET_PATH) !== c.socketPath)
  )
    fail("session_mismatch", "Open this action in the homepage session");
}
// The agy run's model, mode and effort. Config objects built without
// config() (tests) get the defaults.
export const agySettings = (c: Config) => {
  const agy = { ...AGY_DEFAULTS, ...c.agy };
  return { ...agy, effort: agyEffort(agy.model) };
};
export const stateDir = (c: Config) =>
  path.join(c.stateRoot, "sessions/homepage");
export const brokerSocket = (c: Config) =>
  path.join(stateDir(c), "broker.sock");
