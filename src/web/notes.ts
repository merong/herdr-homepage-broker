// What a run wrote down about its own decisions, as short lines for the
// studio: the lead scene of direction.md, the image receipts, what each look
// round found and fixed, and the two reviews. Runs from before
// payload.activity have only these. Nothing is made up: a file that is
// missing or says it differently gives no line.
import fs from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import type { WorkRole } from "../contracts/types.js";
import { DOING_MAX, THOUGHT_MAX, clip } from "../domain/activity.js";
import { listAssets, listShots, runDir } from "./files.js";
import type { Note } from "./voice.js";

const MAX_BYTES = 64 * 1024;
interface Page {
  text: string;
  at: string;
}

// The start of a regular file. A link, even one placed by the run, is refused.
async function page(file: string): Promise<Page | null> {
  let handle;
  try {
    handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = await handle.stat();
    if (!stat.isFile()) return null;
    const buffer = Buffer.alloc(Math.min(stat.size, MAX_BYTES));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return {
      text: buffer.toString("utf8", 0, bytesRead),
      at: stat.mtime.toISOString(),
    };
  } catch {
    return null;
  } finally {
    await handle?.close();
  }
}
const parsed = (p: Page | null): any => {
  try {
    return JSON.parse(p!.text);
  } catch {
    return null;
  }
};
// The rest of the line that starts with this label, with or without a bullet.
const labelled = (text: string, label: string) =>
  new RegExp(
    `^[\\s\\-*#\\d.]*(?:${label})(?:\\([^)]*\\))?\\s*[:：]\\s*(.+)$`,
    "m",
  ).exec(text)?.[1];

export async function listNotes(
  directory: string,
  runId: string,
): Promise<Note[]> {
  const dir = runDir(directory, runId);
  const report = (name: string) => page(path.join(dir, "reports", name));
  const [direction, seo, security, receipts, assets, rounds] =
    await Promise.all([
      report("direction.md"),
      report("seo.md"),
      report("security.md"),
      page(path.join(dir, "assets/media-receipts.json")),
      listAssets(directory, runId),
      listShots(directory, runId),
    ]);
  const notes: Note[] = [];
  const add = (
    role: WorkRole,
    kind: Note["kind"],
    at: string,
    text: string | undefined,
    count?: { done: number; total?: number },
  ) => {
    const line = text && clip(text, kind === "say" ? DOING_MAX : THOUGHT_MAX);
    // Early runs described some pictures in English.
    if (line && /[가-힣]/.test(line))
      notes.push({ role, kind, at, text: line, ...count });
  };

  if (direction) {
    const customer = labelled(direction.text, "고객")?.split(" / ")[0];
    add("pm", "think", direction.at, customer && "고객은 " + customer);
    const scene = labelled(direction.text, "대표 장면");
    add("designer", "think", direction.at, scene && "대표 장면: " + scene);
  }

  // One line per picture, in the order they arrived. The plan says how many
  // there will be; a picture made again counts once.
  const listed = Number(
    /^합계\s*[:：]\s*(\d{1,3})장/m.exec(direction?.text ?? "")?.[1],
  );
  const items = parsed(receipts)?.items;
  const purposes = new Map<string, string>();
  for (const i of Array.isArray(items) ? items : [])
    if (typeof i?.file === "string" && typeof i.purpose === "string")
      purposes.set(path.basename(i.file), i.purpose);
  const subject = (name: string) =>
    name.replace(/\.\w+$/, "").replace(/-v\d+$/, "");
  const made = new Set<string>();
  for (const a of assets) {
    made.add(subject(a.name));
    add("image", "say", a.mtime, purposes.get(a.name)?.split(/[:：]/)[0], {
      done: made.size,
      ...(listed >= made.size ? { total: listed } : {}),
    });
  }

  await Promise.all(
    rounds.map(async (r) => {
      const folder = path.join(dir, "reports/look", r.round);
      const issues = parsed(await page(path.join(folder, "issues.json")));
      const n = issues?.issue_count;
      const name = r.round === "final" ? "마지막" : r.round + "회차";
      if (Number.isSafeInteger(n) && n >= 0)
        add(
          "look",
          "say",
          r.at,
          `${name} 화면 확인 · 자동 점검 문제 ${n ? n + "건" : "없음"}`,
        );
      const verdict = await page(path.join(folder, "verdict.md"));
      if (verdict)
        add(
          "look",
          "think",
          verdict.at,
          labelled(
            verdict.text,
            "(?:[^:：\\n]{0,24} )?고친 것|고침|look \\d+ 뒤 고친 것",
          ),
        );
    }),
  );

  if (seo) {
    const title = /title "([^"\n]+)"/.exec(seo.text)?.[1];
    add("seo", "say", seo.at, title && "검색 제목은 " + title);
  }
  if (security) {
    // "- 비밀값: …" under 확인한 항목: the names of the checks it ran.
    const checks = /^## 확인한 항목\n([\s\S]*?)(?=\n## |$(?![\s\S]))/m.exec(
      security.text,
    )?.[1];
    const names = [...(checks ?? "").matchAll(/^- ([^:：(\n]{1,16})[:：(]/gm)]
      .map((m) => m[1].trim())
      .slice(0, 4);
    if (names.length > 1)
      add("security", "say", security.at, names.join(" · ") + " 점검");
  }
  return notes.sort((a, b) => a.at.localeCompare(b.at));
}
