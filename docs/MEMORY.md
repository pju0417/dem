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
| 2026-12-19 | `97db5b7` | S06 국민 반응을 숫자로 — 「여론」 트랙과 기록 「국민 반응 — 여론 +5 · …」(엔진 `NightConfig.reaction`), 글·인터뷰 내용별 여론 변화 |
| 2026-12-19 | `f2431a9` | S06 SNS 글 = 겪은 사건·내 선택·의견(고를 거리 `when`, 기록 플래그 `seen_`·`beat_`·`did_`) |
| 2026-12-19 | `cee5e71` | S06 되풀이 허용·내용에 따라 반응(말 카드 6장에 고를 거리), 다시 쓰기 간격 해제, 담화·인터뷰를 요청 장면 4개로 |
| 2026-12-19 | `770c324` | S06 SNS — 되풀이 가능, 올리는 글(사실·호소·분노·확인 안 된 소문)에 따라 반응이 다름. 엔진 `NightAction.options`·`fade` |
| 2026-12-19 | `6e2e8d3` | S06 반복 줄이기 — 다시 쓰기 간격(`cooldown`)·장소별 「지켜본다」(`waitLabel`)·본회의장/국무위원 사건 5개, 실제 기록 카드 출처 보강, 폰 머리줄 |
| 2026-12-17 | `9564c87` | 문서를 공통/시나리오별로 분리, 채팅 나누는 법(`SESSIONS.md`) |
| 2026-12-17 | `4aeed61` | 역할별 글(`roleText`) — 사건·장·돌발·스캔들 글을 맡은 인물의 자리에 맞게. 대통령·대권주자는 「지시」 대신 「요청」, 청문회 임명은 대통령만 |
| 2026-12-17 | `0c66f2f` | 약속 종류를 받는 사람의 소속에 맞게(`to`), 당직 없는 인물의 약속(`roles`/`excludeRoles`) |
| 2026-12-17 | `21e7032` | 모바일·아이패드 화면 손질 |
| 2026-12-17 | `bf4deaa` `b6b7693` `16e6073` `0ff3dc6` | 역할별로 화면 정리 — 맡지 않은 칸 접기, 목표 한 줄, 오늘 기록 접기, S06 「지켜볼 흐름」 |
