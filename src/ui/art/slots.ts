/**
 * 이미지 슬롯 정의 — UI의 모든 '그림 자리'를 한 곳에서 관리한다.
 *
 * 규칙: `src/assets/art/<slot id>.(webp|png|jpg|jpeg|avif|svg)` 파일을 두면 자동으로 쓰인다.
 * 파일이 없으면 Art 컴포넌트가 플레이스홀더를 그린다. 슬롯 목록 문서는 `npm run art:slots`로 갱신.
 * (순수 데이터 모듈 — Vite 의존성 없음. scripts/art-slots.ts에서도 import 한다.)
 */
import type { PartyRole, Scenario } from '../../engine/types';

export interface ArtSlot {
  id: string;
  /** 권장 크기(px) */
  w: number;
  h: number;
  /** 어디에 쓰이는지 */
  where: string;
  /** 그림 내용 가이드 (이미지 생성용 브리프) */
  brief: string;
}

/** 공통 그림 규칙 — 모든 슬롯에 적용 */
export const ART_RULES = [
  '실존 인물의 얼굴·실명·실제 정당 로고·실제 정당 색(파랑·빨강 계열 상징색)을 쓰지 않는다. 초상 슬롯은 창작 인물의 얼굴을 그릴 수 있으며, 장면 속 인물은 뒷모습·실루엣·얼굴이 드러나지 않는 구도로 그린다.',
  '실제 국회의사당을 그대로 묘사하지 않고, 돔 지붕의 가상 의사당으로 각색한다.',
  '정당 색은 한결당 #1F8A8A(청록), 바른길당 #7B5EA7(보라), 새솔당 #D98E04(호박색), 무소속 #8A8A8A(회색)만 사용.',
  '톤: 밤의 본회의장 — 짙은 먹색 배경, 따뜻한 조명, 절제된 회화풍 2D 일러스트. 글자(텍스트)는 그림에 넣지 않는다(UI가 얹힘).',
  '포맷: WebP 권장(품질 80 내외). 배경은 1920px 이하, 카드·아이콘은 권장 크기의 2배 이하.',
];

