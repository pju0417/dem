# 정족수 프로젝트 메모리

마지막 확인 2026-12-17. 배포 주소는 [정족수 GitHub Pages](https://pju0417.github.io/dem/)다. 미공개 시나리오는 주소 끝에 `?preview`를 붙이면 보인다.

문서 지도: 공통 설계 `docs/DESIGN.md` · 시나리오별 `docs/scenarios/<id>.md` · 채팅 나누는 법 `docs/SESSIONS.md` · 그림 슬롯 `docs/ART_SLOTS.md`.

## 시나리오 현황

| 시나리오 | 상태 | 모드·구조 | 역할 | 문서 |
|---|---|---|---|---|
| S01 다수의 힘인가, 다수의 횡포인가 | 공개 | 학생용 · 기본(5일 AP) · 심화판(4장, 시간 모드) | 원내대표·당 대표·대통령 ↔ 원내대표·당 대표·차기 대권주자 | `scenarios/s01-majority.md` |
| S04 탄핵 | 미공개 | 기본(4장 14일, AP) | 원내대표·대통령·국무총리 ↔ 원내대표·새솔당 대표·바른길당 대표 | `scenarios/s04-impeachment.md` |
| S06 12·3 계엄의 밤 | 미공개 | 기본 · 학생용, 시계 모드 | 국회의원(여·야)·시민·국무위원·현장 지휘관 | `scenarios/s06-martial-law.md` |

## 공통 사항

- 저장: 슬롯 키 `jeongjoksu-slot-*`(자동 저장 `jeongjoksu-slot-auto`), 파일 형식 `jeongjoksu-save`. 예전 키 `jeongjoksu-save-v3`는 읽어서 옮긴다.
- 그림: `src/ui/art/slots.ts`에 슬롯과 브리프, 파일은 `src/assets/art/<id>.webp`(현재 185개). 카탈로그는 `npm run art:slots`.
- 검증: `npm test` · `npx tsc -b` · `npm run build`(필요하면 `npm run build:single`). 밸런스는 `SCEN=<s01|s04|s06> npx tsx scripts/simulate.ts 100 [mode]`.
- 배포: `main`에 push하면 GitHub Actions가 Pages로 배포한다. 사용자가 「배포해줘」라고 할 때만.

## 최근 변경 (새 것이 위)

| 날짜 | 커밋 | 내용 |
|---|---|---|
| 2026-12-19 | `fe96338` | 공통: 행동 재사용 대기(`Action.rest`·`actionRest`·`lastUsed`, DESIGN 4.15). S01 심화판 플레이 감도(5-1.13) — 카드 재사용 대기, 전화 하루 3통, 회의 장면 32개 추가 |
| 2026-12-19 | `29524d7` | S01 심화판 의원에게 전화(5-1.12) — 10분·이동 없음, 관계 50 미만·회의 중이면 메모만, 약속 불가(`memberRules.phone`) |
| 2026-12-18 | `edd7980` | S01 심화판 의원회관 층별 화면·보좌진에게 묻기 — 위치는 기본으로 모름(`memberRules.annex`), 공통 명령 `walk` |
| 2026-12-18 | `bd35378` | S01 심화판 엇갈린 방문(`contested`)·장을 넘는 약속(`dueChapters`·`keptBy: budget`) |
| 2026-12-19 | `aec6eb6` | S04 같은 카드 되풀이 줄이기(5-4.15) — 공통: 행동 `cooldown`·`maxUses`, 카드 제한 표시, 돌발 데이터 테스트를 S04까지. S04 카드 제한·역할 카드 32장·돌발 8장·아침 사건 5장·재균형 |
| 2026-12-19 | `894e0d8` | 플레이 감도 점검(S04 5-4.14) — 공통: 피로 반올림 대칭(`fadeDelta`), 동료의 의원 방문을 동료 칸으로·방문 기록 어조 수정, 협력정당 대표의 「나」 칸 색. S04 1장 목표 교체, 시뮬 `FEEL=1` |
| 2026-12-19 | `e7b0371` | S04 역할별 장 목표 — 공통 `ChapterConfig.roleGoals`, 바른길당 대표·국무총리 목표, 시뮬 `GOALS=1` 달성률 |
| 2026-12-17 | `9564c87` | 문서를 공통/시나리오별로 분리, 채팅 나누는 법(`SESSIONS.md`) |
| 2026-12-17 | `4aeed61` | 역할별 글(`roleText`) — 사건·장·돌발·스캔들 글을 맡은 인물의 자리에 맞게. 대통령·대권주자는 「지시」 대신 「요청」, 청문회 임명은 대통령만 |
| 2026-12-17 | `0c66f2f` | 약속 종류를 받는 사람의 소속에 맞게(`to`), 당직 없는 인물의 약속(`roles`/`excludeRoles`) |
| 2026-12-17 | `21e7032` | 모바일·아이패드 화면 손질 |
| 2026-12-17 | `bf4deaa` `b6b7693` `16e6073` `0ff3dc6` | 역할별로 화면 정리 — 맡지 않은 칸 접기, 목표 한 줄, 오늘 기록 접기, S06 「지켜볼 흐름」 |
