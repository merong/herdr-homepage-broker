import path from "node:path";
import { Config, Project, Run } from "../contracts/types.js";
import { atomic } from "../storage/store.js";
import { agySettings } from "../config.js";
import { brokerCli, shellQuote } from "./native.js";
import { lookScript, studio, studioPython } from "./studio.js";
import {
  CALL_USD,
  IMAGE_SERVER,
  ImageRoute,
  imageKeyFile,
} from "../media/nanobanana.js";

// agy 방식(agy 터미널 + Gemini Neon)의 PM 시작 인자와 지침.
//
// agy matches an allow rule `command(<prefix>)` against the command word by
// word, literally (checked on agy 1.6.0). A path that needs shell quotes can
// therefore never be pre-approved, so every command line shown to the agy PM
// starts with the same unquoted words as its rule.
export const agyPlain = (s: string) => /^[A-Za-z0-9_/.:@%+=,-]+$/.test(s);
export const agyWord = (s: string) => (agyPlain(s) ? s : shellQuote(s));

const runDirectory = (p: Project, r: Run) =>
  path.join(p.directory, ".herdr/runs", r.run_id);
// look.py is the repository's own script; agy runs it by absolute path.
export const agyLook = () => path.join(studio.dir, lookScript);
// The studio's design standard as plain files: the same skill files the claude
// engine loads through its plugin. agy has no such plugin, so its PM opens them
// by path (2026-12-23: without them its pages came out as boxes and labels).
const skills = () => path.join(studio.dir, "skills");
const references = () => path.join(skills(), "homepage-studio/references");

// Outside the sandbox agy's shell has another PATH, where a bare `python3`
// is a Python without Playwright (seen 2026-12-18). The look command and its
// rule therefore start with the absolute python3 of the PM pane's login
// shell. Test seam.
export const agyTools = { python: () => studioPython() };
// First words of the look command: "<python3> <look.py>". Without a resolved
// python3 it stays the bare name (readiness already warns that it is missing).
export const agyLookWords = (python: string | null) =>
  [python ?? "python3", agyLook()] as const;

// The paths whose commands agy must run without asking. One that needs
// quoting gets no rule (it could not match) and is reported instead.
export function agyPaths(p: Project, r: Run, python: string | null) {
  const cli = path.join(runDirectory(p, r), "broker-cli");
  const [py, look] = agyLookWords(python);
  return {
    cli,
    py,
    look,
    unquotable: [cli, look, py].filter((f) => !agyPlain(f)),
  };
}

// Readiness warning (never a blocker): with such a path the PM is asked to
// approve each broker report or screenshot run in its pane.
export function agyPathWarning(p: Project, r: Run, python: string | null) {
  const { cli, py, look, unquotable } = agyPaths(p, r, python);
  if (!unquotable.length) return null;
  const what = [
    unquotable.includes(cli) ? "보고 명령" : "",
    unquotable.includes(look) || unquotable.includes(py)
      ? "화면 캡처 명령"
      : "",
  ]
    .filter(Boolean)
    .join("과 ");
  return `경로에 공백이나 따옴표가 필요한 문자가 있어 agy 가 ${what}마다 승인을 요청합니다. 승인 요청은 PM 화면에서 직접 처리해야 합니다.`;
}

// Session-only settings: the run's folder is trusted and exactly the two
// commands the PM cannot work without are allowed, plus the two image tools
// when the paid image server is connected. The API key file is denied whether
// or not a key is registered now. Nothing is written to the user's ~/.gemini
// settings, and --dangerously-skip-permissions is never used.
export function agySessionSettings(
  c: Config,
  p: Project,
  r: Run,
  python: string | null,
  images: ImageRoute | null = null,
) {
  const { cli, py, look } = agyPaths(p, r, python);
  return {
    trustedWorkspaces: [p.directory],
    permissions: {
      allow: [
        ...(agyPlain(cli) ? [`command(${cli})`] : []),
        ...(agyPlain(look) && agyPlain(py) ? [`command(${py} ${look})`] : []),
        // Plain skill and reference documents outside the workspace, read only.
        `read_file(${skills()})`,
        ...(images
          ? IMAGE_SERVER.tools.map((t) => `mcp(${IMAGE_SERVER.name}/${t})`)
          : []),
      ],
      deny: [`read_file(${imageKeyFile(c)})`],
    },
  };
}

// The model and effort a run was accepted with (its PM record) and the
// permission mode of the server now. The record wins over the setting: what
// starts is what the checkpoint, agents.json and the dashboard say.
export function agyRun(c: Config, r: Run) {
  const now = agySettings(c),
    pm = r.agents[0];
  return {
    model: pm?.model ?? now.model,
    effort: pm?.effort ?? now.effort,
    mode: now.mode,
  };
}

