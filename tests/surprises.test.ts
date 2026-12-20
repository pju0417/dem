import { describe, expect, it } from 'vitest';
import { getScenario } from '../src/data/scenarios';
import { actionOptions, answerEffects, baseMiss, baseMoodOf, moodOf, planReaction, playerCanUse, reactionEffects, reduce, verdictOf, type GameState, type Scenario } from '../src/engine';
import { createGame } from './start';
import { Rng } from '../src/engine/rng';
import { canAnswer, eligibleSurprises, liveSurprise, surpriseChance, surpriseWeight, tickSurprise } from '../src/engine/surprises';

const sc = getScenario('s01-majority', 'adult');
const cards = sc.surprises!;

function toStrategy(s: GameState, on: Scenario = sc): GameState {
  for (let g = 0; g < 30 && s.phase !== 'strategy' && s.phase !== 'ended'; g++) {
    if (s.phase === 'morning') s = s.currentEventId ? reduce(on, s, { type: 'chooseEvent', index: 0 }) : reduce(on, s, { type: 'brief', billId: s.briefs![0], index: 0 });
    else if (s.phase === 'evening') s = reduce(on, s, { type: 'nextDay' });
    else if (s.phase === 'interlude') s = reduce(on, s, { type: 'chooseTransition', index: 0 });
  }
  return s;
}

const game = (seed = 3, role = 'r_floor') => toStrategy(createGame(sc, sc.roles!.find((r) => r.id === role)!.side, seed, { role }));

/** 지금 이 돌발을 터뜨린다 */
function force(s: GameState, id: string): GameState {
  const t = structuredClone(s);
  t.director!.live = undefined;
  t.director!.scheduled = { id, at: t.clock!.now };
  tickSurprise(sc, t, new Rng(t.rngState));
  return t;
}

const withSurprises = [getScenario('s01-majority', 'adult'), getScenario('s04-impeachment')];
describe.each(withSurprises.map((x) => ({ x, label: `${x.id}${x.mode ? `[${x.mode}]` : ''}` })))('돌발 데이터 $label', ({ x: sc }) => {
  const cards = sc.surprises!;
  it('돌발마다 양 진영 선택지 수가 같고(2~3개), 침묵 기본값이 있다', () => {
    expect(cards.length).toBeGreaterThanOrEqual(8);
    for (const c of cards) {
      expect(c.choices.ruling.length).toBe(c.choices.opposition.length);
      expect(c.choices.ruling.length).toBeGreaterThanOrEqual(2);
      expect(c.choices.ruling.length).toBeLessThanOrEqual(c.request ? 4 : 3); // 요청은 결이 다른 말 셋 + 사양
      expect(c.choices.ruling[c.silence.ruling]).toBeDefined();
      expect(c.choices.opposition[c.silence.opposition]).toBeDefined();
      expect(c.body.ruling && c.body.opposition).toBeTruthy();
      if (sc.clock) {
        expect(c.window[0]).toBeGreaterThanOrEqual(sc.clock.start);
        expect(c.window[1]).toBeLessThanOrEqual(sc.clock.end);
      }
      if (c.chapters) for (const id of c.chapters) expect(sc.chapters!.map((x) => x.id), c.id).toContain(id);
      expect(c.respondWithin).toBeGreaterThan(0);
    }
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
  });

  it('한쪽을 돕는 돌발은 양 진영 같은 수, 같은 무게', () => {
    const helps = (side: string) => cards.filter((c) => c.helps === side).map((c) => c.weight ?? 1).sort();
    expect(helps('ruling')).toEqual(helps('opposition'));
    expect(helps('ruling').length).toBeGreaterThan(0);
  });

  it('진영마다 선택지 효과 총량이 대칭 (한쪽 진영만 쉬운 돌발이 없다)', () => {
    const sum = (side: 'ruling' | 'opposition') =>
      cards.flatMap((c) => c.choices[side]).map((ch) => ch.effects.reduce((n, e) => n + Math.abs(e.delta ?? 0), 0)).reduce((a, b) => a + b, 0);
    expect(sum('ruling')).toBe(sum('opposition'));
  });
});

