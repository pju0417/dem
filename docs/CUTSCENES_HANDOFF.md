# 컷씬·그림 작업 인수인계 (GPT용)

> 2026-12-22 작성. 이 저장소를 처음 보는 작업자(GPT)가 컷씬과 그림 작업을 바로 시작할 수 있게 정리했다.
> 지금 있는 것(표결 장면)을 기준으로 삼고, 새로 만들 컷씬 세 가지와 필요한 그림을 적었다.

## 0. 먼저 읽을 것

1. `CLAUDE.md` — 작업 규칙 전체. 이름은 Claude용이지만 이 저장소의 모든 작업자가 지킨다.
2. `docs/DESIGN.md` 8장 「화면 구성」 — 표결 장면·배경음악·이미지 슬롯이 어떻게 붙어 있는지.
3. `docs/ART_SLOTS.md` — 그림 자리 540개 목록(자동 생성), 채움 현황, 공통 그림 규칙.
4. `docs/SESSIONS.md` — 공통 파일과 시나리오 전용 파일의 경계, 브랜치·배포 순서.
5. 시나리오 문서 — `docs/scenarios/s01-majority.md`, `s04-impeachment.md`, `s06-martial-law.md`.

## 1. 프로젝트 한 줄과 명령어

「정족수」는 한국 정치사 사건을 시나리오로 플레이하는 턴제 웹 게임이다(Vite + React + TypeScript, Tailwind, framer-motion, zustand). 시나리오는 셋이다.

| 시나리오 | id | 진행 방식 | 모드 |
|---|---|---|---|
| S01 다수의 힘인가, 다수의 횡포인가 | `s01-majority` | 하루 단위(아침 → 전략 → 저녁 → 다음 날) | 기본 4일, 학생용 3일, 심화판(`adult`) 15일·4장 |
| S04 탄핵 | `s04-impeachment` | 하루 단위, 12일·4장 | 기본 |
| S06 12·3 계엄의 밤 | `s06-martial-law` | 시계 모드 — 하룻밤(22:27 → 02:30), 10분 단위 | 기본·학생용 |

```bash
npm install
npm run dev            # 개발 서버 (http://localhost:5173/dem/)
npm test               # 엔진·데이터 테스트 — 커밋 전 반드시 통과
npx tsc -b             # 타입 검사
npm run build          # 배포 빌드 (dist/)
npm run build:single   # 단일 HTML (dist-single/) — 배경음악은 빠진다
npm run art:slots      # docs/ART_SLOTS.md 갱신 (그림을 넣거나 슬롯을 더한 뒤)
npm run simulate       # 밸런스 시뮬레이션 (엔진을 고쳤을 때만)
```

**브랜치:** 작업은 자기 작업 브랜치에서 한다. `main`에 올리는 것이 곧 배포(GitHub Pages)이므로 사용자가 「배포해줘」라고 할 때만 올린다. 그 전에 `git fetch origin main` → 메인이 앞서 있으면 메인을 내 브랜치에 merge → `npm test`·`npx tsc -b`·`npm run build` 통과 → push. 강제 push 금지.

**커밋:** 여러 시나리오에 걸친 공통 파일을 고치면 제목 앞에 `공통:`을 붙이고 본문에 영향받는 시나리오(S01·S04·S06)를 적는다. `docs/MEMORY.md` 「최근 변경」 표에 한 줄을 더한다(표 머리 `| 날짜 | 커밋 | 내용 |`, 「시나리오 현황」 표와 헷갈리지 말 것).

## 2. 꼭 지킬 규칙

### 구조
- 엔진(`src/engine`)은 순수 함수만 둔다. React·DOM·`Math.random`을 쓰지 않고, 시드 난수(`rng.ts`)만 쓴다. 컷씬은 화면(UI) 일이므로 엔진은 거의 건드릴 일이 없다. 숫자가 더 필요하면 상태에 **기록만** 더한다(예: 예산 표결 `budget.vote`). 이때도 난수 호출 순서는 바꾸지 않는다(밸런스가 바뀐다).
- **게임 글(대사·자막·헤드라인)은 전부 JSON에** 둔다(`src/data/scenarios/<id>/*.json`). TS 코드에 콘텐츠를 하드코딩하지 않는다. 숫자·이름을 끼우는 틀 글(「찬성 194」 같은 것)은 코드에 둬도 된다.
- 새 장치는 일반화해서 넣고, 시나리오 JSON에서 켜고 끈다. 공통 코드에 「이 시나리오만」 분기를 넣지 않는다.
- 이미지는 `<Art id>` 슬롯으로만 넣는다(`src/ui/art/Art.tsx`). 새 슬롯은 `src/ui/art/slots.ts`에 브리프와 함께 등록하고 `npm run art:slots`를 돌린다.
- 색·패널·버튼은 `src/index.css`의 토큰만 쓴다(`ink-*`, `paper`, `lamp`, `lamp-dim`, `good`, `bad`, `.panel`, `.btn-game`, `.btn-ghost`).

