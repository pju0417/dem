# 정족수 — 한국 정치 시뮬레이션

한국 정치사의 실제 사건을 시나리오로, 양 진영 중 하나를 맡아 **의석·정족수**와 **민심** 사이에서 결정을 내리는 턴제 정치 시뮬레이션.

▶ 플레이: https://pju0417.github.io/dem/

- 정당·인물은 가상, 사건 구조는 실제. 엔딩의 「실제 기록」 카드에 출처와 함께 실제 사실을 담았습니다.
- 양 진영 모두 플레이 가능. 엔딩은 **성과 × 정당성** 2축으로 평가합니다.

## 현재 시나리오
| # | 제목 | 상태 |
|---|---|---|
| S01 | 다수의 힘인가, 다수의 횡포인가 (2026 · 22대 국회) | ✅ 플레이 가능 |
| S04 | 탄핵 (2004 대통령 탄핵소추) | 🔒 미리보기 (`?preview`) |
| S06 | 12·3 계엄의 밤 (2024) | 🔒 미리보기 (`?preview`) |
| S02·S03·S05·S07~ | 1987 개헌 협상, 3당 합당, 촛불, 조기 대선 … | 로드맵 (docs/DESIGN.md 6장) |

## 개발
```bash
npm install
npm run dev        # 개발 서버
npm test           # 엔진·데이터 테스트
npm run simulate   # 밸런스 시뮬레이션 (양 진영 엔딩 분포)
npm run build      # GitHub Pages용 빌드
npm run build:single  # 오프라인 단일 HTML (dist-single/index.html)
```

설계: 공통 [`docs/DESIGN.md`](docs/DESIGN.md) · 시나리오별 [`docs/scenarios/`](docs/scenarios/) · 채팅 나누는 법 [`docs/SESSIONS.md`](docs/SESSIONS.md) · Claude Code 작업 규칙: [`CLAUDE.md`](CLAUDE.md)