export const GLOBAL_SLOTS: ArtSlot[] = [
  { id: 'bg-title', w: 1920, h: 1080, where: '타이틀 화면 전체 배경', brief: '밤, 조명이 켜진 돔 지붕의 가상 의사당 외경. 앞마당에 빈 광장, 하늘은 짙은 먹색. 화면 중앙 상단은 로고가 얹히므로 비교적 단순하게.' },
  { id: 'bg-chamber', w: 1920, h: 1080, where: '메인(전략 회의) 화면 배경 — 어둡게 깔림', brief: '위에서 내려다본 반원형 본회의장 내부, 빈 의석과 의장석, 낮은 조도. UI가 덮으므로 디테일은 가장자리 위주.' },
  { id: 'bg-newsroom', w: 1600, h: 900, where: '저녁 뉴스 모달 상단', brief: '방송국 뉴스 스튜디오 화면 — 앵커 책상(인물 없음 또는 뒷모습), 뒤 스크린에 의사당 실루엣. 하단 1/3은 자막 띠가 얹힘.' },
  { id: 'bg-plenary', w: 1600, h: 900, where: '본회의 표결 결과 패널·표결 장면(컷씬) 배경', brief: '본회의장 전광판과 표결 버튼을 누르는 손들(얼굴 없음). 차가운 조명.' },
  { id: 'aide-ruling', w: 512, h: 512, where: '아침 브리핑 — 여당 진영 보좌관 초상', brief: '정장 차림의 가상 보좌관 상반신, 서류철을 든 모습. 청록 계열 소품. 실존 인물 닮지 않게.' },
  { id: 'aide-opposition', w: 512, h: 512, where: '아침 브리핑 — 야당 진영 보좌관 초상', brief: '정장 차림의 가상 보좌관 상반신, 태블릿을 든 모습. 호박색 계열 소품. 실존 인물 닮지 않게.' },
  { id: 'bg-newspaper', w: 1600, h: 900, where: '아침 사건 창 맨 위 — 조간 신문 1면 머리(어둡게 덮이고 글자가 얹힘)', brief: '책상 위에 펼쳐진 조간 신문 더미와 커피잔, 새벽빛. 신문 글자는 판독 불가하게 흐릿하게. 위쪽 1/3에 제호·헤드라인 글자가 얹히므로 단순하게.' },
  { id: 'bill-judicial', w: 256, h: 256, where: '법안 카드 엠블럼 — 사법', brief: '저울과 법봉을 단순화한 엠블럼 아이콘. 투명 배경.' },
  { id: 'bill-procedural', w: 256, h: 256, where: '법안 카드 엠블럼 — 국회 절차', brief: '의사봉과 시계(토론 시간)를 단순화한 엠블럼 아이콘. 투명 배경.' },
  { id: 'bill-economic', w: 256, h: 256, where: '법안 카드 엠블럼 — 경제', brief: '주식 차트·건물을 단순화한 엠블럼 아이콘. 투명 배경.' },
  { id: 'bill-welfare', w: 256, h: 256, where: '법안 카드 엠블럼 — 복지', brief: '손을 맞잡은 아이와 어른, 집 모양의 엠블럼 아이콘. 투명 배경.' },
  { id: 'venue-assembly', w: 1200, h: 300, where: '행동 패널 무대 배너 — 국회', brief: '본회의장 의석 줄과 의장석을 옆에서 본 가로로 긴 장면. 왼쪽 1/2은 글자가 얹히므로 어둡게.' },
  { id: 'venue-media', w: 1200, h: 300, where: '행동 패널 무대 배너 — 언론', brief: '국회 기자회견장 — 마이크가 꽂힌 연단과 카메라 플래시, 기자들 뒷모습. 왼쪽 1/2은 어둡게.' },
  { id: 'venue-street', w: 1200, h: 300, where: '행동 패널 무대 배너 — 광장', brief: '밤의 광장과 시장 골목, 피켓과 확성기(글자 없음). 왼쪽 1/2은 어둡게.' },
  { id: 'venue-backroom', w: 1200, h: 300, where: '행동 패널 무대 배너 — 회동·밀실', brief: '한정식집 별실 혹은 호텔 라운지 — 낮은 조명, 찻잔 두 개, 테이블 위 서류봉투. 인물은 손·실루엣만. 왼쪽 1/2은 어둡게.' },
  { id: 'outlet-broadcast', w: 480, h: 270, where: '이슈 카드 기본 썸네일 — 방송 (이슈 전용 그림이 없을 때)', brief: '방송 카메라와 스튜디오 조명.' },
  { id: 'outlet-paper', w: 480, h: 270, where: '이슈 카드 기본 썸네일 — 신문', brief: '접힌 신문 더미와 윤전기(글자는 판독 불가하게).' },
  { id: 'outlet-online', w: 480, h: 270, where: '이슈 카드 기본 썸네일 — 인터넷 매체', brief: '어두운 방의 노트북 화면 빛, 커뮤니티 게시판 느낌(글자 판독 불가).' },
  { id: 'outlet-sns', w: 480, h: 270, where: '이슈 카드 기본 썸네일 — SNS', brief: '스마트폰 화면들이 겹친 모습, 재생 아이콘과 알림 점(글자 없음).' },
];

/** 연대기(타이틀) 카드 표지 — 아직 구현되지 않은 시나리오 포함 */
export const coverSlot = (key: string, title: string): ArtSlot => ({
  id: `cover-${key}`, w: 1200, h: 675, where: `연대기 카드·진영 선택 상단 — ${title}`,
  brief: `「${title}」 시기를 상징하는 장면. 인물은 실루엣·군중으로만.`,
});

