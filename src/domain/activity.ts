// What each role is doing, in words for the person who asked for the site. A
// PM sends it with a progress report; the studio shows it beside the
// character. No node imports: the browser bundle uses clip() too.
import type { Activity, WorkRole } from "../contracts/types.js";

// Two lines of the studio's speech bubble, and nearly three.
export const DOING_MAX = 44;
export const THOUGHT_MAX = 56;

const chars = (s: string) => [...s];

// Text written for a report or a Markdown file, as one short plain sentence:
// no markup, asides, links, paths or job IDs. A long one ends at the last
// clause that fits.
export function clip(text: string, max: number): string {
  const aside = /[(（][^()（）]*[)）]/g;
  const plain = text
    .replace(/https?:\/\/\S+/g, "")
    .replace(aside, "")
    .replace(aside, "")
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "")
    .replace(/(?<![#\w])(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8}\b/gi, "")
    .replace(/[*`]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/ +([,:]|\.(?= |$))/g, "$1")
    .replace(/([,:])(?:\s*[,:])+/g, "$1")
    .replace(/[,:]\s*(?=\.(?: |$))/g, "")
    .replace(/^[\s,.:·—-]+|[\s,:·—-]+$/g, "");
  if (chars(plain).length <= max) return plain;
  const head = chars(plain)
    .slice(0, max - 1)
    .join("");
  const ends = [...head.matchAll(/[.!?](?= )|,(?= )| (?:→|—) /g)].at(-1);
  const at = ends && ends.index >= max * 0.4 ? ends.index : -1;
  if (at > 0)
    return /[.!?]/.test(head[at]) ? head.slice(0, at + 1) : head.slice(0, at);
  const space = head.lastIndexOf(" ");
  return (space > max * 0.5 ? head.slice(0, space) : head) + "…";
}

// The activity of one report as the broker keeps it. Being a little too long
// is no reason to refuse a report, so the text is cut here and not by the
// schema. active_roles, when sent as well, decides who is working.
export function reportedActivity(payload: {
  active_roles?: WorkRole[];
  activity?: Activity[];
}): { active_roles?: WorkRole[]; activity?: Activity[] } {
  const { activity, active_roles } = payload;
  if (!activity) return active_roles ? { active_roles } : {};
  const roles = active_roles ?? [...new Set(activity.map((a) => a.role))];
  const kept = new Map<WorkRole, Activity>();
  // A placeholder of the report example that was left in says nothing.
  const said = (s: string | undefined, max: number) =>
    s && !s.startsWith("REPLACE_") ? clip(s, max) : "";
  for (const a of activity) {
    const doing = said(a.doing, DOING_MAX);
    if (!doing || !roles.includes(a.role) || kept.has(a.role)) continue;
    const thought = said(a.thought, THOUGHT_MAX);
    const counted =
      a.done !== undefined && a.total !== undefined && a.done <= a.total;
    kept.set(a.role, {
      role: a.role,
      doing,
      ...(thought ? { thought } : {}),
      ...(counted ? { done: a.done, total: a.total } : {}),
    });
  }
  return {
    active_roles: roles,
    ...(kept.size ? { activity: [...kept.values()] } : {}),
  };
}