### 내용 (테스트가 일부를 검사한다)
- 실존 인물의 실명과 실제 정당명은 게임 속 인물·정당으로 쓰지 않는다. 직함(대통령, 국회의장, 원내대표 …)과 가상 정당만 쓴다.
  - 가상 정당과 색: 한결당 `#1F8A8A`(청록), 바른길당 `#7B5EA7`(보라), 새솔당 `#D98E04`(호박색), 무소속 `#8A8A8A`(회색).
  - 실제 정당 색(파랑·빨강 계열)은 쓰지 않는다.
- 실명과 실제 정당명은 `reality.json`의 「실제 기록 카드」에서만, 출처(`source`, `date`)와 함께 사실로 쓴다.
- 지역은 권역(수도권·강원·충청·호남·대구·경북·부산·울산·경남·제주)까지만 쓴다. 시·군·구·선거구 이름은 실제 기록 카드에서만 쓴다(테스트로 검사).
- 실제 언론사 이름도 쓰지 않는다. 신문 1면에는 제호 대신 「조간」 「○일 아침」처럼 쓴다.
- 양 진영 모두 플레이할 수 있어야 한다. 한쪽 시점의 컷씬을 넣으면 반대쪽도 같은 분량·같은 강도로 넣는다. S04는 제3 역할(새솔당 등), S06은 역할(의원·국무위원·지휘관 등)이 여럿이다.
- S06은 실제 사건이다. 「게임 속 가정」이라고 붙은 결말은 컷씬에서도 그 표시를 지운다. 진압·명령 수행 쪽 결정은 딜레마로만 보여 준다.
- 진행 중인 재판·수사는 기준 시점(`asOf`)을 적는다.

### 글 표기
- **문체**
  - 기본·심화판 내레이션(에필로그 자막, 장면 묘사)은 평서체 「-다」로 쓴다. 예: 「회기가 끝나고, 몇 달이 흘렀다.」
  - 화면 안내 문구는 합니다체로 쓴다. 예: 「다음 화면에서 결과가 발표됩니다.」
  - 학생용 모드의 글(장면 본문·선택지·결과·엔딩)은 해요체로 쓴다. 인물이 따옴표로 하는 말은 그대로 둔다.
- **마이너스는 「−」(U+2212)**, 하이픈 「-」을 쓰지 않는다. 플러스는 「+」.
- **제목·법안명은 「」로 감싼다.** 안쪽 큰따옴표는 `bracket()`(`src/engine/josa.ts`)이 ‘ ’로 바꿔 준다.
- **조사:** 변하는 이름 뒤 조사는 `josa(word, '이')`(이/가, 은/는, 을/를, 과/와, 으로/로)로 붙인다. JSON 글에서는 `{me|과}` `{them}` 틀을 쓴다(에필로그 참고).
- **글자 크기:** 최소 12px. 라벨은 `text-xs`(13px), 본문은 `text-sm`(15px).
- **터치:** 터치 대상은 최소 44px(`min-h-11`)로 한다.

## 3. 지금 있는 컷씬 — 새 컷씬의 기준

### 3-1. 표결 장면 (세 시나리오 공통)

본회의장 그림 위로 찬성표가 한 표씩 차오르고, 가결선을 넘으면 초록으로 바뀐다. 이어 가결/부결 도장이 찍히고 한 줄 설명이 붙는다.

**파일:** `src/ui/components/VoteScene.tsx`

| 이름 | 하는 일 |
|---|---|
| `VoteShot` | 장면 한 장의 데이터. `key` `kicker`(머리) `title` `yes` `no?` `needed` `total` `present?` `passed` `good?`(플레이어에게 좋은가 — 도장 색) `passLabel?` `failLabel?` `note?` `lineLabel?` |
| `billShots(sc, s)` | 그날 법안·필리버스터 종결 표결 (`s.votes`의 `VoteRecord`) |
| `caseShot` | S04 대통령 탄핵소추안 (`s.impeachCase.voteDay·yes·stage`) |
| `budgetShot` | S01 심화판 예산안 (`s.budget.vote` — 엔진이 남긴 찬성·반대) |
| `hearingShot` | S01 심화판 국무위원 탄핵소추안 (`s.hearing.impeach`) |
| `nightShot` | S06 해제 요구 결의안 (`s.night.vote`, `votedAt`) |
| `overnightShots` / `endingShots` | 밤사이 표결 묶음 / 결말에서 틀 것 |
| `markShown` / `notShown` | 이미 튼 장면 기록 — 판마다(`scenarioId:seed:key`) 한 번만 |
| `VoteScene({ shots, onDone })` | 화면. 여러 장을 차례로 |
| `OvernightVoteScene` | 아침이 밝으면 지난밤 표결을 튼다 |