describe('감독', () => {
  it('연달아 두 날은 안 오고, maxGap이 되면 반드시, 장 마지막 날에는 오지 않는다', () => {
    const s = game();
    s.day = 3;
    s.director!.lastDay = s.day - 1;
    expect(surpriseChance(sc, s)).toBe(0);
    s.director!.lastDay = s.day - sc.director!.maxGap;
    expect(surpriseChance(sc, s)).toBe(1);
    s.day = sc.chapters![0].days; // 1장 마지막 날
    expect(surpriseChance(sc, s)).toBe(0);
  });

  it('긴장도가 오르면 확률이 오른다 — 필리버스터·⚠·장외 행동', () => {
    const s = game();
    s.director!.lastDay = s.day - 2;
    const calm = surpriseChance(sc, s);
    s.director!.tension = 50;
    expect(surpriseChance(sc, s)).toBeGreaterThan(calm);
  });

  it('판세 보정 — 크게 뒤진 쪽을 돕는 돌발은 무게가 두 배 (어느 쪽이든 같은 식)', () => {
    const s = game();
    const forOpp = cards.find((c) => c.helps === 'opposition')!;
    const forRul = cards.find((c) => c.helps === 'ruling')!;
    for (const side of ['ruling', 'opposition'] as const) {
      s.parties[side].gauges.approval = 40;
      s.parties[side].gauges.centrist = 50;
      s.world.legitimacy[side] = 50;
    }
    expect(surpriseWeight(sc, s, forOpp)).toBe(forOpp.weight ?? 1);
    expect(surpriseWeight(sc, s, forRul)).toBe(forRul.weight ?? 1);
    s.parties.opposition.gauges.approval = 10;
    s.world.legitimacy.opposition = 20;
    expect(surpriseWeight(sc, s, forOpp)).toBe((forOpp.weight ?? 1) * 2);
    expect(surpriseWeight(sc, s, forRul)).toBe(forRul.weight ?? 1);
  });

  it('한 판에 같은 돌발은 한 번만', () => {
    const s = force(game(), 'X_fx');
    expect(eligibleSurprises(sc, s).some((c) => c.id === 'X_fx')).toBe(false);
  });

  it('7일 내내 하루를 다 쓰면 판마다 돌발이 1~3번 온다', () => {
    for (let seed = 1; seed <= 20; seed++) {
      let s = game(seed);
      for (let d = 0; d < 7 && s.phase !== 'ended'; d++) {
        s.clock!.now = sc.clock!.end; // 하루를 다 쓴 셈
        tickSurprise(sc, s, new Rng(s.rngState));
        if (s.director!.live) s = reduce(sc, s, { type: 'answerSurprise', index: 0 });
        s = toStrategy(reduce(sc, s, { type: 'endStrategy' }));
      }
      const n = s.log.filter((l) => l.text.startsWith('[속보] ') && cards.some((c) => l.text.includes(c.title))).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(3);
    }
  });
});

