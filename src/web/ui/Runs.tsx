import { GitCompareArrows } from "lucide-react";
import { statusNames } from "./data";
import {
  ENGINE_SHORT,
  engineOf,
  requestOf,
  requestRuns,
  runName,
  type Engine,
  type RunRef,
} from "./engine.js";

// What the engine screens read from a snapshot project.
export interface EngineProject extends RunRef {
  run_id: string;
  revision: number;
  tasks: { status: string }[];
  preview: { status: string; url: string | null };
}

export const projectHash = (id: string) => `#/p/${encodeURIComponent(id)}`;
export const compareHash = (requestId: string) =>
  `#/compare/${encodeURIComponent(requestId)}`;

// The short badge: "Claude" / "Gemini Neon". The shell draws the same badge
// in the list and the page head (app.js engineBadge).
export function EngineBadge({ engine }: { engine: Engine }) {
  return (
    <span className="badge badge-muted engine-badge" data-engine={engine}>
      {ENGINE_SHORT[engine]}
    </span>
  );
}

// Same wording and tones as the shell's statusBadge (DS status table).
const tones: Record<string, string> = {
  waiting_input: "warn",
  retrying: "warn",
  review_pending: "ok",
  failed: "danger",
};
const outlined = new Set(["paused", "cancelling", "cancelled", "superseded"]);
export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={outlined.has(status) ? "badge badge-muted" : "badge"}
      data-tone={tones[status]}
    >
      {["starting", "running"].includes(status) && (
        <span className="dot" data-state="running" />
      )}
      {statusNames[status] ?? status}
    </span>
  );
}

// Project detail: the other runs of the same request, with the way to the
// side-by-side page. Draws nothing while the request has this one run, so a
// project from before variants looks as it did.
export function RequestRuns(props: {
  project: EngineProject;
  projects: EngineProject[];
}) {
  const requestId = requestOf(props.project);
  const runs = requestRuns(props.projects, requestId);
  if (runs.length < 2) return null;
  return (
    <section className="runs" aria-label="같은 요청의 실행">
      <div className="runs-head">
        <span className="runs-title">같은 요청의 실행 · {runs.length}</span>
        <span className="runs-request mono" title="요청 ID">
          {requestId}
        </span>
        <span className="grow" />
        <a
          className="btn btn-sm"
          href={compareHash(requestId)}
          data-focus="compare-open"
        >
          <GitCompareArrows className="icon icon-sm" />
          비교
        </a>
      </div>
      <ul className="runs-list">
        {runs.map((p) => {
          const here = p.project_id === props.project.project_id;
          return (
            <li key={p.project_id}>
              <a
                className="runs-row"
                href={projectHash(p.project_id)}
                aria-current={here ? "page" : undefined}
              >
                <EngineBadge engine={engineOf(p)} />
                <span className="runs-id mono">{p.project_id}</span>
                <span className="runs-name">
                  {runName(p)}
                  {here ? " · 지금 보는 실행" : ""}
                </span>
                <StatusBadge status={p.status} />
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