**나오는 때와 거는 곳**

| 시나리오 | 때 | 코드 |
|---|---|---|
| S01·S04 | 저녁 뉴스 창보다 먼저, 그날 표결을 한 건씩 | `src/ui/screens/Main.tsx` `EveningModal` — `scene`이 끝나야 저녁 창(`Modal`)이 열린다 |
| S04 탄핵소추안, S01 심화판 예산안·국무위원 탄핵소추안 | 밤사이 표결 → 다음 날 아침 앞 | `Main.tsx`의 `<OvernightVoteScene>` |
| S06 | 결의안이 성립한 순간 | `src/ui/screens/NightMain.tsx` (`voteShots`) |
| 표결과 함께 판이 끝날 때(S06 결의안, 마지막 밤의 소추안·예산안) | 결말 화면·에필로그보다 먼저 | `src/ui/screens/Ending.tsx` `Ending({ live })` → `endingShots`. `live`는 `src/App.tsx`가 「게임 → 결말」로 막 넘어온 때만 참 |

**조작과 연출**
- 숫자는 2.4초 동안 오른다(framer `animate`). 화면을 누르면 숫자가 끝까지 간다.
- 도장(`spring`)이 찍히고 2.6초 뒤 다음 장으로 자동으로 넘어간다. 도장 뒤에 누르면 바로 넘어간다.
- 「건너뛰기 ⏭」는 남은 장을 전부 넘긴다(`onDone`). 여러 장이면 「1 / 3」을 표시한다.
- 동작 줄이기 설정(`useReducedMotion`)이면 애니메이션 없이 결과만 보여 준다.

**모양**
- 전체 화면 `fixed inset-0 z-[60]`, 위아래 영화 띠 `6vh`.
- 배경은 `<Art id={['bg-plenary','bg-chamber']}>` 위에 어두운 그라데이션을 얹는다.
- 도장 색: `GOOD #4fbf8f`, `BAD #e0576b`, 중립 `#f2dfa7`(램프색).

**다시 틀지 않기**
- 저장을 불러온 판에서 이미 지난 표결은 다시 틀지 않는다.
- 처음 그릴 때 있던 표결은 「튼 것」으로 치고, 저녁에 불러오면 `sceneDay`를 그날로 시작한다.

**테스트 id:** `vote-scene`, `vote-scene-skip`, `vote-stamp`.

### 3-2. 에필로그 영상 (S01)

결말 화면 앞에서 전체 화면 그림과 자막이 차례로 흐른다.
- 코드: `src/ui/components/Epilogue.tsx` `EpilogueFilm`. `Ending.tsx`의 `EndingBody`가 결과 화면보다 먼저 튼다. 표결 장면이 끝날 때까지는 `hold`로 기다린다.
- 데이터: `src/data/scenarios/s01-majority/epilogue.json` — 장면 `{ id, art?, brief, when?, reveal?, lines: [{ text, when? }] }`(타입 `EpilogueShot`·`EpilogueLine`·`EpilogueWhen`, `src/engine/types.ts`).
  - `when`으로 결말 사분면(`quadrant`)·진영 조건에 따라 줄을 고른다.
  - `{me|과}` `{them}` 틀로 정당 이름과 조사를 붙인다.
- 그림: `s01-majority/epilogue-<id>`. `brief`가 그대로 그림 브리프가 된다.
- 연출: `z-[80]`. 누르면 다음 자막, 일시정지, 「건너뛰기」가 있다. 자막 한 줄 시간은 글자 수에 비례한다(`lineMs`).

**새 컷씬의 데이터 모양은 이 파일을 본뜨면 된다.** 그림은 장면 id로, 자막 줄은 조건과 틀로, 결말·진영별 분기는 `when`으로 처리한다.

### 3-3. 이미 컷씬 같은 화면 (참고)

| 화면 | 코드 | 그림 |
|---|---|---|
| 아침 조간 1면 머리(사건 창 맨 위) | `Main.tsx` `EventModal` — `s.headlines`(어제 저녁 상위 3건) | `bg-newspaper` |
| 저녁 뉴스(LIVE 배지) | `Main.tsx` `EveningModal` | `bg-newsroom` |
| 장 시작 카드 / 장 결산 막간 | `src/ui/components/Chapters.tsx` `ChapterCard` / `ChapterInterlude` | 없음 |
| S06 장면 카드(속보 포함) | `NightMain.tsx` 아래 `Modal` — `pendingBeat`, `breaking` 표시 | `s06-martial-law/beat-<id>` |
| 결말 | `Ending.tsx`, S06은 `src/ui/screens/NightEnding.tsx` | `<시나리오>/ending-<id>` (56장 모두 있음) |

