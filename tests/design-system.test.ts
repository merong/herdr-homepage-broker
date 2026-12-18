import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Dashboard } from "../src/web/server.js";

const exec = promisify(execFile);

// A dashboard without a config is read-only and never reaches the snapshot
// reader for static routes: any read here is a request the page must not make.
async function serve() {
  let reads = 0;
  const d = new Dashboard(async () => {
    reads++;
    throw new Error("not_read");
  });
  await d.start(0);
  return { d, url: d.url!, reads: () => reads };
}
const ids = (html: string) =>
  new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

test("W24 design system page: exact route, token and component sections, live values only, static and read-only", async () => {
  const f = await serve();
  try {
    const res = await fetch(f.url + "/design-system");
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type")!, /^text\/html/);
    assert.equal(res.headers.get("cache-control"), "no-store");
    // Same policy as every other page: the page needs no exception.
    assert.equal(
      res.headers.get("content-security-policy"),
      (await fetch(f.url + "/dashboard")).headers.get(
        "content-security-policy",
      ),
    );
    const html = await res.text();
    for (const miss of ["/design-system/", "/design-system?x=1"])
      assert.equal((await fetch(f.url + miss)).status, 404, miss);
    assert.equal(
      (await fetch(f.url + "/design-system", { method: "POST" })).status,
      405,
    );

    // The app's own stylesheets, in the dashboard's order, then the page's.
    const order = [
      "/tokens.css",
      "/bundle.css",
      "/app.css",
      "/chat.css",
      "/ui/chat-kit.css",
      "/design-system.css",
    ].map((href) => html.indexOf(`href="${href}"`));
    assert.ok(order.every((at) => at > 0));
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
    );
    for (const src of [
      "/theme.js",
      "/icons.js",
      "/ui/components.js",
      "/design-system.js",
    ])
      assert.ok(html.includes(`<script src="${src}"`), src);
    assert.ok(html.includes('id="theme-toggle"'));

    // Token sections and the component sections of docs/design-system.
    const have = ids(html);
    for (const id of [
      "color",
      "type",
      "space",
      "radius",
      "shadow",
      "motion",
      "size",
      "button",
      "icon-button",
      "badge",
      "tabs",
      "form",
      "card",
      "notice",
      "list",
      "stages",
      "timeline",
      "runs",
      "terminal",
      "pool",
      "dialog",
      "feedback",
      "icons",
      "chat-kit",
      "character",
      "download",
      // Containers the script fills from the stylesheets.
      "ds-colors",
      "ds-type",
      "ds-space",
      "ds-radius",
      "ds-shadow",
      "ds-motion",
      "ds-icons",
      "ds-kit-tokens",
    ])
      assert.ok(have.has(id), id);
    // Every contents link has its section.
    const toc = [...html.matchAll(/class="list-row" href="#([^"]+)"/g)].map(
      (m) => m[1],
    );
    assert.ok(toc.length >= 20);
    for (const id of toc) assert.ok(have.has(id), id);
    // Real component markup, not pictures of it.
    for (const cls of [
      'class="btn btn-primary"',
      'class="icon-btn"',
      'class="badge"',
      'class="segments',
      'class="request-tab"',
      'class="search-field',
      'class="group-row"',
      'class="stats"',
      'class="live-card"',
      'class="banner"',
      'class="note"',
      'class="stage-bar"',
      'class="tl-item"',
      'class="term-body ansi"',
      'class="badge badge-muted engine-badge"',
      'class="engine-option"',
      'class="runs-row"',
      'class="cmp-col cmp-empty"',
      'class="pool-slot"',
      'class="pslot"',
      'class="pslot-reason"',
      'class="pool-reason"',
      'class="pool-stale"',
      "<dialog",
      'class="toast"',
      'class="empty-state"',
    ])
      assert.ok(html.includes(cls), cls);
    assert.doesNotMatch(html, /<img\b/);
    // The character art is marked as not reusable.
    assert.match(html, /이 제품 고유 자산입니다\. 다른 앱에서 재사용하지/);

    // No inline style or script (the CSP forbids both), no values written
    // down: colours and sizes come from the stylesheets at run time.
    assert.doesNotMatch(html, /\sstyle="/);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/);
    assert.doesNotMatch(html, /\son[a-z]+="/);
    assert.doesNotMatch(html, /(?<!href=")#[0-9a-fA-F]{6}\b/);
    assert.doesNotMatch(html, /\/Users\/|\/home\//);

    const css = await (await fetch(f.url + "/design-system.css")).text();
    assert.ok(css.includes(".ds-token"));
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\(/);
    assert.match(css, /var\(--surface-1\)/);

    const js = await fetch(f.url + "/design-system.js");
    assert.match(js.headers.get("content-type")!, /^text\/javascript/);
    const script = await js.text();
    // Reads the app's stylesheets and icon set …
    for (const reads of [
      '"/tokens.css"',
      '"/ui/chat-kit.css"',
      "getComputedStyle",
      "BrokerIcons",
      "navigator.clipboard.writeText",
    ])
      assert.ok(script.includes(reads), reads);
    // … and sends nothing.
    assert.doesNotMatch(
      script,
      /fetch\(|XMLHttpRequest|EventSource|WebSocket|sendBeacon|\/api\/|localStorage|sessionStorage/,
    );
    assert.doesNotMatch(script, /#[0-9a-fA-F]{6}\b/);
    assert.equal(f.reads(), 0);

    // The React parts are in the bundle the page loads.
    const bundle = await (await fetch(f.url + "/ui/components.js")).text();
    assert.ok(bundle.includes("DesignCast") && bundle.includes("DesignKit"));

    // One way in from the dashboard: the help dialog.
    const dashboard = await (await fetch(f.url + "/dashboard")).text();
    assert.equal(dashboard.split('href="/design-system"').length, 2);
    assert.ok(
      dashboard.indexOf('id="help-content"') <
        dashboard.indexOf('href="/design-system"') &&
        dashboard.indexOf('href="/design-system"') <
          dashboard.indexOf('id="inspect-dialog"'),
    );
    assert.equal(f.reads(), 0);
  } finally {
    await f.d.close();
  }
});

test("W25 design system downloads are the checked export files", async () => {
  const f = await serve();
  try {
    for (const [name, type] of [
      ["tokens.css", "text/css"],
      ["tokens.json", "application/json"],
      ["typography.css", "text/css"],
    ]) {
      const res = await fetch(`${f.url}/design-system/${name}`);
      assert.equal(res.status, 200, name);
      assert.ok(res.headers.get("content-type")!.startsWith(type), name);
      assert.equal(
        await res.text(),
        await fs.readFile(`docs/design-system/export/${name}`, "utf8"),
        name,
      );
    }
    const json = await (
      await fetch(f.url + "/design-system/tokens.json")
    ).json();
    assert.equal(typeof json, "object");
    // The package offered for download matches the tokens the app serves. If
    // this fails after a token change, run
    // `node docs/design-system/export/sync.mjs build` and commit the result.
    const { stdout } = await exec(process.execPath, [
      "docs/design-system/export/sync.mjs",
      "check",
    ]);
    assert.match(stdout, /다른 값 0개/);
    assert.equal((await fetch(f.url + "/design-system/sync.mjs")).status, 404);
    assert.equal(f.reads(), 0);
  } finally {
    await f.d.close();
  }
});
