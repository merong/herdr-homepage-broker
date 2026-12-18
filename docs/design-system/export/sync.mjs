// 재사용 토큰 패키지를 원본(src/web/public/tokens.css)에서 만들고 대조합니다.
//
//   node docs/design-system/export/sync.mjs build   # tokens.css · tokens.json · typography.css 생성
//   node docs/design-system/export/sync.mjs check   # 디스크의 세 파일을 원본과 대조(다르면 exit 1)
//
// 의존성이 없습니다(Node 내장 모듈만). check는 build가 쓴 값을 믿지 않고 세 파일을
// 디스크에서 다시 읽어 원본과 비교합니다.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const SOURCE = "src/web/public/tokens.css";
const out = (name) => path.join(here, name);

// 내보내지 않는 원본 토큰: 랜딩의 하늘 장면 팔레트(제품 고유).
const EXCLUDED = ["--sky", "--cloud", "--lemon"];

// 테마별 값이 있는 토큰의 묶음(의미 역할). 순서는 원본 선언 순서를 따릅니다.
const THEMED = {
  color: {
    background: [
      "--bg-window",
      "--bg-toolbar",
      "--bg-sidebar",
      "--bg-content",
      "--bg-panel",
    ],
    surface: [
      "--surface-1",
      "--surface-2",
      "--surface-3",
      "--surface-pop",
      "--field-bg",
      "--code-bg",
      "--seg-bg",
      "--seg-on",
    ],
    border: ["--border", "--border-strong", "--separator"],
    text: ["--text-1", "--text-2", "--text-3"],
    accent: [
      "--accent",
      "--accent-fill",
      "--accent-text",
      "--accent-tint",
      "--on-accent",
      "--focus-ring",
      "--sel-bg",
      "--row-hover",
    ],
    "status-attn": [
      "--attn-text",
      "--attn-solid",
      "--attn-fill",
      "--attn-border",
      "--on-attn",
    ],
    "status-danger": [
      "--danger-text",
      "--danger-solid",
      "--danger-btn",
      "--danger-fill",
      "--danger-border",
    ],
    "status-ok": ["--ok-text", "--ok-solid", "--ok-fill", "--ok-border"],
    overlay: ["--scrim"],
    syntax: ["--hl-k", "--hl-s", "--hl-n", "--hl-c", "--hl-p"],
    terminal: [
      "--term-bg",
      "--term-line",
      "--term-fg",
      "--term-strong",
      "--term-dim",
      "--term-green",
      "--term-yellow",
      "--term-red",
      "--term-blue",
      "--term-magenta",
      "--term-cyan",
    ],
  },
  shadow: {
    shadow: ["--shadow-1", "--shadow-2", "--shadow-pop", "--shadow-sticky"],
  },
};
// 테마와 무관한 토큰(:root).
const STATIC = {
  space: ["--sp-1", "--sp-2", "--sp-3", "--sp-4", "--sp-5", "--sp-6", "--sp-8"],
  radius: [
    "--r-xs",
    "--r-sm",
    "--r-ctl",
    "--r-md",
    "--r-card",
    "--r-lg",
    "--r-xl",
    "--r-pill",
  ],
  duration: ["--dur-1", "--dur-2", "--dur-3"],
  easing: ["--ease-out", "--ease-std"],
  size: [
    "--toolbar-h",
    "--panel-header-h",
    "--tab-header-h",
    "--section-head-h",
    "--row-min-h",
    "--sidebar-w",
    "--inspector-w",
    "--term-h",
  ],
  font: ["--font-display", "--font-ui", "--font-mono"],
};
const TYPE_CLASSES = [
  "display",
  "title",
  "heading",
  "body",
  "ui",
  "small",
  "meta",
  "caption",
  "micro",
  "code",
  "code-sm",
  "code-badge",
];

const norm = (s) => s.replace(/\s+/g, " ").trim();

// CSS 한 파일을 [{selectors: [...], decls: Map(name → value)}]로 읽습니다.
// 중첩 규칙(@media 등)이 없는 파일만 다룹니다.
function parse(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  if (/@/.test(text)) throw new Error("at-rule은 다루지 않습니다");
  const rules = [];
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = new Map();
    for (const d of m[2].split(";")) {
      const i = d.indexOf(":");
      if (i < 0) continue;
      decls.set(norm(d.slice(0, i)), norm(d.slice(i + 1)));
    }
    rules.push({ selectors: m[1].split(",").map(norm), decls });
  }
  return rules;
}