describe('돌발 진행', () => {
  it('터지면 속보·상대 AI 반응이 남고, 플레이어는 마감 전에 입장을 낸다 — 시간이 든다', () => {
    const s = force(game(), 'X_fx');
    const c = liveSurprise(sc, s)!;
    expect(c.id).toBe('X_fx');
    expect(s.log.some((l) => l.text.includes('[속보]') && l.text.includes(c.title))).toBe(true);
    expect(s.log.some((l) => l.side === 'opposition' && l.text.includes(c.title))).toBe(true);
    expect(canAnswer(sc, s, 0)).toBe(true);
    const t = reduce(sc, s, { type: 'answerSurprise', index: 0 });
    expect(t.director!.live).toBeUndefined();
    expect(t.clock!.now).toBe(s.clock!.now + c.choices.ruling[0].minutes!);
    expect(t.parties.ruling.gauges.centrist).toBe(Math.min(100, s.parties.ruling.gauges.centrist + 3));
  });

  it('마감을 넘기면 침묵 기본값으로 처리된다', () => {
    const s = force(game(), 'X_fx');
    s.clock!.now = s.director!.live!.deadline + 1;
    tickSurprise(sc, s, new Rng(1));
    expect(s.director!.live).toBeUndefined();
    expect(s.log[s.log.length - 1].text).toContain('입장을 못 냄');
  });

  it('본회의 같은 긴 일정 사이에 터진 돌발은 끝나고 보고받은 때부터 응답 시간이 간다 — 기록은 터진 시각 자리에', () => {
    const s = structuredClone(game());
    const at = s.clock!.now + 10;
    s.director!.live = undefined;
    s.director!.scheduled = { id: 'X_fx', at };
    s.log.push({ day: s.day, text: '나중 일정', at: at + 200 });
    s.clock!.now = at + 200; // 일정에 묶여 있다 끝남
    tickSurprise(sc, s, new Rng(1));
    const live = s.director!.live!;
    expect(live).toBeDefined();
    const card = sc.surprises!.find((x) => x.id === 'X_fx')!;
    expect(live.deadline).toBe(at + 200 + card.respondWithin);
    const i = s.log.findIndex((l) => l.text === `[속보] ${card.glyph} ${card.title}`);
    expect(s.log[i].at).toBe(at);
    expect(s.log[i + 2].text).toBe('나중 일정'); // 속보·상대 반응이 그보다 늦은 기록 앞으로
  });

  it('답하지 않고 하루를 닫아도 침묵, 아직 안 터진 돌발은 오늘 오지 않는다', () => {
    const s = force(game(), 'X_trust');
    const t = reduce(sc, s, { type: 'endStrategy' });
    expect(t.log.some((l) => l.text.includes('입장 없이 하루를 닫음'))).toBe(true);
    const u = structuredClone(game());
    u.director!.scheduled = { id: 'X_fx', at: 1300 };
    const v = reduce(sc, u, { type: 'endStrategy' });
    expect(v.director!.seen).not.toContain('X_fx');
  });

  it('재난 돌발은 그날 본회의 표결을 멈추고, 상정 법안은 대기로 돌아간다', () => {
    let s = game();
    const sched = sc.actions.find((a) => a.side === 'ruling' && a.kind === 'schedule')!;
    const bill = sc.bills.find((b) => playerCanUse(sc, s, sched.id, b.id))!;
    s = reduce(sc, s, { type: 'act', actionId: sched.id, billId: bill.id });
    expect(s.bills[bill.id].status).toBe('scheduled');
    s = force(s, 'X_fire');
    s = reduce(sc, s, { type: 'answerSurprise', index: 0 });
    const t = reduce(sc, s, { type: 'endStrategy' });
    expect(t.bills[bill.id].status).toBe('pending');
    expect(t.log.some((l) => l.text.includes('본회의 표결 중단'))).toBe(true);
  });

  it('협력정당 대표 교체 — 관계가 50으로', () => {
    const s = game();
    s.world.allyRelation = 80;
    expect(force(s, 'X_ally').world.allyRelation).toBeLessThanOrEqual(58);
  });

  it('필리버스터를 쓰면 긴장도가 오른다', () => {
    let s = game(3, 'o_floor');
    const fil = sc.actions.find((a) => a.side === 'opposition' && a.kind === 'filibuster')!;
    const bill = sc.bills.find((b) => s.bills[b.id].status === 'scheduled');
    if (!bill) return; // 그날 상정된 법안이 없으면 건너뜀
    const before = s.director!.tension;
    s = reduce(sc, s, { type: 'act', actionId: fil.id, billId: bill.id });
    expect(s.director!.tension).toBeGreaterThan(before);
  });

  it('기본 모드에는 돌발이 없다', () => {
    const std = getScenario('s01-majority');
    expect(createGame(std, 'ruling', 3).director).toBeUndefined();
  });
});

describe('돌발 — AP 모드(S04 탄핵 정국)', () => {
  const s4 = getScenario('s04-impeachment');
  it('전략 회의가 열릴 때 바로 터지고, 답하면 효과·기록, 답하지 않고 하루를 닫으면 침묵 선택지', () => {
    let fired = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = toStrategy(createGame(s4, 'ruling', seed, { role: 'r_floor' }), s4);
      for (let d = 0; d < 6 && s.phase !== 'ended'; d++) {
        if (s.director?.live) {
          fired++;
          const c = liveSurprise(s4, s)!;
          expect(canAnswer(s4, s, 0)).toBe(true);
          const t = reduce(s4, s, { type: 'answerSurprise', index: 0 });
          expect(t.director!.live).toBeUndefined();
          expect(t.log.some((l) => l.text.includes(c.title) && l.side === 'ruling')).toBe(true);
          const quiet = reduce(s4, s, { type: 'endStrategy' });
          expect(quiet.log.some((l) => l.text.includes(c.choices.ruling[c.silence.ruling].label))).toBe(true);
        }
        s = toStrategy(reduce(s4, reduce(s4, s, { type: 'endStrategy' }), { type: 'nextDay' }), s4);
      }
    }
    expect(fired).toBeGreaterThan(10);
  });
});

