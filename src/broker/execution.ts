import fs from "node:fs/promises";
import { Config, Project, Run, engineOf } from "../contracts/types.js";
import { quiescent, unknown } from "../domain/engine.js";
import { readInputs } from "../storage/store.js";
import { Herdr } from "../herdr/transport.js";
import { injectedSkills } from "../config.js";
import { agyLook, agyPathWarning, agyRun, agyTools } from "../agents/agy.js";
import { imageView } from "../media/nanobanana.js";
import { engineStatus } from "../agents/engines.js";
import { studioPlugin, studioTools } from "../agents/studio.js";
import { extensionStatus } from "../agents/extensions.js";
// Playwright itself is there but its Chromium download is not.
const toolsCode = (tools: { missing: string[] }) =>
  tools.missing.includes("playwright chromium")
    ? "look_browser_missing"
    : "studio_tools_missing";
export async function executionReadiness(
  config: Config,
  p: Project,
  r: Run,
  herdr: Herdr,
  state: { storage_fault: boolean; projection_pending: boolean; slots: number },
) {
  // Answering a paused run's question without a slot moves it to queued, but
  // resume_required stays set until an explicit resume.
  const action =
    r.status === "queued" && !r.resume_required
      ? "start"
      : r.status === "paused" || r.status === "queued"
        ? "resume"
        : null;
  // Lifecycle guards remain enforced, separately from setup checks.
  const blockers: { code: string; detail: string }[] = [];
  if (!action)
    blockers.push({
      code: "project_state",
      detail: "실행 중이거나 종료된 요청입니다.",
    });
  if (r.questions.some((q) => q.status !== "answered"))
    blockers.push({
      code: "input_required",
      detail: "프로젝트의 미응답 질문을 먼저 처리하세요.",
    });
  if (
    unknown(r) ||
    !quiescent(r) ||
    r.agents.some((a) => a.herdr.started && a.runtime.status === "stopped")
  )
    blockers.push({
      code: "reconcile_required",
      detail:
        "이전 실행 결과가 불명확합니다. 기존 에이전트 상태를 대조해야 합니다.",
    });
  let documents = true;
  try {
    await readInputs(r.inputs);
  } catch {
    documents = false;
  }
  const pluginIssues: string[] = [];
  if (!config.allowExecution)
    pluginIssues.push("관리자 설정에서 실행이 중지되어 있습니다.");
  if (state.storage_fault || state.projection_pending)
    pluginIssues.push("프로젝트 상태 저장을 복구해야 합니다.");
  try {
    await herdr.doctor();
  } catch {
    pluginIssues.push(
      "homepage 세션에 연결할 수 없습니다. Herdr 세션을 시작하세요.",
    );
  }
  const mode = r.orchestration?.mode ?? "legacy";
  const engine = engineOf(r);
  // Missing optional studio tools are reported as warnings and never block execution.
  const warnings: { code: string; detail: string }[] = [];
  let images = "";
  if (engine === "agy") {
    // An agy run needs agy itself instead of the Claude plugin, the extension
    // skills and Higgsfield, which are not checked for it.
    const agy = (await engineStatus(config, false, agyRun(config, r).model))
      .agy;
    if (!agy.available)
      blockers.push({
        code: agy.code ?? "engine_unavailable",
        detail: agy.reason ?? "agy 를 지금 쓸 수 없습니다.",
      });
    try {
      if (!(await fs.stat(agyLook())).isFile()) throw new Error("not a file");
    } catch {
      pluginIssues.push(
        "화면 캡처 스크립트(look.py)가 없습니다. 플러그인을 다시 설치하세요.",
      );
    }
    const tools = await studioTools();
    if (tools.warning)
      warnings.push({ code: toolsCode(tools), detail: tools.warning });
    const quoted = agyPathWarning(p, r, await agyTools.python());
    if (quoted) warnings.push({ code: "agy_path_quoted", detail: quoted });
    // Who starts the run sees that its pictures cost money, and how much.
    const image = await imageView(config);
    if (image.state === "ready")
      images = ` · 이미지는 Nano Banana 3 유료 API(전체 프로젝트 합쳐 하루 $${image.daily_usd}, 한 달 $${image.monthly_usd}까지)`;
    else if (image.reason)
      warnings.push({ code: image.code!, detail: image.reason });
  } else if (mode === "claude-native") {
    try {
      await studioPlugin();
    } catch (e: any) {
      pluginIssues.push(e.message);
    }
    const tools = await studioTools();
    if (tools.warning)
      warnings.push({ code: toolsCode(tools), detail: tools.warning });
    const ext = await extensionStatus();
    if (ext.warning)
      warnings.push({ code: "extensions_missing", detail: ext.warning });
  }
  // Why the run stopped, where the person about to resume it reads.
  if (r.resume_required && r.reason === "trust_required")
    warnings.push({
      code: "trust_required",
      detail:
        "프로젝트 폴더의 신뢰 확인이 필요합니다. 이 서버 계정으로 그 폴더에서 claude 를 한 번 실행해 신뢰를 수락한 뒤 다시 재개하세요.",
    });
  if (r.resume_required && r.reason === "pool_reset_failed")
    warnings.push({
      code: "pool_reset_failed",
      detail:
        "제작 pane 을 세 번 연속 초기화하지 못해 멈췄습니다. Herdr homepage 세션의 제작 풀 상태를 확인한 뒤 다시 재개하세요.",
    });
  for (const file of engine === "agy" ? [] : injectedSkills(config, mode)) {
    try {
      if (!(await fs.stat(file)).isFile()) throw new Error("not a file");
      await fs.access(file, fs.constants.R_OK);
    } catch {
      pluginIssues.push("설정된 홈페이지 스킬 파일을 읽을 수 없습니다.");
      break;
    }
  }
  const checks = [
    {
      code: "documents_ready",
      label: "문서 준비",
      ok: documents,
      detail: documents
        ? "prd.md와 design.md의 실행 사본이 준비되었습니다."
        : "문서가 없거나 변경되었습니다. 새 문서 버전을 적용하세요.",
    },
    // An agy run has no Claude plugin: its second check is about agy itself.
    engine === "agy"
      ? {
          code: "engine_ready",
          label: "agy 준비",
          ok: !pluginIssues.length,
          detail: pluginIssues.length
            ? pluginIssues.join(" ")
            : `homepage 연결과 agy 실행 준비 완료 · PM 세션과 실행 지침 자동 준비${images}`,
        }
      : {
          code: "plugin_ready",
          label: "플러그인 준비",
          ok: !pluginIssues.length,
          detail: pluginIssues.length
            ? pluginIssues.join(" ")
            : "homepage 연결과 실행 준비 완료 · PM 세션과 실행 지침 자동 준비",
        },
  ];
  return {
    project_id: p.project_id,
    run_id: r.run_id,
    revision: p.revision,
    status: r.status,
    engine,
    action,
    ready: checks.every((c) => c.ok) && !blockers.length,
    checks,
    blockers,
    warnings,
    slots_used: state.slots,
    max_slots: config.maxProjects,
    waiting_for_slot: state.slots >= config.maxProjects,
    model: engine === "agy" ? agyRun(config, r).model : config.model,
    effort: engine === "agy" ? agyRun(config, r).effort : config.effort,
    note:
      engine === "agy"
        ? "프로젝트 경로·PM 실행 지침·모델은 자동 준비됩니다. agy 로그인과 이미지 생성은 실제 실행 시 확인합니다. 승인 요청이 뜨면 PM 화면에서 직접 처리합니다."
        : "프로젝트 경로·PM 실행 지침·모델·홈페이지 스킬은 자동 준비됩니다. 도구 연결과 모델 인증은 실제 실행 시 확인합니다.",
  };
}
