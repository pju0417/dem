import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { canFocus, canImpeach, canInquire, canProbe, canDecide, currentChapter, impeachForecast, knownTruth, reduce, type GameState, type Scenario } from '../src/engine';
import { createGame } from './start';

const sc = getScenario('s01-majority', 'adult');
const hc = sc.hearing!;

function toStrategy(s: GameState): GameState {
  for (let g = 0; g < 30 && (s.phase === 'morning' || s.phase === 'interlude'); g++) {
    if (s.phase === 'interlude') s = reduce(sc, s, { type: 'chooseTransition', index: 0 });
    else if (s.currentEventId) s = reduce(sc, s, { type: 'chooseEvent', index: 0 });
    else if (s.briefs?.length) s = reduce(sc, s, { type: 'brief', billId: s.briefs[0], index: 0 });
  }
  return s;
}
function next(on: Scenario, s: GameState): GameState {
  if (s.phase === 'strategy') s = reduce(on, s, { type: 'endStrategy' });
  if (s.phase === 'evening') s = reduce(on, s, { type: 'nextDay' });
  return toStrategy(s);
}
function toDay(role: string, day: number, seed = 4): GameState {
  const r = sc.roles!.find((x) => x.id === role)!;
  let s = toStrategy(createGame(sc, r.side, seed, { role }));
  for (let g = 0; g < 80 && s.day < day && s.phase !== 'ended'; g++) s = next(sc, s);
  return s;
}
const N1 = hc.nominees[0];
const sev = (id: string) => N1.doubts.find((d) => d.id === id)!.severity;

describe('인사청문 데이터', () => {
  it('지명·청문·결정은 3장 안, 탄핵은 4장 안, 의혹은 고를 수보다 많다', () => {
    const ch = (day: number) => {
      let d = 0;
      return sc.chapters!.findIndex((c) => (d += c.days) >= day);
    };
    expect(ch(hc.nominateDay)).toBe(2);
    expect(ch(hc.decideDay)).toBe(2);
    expect(hc.nominateDay).toBeLessThan(hc.hearingDay);
    expect(hc.hearingDay).toBeLessThan(hc.decideDay);
    expect(ch(hc.impeachment!.fromDay)).toBe(3);
    expect(hc.impeachment!.lastDay).toBeLessThan(sc.days);
    for (const n of hc.nominees) expect(n.doubts.length).toBeGreaterThan(hc.maxFocus);
  });
});