describe('여론의 결·요청 (S04)', () => {
  const s4 = getScenario('s04-impeachment');
  const pm = s4.publicMood!;
  const play = (seed: number, role = 'r_floor') => toStrategy(createGame(s4, s4.roles!.find((r) => r.id === role)!.side, seed, { role }), s4);

  it('말의 결은 모두 정의돼 있고, 요청은 양 진영이 같은 결의 말을 고른다', () => {
    const tones = [
      ...s4.actions.map((a) => a.tone),
      ...s4.surprises!.flatMap((c) => [...c.choices.ruling, ...c.choices.opposition].map((x) => x.tone)),
    ].filter((t): t is string => !!t);
    for (const t of tones) expect(pm.tones[t], t).toBeDefined();
    for (const m of pm.moods) for (const t of [...m.wants, ...m.dislikes]) expect(pm.tones[t], `${m.id}:${t}`).toBeDefined();
    expect(pm.moods[pm.moods.length - 1].when).toBeUndefined();
    const reqs = s4.surprises!.filter((c) => c.request);
    expect(reqs.length).toBeGreaterThanOrEqual(3);
    for (const c of reqs) expect(c.choices.ruling.map((x) => x.tone)).toEqual(c.choices.opposition.map((x) => x.tone));
  });

  it('담화·기자회견·방송 토론은 고르는 카드가 아니라 요청으로 온다', () => {
    expect(s4.actions.some((a) => /담화|기자회견|토론 출연/.test(a.label))).toBe(false);
    let reqs = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let s = play(seed);
      for (let d = 0; d < 9 && s.phase !== 'ended'; d++) {
        const c = liveSurprise(s4, s);
        if (c?.request) reqs++;
        s = toStrategy(reduce(s4, reduce(s4, s, { type: 'endStrategy' }), { type: 'nextDay' }), s4);
      }
      // 요청은 돌발 목록(seen)에 남지 않는다 — 같은 요청이 다시 올 수 있다
      expect(s.director!.seen.every((id) => !s4.surprises!.find((x) => x.id === id)!.request)).toBe(true);
    }
    expect(reqs).toBeGreaterThan(20);
  });

  it('여론이 반기는 말은 통하고, 꺼리는 말은 반감, 곧바로 같은 말을 되풀이하면 식상', () => {
    const s = play(5);
    const mood = moodOf(s4, s, 'ruling')!;
    const want = mood.wants[0];
    expect(verdictOf(s4, s, 'ruling', want)).toBe('fit');
    if (mood.dislikes[0]) expect(verdictOf(s4, s, 'ruling', mood.dislikes[0])).toBe('miss');
    const again = { ...s, lastTone: { ruling: { tone: want, day: s.day } } };
    expect(verdictOf(s4, again, 'ruling', want)).toBe('stale');
    // 같은 카드라도 말을 바꾸면 식상하지 않다
    const other = Object.keys(pm.tones).find((t) => t !== want)!;
    expect(verdictOf(s4, again, 'ruling', other)).not.toBe('stale');
  });

  it('반응은 기록에 남고 게이지가 움직인다 — 양 진영 같은 크기', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      const s = play(7, side === 'ruling' ? 'r_floor' : 'o_floor');
      const tone = moodOf(s4, s, side)!.wants[0];
      const r = planReaction(s4, s, side, tone)!;
      expect(r.fit).toBe(true);
      const base = baseMiss(s4, s, side, tone) ? pm.base!.miss : [];
      expect(r.good).toBe(base.length === 0);
      expect(r.effects.map((e) => `${e.path}:${e.delta}`)).toEqual([...pm.fit, ...base].map((e) => `${e.path}:${e.delta}`));
    }
  });

  it('지지층의 목소리 — 국민이 반겨도 지지층이 꺼리면 대가가 붙고, 양 진영 같은 규칙', () => {
    expect(pm.base?.moods.length).toBeGreaterThan(0);
    for (const side of ['ruling', 'opposition'] as const) {
      const s = play(7, side === 'ruling' ? 'r_floor' : 'o_floor');
      s.parties[side].gauges.base = 30;
      const b = baseMoodOf(s4, s, side)!;
      expect(b).toBeDefined();
      const tone = b.dislikes[0];
      const effs = reactionEffects(s4, s, side, tone).map((e) => `${e.path}:${e.delta}`);
      for (const e of pm.base!.miss) expect(effs).toContain(`${e.path}:${e.delta}`);
      expect(planReaction(s4, s, side, tone)!.text).toContain('지지층 반발');
    }
  });

  it('국민이 바라는 말과 지지층이 꺼리는 말이 엇갈리는 때가 있다 (안전한 말이 늘 있지는 않게)', () => {
    const shaken = pm.base!.moods.find((m) => m.when)!;
    const clash = pm.moods.filter((m) => m.wants.some((w) => shaken.dislikes.includes(w)));
    expect(clash.length).toBeGreaterThanOrEqual(3);
  });

  it('바른길당 대표가 받은 요청의 답과 반응은 바른길당 게이지에 붙는다', () => {
    const req = s4.surprises!.find((c) => c.request)!;
    const s = play(9, 'a_leader');
    const ch = req.choices.opposition.find((x) => x.tone)!;
    expect(answerEffects(s4, s, req, ch).every((e) => !e.path.startsWith('self.'))).toBe(true);
    expect(reactionEffects(s4, s, 'opposition', moodOf(s4, s, 'opposition', 'ally')!.dislikes[0], 'ally').every((e) => !e.path.startsWith('self.') && !e.path.startsWith('opposition.'))).toBe(true);
  });

  it('SNS — 횟수 제한 없이 올리고, 아침 사건에서 고른 것을 알리는 글이 생긴다', () => {
    const s0 = createGame(s4, 'ruling', 11, { role: 'r_floor' });
    let s = s0;
    for (let g = 0; g < 20 && s.phase !== 'morning'; g++) s = s.phase === 'interlude' ? reduce(s4, s, { type: 'chooseTransition', index: 0 }) : toStrategy(s, s4);
    const ev = s.currentEventId ? s4.events.find((e) => e.id === s.currentEventId)! : undefined;
    s = toStrategy(s, s4);
    const sns = s4.actions.find((a) => a.id === 'r_sns')!;
    const opts = actionOptions(s4, s, sns, 'ruling');
    if (ev) expect(opts.some((o) => o.recap && o.label.includes(ev.title))).toBe(true);
    expect(opts.filter((o) => !o.recap).length).toBe(5);
    // 같은 날 몇 번이고 올릴 수 있다
    const a = reduce(s4, s, { type: 'act', actionId: 'r_sns', option: 'livelihood' });
    const b = reduce(s4, a, { type: 'act', actionId: 'r_sns', option: 'unity' });
    expect(b.ap).toBe(s.ap - 2);
    expect(b.log.some((l) => l.text.includes('되풀이에 반응이 시들'))).toBe(false);
    // 하루 첫 글에만 여론이 반응한다 — 더 올릴 수는 있지만 묻힌다
    expect(b.log[b.log.length - 1].text).toContain('묻혔다');
    expect(b.parties.ruling.gauges).toEqual(a.parties.ruling.gauges);
    expect(reduce(s4, s, { type: 'act', actionId: 'r_sns', option: 'nope' })).toBe(s);
    // 내 선택을 알리는 글은 「식상」 판정을 받지 않는다
    const recap = opts.find((o) => o.recap && o.tone);
    if (recap) expect(verdictOf(s4, { ...s, lastTone: { ruling: { tone: recap.tone!, day: s.day } } }, 'ruling', recap.tone, 'ruling', true)).not.toBe('stale');
  });

  it('SNS — 바른길당 대표의 글은 바른길당 게이지에', () => {
    const s = play(13, 'a_leader');
    const before = s.parties.ally.gauges.approval;
    const t = reduce(s4, s, { type: 'act', actionId: 'o_sns', option: 'livelihood' });
    expect(t.parties.ally.gauges.approval).toBeGreaterThanOrEqual(before);
    expect(t.parties.opposition.gauges.approval).toBe(s.parties.opposition.gauges.approval);
  });
});