### 3-4. 겹침 순서 (z-index)

- `z-40` 배경음악 조절 창
- `z-50` 일반 창(`Modal`, `src/ui/components/common.tsx`)
- `z-[60]` 표결 장면
- `z-[80]` 에필로그

새 전체 화면 컷씬은 `z-[60]`대에 두고, **그동안 뒤의 창을 열지 않는다.** `Ending.tsx`의 `hold`나 `EveningModal`의 `scene`처럼 「컷씬이 끝나야 다음 창의 `open`이 참」이 되게 한다. 컷씬 위로 창이 겹쳐 뜨면 안 된다.

## 4. 새로 만들 컷씬

### 4-0. 공통 틀 — 먼저 만들 것

`src/ui/components/Cutscene.tsx`(새 공통 파일)를 만들고 세 컷씬이 함께 쓴다.

- **`CutsceneFrame`**
  - 전체 화면, 영화 띠, 「건너뛰기」(44px, `data-testid="cutscene-skip"`).
  - 누르면 다음 줄/장면으로 넘어가고, 동작 줄이기면 정지 화면만 보여 준다.
  - `role="dialog" aria-modal`, `aria-label`을 단다.
  - `VoteScene`의 바깥 틀을 떼어 와 공유해도 된다.
- **재생 상태 공유**
  - zustand 작은 저장소 `useCutscene`(`playing?: string`)를 둔다.
  - `EventModal`·`BriefModal`·`ChapterCard`·S06 장면 창은 `playing`이 없을 때만 연다.
- **한 번만 틀기**
  - 표결 장면의 `markShown`/`notShown`과 같은 방식(판의 `seed` + 장면 key)으로 한다.
  - 불러온 판은 처음 그릴 때 있던 것을 「튼 것」으로 친다.
- **아침 차례:** 표결 장면 → 아침 뉴스 → 장 넘김 → 장 시작 카드 → 아침 사건 창.
- **켜고 끄기**
  - `Scenario` 타입(`src/engine/types.ts`)에 `cutscenes?: { morningNews?: …; chapterTitle?: boolean; frontPage?: boolean }`처럼 선택 필드를 더한다.
  - 시나리오 JSON에서 켠다. 없으면 지금처럼 동작한다.
- 장면이 바뀌어도 배경음악은 끊기지 않게 둔다(§6).

### 4-1. 아침 뉴스 장면 — TV 앵커 + 속보 자막

어젯밤 일을 TV 아침 뉴스로 보여 준다. 앵커가 첫 소식을 읽고, 아래 자막 띠에 헤드라인이 흐른다. **5–8초짜리 짧은 장면**으로 만든다. 매일 같은 장면이 나오면 단조로우니, 「큰 일이 있던 다음 날」만 튼다.

| 시나리오 | 언제 | 내용 |
|---|---|---|
| S01 (기본·학생용·심화판) | 2일째부터. 전날 본회의 표결이나 `[속보]`·`good`/`bad` 기록이 있던 아침만 | 앵커 첫 문장 + `s.headlines[0]` 큰 자막 + 나머지 헤드라인은 아래 흐르는 띠 |
| S04 | 위와 같음. 특히 소추안 표결 다음 날, 총선 다음 날(`election`), 헌재 결정 다음 날 | 위와 같음. 소추안 가결이면 「속보」 붉은 띠 |
| S06 | 아침이 없다. 대신 **시작 장면**(22:27 대통령 긴급 담화, `b_decree`)과 `breaking: true`인 장면 카드 직전에 짧은 「속보」 화면 | 장면 카드 제목을 속보 자막으로 |

**거는 곳**
- **S01·S04:** `Main.tsx`에서 `<OvernightVoteScene>` 바로 다음에 `<MorningNewsScene sc s>`를 둔다. `EventModal`의 `open` 조건에 `&& !playing`을 더한다.
  - `s.headlines`는 저녁(`evening()` in `src/engine/reducer.ts`)에 상위 3건으로 정해진다. 밤사이 표결(예산안·탄핵소추안)은 `nextDay`에서 헤드라인이 더해진다.
  - 그날의 key는 `news-${s.day}`로 한다.
- **S06:** `NightMain.tsx` 아래 장면 카드 `Modal`(`open={!!pendingBeat && !tutorialOpen}`)에 `&& !playing`을 더한다. `pendingBeat.breaking`이거나 시작 장면이면 그 전에 속보 화면을 튼다(key `beat-${id}`).

**데이터:** 앵커 첫 문장 틀은 JSON에 둔다. 예: `scenario.json`의 `cutscenes.morningNews.openers: ["{day}일째 아침 뉴스입니다.", …]`. 학생용은 해요체 변형을 `modes/student.json`에 둔다.