describe('인사청문회 진행', () => {
  it('지명 날 아침 후보자가 생기고, 의혹 진실은 시드로 정해진다', () => {
    const a = toDay('o_floor', hc.nominateDay);
    const b = toDay('o_floor', hc.nominateDay);
    expect(currentChapter(sc, a)?.title).toContain('3장');
    expect(Object.keys(a.hearing!.nominees)).toEqual(hc.nominees.map((n) => n.id));
    expect(a.hearing!.nominees.N1.doubts).toEqual(b.hearing!.nominees.N1.doubts);
  });

  it('사실 확인한 진영만 진실을 알고, 같은 의혹은 한 번만', () => {
    let s = toDay('o_floor', hc.nominateDay);
    expect(knownTruth(s, 'opposition', 'N1', 'land')).toBeUndefined();
    expect(canProbe(sc, s, 'N1', 'land')).toBe(true);
    s = reduce(sc, s, { type: 'hearingProbe', nomineeId: 'N1', doubtId: 'land' });
    expect(knownTruth(s, 'opposition', 'N1', 'land')).toBe(s.hearing!.nominees.N1.doubts.land.truth);
    expect(knownTruth(s, 'ruling', 'N1', 'land')).toBeUndefined();
    expect(canProbe(sc, s, 'N1', 'land')).toBe(false);
    expect(canFocus(sc, s, 'N1', 'address')).toBe(false); // 청문회 날이 아니다
  });

  it('청문회: 사실인 의혹은 흠 점수로, 해명 준비는 1점 덜, 사실무근을 몰아붙이면 역풍', () => {
    let s = toDay('o_floor', hc.hearingDay);
    const d = s.hearing!.nominees.N1.doubts;
    d.land.truth = true;
    d.address.truth = false;
    d.advisor.truth = true;
    d.land.defended = true; // 정부 쪽이 준비한 셈
    for (const x of Object.values(s.hearing!.nominees.N2.doubts)) x.defended = true;
    s.hearing!.nominees.N1.doubts.advisor.defended = false;
    expect(canFocus(sc, s, 'N1', 'land')).toBe(true);
    s = reduce(sc, s, { type: 'hearingFocus', nomineeId: 'N1', doubtId: 'land' });
    s = reduce(sc, s, { type: 'hearingFocus', nomineeId: 'N1', doubtId: 'address' });
    expect(canFocus(sc, s, 'N1', 'advisor')).toBe(false); // 후보자당 maxFocus건
    const centrist = s.parties.opposition.gauges.centrist;
    s = reduce(sc, s, { type: 'endStrategy' });
    s = reduce(sc, s, { type: 'nextDay' });
    const st = s.hearing!.nominees.N1;
    expect(st.stage).toBe('heard');
    expect(st.verdict).toBe(sev('land') - 1);
    expect(st.doubts.address.exposed).toBe(false);
    expect(knownTruth(s, 'ruling', 'N1', 'address')).toBe(false);
    expect(s.parties.opposition.gauges.centrist).toBeLessThan(centrist + (sev('land') - 1) + 1);
  });

  it('보고서를 거부하면 임명 강행(보고서 없이), 흠이 크면 AI 정부는 철회', () => {
    let s = toDay('o_floor', hc.decideDay);
    const n1 = s.hearing!.nominees.N1;
    const n2 = s.hearing!.nominees.N2;
    n1.verdict = 2;
    n2.verdict = hc.withdrawAt;
    s = reduce(sc, s, { type: 'hearingReport', nomineeId: 'N1', adopt: false });
    s = reduce(sc, s, { type: 'hearingReport', nomineeId: 'N2', adopt: false });
    s = next(sc, s);
    expect(s.hearing!.nominees.N1.stage).toBe('appointed');
    expect(s.hearing!.nominees.N1.forced).toBe(true);
    expect(s.hearing!.nominees.N2.stage).toBe('withdrawn');
  });

  it('정부 쪽 플레이어: 결정 날 아침 보고서가 와 있고, 임명·철회를 고른다', () => {
    let s = toDay('r_president', hc.decideDay);
    expect(s.hearing!.nominees.N1.report).toBeDefined();
    expect(canDecide(sc, s, 'N1', true)).toBe(true);
    s = reduce(sc, s, { type: 'hearingDecide', nomineeId: 'N2', appoint: false });
    expect(s.hearing!.nominees.N2.stage).toBe('withdrawn');
    s = reduce(sc, s, { type: 'hearingDecide', nomineeId: 'N1', appoint: true });
    s = next(sc, s);
    expect(s.hearing!.nominees.N1.stage).toBe('appointed');
  });
});

describe('탄핵소추', () => {
  function appointed(role: string): GameState {
    let s = toDay(role, hc.decideDay);
    for (const n of hc.nominees) {
      s.hearing!.nominees[n.id].verdict = 4;
      if (s.playerSide === 'opposition') s = reduce(sc, s, { type: 'hearingReport', nomineeId: n.id, adopt: false });
      else s = reduce(sc, s, { type: 'hearingDecide', nomineeId: n.id, appoint: true });
    }
    for (let g = 0; g < 20 && s.day < hc.impeachment!.fromDay; g++) s = next(sc, s);
    return s;
  }

  it('발의 → 다음 날 밤 무기명 표결, 결과는 흠·결속·단속에 달렸다', () => {
    let s = appointed('o_floor');
    expect(s.hearing!.nominees.N1.stage).toBe('appointed');
    expect(canImpeach(sc, s, 'N1')).toBe(true);
    s = reduce(sc, s, { type: 'impeach', nomineeId: 'N1' });
    expect(canImpeach(sc, s, 'N2')).toBe(false); // 한 번만
    s.hearing!.nominees.N1.verdict = 8;
    s.parties.ruling.gauges.unity = 20;
    s = reduce(sc, s, { type: 'impeachRally' });
    const f = impeachForecast(sc, s);
    expect(f.yes).toBeGreaterThanOrEqual(f.needed);
    s = next(sc, s); // 발의한 날 밤 — 아직
    expect(s.hearing!.impeach!.result).toBeUndefined();
    s = next(sc, s);
    expect(s.hearing!.impeach!.result).toBe('passed');
  });

  it('흠이 없으면 부결되고 소추한 쪽이 역풍을 맞는다', () => {
    let s = appointed('o_floor');
    s.hearing!.nominees.N1.verdict = 0;
    // 같은 이틀을 소추 없이 보낸 판과 비교 (그사이 회의 장면 등 다른 변화는 같다)
    const base = next(sc, next(sc, s));
    s = reduce(sc, s, { type: 'impeach', nomineeId: 'N1' });
    s = next(sc, s);
    s = next(sc, s);
    expect(s.hearing!.impeach!.result).toBe('failed');
    expect(s.world.legitimacy.opposition).toBeLessThan(base.world.legitimacy.opposition);
  });

  it('정부 쪽은 장관을 경질해 소추안을 폐기시킬 수 있다', () => {
    let s = appointed('r_president');
    s.hearing!.impeach = { nomineeId: 'N1', day: s.day };
    expect(canDecide(sc, s, 'N1', false)).toBe(true);
    s = reduce(sc, s, { type: 'hearingDecide', nomineeId: 'N1', appoint: false });
    expect(s.hearing!.impeach!.result).toBe('void');
    expect(s.hearing!.nominees.N1.stage).toBe('withdrawn');
  });
});

