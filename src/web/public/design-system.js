// The living style guide at /design-system. Token names and values are read
// from the stylesheets the app itself serves (tokens.css, the chat kit) and the
// icon set from icons.js, so the page follows the app. It is a static page: it
// sends nothing and reads no broker state.
(() => {
  const page = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  // Same drawing as the dashboard shell (app.js `icon`).
  function icon(name, cls = "icon icon-sm") {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", cls);
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    for (const [tag, attrs] of window.BrokerIcons?.[name] ?? []) {
      const child = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
      svg.append(child);
    }
    return svg;
  }
  document.querySelectorAll("[data-icon]").forEach((node) => {
    const svg = icon(
      node.dataset.icon,
      node.dataset.iconClass ??
        (node.classList.contains("icon-btn") ? "icon" : "icon icon-sm"),
    );
    // A note takes its icon as a direct child (app.js builds it that way).
    if ("iconBare" in node.dataset) node.replaceWith(svg);
    else node.prepend(svg);
  });

  // ---- reading the stylesheets ----
  function sheet(path) {
    for (const s of document.styleSheets)
      if (s.href && new URL(s.href).pathname === path) return s;
    return null;
  }
  function walk(rules, visit) {
    for (const rule of rules) {
      if (rule.selectorText !== undefined) visit(rule);
      if (rule.cssRules?.length) walk(rule.cssRules, visit);
    }
  }
  function customProps(style) {
    const names = [];
    for (let i = 0; i < style.length; i++)
      if (style[i].startsWith("--")) names.push(style[i]);
    return names;
  }
  const value = (name, scope = page) =>
    getComputedStyle(scope).getPropertyValue(name).trim().replace(/\s+/g, " ");
  const isColor = (v) => Boolean(v) && CSS.supports("color", v);

  // Values are painted again whenever the theme changes.
  const live = [];
  const refresh = () => live.forEach((paint) => paint());

  function copyButton(text) {
    const b = el("button", "btn btn-ghost btn-xs mono ds-copy", text);
    b.type = "button";
    b.dataset.copy = text;
    b.title = `${text} 복사`;
    return b;
  }
  function valueOf(name, scope) {
    const v = el("span", "ds-value");
    live.push(() => (v.textContent = value(name, scope)));
    return v;
  }
  function card(name, demo, scope) {
    const c = el("div", "ds-token");
    const body = el("div", "ds-token-body");
    body.append(copyButton(name), valueOf(name, scope));
    c.append(demo, body);
    return c;
  }
  function row(name, sample, scope) {
    const r = el("div", "group-row ds-row");
    const k = el("span", "k");
    k.append(copyButton(name));
    const v = el("div", "v");
    if (sample) v.append(sample);
    r.append(k, valueOf(name, scope), v);
    return r;
  }
  function block(title, note, body) {
    const s = el("div", "section");
    const head = el("div", "section-head");
    head.append(el("span", "", title), el("span", "", note));
    s.append(head, body);
    return s;
  }
  function swatches(names, scope) {
    const grid = el("div", "ds-grid");
    for (const name of names) {
      const chip = el("div", "ds-demo");
      // Inside another token scope (the chat kit) the page cannot resolve the
      // variable itself, so the read value is painted there.
      if (scope) live.push(() => (chip.style.background = value(name, scope)));
      else chip.style.background = `var(${name})`;
      grid.append(card(name, chip, scope));
    }
    return grid;
  }
  function rows(names, scope) {
    const g = el("div", "group");
    g.append(...names.map((name) => row(name, null, scope)));
    return g;
  }

  // ---- DS tokens (tokens.css) ----
  // Only the grouping is written here; names come from the stylesheet, and a
  // token that fits no group still shows under "그 밖".
  const COLOR_GROUPS = [
    ["바탕", "창 · 위 막대 · 열", /^--bg-/],
    ["면", "카드 · 입력칸 · 세그먼트", /^--(surface-|field-bg$|code-bg$|seg-)/],
    ["테두리 · 구분선", "0.5px 선", /^--(border|separator)/],
    ["글자", "본문 · 보조 · 흐린 글자", /^--text-/],
    [
      "강조 · 선택",
      "주 버튼 · 링크 · 포커스 · 고른 행",
      /^--(accent|on-accent$|focus-ring$|sel-bg$|row-hover$)/,
    ],
    ["주의", "입력 필요 · 응답 없음", /^--(attn-|on-attn$)/],
    ["위험", "실패 · 오류", /^--danger-/],
    ["정상", "완료 · 검토 대기", /^--ok-/],
    ["덮개", "대화상자 뒤", /^--scrim$/],
    ["코드 강조", "JSON 출력", /^--hl-/],
    ["터미널", "테마와 무관하게 같은 값", /^--term-/],
    [
      "랜딩 하늘",
      "제품 고유 · 내려받는 패키지에 없음",
      /^--(sky|cloud|lemon)$/,
    ],
  ];
  function tokens() {
    const s = sheet("/tokens.css");
    if (!s) return false;
    const themed = [];
    const fixed = [];
    const type = [];
    walk(s.cssRules, (rule) => {
      const names = customProps(rule.style);
      // The light block is `:root, [data-theme="light"]`: light is the default.
      if (rule.selectorText.includes("[data-theme=")) {
        for (const n of names) if (!themed.includes(n)) themed.push(n);
      } else if (rule.selectorText === ":root") fixed.push(...names);
      else if (/^\.[\w-]+$/.test(rule.selectorText) && !names.length)
        type.push(rule.selectorText.slice(1));
    });
    const left = new Set([...themed, ...fixed]);
    const take = (list, test) => {
      const hit = list.filter((n) => left.has(n) && test(n));
      hit.forEach((n) => left.delete(n));
      return hit;
    };

    const colors = $("ds-colors");
    colors.replaceChildren();
    for (const [title, note, pattern] of COLOR_GROUPS) {
      const names = take(themed, (n) => pattern.test(n));
      if (names.length) colors.append(block(title, note, swatches(names)));
    }
    const shadows = take(themed, (n) => /^--shadow-/.test(n));
    const more = take(themed, (n) => isColor(value(n)));
    if (more.length) colors.append(block("그 밖의 색", "", swatches(more)));

    const shadow = $("ds-shadow");
    shadow.replaceChildren();
    for (const name of shadows) {
      const demo = el("div", "ds-demo ds-demo-tall");
      const box = el("div", "ds-shadow-box");
      box.style.boxShadow = `var(${name})`;
      demo.append(box);
      shadow.append(card(name, demo));
    }

    const typeBox = $("ds-type");
    typeBox.replaceChildren();
    for (const cls of type) {
      const r = el("div", "group-row ds-row");
      const k = el("span", "k");
      k.append(copyButton(`.${cls}`));
      const sample = el("span", cls);
      const v = el("div", "v");
      v.append(sample);
      const metrics = el("span", "ds-value");
      r.append(k, metrics, v);
      typeBox.append(r);
      const cs = getComputedStyle(sample);
      sample.textContent = /mono/i.test(cs.fontFamily)
        ? "broker status --json 0123"
        : "홈페이지 제작 현황 Homepage 0123";
      const size = parseFloat(cs.fontSize);
      const lh = parseFloat(cs.lineHeight);
      metrics.textContent = [
        cs.fontSize,
        cs.fontWeight,
        Number.isFinite(lh) ? String(Math.round((lh / size) * 100) / 100) : "",
      ]
        .filter(Boolean)
        .join(" · ");
    }

    const space = $("ds-space");
    space.replaceChildren();
    for (const name of take(fixed, (n) => /^--sp-/.test(n))) {
      const bar = el("div", "ds-bar");
      bar.style.width = `var(${name})`;
      space.append(row(name, bar));
    }

    const radius = $("ds-radius");
    radius.replaceChildren();
    for (const name of take(fixed, (n) => /^--r-/.test(n))) {
      const demo = el("div", "ds-demo ds-demo-tall");
      const box = el("div", "ds-radius-box");
      box.style.borderRadius = `var(${name})`;
      demo.append(box);
      radius.append(card(name, demo));
    }

    const motion = $("ds-motion");
    motion.replaceChildren();
    const runner = (duration, easing) => {
      const track = el("div", "ds-track");
      const dot = el("span", "ds-runner");
      dot.style.transitionDuration = duration;
      dot.style.transitionTimingFunction = easing;
      track.append(dot);
      return track;
    };
    const easings = take(fixed, (n) => /^--ease-/.test(n));
    const base = easings[0] ? `var(${easings[0]})` : "ease";
    for (const name of take(fixed, (n) => /^--dur-/.test(n)))
      motion.append(row(name, runner(`var(${name})`, base)));
    for (const name of easings)
      motion.append(
        row(name, runner("calc(var(--dur-3) * 4)", `var(${name})`)),
      );

    const font = $("ds-font");
    font.replaceChildren();
    for (const name of take(fixed, (n) => /^--font-/.test(n))) {
      const sample = el(
        "span",
        "ds-font-sample",
        "홈페이지 제작 현황 Homepage 0123",
      );
      sample.style.fontFamily = `var(${name})`;
      const r = el("div", "group-row ds-row");
      const k = el("span", "k");
      k.append(copyButton(name));
      const v = el("div", "v");
      v.append(sample, valueOf(name));
      r.append(k, v);
      font.append(r);
    }

    const size = $("ds-size");
    size.replaceChildren(
      ...take(fixed, (n) => /^-?[\d.]+(px|rem|em|%)$/.test(value(n))).map(
        (name) => row(name),
      ),
    );

    const rest = $("ds-rest");
    rest.replaceChildren();
    if (left.size) rest.append(block("그 밖", "", rows([...left])));

    live.push(() => {
      const dark = page.dataset.theme === "dark";
      $("ds-theme-name").textContent =
        `지금 테마 ${dark ? "다크" : "라이트"} · 테마별 토큰 ${themed.length}개 · 공통 토큰 ${fixed.length}개 · 글자 단계 ${type.length}개`;
    });
    return true;
  }

  // ---- chat kit tokens (.cw-kit scope of /ui/chat-kit.css) ----
  function kitTokens() {
    const host = $("ds-kit-tokens");
    const s = sheet("/ui/chat-kit.css");
    const names = [];
    if (s)
      walk(s.cssRules, (rule) => {
        if (
          !/\[data-theme=.?(light|dark).?\]\s+\.cw-kit$/.test(rule.selectorText)
        )
          return;
        for (const n of customProps(rule.style))
          if (!names.includes(n)) names.push(n);
      });
    if (!names.length) {
      host.replaceChildren(
        el("p", "ui-missing", "kit 토큰을 읽지 못했습니다."),
      );
      return;
    }
    const probe = el("div", "cw-kit");
    probe.hidden = true;
    host.replaceChildren(probe);
    const colors = names.filter((n) => isColor(value(n, probe)));
    const others = names.filter((n) => !colors.includes(n));
    host.append(swatches(colors, probe));
    if (others.length) host.append(rows(others, probe));
  }

  // ---- icons (icons.js) ----
  function icons() {
    const host = $("ds-icons");
    const names = Object.keys(window.BrokerIcons ?? {});
    if (!names.length) {
      host.replaceChildren(el("p", "ui-missing", "아이콘을 읽지 못했습니다."));
      return;
    }
    host.replaceChildren();
    for (const name of names) {
      const demo = el("div", "ds-demo");
      demo.append(icon(name, "icon"));
      const c = el("div", "ds-token");
      const body = el("div", "ds-token-body");
      body.append(copyButton(name));
      c.append(demo, body);
      host.append(c);
    }
    $("ds-icon-count").textContent = `${names.length}개`;
  }

  // ---- parts that only exist as React components ----
  function mount(id, name) {
    if (!window.BrokerUI) return;
    try {
      $(id).replaceChildren(window.BrokerUI.slot(`ds:${name}`, name, {}));
    } catch {
      // The static fallback text stays.
    }
  }

  if (!tokens())
    $("ds-colors").replaceChildren(
      el("p", "ui-missing", "tokens.css를 읽지 못했습니다."),
    );
  kitTokens();
  icons();
  mount("ds-kit", "DesignKit");
  mount("ds-cast", "DesignCast");
  refresh();
  new MutationObserver(refresh).observe(page, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  // ---- behaviour of the examples ----
  let toastTimer;
  function toast(text, tone) {
    const t = $("toast");
    t.textContent = text;
    if (tone) t.dataset.tone = tone;
    else delete t.dataset.tone;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 4000);
  }
  const select = (tab, attr) => {
    for (const other of tab.parentElement.querySelectorAll(`[${attr}]`))
      other.setAttribute(attr, String(other === tab));
  };
  document.addEventListener("click", async (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    const copy = t.closest("[data-copy]");
    if (copy) {
      try {
        await navigator.clipboard.writeText(copy.dataset.copy);
        toast(`${copy.dataset.copy} 복사했습니다`);
      } catch {
        getSelection()?.selectAllChildren(copy);
        toast("복사하지 못했습니다. 선택된 이름을 직접 복사하세요.", "danger");
      }
      return;
    }
    const radio = t.closest('[role="radiogroup"] [role="radio"]');
    if (radio && !radio.disabled) select(radio, "aria-checked");
    const tab = t.closest('[role="tablist"] [role="tab"]');
    if (tab) {
      select(tab, "aria-selected");
      if (tab.classList.contains("request-tab"))
        for (const other of tab.parentElement.children)
          other.tabIndex = other === tab ? 0 : -1;
    }
    const toggle = t.closest("[data-toggle]");
    if (toggle)
      toggle.setAttribute(
        "aria-pressed",
        String(toggle.getAttribute("aria-pressed") !== "true"),
      );
    const fold = t.closest(".fold-head");
    if (fold) {
      const open = fold.getAttribute("aria-expanded") !== "true";
      fold.setAttribute("aria-expanded", String(open));
      fold.parentElement.dataset.open = String(open);
      $(fold.getAttribute("aria-controls")).hidden = !open;
    }
    const opener = t.closest("[data-open]");
    if (opener) $(opener.dataset.open).showModal();
    const closer = t.closest("[data-close]");
    if (closer) $(closer.dataset.close).close();
    const toaster = t.closest("[data-toast]");
    if (toaster) toast(toaster.dataset.toast, toaster.dataset.toastTone);
    // Example links point at their own section: they stay where they are.
    const link = t.closest(".ds-section a[href^='#']");
    if (link && link.closest(".ds-section").id === link.hash.slice(1))
      e.preventDefault();
  });
  // The underlined tabs follow the tab pattern: one stop, arrows move.
  document.addEventListener("keydown", (e) => {
    const tab =
      e.target instanceof Element ? e.target.closest(".request-tab") : null;
    if (!tab) return;
    const tabs = [...tab.parentElement.children];
    const next = {
      ArrowRight: tabs[(tabs.indexOf(tab) + 1) % tabs.length],
      ArrowLeft: tabs[(tabs.indexOf(tab) + tabs.length - 1) % tabs.length],
      Home: tabs[0],
      End: tabs.at(-1),
    }[e.key];
    if (!next) return;
    e.preventDefault();
    next.click();
    next.focus();
  });
  $("ds-answer").addEventListener("submit", (e) => e.preventDefault());
  $("ds-motion-play").addEventListener("click", () => {
    const m = $("ds-motion");
    if (m.dataset.on) delete m.dataset.on;
    else m.dataset.on = "true";
  });
  // The thumbnail draws an 80-column screen scaled down to its box, as
  // TerminalThumb's Layer does.
  for (const text of document.querySelectorAll(".tthumb-text")) {
    const box = text.closest(".tthumb-screen");
    const fit = () => {
      if (!box.clientWidth || !text.offsetWidth) return;
      text.style.transform = `scale(${Math.min(1, box.clientWidth / text.offsetWidth)})`;
    };
    fit();
    new ResizeObserver(fit).observe(box);
  }
  for (const stages of document.querySelectorAll(".stages[data-columns]"))
    stages.style.gridTemplateColumns = `repeat(${stages.dataset.columns}, minmax(0, 1fr))`;

  // The contents list marks the section being read: the last one whose top
  // has passed the upper part of the window. From 1100px the main column
  // scrolls instead of the page, so the listener takes scrolls from both.
  const links = new Map(
    [...document.querySelectorAll("#ds-toc a")].map((a) => [
      a.hash.slice(1),
      a,
    ]),
  );
  const sections = [...links.keys()].map($);
  let queued = false;
  function mark() {
    queued = false;
    const main = $("content");
    const end =
      main.scrollHeight - main.scrollTop - main.clientHeight < 2 &&
      page.scrollHeight - scrollY - innerHeight < 2;
    // At the very end the last sections share the window: the one the reader
    // jumped to (the address) keeps the mark, otherwise the last one.
    const jumped = sections.find(
      (s) => `#${s.id}` === location.hash && s.getBoundingClientRect().top >= 0,
    );
    const seen = end
      ? (jumped ?? sections.at(-1))
      : (sections.findLast((s) => s.getBoundingClientRect().top <= 140) ??
        sections[0]);
    for (const [id, a] of links)
      if (id === seen.id) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
  }
  document.addEventListener(
    "scroll",
    () => {
      if (!queued) requestAnimationFrame(mark);
      queued = true;
    },
    { capture: true, passive: true },
  );
  addEventListener("hashchange", mark);
  mark();
})();