**주의**
- S06의 대통령 담화는 TV 화면 속 연단 실루엣만 보여 준다. 얼굴이나 실제 담화 문장을 쓰지 않고, 게임 장면 글을 쓴다.
- 앵커는 창작 인물이므로 얼굴을 그려도 되지만, 실존 앵커를 닮으면 안 된다. 측면이나 화면 너머로 흐리게 처리하면 안전하다.

**그림:** `cut-news-studio`, `cut-news-breaking` (§5-1).

### 4-2. 장 넘김 장면 — 검은 화면에 날짜와 내레이션

장 결산(`ChapterInterlude`)에서 다음 장 방향을 고른 뒤, 새 장 시작 카드(`ChapterCard`)보다 먼저 나온다. 검은 화면에 날짜(dateline)가 한 줄, 내레이션 2–3줄이 차례로 떴다 사라진다. 6–10초. 누르면 다음 줄.

| 시나리오 | 장 | 날짜 줄 |
|---|---|---|
| S01 심화판 | 1장 상임위의 계절(4일) · 2장 선거법 정국(3일) · 3장 심판대(4일) · 4장 예산 정국(4일) | 날짜 라벨이 없다 → 「임시회 5일째」처럼 일차로 |
| S04 | 1장 사과냐 소추냐 · 2장 72시간 · 3장 역풍의 한 달 · 4장 헌재의 시간(각 3일) | `dayLabel(sc, day)` — 예: 「3월 첫째 주」 |
| S01 기본·학생용 | 장이 없음 → 1일째 시작에만 한 번(선택) | 「임시회 첫날」 |
| S06 | 장이 없음 → 판 시작 전에 한 번(선택) | 「12월 3일 밤 10시 27분」 (시나리오 제목에 이미 쓰는 날짜) |

**거는 곳**
- 새 장이 시작되면 `src/store/gameStore.ts`가 `chapterCard = next.chapter.index`를 넣는다(`dispatch` 안).
- `ChapterCard`(`Chapters.tsx`)의 `open`에 `&& !playing`을 더하고, 같은 조건(`card === idx`)에서 `<ChapterTitleScene>`를 먼저 튼다(key `chapter-${idx}`).
- 첫 장은 서장(`PrologueModal`, 심화판)이 끝난 뒤에 나온다.
- 저장을 불러올 때는 `chapterCard`가 비워지므로(`loadSave`) 장 넘김도 다시 나오지 않는다.

**데이터:** 장 정의에 선택 필드를 더한다. S01 심화판은 `modes/adult.json`의 `set.chapters[]`, S04는 `scenario.json`의 `chapters[]`다.

```json
"cut": {
  "dateline": "3월 첫째 주",
  "lines": [
    { "text": "소추안이 발의됐다. 72시간 안에 표결해야 한다." },
    { "text": "{me|은} 마지막 표를 세고 있었다.", "when": { "side": "ruling" } },
    { "text": "{me|은} 흔들리는 표를 찾아 나섰다.", "when": { "side": "opposition" } }
  ]
}
```

`when.side`는 지금의 `EpilogueWhen`(`src/engine/types.ts` — `winner` `close` `tier` `quadrant` `nonpartisan` `trend`)에 없는 조건이다. 장 넘김용 타입을 새로 만들면서 `side?: Side`(필요하면 `role?: string[]`)를 더한다. 진영별 줄은 양쪽 분량을 맞춘다. 장의 소개 글은 이미 진영·역할별로 있으니(`chapterIntro(ch, side, role)`), 같은 사실을 다른 말로 두 번 하지 않는다.

**그림:** 기본은 그림 없이 순수한 검은 화면이다. 장마다 은은한 배경을 쓰고 싶으면 §5-2. 파일이 없으면 플레이스홀더 대신 검은 화면이 나오게 `artUrl(id)`로 있는지 먼저 확인한다(`Art.tsx`에서 export).

### 4-3. 결말 장면 — 다음 날 신문 1면 / 뉴스 보도

결말 화면 앞에서 「다음 날 신문 1면」이 화면에 툭 떨어지듯 나온다. 큰 헤드라인, 부제, 사진(결말 그림), 숫자 상자 한두 개. 8–12초, 누르면 넘어간다.

| 시나리오 | 차례 | 1면 숫자 |
|---|---|---|
| S01 | 표결 장면(있으면) → **1면** → 에필로그 영상 → 결과 화면 | 처리한 법안 수, 헌재 무효 여부, 성과·정당성 |
| S04 | 표결 장면(있으면) → **1면** → 결과 화면 | 소추안 찬성/의결선, 헌재 결정(인용·기각), 총선 의석 |
| S06 | 결의안 표결 장면(있으면) → **1면(다음 날 아침)** → `NightEnding` | 해제 의결 시각과 재석, 또는 「표결 못 함」 |