export function scenarioSlots(sc: Scenario): ArtSlot[] {
  const p = (side: PartyRole) => sc.parties.find((x) => x.role === side)!;
  return [
    coverSlot(sc.id, sc.title),
    ...(['ruling', 'opposition'] as const).map((side) => ({
      id: `${sc.id}/side-${side}`, w: 1200, h: 675,
      where: `진영 선택 카드 — ${p(side).name}`,
      brief: `${p(side).name}(${p(side).color}) 당사 상황실 혹은 원내대표실. 깃발·현수막 색만 정당 색, 로고·글자 없음. 인물은 뒷모습.`,
    })),
    ...(sc.roles ?? []).map((r) => {
      const party = p(r.side);
      const title = r.nonpartisan ? r.title : `${party.name} ${r.title}`;
      const color = r.party ? `넥타이·배지 등 소품에만 정당 색(${p(r.party).color}).` : r.nonpartisan ? '당적 없는 인물의 초상은 중립 톤.' : `넥타이·배지 등 소품에만 정당 색(${party.color}).`;
      return {
        id: `${sc.id}/role-${r.id}`, w: 768, h: 768,
        where: `인물 선택 카드·헤더 초상 — ${title}`,
        brief: `${title}의 상반신. ${r.summary} 실존 인물을 닮지 않은 가상의 얼굴, 또는 얼굴이 드러나지 않는 구도. ${color} 헤더에서는 원형으로 잘려 쓰이므로 얼굴(또는 상체)을 위쪽 가운데에.`,
      };
    }),
    ...(sc.night ? nightSlots(sc) : []),
    ...(sc.roles ?? []).filter((r) => r.home && !sc.night).map((r) => ({
      id: `${sc.id}/home-${r.id}`, w: 1200, h: 300,
      where: `전략 회의 무대 배너 — ${r.home!.label}`,
      brief: `${r.home!.label}: ${r.home!.blurb}. 와이드 배너, 왼쪽은 글자가 얹히므로 어둡게. 실제 건물·로고를 그대로 쓰지 않는 가상의 공간.`,
    })),
    ...(sc.roles ?? []).filter((r) => r.aide).map((r) => ({
      id: `${sc.id}/aide-${r.id}`, w: 512, h: 512,
      where: `아침 브리핑·보좌관 조언${r.nonpartisan ? '·법안 보고' : ''} — ${r.aide} 초상 (원형으로 잘림)`,
      brief: `${r.aide}의 상반신. 얼굴이 잘 보이는 창작 인물 초상. ${r.party ? `소품에만 정당 색(${p(r.party).color}).` : r.nonpartisan ? '정당 색 없이 중립 톤.' : `소품에만 정당 색(${p(r.side).color}).`}`,
    })),
    ...(['ruling', 'opposition'] as const).filter((side) => sc.briefing?.[side]).map((side) => ({
      id: `${sc.id}/brief-${side}`, w: 512, h: 512,
      where: `아침 법안 보고 — ${p(side).name} ${sc.briefing![side].who.title} 초상 (원형으로 잘림)`,
      brief: `${p(side).name} ${sc.briefing![side].who.title}의 상반신, 두툼한 법안 서류철을 들고 보고하러 온 모습. 실존 인물을 닮지 않은 가상의 얼굴. 넥타이·배지 등 소품에만 정당 색(${p(side).color}).`,
    })),
    ...(['ruling', 'opposition'] as const).flatMap((side) =>
      Object.entries(sc.aides?.[side] ?? {}).map(([venue, aide]) => ({
        id: `${sc.id}/aide-${side}-${venue}`, w: 512, h: 512,
        where: `오늘의 일정 — ${p(side).name} ${aide!.title} 초상 (원형으로 잘림)`,
        brief: `${p(side).name} ${aide!.title}의 상반신. 「${aide!.greeting}」라고 말하며 찾아온 모습. 실존 인물을 닮지 않은 가상의 얼굴. ${venue === 'office' ? '정당 색 없이 중립 톤(대통령실·캠프 인물).' : `넥타이·배지 등 소품에만 정당 색(${p(side).color}).`}`,
      }))),
    ...sc.events.map((e) => ({
      id: `${sc.id}/event-${e.id}`, w: 1200, h: 675,
      where: `아침 브리핑 이벤트 카드 — ${e.title}`,
      brief: `「${e.title}」 상황을 보여주는 장면. ${(e.body.ruling ?? e.body.opposition ?? '').slice(0, 80)}…`,
    })),
    ...sc.actions.map((a) => ({
      id: `${sc.id}/action-${a.id}`, w: 480, h: 320,
      where: `행동 카드 — ${a.label.replace('⚠ ', '')} (${a.side === 'ruling' ? '여당' : '야당'})`,
      brief: `${a.description}${a.outOfProcedure ? ' (절차 밖 행동 — 위험·불안한 분위기, 붉은 경고 조명 대신 어두운 그림자)' : ''}${a.covert ? ' (비공개 행동 — 누아르 톤, 얼굴 없는 손·실루엣)' : ''}`,
    })),
    ...(sc.talks ?? []).map((t) => {
      const party = t.who.party ? sc.parties.find((x) => x.role === t.who.party) : undefined;
      const org = party ? `${party.name}(${party.color})` : t.who.org ?? '';
      return {
        id: `${sc.id}/talk-${t.id}`, w: 512, h: 512,
        where: `면담 창·면담 요청 목록 초상 — ${org} ${t.who.title} (원형으로 잘림)`,
        brief: `${org} ${t.who.title}의 상반신 초상. 「${t.topic}」 건으로 마주 앉은 장면의 표정. 실존 인물을 닮지 않은 가상의 얼굴, 또는 얼굴이 드러나지 않는 구도. ${party ? '배지·넥타이 등 소품에만 정당 색.' : '정당 색 없이 중립 톤.'}`,
      };
    }),
    ...(sc.surprises ?? []).map((x) => ({
      id: `${sc.id}/surprise-${x.id}`, w: 1200, h: 675,
      where: `돌발 이벤트 창 맨 위 — ${x.kind} · ${x.title}`,
      brief: `「${x.title}」 속보 장면. ${x.body.ruling.slice(0, 70)}… 인물은 실루엣·뒷모습, 긴박한 조명.`,
    })),
    ...(sc.members ?? []).map((m) => {
      const party = sc.parties.find((x) => x.role === m.party)!;
      const sen = m.seniority <= 1 ? '초선' : `${m.seniority}선`;
      return {
        id: `${sc.id}/member-${m.id}`, w: 512, h: 512,
        where: `의원 명부·찾아가기 창 초상 — ${party.name} ${sen} 의원 (${m.committee}) (원형으로 잘림)`,
        brief: `${party.name}(${party.color}) ${sen} 국회의원의 상반신 초상. 이 인물의 한마디: "${m.lines[0]}" — 그 말투가 느껴지는 표정. 실존 인물을 닮지 않은 가상의 얼굴. 배지·넥타이 등 소품에만 정당 색.`,
      };
    }),
    ...(sc.issues ?? []).map((i) => ({
      id: `${sc.id}/issue-${i.id}`, w: 480, h: 270,
      where: `이슈 보드 카드 — ${i.title}${i.spawnOnly ? (i.id.startsWith('S_') ? ' (스캔들)' : ' (가짜뉴스)') : ''} · 없으면 outlet-${i.outlet} 사용`,
      brief: `${i.summary}`,
    })),
    ...sc.endings.map((e) => ({
      id: `${sc.id}/ending-${e.id}`, w: 1600, h: 900,
      where: `엔딩 화면 상단 — ${e.title}`,
      brief: `${e.body.slice(0, 90)}…`,
    })),
    ...(sc.epilogue ?? []).filter((shot, i, all) => all.findIndex((x) => (x.art ?? x.id) === (shot.art ?? shot.id)) === i).flatMap((shot) => {
      const art = shot.art ?? shot.id;
      const sides = art.includes('{side}') ? (['ruling', 'opposition'] as const) : [null];
      return sides.map((side) => ({
        id: `${sc.id}/epilogue-${side ? art.replace('{side}', side) : art}`, w: 1920, h: 1080,
        where: `엔딩 에필로그(다음 총선) 컷 — ${shot.id}${side ? ` · ${p(side).name} 플레이 시` : ''} · 16:9 시네마, 하단에 자막`,
        brief: side ? shot.brief.replace(/\{party\}/g, p(side).name).replace(/\{color\}/g, `${p(side).color}`) : shot.brief,
      }));
    }),
  ];
}

