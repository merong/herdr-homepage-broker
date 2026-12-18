import { TEAM_LIST } from "../../concept/catalog";
import { Character, type AgentId } from "./agents/Character";
import { Badge } from "./chat/ui/badge";
import { Button } from "./chat/ui/button";
import { Input } from "./chat/ui/input";
import { Progress } from "./chat/ui/progress";
import { Textarea } from "./chat/ui/textarea";

// The parts of /design-system that only exist as React components: the agent
// characters and the chat kit primitives. The page (design-system.js) mounts
// them through BrokerUI.slot. Layout classes are the page's own (ds-*, in
// design-system.css): Tailwind does not read this file, so no utility is
// written here.

// What each drawn character stands for. A Record so that a new AgentId fails
// to compile until it is listed.
const CAST: Record<AgentId, [name: string, kind: string]> = {
  concept: ["", "실행되는 에이전트"],
  pm: ["", "실행되는 에이전트"],
  designer: ["", "PM 한 세션의 역할 표시"],
  developer: ["", "PM 한 세션의 역할 표시"],
  seo: ["", "서브에이전트"],
  security: ["", "서브에이전트"],
  image: ["이미지", "서브에이전트"],
  broker: ["브로커", "로컬 프로그램"],
  direction: ["방향 잡기", "PM의 작업 단계 그림"],
  "first-screen": ["첫 화면", "PM의 작업 단계 그림"],
  look: ["화면 검수", "PM의 작업 단계 그림"],
  "build-out": ["전체 페이지", "PM의 작업 단계 그림"],
};

export function DesignCast() {
  return (
    <div className="ds-grid">
      {(Object.keys(CAST) as AgentId[]).map((id) => {
        const [fixed, kind] = CAST[id];
        const name = TEAM_LIST.find((t) => t.id === id)?.name ?? fixed;
        return (
          <figure className="ds-token" key={id}>
            <div className="ds-demo ds-demo-tall">
              <Character
                role={id}
                className="ds-char"
                aria-label={`${name} 캐릭터`}
              />
            </div>
            <figcaption className="ds-token-body">
              <span className="ui">{name}</span>
              <span className="ds-value">{id}</span>
              <span className="badge badge-muted">{kind}</span>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

const VARIANTS = [
  ["default", "확인"],
  ["outline", "취소"],
  ["secondary", "중단"],
  ["ghost", "문서 직접 작성"],
  ["quiet", "처음부터 다시"],
  ["destructive", "새로 시작"],
  ["link", "링크"],
] as const;
const SIZES = ["xs", "sm", "default", "lg"] as const;
const BADGES = [
  ["default", "추천"],
  ["soft", "지금"],
  ["outline", "준비됨"],
] as const;

export function DesignKit() {
  return (
    <div className="stack">
      <div className="ds-stage cw-kit">
        {VARIANTS.map(([variant, label]) => (
          <div className="ds-item" key={variant}>
            <Button variant={variant} size="sm">
              {label}
            </Button>
            <span className="ds-cap">variant="{variant}"</span>
          </div>
        ))}
      </div>
      <div className="ds-stage cw-kit">
        {SIZES.map((size) => (
          <div className="ds-item" key={size}>
            <Button variant="outline" size={size}>
              버튼
            </Button>
            <span className="ds-cap">size="{size}"</span>
          </div>
        ))}
        <div className="ds-item">
          <Button size="sm" disabled>
            꺼짐
          </Button>
          <span className="ds-cap">disabled</span>
        </div>
      </div>
      <div className="ds-stage cw-kit">
        {BADGES.map(([variant, label]) => (
          <div className="ds-item" key={variant}>
            <Badge variant={variant}>{label}</Badge>
            <span className="ds-cap">Badge variant="{variant}"</span>
          </div>
        ))}
      </div>
      <div className="ds-stage ds-stage-col cw-kit">
        <Input
          className="ds-kit-field"
          placeholder="예: 동네 빵집 홈페이지"
          aria-label="kit 입력칸 예시"
        />
        <span className="ds-cap">Input</span>
        <Textarea
          className="ds-kit-field"
          rows={2}
          placeholder="어떤 홈페이지를 만들고 싶으세요?"
          aria-label="kit 여러 줄 입력칸 예시"
        />
        <span className="ds-cap">Textarea</span>
        <Progress
          className="ds-kit-field"
          value={40}
          aria-label="kit 진행 막대 예시"
        />
        <span className="ds-cap">Progress value=40</span>
      </div>
    </div>
  );
}