**거는 곳:** `src/ui/screens/Ending.tsx`
- `Ending({ live })`는 지금 `votes` 상태로 표결 장면을 먼저 틀고, `<EndingBody hold>`가 에필로그를 기다리게 한다. 이것을 단계로 바꾼다: `'votes' → 'front' → 'body'`.
- S06은 `if (sc.night) return <><NightEnding />{layer}</>` 자리에 같은 단계를 넣는다.
- `live`(판을 하다가 막 끝난 때)일 때만 튼다. 결과 화면에 「1면 다시 보기」 버튼을 두는 것은 선택이다.

**데이터:** 각 결말(`endings.json` — S01 12개, S04 18개, S06 26개)에 선택 필드를 더한다.
- `"headline"`: 1면 큰 제목, 18자 안쪽.
- `"deck"`: 부제 한 줄.

없으면 결말 `title`을 헤드라인으로 쓴다. 학생용 결말(`modes/student.json`)은 해요체 대신 신문체를 쓰되 쉬운 말로 한다.

**주의**
- 제호에 실제 언론사 이름을 쓰지 않는다(「조간」 「○월 ○일 아침」).
- S06의 「게임 속 가정」 결말은 1면 귀퉁이에 「게임 속 가정」 표시를 반드시 남긴다. 가상의 결과를 사실처럼 보이게 하면 안 된다.
- 실제 기록 카드(실명·출처)는 1면에 섞지 않는다. 결과 화면 아래 그대로 둔다.

**그림:** 사진은 이미 있는 결말 그림 `<시나리오>/ending-<id>`(56장 모두 있음)를 쓴다. 신문 종이 질감은 `cut-newsprint`(§5-1)를 쓰고, 글자는 그림이 아니라 HTML로 얹는다.

## 5. 필요한 그림

### 5-0. 화풍 기준 (모든 그림)

이미 들어간 그림(`src/assets/art/`, 예: `bg-plenary.webp`, `s01-majority/epilogue-campaign.webp`)과 같은 톤을 맞춘다.

- 절제된 회화풍 2D 디지털 일러스트(반사실적)를 쓴다. 짙은 먹색 그림자에 따뜻한 램프 빛, 영화 같은 구도, 옅은 필름 그레인.
- **그림 안에 글자·숫자·로고를 넣지 않는다.** UI가 글자를 얹는다. 현수막·피켓·신문은 판독할 수 없게 흐리게 한다.
- 실존 인물 얼굴을 쓰지 않는다. 장면 속 사람은 뒷모습·실루엣·손으로만 그린다. 초상 슬롯만 창작 인물 얼굴을 그린다.
- 실제 국회의사당 대신 돔 지붕의 가상 의사당을 그린다. 실제 정당 색(파랑·빨강)을 쓰지 않는다. 정당 색은 §2의 넷만 쓴다.
- 글자가 얹히는 자리(아래 1/4, 왼쪽 1/2 등)는 어둡고 단순하게, 주요 피사체는 가운데에 둔다(`object-fit: cover`로 가장자리가 잘린다).

**프롬프트 앞머리 (영어, 모든 그림에 붙인다)**

```
Restrained painterly 2D digital illustration, semi-realistic, cinematic composition,
deep ink-black shadows (#0b0d11), warm lamp-light highlights (#f2dfa7), muted palette,
subtle film grain. No text, no letters, no numbers, no logos, no watermarks.
No real people; faces not visible (backs, silhouettes, hands only).
Fictional domed parliament, not the real Korean National Assembly building.
Party colors only teal #1F8A8A, purple #7B5EA7, amber #D98E04, grey #8A8A8A — never blue or red party colors.
```

**파일 만들기**
- 이미지 생성기의 가로 크기(예: 1536×1024)로 만든 뒤 슬롯 비율로 잘라 WebP로 저장한다.
- 예(ImageMagick): `magick in.png -resize 1200x675^ -gravity center -extent 1200x675 -quality 80 out.webp`
- 배경은 1920px 이하, 카드는 권장 크기의 2배 이하.

**넣은 뒤**
- 파일을 `src/assets/art/<슬롯 id>.webp`에 두면 코드 수정 없이 적용된다.
- `npm run art:slots`로 `docs/ART_SLOTS.md` 현황을 갱신하고, 개발 서버에서 폰(390px)·PC 화면을 확인한다.

### 5-1. 새 컷씬용 그림 (슬롯을 새로 등록한다)

`src/ui/art/slots.ts`의 공통 목록에 아래를 더하고(`id`, `w`, `h`, `where`, `brief`), `npm run art:slots`를 돌린다.