/** 시계 모드 — 장소 배경·장면 카드 */
function nightSlots(sc: Scenario): ArtSlot[] {
  const cfg = sc.night!;
  return [
    ...(sc.roles ?? []).filter((r) => r.nonpartisan).map((r) => ({
      id: `${sc.id}/side-${r.id}`, w: 1200, h: 675,
      where: `역할 선택 카드 — ${r.title} (당적 없음)`,
      brief: `${r.summary} 정당 색 없이 중립 톤, 인물은 뒷모습·실루엣.`,
    })),
    ...cfg.places.map((pl) => ({
      id: `${sc.id}/place-${pl.id}`, w: 1200, h: 500,
      where: `밤 화면 — 지금 있는 곳: ${pl.label}`,
      brief: `${pl.blurb} 밤, 낮은 조도. 아래쪽 1/3에 글자가 얹히므로 어둡게. 실제 건물·로고를 그대로 쓰지 않는 가상의 공간, 인물은 뒷모습·실루엣.`,
    })),
    ...cfg.beats.filter((b) => b.choices).map((b) => ({
      id: `${sc.id}/beat-${b.id}`, w: 1200, h: 600,
      where: `밤 화면 장면 카드 — ${b.title}`,
      brief: `${(b.body.both ?? b.body.opposition ?? b.body.ruling ?? '').slice(0, 90)}… 얼굴이 드러나지 않는 구도, 군·경찰은 실루엣으로.`,
    })),
  ];
}