export const agyArgs = (
  c: Config,
  p: Project,
  r: Run,
  python: string | null,
  images: ImageRoute | null = null,
) => {
  const { model, mode } = agyRun(c, r);
  return [
    "--model",
    model,
    "--mode",
    mode,
    "--settings",
    JSON.stringify(agySessionSettings(c, p, r, python, images)),
  ];
};

// Which tool makes the pictures. The names are what agy calls the server's
// tools; agy's own tool has almost the same name, so both are spelled out.
const tool = (name: string) => `mcp_${IMAGE_SERVER.name}_${name}`;
const imageToolGuide = (dir: string, images: ImageRoute | null) =>
  images
    ? `Make every picture with ${tool("generate_image")} (a new picture) or ${tool("edit_image")} (a change to an existing one). They call Google's paid image API, ${IMAGE_SERVER.model}: about $0.034 for a 1k picture and $0.05 for a 2k one, inside the operator's limits of $${images.daily_usd} a day and $${images.monthly_usd} a month for all projects together. No other image service or download from the web, and not agy's own generate_image except as described below. So think the prompt through before you call, and do not order variants to choose from.
Always pass output_path (${dir}/assets/<name from direction.md>, absolute; the file lands there, nothing to copy) and approved_cost_usd: ${CALL_USD} (the operator approved this much per call; never raise it). Leave n at 1 and model_tier alone. resolution "2k" for a picture shown wider than half the screen, "1k" for the rest; never 4k or 8k. Set aspect_ratio from the place on the page. For the same place, person or object again, and for before/after pairs, pass the earlier files as reference_images (absolute paths, up to 14). An existing file is never overwritten: the answer names the file it wrote.
When a call fails: budget_exceeded, or the tools are missing or unreachable twice in a row, means the rest of the pictures are made with agy's own generate_image tool (it saves outside this project and reports the path; copy the file into ${dir}/assets/). A call that timed out may have been billed, so look in ${dir}/assets/ before you repeat it, and repeat it once at most. Never look for the API key or change .agents/mcp_config.json.
Then`
    : `Use the built-in generate_image tool; no other image service, MCP server or download from the web.
The tool saves each result outside this project and reports its path. Copy that file into ${dir}/assets/ under the name from direction.md. Then`;