| 슬롯 id → 파일 | 크기·비율 | 장면 | 프롬프트 초안 (앞머리 + 아래) |
|---|---|---|---|
| `cut-news-studio` → `src/assets/art/cut-news-studio.webp` | 1920×1080 (16:9) | 아침 뉴스(S01·S04) | Early-morning TV news studio, cool dawn-blue light mixed with warm desk lamps. A single anchor at a sleek desk seen from a three-quarter back angle, face turned away, holding papers. Large blank studio screen behind showing a blurred domed parliament at dawn. Bottom third dark and simple for a caption ticker. |
| `cut-news-breaking` → `src/assets/art/cut-news-breaking.webp` | 1920×1080 (16:9) | 속보 화면(S06 시작·속보 장면 카드, S04 소추안 가결 다음 날) | Dark living room at night lit only by a large TV screen. On the screen, a blurred podium with two fictional flags and a dark silhouette, no face, no readable text. Phones glowing on the sofa with notification dots. Tense cold glow, deep shadows. Bottom third dark. |
| `cut-newsprint` → `src/assets/art/cut-newsprint.webp` | 1600×1000 (16:10) | 결말 신문 1면 바탕(세 시나리오) | Seamless close-up texture of off-white newsprint paper, faint fibers, slight warm vignette, a soft fold line across the middle. Completely blank — absolutely no printed text or images. |
| `s04-impeachment/cut-news-candles` → `src/assets/art/s04-impeachment/cut-news-candles.webp` | 1920×1080 (16:9) | S04 소추안 가결·총선 다음 날 아침 뉴스(선택 — 없으면 `cut-news-studio`) | TV news broadcast view of a night crowd holding candles in front of a fictional domed parliament, seen from above and behind, thousands of small warm lights, no faces, no signs with readable text. Bottom third dark. |

장 넘김 배경(선택 — 없으면 검은 화면). 1920×1080, 화면의 80% 이상이 거의 검정이고 한쪽 구석에 상징 사물만 흐리게 둔다.

| 슬롯 id | 상징 사물 (프롬프트 초안) |
|---|---|
| `s01-majority/cut-chapter-ch1` | Committee room nameplates on a long dark table, one desk lamp. |
| `s01-majority/cut-chapter-ch2` | An unrolled electoral district map with pins, blurred, in lamp light. |
| `s01-majority/cut-chapter-ch3` | A sealed envelope and a gavel on a dark wooden bench of a constitutional court. |
| `s01-majority/cut-chapter-ch4` | Stacks of thick budget binders with sticky tabs, late at night. |
| `s04-impeachment/cut-chapter-ch1` | A drafted apology speech on a lectern, crumpled pages beside it. |
| `s04-impeachment/cut-chapter-ch2` | A wall clock above an empty plenary chamber, minute hand blurred. |
| `s04-impeachment/cut-chapter-ch3` | Back of election campaign posters on a night street wall, rain. |
| `s04-impeachment/cut-chapter-ch4` | Empty seats of a constitutional court hearing hall, nine chairs, cold light. |

### 5-2. 이미 등록됐지만 비어 있는 그림 — 83장

브리프·크기는 `docs/ART_SLOTS.md` 표에 슬롯마다 있다(⬜ 표시). 브리프를 프롬프트 본문으로 쓰고 §5-0 앞머리를 붙인다. 우선순위 순서는 다음과 같다.

| 순위 | 묶음 | 수 | 크기 | 지금 화면 |
|---|---|---|---|---|
| 1 | S04 아침 사건 카드 `s04-impeachment/event-E15`~`E18` | 4 | 1200×675 | 본회의장 배경(`bg-chamber`)으로 대신 나온다 |
| 2 | S06 장면 카드 `s06-martial-law/beat-*` | 22 | 1200×600 (2:1) | 색 플레이스홀더 |
| 3 | 돌발 이벤트 창 `s01-majority/surprise-*`, `s04-impeachment/surprise-*` | 10 + 9 | 1200×675 | 색 플레이스홀더 |
| 4 | 행동 카드 `s01-majority/action-*`, `s04-impeachment/action-*` | 2 + 36 | 480×320 (3:2) | 색 플레이스홀더 |

> 앞선 대화의 「본회의장 배경으로 대신 나오는 사건 그림 13장」은 S01 E11~E23이었다. 이 13장은 2026-12-20(커밋 945a768)에 모두 채워졌다. 지금 대신 나오는 사건 그림은 위 S04 4장뿐이다.

1순위 4장의 프롬프트 초안이다(앞머리 + 아래, 1200×675).