// 원본·내보낸 CSS에서 { light, dark, base, classes }를 뽑습니다.
function model(css) {
  const m = { light: new Map(), dark: new Map(), base: new Map(), classes: {} };
  for (const r of parse(css)) {
    const sel = r.selectors;
    if (sel.includes('[data-theme="light"]'))
      for (const [k, v] of r.decls) m.light.set(k, v);
    else if (sel.includes('[data-theme="dark"]'))
      for (const [k, v] of r.decls) m.dark.set(k, v);
    else if (sel.length === 1 && sel[0] === ":root")
      for (const [k, v] of r.decls) m.base.set(k, v);
    else if (sel.length === 1 && sel[0].startsWith("."))
      m.classes[sel[0].slice(1)] = Object.fromEntries(r.decls);
    else throw new Error(`모르는 선택자: ${sel.join(", ")}`);
  }
  return m;
}

const source = () => model(fs.readFileSync(path.join(root, SOURCE), "utf8"));
const themedNames = () =>
  Object.values(THEMED).flatMap((g) => Object.values(g).flat());
const staticNames = () => Object.values(STATIC).flat();

function build() {
  const src = source();
  const commit = execFileSync(
    "git",
    ["log", "-1", "--format=%h", "--", SOURCE],
    { cwd: root, encoding: "utf8" },
  ).trim();
  const head = `/* Homepage Broker 디자인 토큰 — 재사용 묶음.
   원본: ${SOURCE} (${commit}). docs/design-system/export/sync.mjs build가 만든 파일이니
   직접 고치지 말고 원본을 고친 뒤 다시 만드세요. 뺀 것: ${EXCLUDED.join(", ")}(랜딩 하늘 팔레트).
   테마는 <html data-theme="light|dark">로 고릅니다. 속성이 없으면 라이트입니다. */\n`;
  const block = (selector, scheme, map) =>
    `${selector} {\n${scheme ? `  color-scheme: ${scheme};\n` : ""}${[...map]
      .map(([k, v]) => `  ${k}: ${v};`)
      .join("\n")}\n}\n`;
  const pick = (from, names) =>
    new Map(
      names.map((n) => {
        if (!from.has(n)) throw new Error(`원본에 없는 토큰: ${n}`);
        return [n, from.get(n)];
      }),
    );
  fs.writeFileSync(
    out("tokens.css"),
    head +
      block(
        ':root,\n[data-theme="light"]',
        "light",
        pick(src.light, themedNames()),
      ) +
      block('[data-theme="dark"]', "dark", pick(src.dark, themedNames())) +
      block(":root", null, pick(src.base, staticNames())),
  );

  const json = {
    $description:
      "Homepage Broker 디자인 토큰(재사용 묶음). tokens.css와 같은 값입니다.",
    source: { file: SOURCE, commit },
    themes: ["light", "dark"],
    themeAttribute: "data-theme",
    excluded: EXCLUDED,
  };
  for (const [kind, groups] of Object.entries(THEMED)) {
    json[kind] = {};
    for (const [group, names] of Object.entries(groups)) {
      const target =
        kind === "shadow" ? json[kind] : (json[kind][group] = {});
      for (const n of names)
        target[n.slice(2)] = {
          var: n,
          light: src.light.get(n),
          dark: src.dark.get(n),
        };
    }
  }
  for (const [kind, names] of Object.entries(STATIC)) {
    json[kind] = {};
    for (const n of names)
      json[kind][n.slice(2)] = { var: n, value: src.base.get(n) };
  }
  json.typography = {};
  for (const c of TYPE_CLASSES) {
    if (!src.classes[c]) throw new Error(`원본에 없는 글자 단계: .${c}`);
    json.typography[c] = { class: `.${c}`, ...src.classes[c] };
  }
  fs.writeFileSync(out("tokens.json"), JSON.stringify(json, null, 2) + "\n");

  fs.writeFileSync(
    out("typography.css"),
    `/* Homepage Broker 글자 단계 클래스(선택). 원본: ${SOURCE} (${commit}).
   tokens.css의 --font-ui·--font-mono가 필요합니다. 클래스 이름이 흔하니(.body·.title·.small 등)
   다른 앱에서는 범위를 좁히거나 이름을 바꿔 쓰세요. sync.mjs build가 만든 파일입니다. */\n` +
      TYPE_CLASSES.map(
        (c) =>
          `.${c} {\n${Object.entries(src.classes[c])
            .map(([k, v]) => `  ${k}: ${v};`)
            .join("\n")}\n}\n`,
      ).join(""),
  );
  console.log(
    `만듦: tokens.css · tokens.json · typography.css (원본 ${commit})`,
  );
}

