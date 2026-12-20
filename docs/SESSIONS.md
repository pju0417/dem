# 채팅 나누는 법 — 시나리오별 작업

게임이 커져서 한 채팅이 모든 시나리오를 다루면 맥락이 넘친다. **시나리오 하나 = 채팅 하나**로 나누고, 여러 시나리오에 걸친 일은 **공통 채팅**에서 한다.

## 채팅 종류

| 채팅 | 맡는 일 | 먼저 읽을 문서 |
|---|---|---|
| S01 다수결 | S01 데이터·모드(학생용·기본·심화판), 심화판 전용 장치(상임위·돌발·스캔들·청문회·재보궐·예산) | `docs/scenarios/s01-majority.md` |
| S04 탄핵 | S04 데이터, 소추 사유·표결·총선·헌재(`impeachCase` `election`) | `docs/scenarios/s04-impeachment.md` |
| S06 계엄의 밤 | S06 데이터, 시계 모드(`night`)와 `NightMain`·`NightEnding` | `docs/scenarios/s06-martial-law.md` |
| 새 시나리오 (S02·S05·S07…) | 설계 → 데이터 → 필요한 엔진 장치 | `docs/DESIGN.md` 6장 로드맵 → 새 `docs/scenarios/<id>.md` |
| 공통 | 공통 엔진·공통 화면·저장·PWA·그림 파이프라인·배포, 여러 시나리오에 걸친 점검(예: 「역할에 안 맞는 글」 점검) | `docs/DESIGN.md` |

모든 채팅은 루트 `CLAUDE.md`(작업 규칙)를 자동으로 읽는다. 시나리오 데이터 폴더(`src/data/scenarios/<id>/`)에도 짧은 `CLAUDE.md`가 있어, 그 폴더 파일을 열면 해당 시나리오 문서를 읽으라는 안내가 붙는다.

## 새 채팅 첫 메시지 (복사해서 쓰기)

```
S04 탄핵 시나리오 작업 채팅이야. docs/scenarios/s04-impeachment.md와
docs/DESIGN.md의 3·4장을 먼저 읽고, 「작업 안내」의 남은 일부터 정리해 줘.
이번에 할 일: (여기에 적기)
```

S01이면 `s01-majority.md`, S06이면 `s06-martial-law.md`로 바꾼다. 공통 채팅은 「공통 작업 채팅이야. docs/DESIGN.md와 docs/SESSIONS.md를 먼저 읽어 줘」로 시작한다.

## 경계 — 어느 파일이 누구 것인가

**공통 파일** (바꾸면 모든 시나리오에 영향 — `npm test` 전부 + 바뀐 장치를 쓰는 시나리오마다 시뮬)
- 엔진: `types` `reducer` `paths` `rules` `rng` `roles` `actions` `ai` `endings` `media` `talks` `meetings` `chapters` `members` `impeachCore` `index`
- 화면: `Main` `Ending` `Title` `SideSelect` `RoleSelect`, `components/`의 `ActionPanel` `Guide` `Chapters` `Members` `Hemicycle` `GaugeBar` `BillList` `BillInfo` `Briefing` `IssueBoard` `Meeting` `Talk` `Saves` `Modes` `Pwa` `common`, `src/index.css`, `src/ui/art/`, `src/ui/audio/`
- 데이터: `src/data/regions.json`, `src/data/scenarios/index.ts`·`modes.ts`
- 테스트: `tests/data.test.ts`(모든 시나리오의 콘텐츠 규칙), `tests/start.ts`

**시나리오 전용에 가까운 파일** (그 채팅이 자유롭게)
- S01: 엔진 `committee` `prologue` `clock` `surprises` `scandals` `hearing` `byelection` `budget`, 화면 `Committee` `Clock` `Surprise` `Scandals` `Hearing` `ByElection` `Budget` `RegionMap` `Epilogue`
- S04: 엔진 `impeachCase` `election`, 화면 `ImpeachCase`
- S06: 엔진 `night`, 화면 `NightMain` `NightEnding`
- 각자의 `src/data/scenarios/<id>/`, `docs/scenarios/<id>.md`

시나리오 채팅이 공통 파일을 고쳐야 하면:
1. 장치는 일반화해서 넣고 시나리오 JSON에서 켜고 끈다(CLAUDE.md 규칙). 「이 시나리오만」 분기를 공통 코드에 넣지 않는다.
2. 커밋 제목 앞에 `공통:`을 붙이고, 본문에 영향받는 시나리오를 적는다.
3. `npm test` 전부, 그 장치를 쓰는 다른 시나리오의 시뮬도 돌린다.
4. 공통 설계(`docs/DESIGN.md`)의 해당 절을 고친다.

## 브랜치와 배포 — 채팅이 동시에 돌 때

- 채팅마다 자기 작업 브랜치에 커밋한다(같은 브랜치를 두 채팅이 함께 쓰지 않는다).
- 메인 배포는 사용자가 「배포해줘」라고 할 때만. 그 전에 `git fetch origin main` → 메인이 앞서 있으면(다른 채팅이 먼저 배포) **메인을 내 브랜치에 merge** → `npm test`·`npx tsc -b`·`npm run build` 다시 통과 → 그다음 메인에 push. 강제 push 금지.
- 저장 형식(`jeongjoksu-save-v*`)을 바꾸는 일은 공통 채팅에서만 한다.

## 채팅을 끝낼 때

- 시나리오 문서 맨 위 「작업 안내」의 **남은 일**을 갱신한다(다음 채팅이 여기서 시작한다).
- 바뀐 장치는 그 문서(또는 공통이면 `DESIGN.md`)에 적는다. 절 번호는 이어서 붙인다(S01은 5-1.x, S04는 5-4.x, S06은 5-6.x).
- `docs/MEMORY.md`의 현황 표에 한 줄(날짜·커밋·무엇이 바뀌었나).
