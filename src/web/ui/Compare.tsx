import { useEffect, useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import {
  getJson,
  projectApi,
  roundName,
  shotUrl,
  useNow,
  useShots,
  when,
  type Round,
} from "./data";
import {
  EngineBadge,
  projectHash,
  StatusBadge,
  type EngineProject,
} from "./Runs";
import { useLightbox } from "./Shots";
import {
  coverRound,
  durationText,
  engineOf,
  missingEngines,
  requestRuns,
  runName,
  workedMs,
  type Engine,
  type EngineStates,
  type RunEvent,
} from "./engine.js";

const ACTIVE = new Set([
  "starting",
  "running",
  "retrying",
  "waiting_input",
  "cancelling",
]);
const VIEWPORTS = [
  ["desktop", "PC"],
  ["mobile", "모바일"],
] as const;

// The whole event log of the current run, newest first: the route pages by
// 500, and the status changes a duration needs can sit behind many reports.
function useRunEvents(id: string, revision: unknown) {
  const [events, setEvents] = useState<RunEvent[] | null | undefined>();
  useEffect(() => {
    let alive = true;
    (async () => {
      const all: RunEvent[] = [];
      let before: number | null = null;
      for (let page = 0; page < 8; page++) {
        const data: { events: RunEvent[]; next_before: number | null } =
          await getJson(
            projectApi(
              id,
              `events?limit=500${before === null ? "" : `&before=${before}`}`,
            ),
            3000,
          );
        all.push(...data.events);
        if (data.next_before === null) break;
        before = data.next_before;
      }
      return all;
    })().then(
      (all) => alive && setEvents(all),
      // Keep what was read before; a first failure shows "—".
      () => alive && setEvents((e) => e ?? null),
    );
    return () => {
      alive = false;
    };
  }, [id, revision]);
  return events;
}

function Worked({ project: p }: { project: EngineProject }) {
  const events = useRunEvents(p.project_id, p.revision);
  const now = useNow(30000);
  if (events === undefined) return <span className="muted">확인 중</span>;
  const worked = events && workedMs(events, now);
  if (!worked) return <span className="muted">—</span>;
  return (
    <span className="num">
      {durationText(worked.ms)}
      {worked.running ? " · 진행 중" : ""}
    </span>
  );
}

// PC and mobile screens of the delivered look round, each its own grid row so
// they line up across the columns. Clicking opens the full-page capture.
function Screens({ project: p }: { project: EngineProject }) {
  const { data, error } = useShots(
    p.project_id,
    p.revision,
    ACTIVE.has(p.status) ? 20000 : 0,
  );
  const box = useLightbox();
  const cover = coverRound<Round>(data?.rounds);
  return (
    <>
      {VIEWPORTS.map(([viewport, name]) => {
        const files = cover?.round.files ?? [];
        const shot = files.find((f) => f.viewport === viewport && !f.full);
        const full = files.find((f) => f.viewport === viewport && f.full);
        const title = cover
          ? `${runName(p)} · ${roundName(cover.round.round)} · ${name}`
          : name;
        return (
          <figure className="cmp-shot" data-device={viewport} key={viewport}>
            <figcaption>
              <span>{name}</span>
              <span className="num">
                {cover && shot
                  ? cover.final
                    ? "최종"
                    : `${roundName(cover.round.round)} · 최종 전`
                  : ""}
              </span>
            </figcaption>
            {shot ? (
              <button
                type="button"
                className="shot-img"
                data-device={viewport}
                onClick={() =>
                  box.open(shotUrl(p.project_id, full ?? shot), title)
                }
                aria-label={`${title} 스크린샷 크게 보기`}
              >
                <img
                  src={shotUrl(p.project_id, shot)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              </button>
            ) : (
              <p className="cmp-noshot" data-device={viewport}>
                {data
                  ? "아직 스크린샷이 없습니다"
                  : error
                    ? `스크린샷을 불러오지 못했습니다 (${error})`
                    : "불러오는 중"}
              </p>
            )}
          </figure>
        );
      })}
      {box.view}
    </>
  );
}

function RunColumn(props: { project: EngineProject; engines: EngineStates }) {
  const p = props.project;
  const engine = engineOf(p);
  const done = p.tasks.filter((t) => t.status === "completed").length;
  return (
    <article className="cmp-col" data-run={p.project_id}>
      <header className="cmp-head">
        <div className="cmp-head-row">
          <EngineBadge engine={engine} />
          <span className="cmp-name">{runName(p)}</span>
        </div>
        <a className="cmp-id mono" href={projectHash(p.project_id)}>
          {p.project_id}
        </a>
        <span className="cmp-label">{props.engines[engine].label}</span>
      </header>
      <dl className="cmp-facts">
        <div>
          <dt>상태</dt>
          <dd>
            <StatusBadge status={p.status} />
          </dd>
        </div>
        <div>
          <dt>걸린 시간</dt>
          <dd>
            <Worked project={p} />
          </dd>
        </div>
        <div>
          <dt>작업</dt>
          <dd className="num">
            {p.tasks.length ? `${done}/${p.tasks.length}` : "—"}
          </dd>
        </div>
        <div>
          <dt>접수</dt>
          <dd className="num">{p.created_at ? when(p.created_at) : "—"}</dd>
        </div>
      </dl>
      <Screens project={p} />
      <footer className="cmp-links">
        {p.preview.url ? (
          <a
            className="btn btn-sm"
            href={p.preview.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink className="icon icon-sm" />
            미리보기
          </a>
        ) : (
          <span className="cmp-off">미리보기 꺼짐</span>
        )}
        <a className="btn btn-sm" href={projectHash(p.project_id)}>
          실행 화면
        </a>
      </footer>
    </article>
  );
}

// A column for an engine this request has no run for: the button asks the
// shell for the 다시 만들기 dialog with that engine picked. Making the run only
// queues it; it starts from its own page.
function EmptyColumn(props: {
  engine: Engine;
  engines: EngineStates;
  writeOff: string | null;
  onCreate: (engine: Engine) => void;
}) {
  const state = props.engines[props.engine];
  const off =
    props.writeOff ??
    (state.available
      ? null
      : (state.reason ?? "지금은 이 방식을 쓸 수 없습니다."));
  return (
    <article className="cmp-col cmp-empty" data-engine-empty={props.engine}>
      <header className="cmp-head">
        <div className="cmp-head-row">
          <EngineBadge engine={props.engine} />
          <span className="cmp-name">실행 없음</span>
        </div>
        <span className="cmp-label">{state.label}</span>
      </header>
      <div className="cmp-empty-body">
        <p>이 요청을 이 방식으로 만든 실행이 아직 없습니다.</p>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!!off}
          onClick={() => props.onCreate(props.engine)}
          data-focus={`compare-create:${props.engine}`}
        >
          <Plus className="icon icon-sm" />이 방식으로 실행 만들기
        </button>
        <p className="cmp-empty-note">
          {off ??
            "같은 문서로 새 실행을 큐에 올립니다. 제작은 새 실행 화면의 제작 시작으로 시작합니다."}
        </p>
      </div>
    </article>
  );
}

// #/compare/<request_id>: one column per run of the request, original first,
// then one per engine without a run.
export function Compare(props: {
  requestId: string;
  projects: EngineProject[];
  engines: EngineStates;
  writeOff: string | null;
  onCreate: (engine: Engine) => void;
}) {
  const runs = requestRuns(props.projects, props.requestId);
  const missing = missingEngines(runs);
  return (
    <div
      className="cmp"
      role="group"
      aria-label={`${props.requestId} 실행 비교`}
      data-columns={runs.length + missing.length}
    >
      {runs.map((p) => (
        <RunColumn key={p.project_id} project={p} engines={props.engines} />
      ))}
      {missing.map((e) => (
        <EmptyColumn
          key={e}
          engine={e}
          engines={props.engines}
          writeOff={props.writeOff}
          onCreate={props.onCreate}
        />
      ))}
    </div>
  );
}
