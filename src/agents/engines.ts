import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Config, Engine, fail } from "../contracts/types.js";
import { agySettings } from "../config.js";
import { findCommand } from "./studio.js";

const exec = promisify(execFile);

// 제작 방식(engine)을 지금 이 서버에서 쓸 수 있는지. The answer goes to the
// browser, so it holds a label, a model name and a Korean reason only: no
// path, argv, stderr or account detail.
export interface EngineState {
  available: boolean;
  code: string | null;
  reason: string | null;
  label: string;
  model: string;
}
export type Engines = Record<Engine, EngineState>;

export const ENGINE_LABELS: Record<Engine, string> = {
  claude: "Claude Opus 5.5 + Higgsfield",
  agy: "Gemini Neon (agy)",
};

// Seams: tests replace these so no real agy or Herdr binary runs.
export const agyProbe = {
  ttlMs: 60_000,
  // The PM pane starts agy from the login shell, so look there too.
  find: (): Promise<string | undefined> => findCommand("agy"),
  // `agy models` prints one "<id>\t<label>" line per model the account has.
  models: async (bin: string): Promise<string> =>
    (
      await exec(bin, ["models"], {
        cwd: "/",
        timeout: 15_000,
        maxBuffer: 1024 * 1024,
      })
    ).stdout,
  // Help and status texts only; neither talks to a Herdr session.
  herdrKinds: async (c: Config): Promise<string> =>
    (await exec(c.herdrBin, ["agent", "start", "--help"], { timeout: 5000 }))
      .stdout,
  herdrIntegrations: async (c: Config): Promise<string> =>
    (await exec(c.herdrBin, ["integration", "status"], { timeout: 5000 }))
      .stdout,
};

async function probeAgy(c: Config, model: string) {
  const no = (code: string, reason: string) => ({ code, reason });
  let bin: string | undefined;
  try {
    bin = await agyProbe.find();
  } catch {}
  if (!bin)
    return no("agy_missing", "이 서버에 agy 가 설치되어 있지 않습니다.");
  let models: string;
  try {
    models = await agyProbe.models(bin);
  } catch {
    return no(
      "agy_model_missing",
      "agy 의 모델 목록을 읽지 못했습니다. agy 로그인 상태를 확인하세요.",
    );
  }
  const listed = new Set(
    models.split("\n").map((l) => l.trim().split(/\s/)[0]),
  );
  if (!listed.has(model))
    return no(
      "agy_model_missing",
      `agy 계정에서 ${model} 모델을 쓸 수 없습니다. 로그인한 계정의 요금제를 확인하세요.`,
    );
  let kinds = "";
  try {
    kinds = await agyProbe.herdrKinds(c);
  } catch {}
  if (!/possible values:[^\]]*\bagy\b/.test(kinds.replace(/\s+/g, " ")))
    return no(
      "herdr_agy_unsupported",
      "설치된 Herdr 가 agy 실행(--kind agy)을 지원하지 않습니다. Herdr 를 업데이트하세요.",
    );
  // Without the integration Herdr cannot tell working from idle or blocked.
  // Only an explicit "not installed" blocks; an unreadable status does not.
  let integrations = "";
  try {
    integrations = await agyProbe.herdrIntegrations(c);
  } catch {}
  if (/^antigravity-cli[^:\n]*:\s*not installed/m.test(integrations))
    return no(
      "herdr_agy_unsupported",
      "Herdr 의 antigravity-cli 통합이 설치되어 있지 않습니다. 서버에서 herdr integration install antigravity-cli 를 실행하세요.",
    );
  return { code: null, reason: null };
}

let cache: { key: string; at: number; read: Promise<Engines> } | undefined;
export const resetEngines = () => {
  cache = undefined;
};

// One probe per ~minute serves readiness, submit, variant and the web routes.
export function engineStatus(c: Config, fresh = false): Promise<Engines> {
  const { model } = agySettings(c);
  const key = `${c.herdrBin}\0${model}`;
  if (
    !fresh &&
    cache &&
    cache.key === key &&
    Date.now() - cache.at < agyProbe.ttlMs
  )
    return cache.read;
  const read = probeAgy(c, model).then(
    (agy): Engines => ({
      // Claude runs are never gated here; their checks stay in readiness.
      claude: {
        available: true,
        code: null,
        reason: null,
        label: ENGINE_LABELS.claude,
        model: c.model,
      },
      agy: {
        available: !agy.code,
        ...agy,
        label: ENGINE_LABELS.agy,
        model,
      },
    }),
  );
  cache = { key, at: Date.now(), read };
  read.catch(() => {
    if (cache?.read === read) cache = undefined;
  });
  return read;
}

// What the browser gets: the contract's four fields per engine.
export const engineView = (e: Engines) =>
  Object.fromEntries(
    Object.entries(e).map(([name, s]) => [
      name,
      {
        available: s.available,
        reason: s.reason,
        label: s.label,
        model: s.model,
      },
    ]),
  );

// Refuses a submit, variant or launch for an engine this server cannot run.
export async function requireEngine(c: Config, engine: Engine) {
  const state = (await engineStatus(c))[engine];
  if (!state.available)
    fail(
      "engine_unavailable",
      state.reason ?? "이 제작 방식을 지금 쓸 수 없습니다.",
    );
}