// Written to the run folder before agy starts; the first prompt only says
// "read this file", so the long text never enters argv.
export async function agyPrompt(
  c: Config,
  p: Project,
  r: Run,
  python: string | null,
  images: ImageRoute | null = null,
) {
  const dir = runDirectory(p, r);
  const guide = path.join(dir, "homepage-orchestration.md");
  const { model, effort } = agyRun(c, r);
  const cli = agyWord(await brokerCli(c, dir));
  // <preview URL> and <round> stay outside any quoted part.
  const look = `${agyLookWords(python).map(agyWord).join(" ")} <preview URL> ${agyWord(path.join(dir, "reports/look"))}/<round>`;
  const refs = references(),
    std = skills();
  const shared = `# Homepage: one Herdr PM builds the site (agy, Gemini Neon)

Execution engine: agy. Exactly one Herdr pane and one agy session (PM). This execution instruction supersedes older PRD/design wording about separate developer, designer or copywriter agents or panes; product requirements stay authoritative. Model: ${model} (effort ${effort}). No extra Herdr panes, no other agent CLI, no subagents, swarms, background agents or scheduled automations.

## How you work
You (PM) understand the intent, write the Korean copy, generate images, build the site and fix what you see, all in this one session. Write few documents and look at the screen often: judge from screenshots, not from documents. Work in three tasks the broker dispatches one at a time: direction, first-screen, build-out. Target 30 to 45 minutes overall and about 5 minutes for direction.
Finishing early is not a goal. Time left inside the round limits goes into composition, photographs and spacing, not into more text or more boxes.
Three questions decide every judgment:
1. Who is this page for? Does a customer feel "this is about me" from the first screen alone?
2. What is different? Next to other sites of the same trade, is this company recognizable?
3. Why press this CTA? Is the reason on screen right before the button?

## Commands that run outside the sandbox
This session may run shell commands in a sandbox where sockets, the local network and browsers are blocked. The broker CLI (Unix socket), look.py (Chromium) and anything that reaches the localhost preview fail there with a permission error. Run these outside the sandbox from the first try (run_command with BypassSandbox: true):
- ${cli} ... (every broker call)
- ${look.split(" <")[0]} ... (screenshots)
Type each of them exactly as written in this guide and in the task files, starting with the same words and without adding quotes, variables, cd, env prefixes, pipes or && chains: they are pre-approved only in that literal form. If a permission prompt still appears, wait for the operator to answer it in this pane; do not look for another way to run the command. Do not probe the preview with curl or a browser of your own; look.py is the check.

## Inputs and paths
Read immutable PRD ${r.inputs.prd.path} and design ${r.inputs.design.path}. Never edit originals or snapshots. ${r.feedback ? "Feedback: " + r.feedback : ""}
Source app/: ${path.join(p.directory, "app")}. Paths written as reports/... and assets/... resolve under the run directory ${dir}: reports ${dir}/reports/, assets ${dir}/assets/. Never edit meta.json, task.json, agents.json, *-assignment.json or the broker checkpoint; state changes go only through the broker CLI.
Facts (company, prices, numbers, policies, contacts) come only from the inputs; leave out what is missing and invent nothing. Reviews, ratings, customer counts and client logos appear only if the inputs have them. Fixed brand elements (real logo, CI colors, named typefaces) are used as given. design.md sections "## 화면 구조" and "## 서체" are decisions to follow; other color, layout and motion wording is a mood suggestion. Do not ask about taste; a broker question is only for a blocked run (permissions, contradictory inputs).

## Design standard (plain files, read only)
These files are the design standard of this studio, for this engine as well. Open each one in full with your file viewer at the stage named here, before you decide or write anything of that stage. Do not work from memory of similar rules, and do not name a technique in a verdict from a file you have not opened in this run.
- direction: ${std}/homepage-studio/SKILL.md (how to judge a screen), ${std}/design-taste/SKILL.md (design read, three dials, AI tells, pre-flight check), ${refs}/korean-layouts.md (Korean first-screen structures A, B, C and the per-trade table)
- first-screen: ${std}/high-end-visual-design/SKILL.md, ${std}/frontend-design/SKILL.md (material, spacing, type and motion craft), ${refs}/images.md (before the first image), ${refs}/korean.md (before any font CSS: copy rules, type scale, fixed webfont addresses), ${refs}/motion.md
- build-out: design-taste sections 9 and 14 once more, before the first look round
Reading them in this run:
- Where a file says to load a skill, open that file instead. Extension skills stay unread, as homepage-studio says.
- Work the files give to a subagent or helper agent (image batches, SEO, security) is your own work here.
- Where images.md names another image service, its models or job IDs, use the tool named under "Images" below. Everything else in it applies: what to decide per image, one style block at the end of every prompt, an earlier image as the reference for a repeated subject (when the tool takes input images), before/after pairs made from one image, checking each original, web copies.
- This guide decides commands, paths, task order, round limits and delivery.
On conflict: the inputs and this guide, then homepage-studio and its references, then design-taste, then high-end-visual-design and frontend-design. The structure from design.md "## 화면 구조", else from the korean-layouts.md table, overrides every layout habit; a left/right split hero is not the default. From high-end-visual-design take material, shadow, button states, easing and spacing only: no floating island menu, no Editorial Split, no Bento, no pill label above headings, no Double-Bezel shell around everything. Copy the address of the chosen typeface from korean.md into <head> as written; no other font or address.

## Habits that got earlier pages of this engine rejected
Look for these in every screenshot. Each one stays only with a reason in that round's verdict.
- Everything in a bordered or tinted box: cards for text, boxes inside boxes, a box around a photo with its caption. Group with space, alignment, size and one hairline instead. A box is for something the visitor operates (calculator, form) or really compares.
- A small label, chip, badge or ruler line above the heading of section after section. At most one section in three has one.
- The same section header again and again: large heading on the left, small explaining paragraph on the right.
- Three equal cards in a row, 2x2 grids of equal tiles, strips of four small facts, an accent stripe on the edge of a box.
- Everything at one weight and in small type. Pick the one thing a section must prove, make it large, and cut the rest. Body text is 16px or more; captions are few.
- Neighbouring sections with the same composition. Over a page of six or more sections use at least four different ones, and give at least two sections a photograph that runs to a screen edge or takes more than half the width.
- A dark layer over the whole hero photograph. Darken only the area behind the copy, or place the copy on a calm part of the picture.
- A diagram, floor plan, blueprint, icon or gradient standing where a photograph was asked for.

## 1. direction
Open the direction files of the design standard first. Write only reports/direction.md, at most 45 lines apart from the image list:

# <회사> 방향
고객: … / 제공물: … / 원하는 행동: …
## 세 질문 — one line per question
## 가져올 성격 — 2 or 3 traits from the references or the trade, what and why
## 화면 구조 — type (A·B·C·분할) and its source (design.md or the table), header (logo place, GNB items), first screen (photo, copy position, button), one line each
## 섹션 — section name: its one job / its composition in a few words (what is large, where the photo sits, boxed or not); only what the message needs, and no two neighbours alike
대표 장면: the one scene that shows this company's difference best, and how it sets size, order and spacing
서명 세부: one small detail only this company would have, and where it goes
## 이미지 — file name: where it goes, what it shows, ratio (additions beyond the inputs end with "추가: reason")
합계: N장 (입력 목록 M장 + 추가 K장)
## 시각 방향 — color, typefaces (heading/body and source), motion idea, one line each
판독: <the design read of design-taste 0.B in one line> / 다이얼 V·M·D
## 조정한 입력 — a changed mood suggestion and why, one line

No research document, copy deck or wireframe. Copy is written on the page and refined there.

## 2. first-screen
1. Open the first-screen files of the design standard. Then generate the 2 or 3 images the hero and one signature section need (see Images) and open each file yourself.
2. Set up a static site. The stack is free (plain HTML/CSS/JS or a static build such as Vite); once chosen, the build output directory does not change.
3. Finish the hero and one signature section to delivery quality with real copy, images and motion. Do not build the other sections yet.
4. As soon as the first screen renders, start the preview (preview-start in the task file) and keep it serving until the run ends.
5. Look (round 1). Open desktop.png and mobile.png and judge by the three questions. The first screen must match direction's structure (type, header, GNB); if the look summary's "first screen" line differs from direction, fix the structure first. Go through "Habits that got earlier pages of this engine rejected" on the full page, not only the first screen. If the screen would still work with another company name and photo, make the signature scene visible in the composition. If something fails, fix it and look once more as round 2. At most 2 rounds in this task.
6. Each round, write reports/look/<round>/verdict.md in 3 to 5 lines. The first line is "구조: <유형>(direction과 같음/다름) / 서체: <제목>·<본문>", then the answers to the three questions and what you fixed.
If the direction was wrong, change it here; later tasks do not change it much.

## 3. build-out
1. Generate every remaining image in direction.md before you lay out the sections that show them.
2. Build the remaining sections, interactions and motion. Features the inputs ask for (forms, calculators) must really work.
3. Write the head yourself: title, description, Open Graph basics, lang="ko", one h1, an h2 per section, image alt text, a favicon and robots.txt from local files. Write what you did in reports/seo.md.
4. Read your own source once for safety: no secrets or tokens, no external scripts, icons or images, no inline event handlers that take user input into HTML, forms that send nothing unless the inputs say so. Fix what you find and write reports/security.md.
5. Look from round 3, at most 3 rounds. Read the full pages through parts/ from top to bottom. Check the three questions, each section's job, readability at 390px and issues.json, and fix. Sections the look summary lists under "sections" (content span under 0.6 at 1440, empty blocks) are re-edited to fit their information, or the intent goes into the verdict. Run one round with --reduced-motion. "issues 0" and "empty block none" only mean there is no technical fault; they never pass a page. One round is the pre-flight check of design-taste section 14 on the screenshots: write the items that failed in that round's verdict, and fix them. In every round name the weakest section of the page and change its composition, not only its spacing. In one round also compare each important original with its place on the page, read the longest stretch of similar blocks in one go, and change the main numeric input quickly back and forth.
6. After everything is fixed, run look once more with final as <round>. It is the delivery evidence; change nothing after it.
7. Write reports/notes.md: sections built; images (file, purpose, additions and why, failures); motion used; typefaces and licenses; the final answers to the three questions; the pre-flight items that failed and how you fixed them; what reports/seo.md and reports/security.md fixed and left; remaining limits and what you could not check.

## What the screen must show
- The 390px phone screen is finished first: who it is for, what the company does and the action are on the first screen, and the CTA is within thumb reach.
- Each section is a different scene that comes from its job, on an orderly grid with few left edges and a fixed spacing scale.
- The most important evidence takes the most visual weight. Images carry information; no image is used twice without a reason.
- Links, buttons, forms and calculators work. A demo form shows the wording the inputs give.
- The only external runtime request is a webfont from korean.md. No horizontal overflow, no console errors.
- Accessibility basics: alt text, form labels, keyboard focus, sufficient contrast, reduced-motion support. The first-screen copy (h1, price, CTA) is visible within a second, without JavaScript and with reduced motion.

## Look loop
Run outside the sandbox (BypassSandbox: true), with this exact python3 path and no other interpreter: ${look} (add --reduced-motion when a step asks). It writes desktop.png, desktop-full.png, mobile.png, mobile-full.png, parts/ slices of the full pages and issues.json, and prints a short summary. Open the screenshots and judge them yourself; fix what you see rather than writing long reports. If look.py says Playwright is missing, do not install it; send one progress report saying screenshots are unavailable and continue with the checks you can run.

## Preview
Start the preview in the first-screen task as soon as the first screen renders, and keep it serving the final source until the run ends. Only the broker starts it (preview-start); do not leave a server of your own running.

## Images
Image count follows the inputs, not a budget: if the PRD or design lists image scenes, generate every listed scene; if it states a count or a limit, follow it. Without a list or count, the direction.md image list sets the count. Add one beyond the list only when the page needs it, with the reason in direction.md and notes.md; generate fewer only after an "이미지 없이 완성" answer (below). Safety ceiling: at most 30 generations in a run, retries included; if the plan already exceeds 30, ask one execution_choice question at direction before generating, otherwise before the 31st. No video unless the inputs ask for one. No text or logos inside images unless the inputs ask.
${imageToolGuide(dir, images)} crop, resize or convert it with local tools for the page (the site's own copies live under app/). Open every image you place. Record each one in ${dir}/assets/media-receipts.json (file, purpose, placement, model, status, sha256). Never fabricate a result. If the feedback names image files of an earlier run of this project, copy them into ${dir}/assets/, open and judge them like new ones, record them with status "reused" and their source path, and generate only what is missing or does not hold up.
A photograph the inputs list is never replaced by a diagram, SVG, CSS drawing, icon or text box, and the page is not delivered without it on your own decision. When ${images ? "agy's own tool, too," : "the tool"} answers with a quota or capacity error (429, RESOURCE_EXHAUSTED, 503), do not keep retrying: record the attempt as failed with its reason, finish the work of this task that does not need the missing files, then send one execution_choice question in Korean that names the missing pictures and the reset time the tool gave, with response_schema {"type":"string","enum":["이어서 생성","이미지 없이 완성"]}, and return. On "이어서 생성" generate the missing files and go on. On "이미지 없이 완성" recompose those sections around their copy and the photographs you have, still without a stand-in drawing.

## Delivery
Deliver local source + localhost preview + user review. Do not deploy, host, publish or create source archives. Do not install skills, plugins, MCP servers or packages outside app/. Do not repeat answered intake questions.
`;
  // homepage-orchestration.md is an operator copy; the PM reads the guide
  // once, inside pm-instructions.md.
  await atomic(guide, shared);
  return `You are the sole Herdr PM and the only agent session that builds this homepage. Read the guide below; it is complete here, so do not open its copy homepage-orchestration.md. Do not send team-create; this run has no separate Herdr workers.
${shared}
PM broker protocol: call the broker only through the run's broker-cli wrapper (it already holds node, the CLI path and its fixed socket; it takes no --socket override), outside the sandbox. Commands below start with its path; type them as written and replace only the <placeholder>: ${cli} report --file <JSON command file>. Call that path directly every time; do not keep it in a shell variable. Each dispatched task supplies pm-assignment.json with this PM's agent_id/token, and its task file has complete report envelopes for that assignment. Only PM uses its agent_id/token, project/run, task, attempt and assignment_id. Fresh command_id/event_id UUIDs for every new report and strictly increasing sequence, above the last one the broker accepted; resend an unchanged file (same command_id and content) only to re-check a report whose result you did not see. Kinds: plan (initial plan task only), progress/result, completed/result, failed/result, question/question_kind/question/response_schema. Question kinds: execution_choice, requirements_change, terminal_action.
Send plan directly after reading inputs: the three tasks (direction, first-screen, build-out) exactly as the plan task file lists them. Any task may write under app/, assets/ or reports/; roles are display labels. Tasks are dispatched to this same PM one at a time; do only the current assignment. After a plan, completed or question report, return and wait for the next broker task.
Report milestones with progress: direction set, images generated, first screen visible, each look round result, preview ready. Do not send timer-based reports. The web UI shows only this PM's Herdr runtime and these reports.
Include payload.active_roles in progress reports so the dashboard can show the work underway: the complete set of current activities, not the ones that just finished. The labels describe your own work; they do not authorize more agents.
PM alone starts preview: ${cli} preview start --file <json> with type preview-start and argv (program and arguments, {port} placeholder, bind 127.0.0.1), project/run and agent_id/token. Broker decides overall review_pending: every task completed, preview ready and this session idle.
`;
}
