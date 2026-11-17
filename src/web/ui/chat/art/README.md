# 대화로 만들기 견본 그림

채팅 위젯의 미리보기 카드·잠긴 답·컨셉 카드·문서 카드가 쓰는 그림이다. designer-1 시안(`docs/design/chat-widget/assets/`, 2026-11-11)을 바이트 그대로 옮겼다.

- `Art.tsx`가 `?raw`로 글자로 불러 번들(`ui/components.js`)에 넣고 인라인 SVG로 그린다. 색은 `currentColor`라 테마와 고른 상태를 따른다. `<img>`나 정적 라우트로 내보내지 않는다.
- 어떤 ID가 어떤 파일을 쓰는지는 `names.ts`에 있다. 테스트가 `src/concept/catalog.ts`의 ID와 맞는지 확인한다.
- `<style>`, `style` 속성, 글꼴 참조, 외부 요청이 없다(CSP `style-src 'self'`).

## 화면 구조 도식 5종

160×100(16:10) 좌표에 `currentColor`와 불투명도 단계만 쓴다. 시안의 `tools/layout_diagrams.py`가 손으로 짠 좌표를 SVG로 썼다.

| 파일 | 크기 |
| --- | --- |
| `layout-a.svg` | 1,290 B |
| `layout-a-center.svg` | 1,026 B |
| `layout-b.svg` | 1,158 B |
| `layout-c.svg` | 1,699 B |
| `layout-split.svg` | 1,228 B |

## 서체 견본 11개

문장은 제목 "좋은 하루를 만듭니다"(700), 본문 "가까운 곳에서 편하게 만나 보세요."(400)다. Gmarket Sans는 제목만 있다. 시안의 `tools/outline_fonts.py`(fontTools)가 글리프 윤곽선을 path로 바꿨다. 1em = 100 정수 좌표, 모든 파일이 같은 세로 상자(`viewBox` y −92..16)를 쓴다. 글꼴 파일은 변환에만 쓰였고 이 저장소에는 없다.

| 파일 | 크기 | 파일 | 크기 |
| --- | --- | --- | --- |
| `font-pretendard-title.svg` | 1,621 B | `font-pretendard-body.svg` | 2,520 B |
| `font-noto-sans-kr-title.svg` | 2,111 B | `font-noto-sans-kr-body.svg` | 3,443 B |
| `font-nanum-gothic-title.svg` | 4,378 B | `font-nanum-gothic-body.svg` | 6,022 B |
| `font-gmarket-sans-title.svg` | 1,749 B | (Gmarket Sans는 제목만) | |
| `font-noto-serif-kr-title.svg` | 8,244 B | `font-noto-serif-kr-body.svg` | 10,539 B |
| `font-nanum-myeongjo-title.svg` | 7,229 B | `font-nanum-myeongjo-body.svg` | 8,705 B |

합계 62,962 B(도식 6,401 B + 견본 56,561 B).

## 출처와 라이선스

윤곽선 SVG는 글꼴 파일을 담지 않은 그림이지만, 변환에 쓴 글꼴의 출처와 라이선스를 남긴다(시안 spec.md 15.2).

| 서체 | 받은 곳 | 버전 | 쓴 파일(SHA-256 앞 16자) | 라이선스 |
| --- | --- | --- | --- | --- |
| Pretendard | github.com/orioncactus/pretendard 릴리스 `Pretendard-1.3.9.zip` | 1.309 | Bold `2e91915fab54df71`, Regular `3ffbacde6ab8411f` | SIL OFL 1.1, Reserved Font Name "Pretendard" |
| Noto Sans KR | github.com/google/fonts `ofl/notosanskr/NotoSansKR[wght].ttf` | 2.004 | `194018e6b2b293a7` | SIL OFL 1.1 |
| Noto Serif KR | github.com/google/fonts `ofl/notoserifkr/NotoSerifKR[wght].ttf` | 2.003 | `11f8d5de6f1b7919` | SIL OFL 1.1 |
| 나눔고딕 | github.com/google/fonts `ofl/nanumgothic/NanumGothic-{Bold,Regular}.ttf` | 3.020 | Bold `f96298f9fb18e364`, Regular `76f45ef4a6bcff34` | SIL OFL 1.1, © NHN Corporation |
| 나눔명조 | github.com/google/fonts `ofl/nanummyeongjo/NanumMyeongjo-{Bold,Regular}.ttf` | 2.032 | Bold `bc9ed8e60d93fe6d`, Regular `7ed9e8653a8ed042` | SIL OFL 1.1, © NHN Corporation |
| Gmarket Sans | corp.gmarket.com/fonts `GmarketSansTTF.zip` | 1.000 | Bold `ff7c354dd1a324e4` | SIL OFL 1.1, © eBay Korea, Reserved Font Name "Gmarket Sans Font" |

## 그림 파일의 SHA-256(앞 16자)

| 파일 | 해시 | 파일 | 해시 |
| --- | --- | --- | --- |
| `layout-a.svg` | `9b8aad2a42fb0cb5` | `font-pretendard-title.svg` | `d2a931887760a384` |
| `layout-a-center.svg` | `4f58f9c3218f5b4f` | `font-pretendard-body.svg` | `7cc7aae7912fed13` |
| `layout-b.svg` | `465017b70233ca05` | `font-noto-sans-kr-title.svg` | `7ccccc10ef588887` |
| `layout-c.svg` | `9a94658d75ffb59e` | `font-noto-sans-kr-body.svg` | `93939a754aec38d5` |
| `layout-split.svg` | `3dbe684beaf7a9b4` | `font-nanum-gothic-title.svg` | `76dcd06f337b708f` |
| `font-gmarket-sans-title.svg` | `58fcf976ccc2c473` | `font-nanum-gothic-body.svg` | `3bab426f33607205` |
| `font-noto-serif-kr-title.svg` | `ed068cd9c400fec9` | `font-nanum-myeongjo-title.svg` | `8e2d29307b50ce2b` |
| `font-noto-serif-kr-body.svg` | `3cb445c047a7d7c3` | `font-nanum-myeongjo-body.svg` | `553a7eefe4623b22` |