describe('국정조사 요구 — 과반이 안 되는 견제 쪽의 길', () => {
  function appointed(role: string, seed: number, verdict: number): GameState {
    let s = toDay(role, hc.decideDay, seed);
    for (const n of hc.nominees) {
      s.hearing!.nominees[n.id].verdict = verdict;
      if (s.playerSide === 'opposition') s = reduce(sc, s, { type: 'hearingReport', nomineeId: n.id, adopt: false });
      else s = reduce(sc, s, { type: 'hearingDecide', nomineeId: n.id, appoint: true });
    }
    return s;
  }

  it('AI 야당은 과반에 모자라면 탄핵소추 대신 국정조사를 요구하고, 다음 날 조사계획서 카드가 온다', () => {
    let inquiries = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      let s = appointed('r_president', seed, 4);
      for (let g = 0; g < 20 && s.day <= hc.inquiry!.lastDay && !s.hearing!.inquiry; g++) s = next(sc, s);
      expect(s.hearing!.impeach, `seed ${seed}`).toBeUndefined();
      if (!s.hearing!.inquiry) continue;
      inquiries++;
      // 요구한 다음 날 — 조사계획서 카드가 감독의 다른 돌발보다 먼저
      expect(s.director!.scheduled?.id ?? s.director!.live?.id ?? s.director!.seen.at(-1)).toBe(hc.inquiry!.card);
    }
    expect(inquiries).toBeGreaterThan(0);
  });

  it('여당 결속이 무너져 과반이 보이면 AI도 탄핵소추를 낸다', () => {
    let impeached = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      let s = appointed('r_president', seed, 8);
      for (let g = 0; g < 20 && s.day <= hc.impeachment!.lastDay && !s.hearing!.impeach && !s.hearing!.inquiry; g++) {
        s.parties.ruling.gauges.unity = 5;
        s = next(sc, s);
      }
      if (s.hearing!.impeach) impeached++;
    }
    expect(impeached).toBeGreaterThan(0);
  });

  it('야당 플레이어도 요구할 수 있고, 한 판에 한 번', () => {
    let s = appointed('o_floor', 4, 3);
    for (let g = 0; g < 20 && s.day < hc.inquiry!.fromDay; g++) s = next(sc, s);
    expect(canInquire(sc, s, 'N1')).toBe(true);
    s = reduce(sc, s, { type: 'inquiry', nomineeId: 'N1' });
    expect(s.hearing!.inquiry?.nomineeId).toBe('N1');
    expect(canInquire(sc, s, 'N2')).toBe(false);
    s = next(sc, s);
    // 다음 날: 조사계획서 카드가 잡혀 있고, 하루를 일찍 닫아도 처리된다(여당 AI의 답, 내 침묵)
    expect(s.director!.scheduled?.id).toBe(hc.inquiry!.card);
    const day = s.day;
    s = reduce(sc, s, { type: 'endStrategy' });
    expect(s.log.some((l) => l.day === day && l.side === 'ruling' && /조사계획서/.test(l.text))).toBe(true);
    expect(s.director!.seen).toContain(hc.inquiry!.card);
  });
});

describe('현실에 없는 일은 AI가 하지 않는다 (aiSkip)', () => {
  it('금품 회유는 플레이어 선택지로만 — 상대 AI는 판 내내 쓰지 않는다', () => {
    for (const a of sc.actions.filter((x) => /bribe/.test(x.id))) expect(a.aiSkip, a.id).toBe(true);
    for (const [role, seed] of [['r_floor', 1], ['o_floor', 2], ['r_president', 3]] as const) {
      let s = toDay(role, sc.days, seed);
      for (let g = 0; g < 5 && s.phase !== 'ended'; g++) s = next(sc, s);
      const ai = s.playerSide === 'ruling' ? 'opposition' : 'ruling';
      expect(s.log.some((l) => l.side === ai && /금품 회유/.test(l.text)), role).toBe(false);
    }
  });
});
