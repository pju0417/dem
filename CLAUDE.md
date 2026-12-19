# 정족수 — Claude Code 작업 지침

한국 정치사 사건을 시나리오로 플레이하는 턴제 정치 시뮬레이션(웹, 2D). 작업 전 해당 문서를 먼저 읽을 것.
- 공통 설계(원칙·엔진·화면·스키마): `docs/DESIGN.md`
- 시나리오별 설계·작업 안내·남은 일: `docs/scenarios/<id>.md` (S01 `s01-majority`, S04 `s04-impeachment`, S06 `s06-martial-law`)
- 채팅은 시나리오별로 나눈다. 공통 파일과 시나리오 전용 파일의 경계, 여러 채팅이 동시에 돌 때의 브랜치·배포 순서: `docs/SESSIONS.md`
- 현황 요약: `docs/MEMORY.md`

## 명령어
- `npm run dev` 개발 서버
- `npm test` 엔진·데이터 테스트 (커밋 전 필수 통과)
- `npm run simulate` 밸런스 시뮬레이션
- `npm run art:slots` 이미지 슬롯 목록(`docs/ART_SLOTS.md`) 갱신
- `npm run build` 배포 빌드 / `npm run build:single` 단일 HTML

## 구조 규칙
- 엔진(`src/engine`)은 순수 함수만. React·DOM·`Math.random` 금지, 시드 RNG(`rng.ts`)만 사용.
- 게임 콘텐츠(법안·행동·이벤트·엔딩·실제 기록)는 전부 `src/data/scenarios/*/*.json`. 콘텐츠를 TS 코드에 하드코딩하지 말 것.
- 새 메커닉이 필요하면 엔진에 일반화된 형태로 추가하고, 시나리오 JSON에서 켜고 끄게 할 것.
- 모든 게이지는 0–100 클램프. 상태 변화는 `state.log`에 기록.

## 콘텐츠 규칙 (반드시 지킬 것)
- 실존 인물 실명·실제 정당명을 게임 내 캐릭터·정당으로 쓰지 않음. 직함과 가상 정당(한결당·새솔당·바른길당)만 사용.
- 실명·실제 정당명은 `reality.json`의 실제 기록 카드에서 사실 서술로만, 출처(`source`, `date`)와 함께.
- 게임 속 지역은 권역(수도권·강원·충청·호남·대구·경북·부산·울산·경남·제주, `src/data/regions.json`)까지만. 시·군·구·선거구 이름은 실제 기록 카드에서만(테스트로 검사).
- 법안 카드의 `argumentsFor`와 `argumentsAgainst`는 개수와 분량을 맞출 것(테스트로 검사).
- 양 진영 모두 플레이 가능해야 함. 한쪽에만 있는 행동·이벤트를 추가하면 반대쪽에 대응되는 것도 추가.
- `outOfProcedure` 행동은 진영 불문 같은 강도로 처벌.
- 재판·수사 등 진행 중인 사안은 `asOf` 필드에 기준 시점 표기.

## UI
- 한국어 UI. 반응형(PC 3단, 아이패드 세로는 탭 구조), 터치 타깃 최소 44px.
- 정당 색: 한결당 `#1F8A8A`, 바른길당 `#7B5EA7`, 새솔당 `#D98E04`, 무소속 `#8A8A8A`. 실제 정당 색(파랑·빨강) 사용 금지.
- 의석도(Hemicycle)는 순수 SVG 컴포넌트.
- 테마: 다크 「밤의 본회의장」. 색·패널·버튼 토큰은 `src/index.css`(`ink-*`, `lamp`, `.panel`, `.btn-game`). 새 화면도 이 토큰만 사용.
- 이미지는 `<Art id>` 슬롯으로만 넣는다. 파일은 `src/assets/art/<id>.webp`에 두면 자동 적용, 없으면 플레이스홀더. 새 슬롯은 `src/ui/art/slots.ts`에 브리프와 함께 등록하고 `npm run art:slots`로 `docs/ART_SLOTS.md` 갱신.