| 파일 | 사건 | 프롬프트 초안 |
|---|---|---|
| `src/assets/art/s04-impeachment/event-E15.webp` | 헌법학자들 성명 — 엇갈린 견해 | Two separate groups of scholars at two lecterns in a dim university auditorium, split composition with a dark gap in the middle, papers in hands, seen from behind and side, no faces. |
| `src/assets/art/s04-impeachment/event-E16.webp` | 외신의 시선 — 「민주주의의 시험대」 | Foreign correspondents' cameras and microphones on tripods facing a fictional domed parliament at dusk, a world map glow on a monitor in the foreground, no readable text. |
| `src/assets/art/s04-impeachment/event-E17.webp` | 첫 투표 세대 — 투표 독려 캠페인 | Young first-time voters seen from behind on a campus plaza at evening, holding blank placards and phones, a ballot-box shaped installation, hopeful warm light. |
| `src/assets/art/s04-impeachment/event-E18.webp` | 결정 앞 「승복」 공방 | Two empty podiums facing each other across a dark room with microphones, a constitutional court building silhouette through the window, tense cold light. |

## 6. 배경음악과 컷씬

- **재생기:** `src/ui/components/Bgm.tsx`.
  - 시나리오별 곡 `src/assets/bgm/<시나리오 id>.mp3`(S01 1:27, S04 1:01, S06 1:23)을 되풀이해 튼다. 곡 목록은 `src/assets/bgm/README.md`에 있다.
  - 타이틀 화면에서는 틀지 않는다. 첫 터치 뒤부터 나온다(브라우저 자동재생 제한). 다른 탭으로 가면 멈춘다.
- **설정:** `useBgm`(zustand) `{ muted, volume, save }`. localStorage `jeongjoksu-bgm`에 저장되고, 기본 크기는 0.35다.
- **조절 화면:** 도움말(?) 창의 `BgmControls`, S06 머리줄(폰은 탭 줄)의 `BgmButton`.
- **컷씬에서 음악 줄이기(덕킹)** — 지금은 없다. 넣으려면:
  1. `useBgm`에 `duck: boolean`을 더한다.
  2. `Bgm`의 크기 효과에서 `a.volume = volume * (duck ? 0.4 : 1)`로 한다.
  3. 컷씬이 열릴 때 `useBgm.setState({ duck: true })`, 닫힐 때 `false`로 한다.
- **효과음(선택 — 뉴스 시그널, 도장 소리, 신문 넘기는 소리):**
  - 슬롯을 하나 새로 만든다. 예: `src/assets/sfx/<이름>.mp3`를 `import.meta.glob(…, { query: '?url' })`으로 읽는다(`Bgm.tsx`가 곡을 읽는 방식과 같다).
  - `muted`면 틀지 않는다. 첫 터치 전에는 소리를 낼 수 없다.
  - 단일 HTML 빌드에서는 빼고(`import.meta.env.MODE === 'single'`), 서비스 워커가 미리 저장하지 않게 둔다(`scripts/vite-pwa.ts`의 `AUDIO` 정규식).
- 곡을 바꿀 때는 같은 파일 이름으로 덮어쓰기만 하면 된다. 파일 이름이 시나리오 id가 아니면 `tests/bgm.test.ts`가 실패한다.

## 7. 확인 방법

1. `npm test` · `npx tsc -b` · `npm run build` 통과.
2. 개발 서버에서 직접 본다. 판을 빨리 만들려면 저장 파일을 쓴다.
   - 화면 위 💾 → 불러오기. 또는 `localStorage['jeongjoksu-slot-auto']`에 저장 JSON을 넣고 「이어하기」.
   - 저장 JSON은 `src/store/saves.ts`의 `makeSave(state)`로 만든다. 엔진만으로 특정 순간까지 판을 돌리는 예는 `tests/` 아래에 많다(`tests/start.ts`의 `createGame`, `reduce`).
3. 폰(390×844, 아이폰 SE 320px)·아이패드 세로·PC(1440×900)에서 본다.
   - 글자가 잘리지 않는지, 가로 스크롤이 생기지 않는지 확인한다.
   - 「건너뛰기」가 44px 이상인지, 컷씬 위로 다른 창이 겹쳐 뜨지 않는지 확인한다.
4. **같은 장면이 두 번 나오지 않는지** 확인한다. 저장을 불러오거나 새로고침한 뒤 지난 컷씬이 다시 나오면 안 된다.
5. 양 진영·모든 역할로 한 번씩 본다(S04 여당·야당·제3 역할, S06 역할 여럿).
6. 동작 줄이기 설정(OS 접근성)에서도 내용이 다 보이는지 확인한다.

## 8. 함께 알아 둘 것

- `Main.tsx`의 `EveningModal` 바로 위 주석 「탄핵소추안 표결 장면 — …」은 옮겨진 컴포넌트의 흔적이다(지금은 `OvernightVoteScene`). 손볼 때 지워도 된다.
- 개발 서버에서는 그림이 없는 슬롯에 슬롯 id·권장 크기 라벨이 보인다. 배포 빌드에서는 숨겨진다.
- 저장 형식(`jeongjoksu-save-v*`)을 바꾸는 일은 하지 않는다. 컷씬은 「튼 것」 기록을 저장에 넣지 않고 메모리에만 둔다(표결 장면과 같다).