function check() {
  const src = source();
  const css = model(fs.readFileSync(out("tokens.css"), "utf8"));
  const type = model(fs.readFileSync(out("typography.css"), "utf8"));
  const json = JSON.parse(fs.readFileSync(out("tokens.json"), "utf8"));
  const bad = [];
  let compared = 0;
  const same = (where, name, got, want) => {
    compared++;
    if (got !== want)
      bad.push(`${where} ${name}: ${JSON.stringify(got)} ≠ 원본 ${JSON.stringify(want)}`);
  };

  // 1. 내보낸 CSS의 모든 값이 원본과 같다(테마별).
  for (const theme of ["light", "dark", "base"])
    for (const [k, v] of css[theme])
      if (k !== "color-scheme") same(`tokens.css[${theme}]`, k, v, src[theme].get(k));
  for (const theme of ["light", "dark"])
    same(
      `tokens.css[${theme}]`,
      "color-scheme",
      css[theme].get("color-scheme"),
      src[theme].get("color-scheme"),
    );

  // 2. 원본의 모든 토큰이 내보내졌거나, 빼기로 한 목록에 있다.
  const exported = {
    light: new Set(css.light.keys()),
    dark: new Set(css.dark.keys()),
    base: new Set(css.base.keys()),
  };
  const missing = [];
  for (const theme of ["light", "dark", "base"])
    for (const k of src[theme].keys())
      if (!exported[theme].has(k) && !EXCLUDED.includes(k))
        missing.push(`${theme} ${k}`);
  if (missing.length) bad.push(`내보내지 않은 원본 토큰: ${missing.join(", ")}`);
  for (const k of EXCLUDED)
    for (const theme of ["light", "dark", "base"])
      if (exported[theme].has(k)) bad.push(`빼기로 한 토큰이 들어 있음: ${k}`);

  // 3. tokens.json의 모든 값이 원본과 같고, CSS와 같은 토큰 집합이다.
  const seen = { themed: new Set(), base: new Set() };
  const walk = (node) => {
    if (node && typeof node === "object" && typeof node.var === "string") {
      if ("value" in node) {
        seen.base.add(node.var);
        same("tokens.json", node.var, node.value, src.base.get(node.var));
      } else {
        seen.themed.add(node.var);
        same("tokens.json[light]", node.var, node.light, src.light.get(node.var));
        same("tokens.json[dark]", node.var, node.dark, src.dark.get(node.var));
      }
      return;
    }
    if (node && typeof node === "object")
      for (const [k, v] of Object.entries(node))
        if (k !== "typography" && k !== "source") walk(v);
  };
  walk(json);
  const diff = (a, b) => [...a].filter((x) => !b.has(x));
  const cssThemed = new Set([...css.light.keys()].filter((k) => k !== "color-scheme"));
  for (const [label, a, b] of [
    ["CSS에만 있음(테마)", cssThemed, seen.themed],
    ["JSON에만 있음(테마)", seen.themed, cssThemed],
    ["CSS에만 있음(:root)", exported.base, seen.base],
    ["JSON에만 있음(:root)", seen.base, exported.base],
    ["다크에 없음", cssThemed, new Set(css.dark.keys())],
  ])
    if (diff(a, b).length) bad.push(`${label}: ${diff(a, b).join(", ")}`);
  if (JSON.stringify(json.excluded) !== JSON.stringify(EXCLUDED))
    bad.push("tokens.json excluded 목록이 다름");

  // 4. 글자 단계: typography.css와 tokens.json이 원본 클래스와 같다.
  for (const c of Object.keys(src.classes)) {
    const want = src.classes[c];
    const fromCss = type.classes[c];
    const { class: cls, ...fromJson } = json.typography?.[c] ?? {};
    if (!fromCss || !json.typography?.[c]) {
      bad.push(`글자 단계 .${c}가 빠짐`);
      continue;
    }
    if (cls !== `.${c}`) bad.push(`typography.${c}.class`);
    for (const k of new Set([...Object.keys(want), ...Object.keys(fromCss), ...Object.keys(fromJson)])) {
      same(`typography.css .${c}`, k, fromCss[k], want[k]);
      same(`tokens.json typography.${c}`, k, fromJson[k], want[k]);
    }
  }
  for (const c of Object.keys(type.classes))
    if (!src.classes[c]) bad.push(`원본에 없는 글자 단계: .${c}`);

  const count = (m) => [...m.keys()].filter((k) => k !== "color-scheme").length;
  console.log(
    `원본 토큰: 라이트 ${count(src.light)} · 다크 ${count(src.dark)} · :root ${count(src.base)} · 글자 단계 ${Object.keys(src.classes).length}`,
  );
  console.log(
    `내보냄:   라이트 ${count(css.light)} · 다크 ${count(css.dark)} · :root ${count(css.base)} · 글자 단계 ${Object.keys(type.classes).length} (뺀 것 ${EXCLUDED.join(", ")})`,
  );
  console.log(`비교한 값 ${compared}개, 다른 값 ${bad.length}개`);
  if (bad.length) {
    for (const b of bad) console.error(`  ✗ ${b}`);
    process.exit(1);
  }
  console.log("일치: 내보낸 파일의 값이 원본과 모두 같습니다.");
}

const cmd = process.argv[2];
if (cmd === "build") build();
else if (cmd === "check") check();
else {
  console.error("사용법: node docs/design-system/export/sync.mjs build|check");
  process.exit(2);
}
