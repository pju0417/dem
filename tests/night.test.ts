import { describe, expect, it } from 'vitest';
import { clockLabel, createGame, nightWaitMinutes, minuteOf, nightActions, nightCooling, nightImpact, nightPickChips, nightShortfall, nightLevers, openOptions, presentOf, reduce, type GameState } from '../src/engine';
import { getScenario } from '../src/data/scenarios';

const sc = getScenario('s06-martial-law');
const cfg = sc.night!;

const start = (side: 'ruling' | 'opposition', seed = 1) => createGame(sc, side, seed, { role: side === 'ruling' ? 'r_mp' : 'o_mp' });
/** 묻는 장면에 첫 선택지로 답하며 넘긴다 */
const answer = (s: GameState, index = 0) => {
  while (s.night!.pending.length && s.phase !== 'ended') s = reduce(sc, s, { type: 'nightChoose', index });
  return s;
};

describe('시계 모드 — 시각', () => {
  it('자정을 넘기면 다음 날로 센다', () => {
    expect(minuteOf(cfg, '22:27')).toBe(0);
    expect(minuteOf(cfg, '23:48')).toBe(81);
    expect(minuteOf(cfg, '01:01')).toBe(154);
    expect(clockLabel(cfg, 154)).toBe('01:01');
  });
});

describe('시계 모드 — 흐름', () => {
  it('시작하면 22:27 담화 장면이 시계를 멈추고 묻는다', () => {
    const s = start('opposition');
    expect(s.phase).toBe('strategy');
    expect(s.night!.clock).toBe(0);
    expect(s.night!.pending).toEqual(['b_decree']);
    expect(reduce(sc, s, { type: 'nightWait' })).toBe(s); // 답하기 전엔 못 움직인다
    expect(reduce(sc, s, { type: 'nightAct', actionId: 'go_assembly' })).toBe(s);
  });

  it('선택지의 시간만큼 시계가 가고, 정해진 시각의 장면이 터진다', () => {
    let s = start('opposition');
    s = reduce(sc, s, { type: 'nightChoose', index: 0 }); // 곧장 국회로 (15분)
    expect(s.night!.clock).toBe(15);
    expect(s.night!.place).toBe('road');
    s = reduce(sc, s, { type: 'nightWait' });
    s = reduce(sc, s, { type: 'nightWait' }); // 22:47 → 22:48 출입 통제가 지난다
    expect(s.night!.clock).toBeGreaterThanOrEqual(minuteOf(cfg, '22:48'));
    expect(s.night!.beatsSeen).toContain('b_gate');
    expect(s.log.some((l) => l.text.includes('출입문 통제'))).toBe(true);
  });

  it('행동은 지금 있는 장소에서만', () => {
    const s = answer(start('opposition'));
    const ids = nightActions(sc, s).map((a) => a.id);
    expect(s.night!.place).toBe('road');
    expect(ids).toContain('climb_fence');
    expect(ids).not.toContain('resolution');
    expect(reduce(sc, s, { type: 'nightAct', actionId: 'resolution' })).toBe(s);
  });

  it('다시 쓰기 간격(cooldown)을 준 카드는 그동안 「다시 쓸 시각」으로만 보인다', () => {
    // S06 데이터는 간격을 쓰지 않는다(되풀이는 고를 거리·fade로) — 엔진 장치만 검사
    const sc2 = { ...sc, night: { ...cfg, actions: cfg.actions.map((a) => (a.id === 'call_staff' ? { ...a, limit: undefined, cooldown: 15 } : a)) } };
    let s = answer(createGame(sc2, 'opposition', 1, { role: 'o_mp' }));
    s = answer(reduce(sc2, s, { type: 'nightAct', actionId: 'call_staff' }));
    expect(nightActions(sc2, s).map((a) => a.id)).not.toContain('call_staff');
    expect(reduce(sc2, s, { type: 'nightAct', actionId: 'call_staff' })).toBe(s);
    const cooling = nightCooling(sc2, s).find((c) => c.action.id === 'call_staff')!;
    expect(cooling.at).toBeGreaterThan(s.night!.clock);
    while (s.night!.clock < cooling.at && s.phase !== 'ended') s = answer(reduce(sc2, s, { type: 'nightWait' }));
    if (['home', 'road'].includes(s.night!.place)) expect(nightActions(sc2, s).map((a) => a.id)).toContain('call_staff');
  });

  it('담화·인터뷰는 고르는 카드가 아니라 요청으로 온다', () => {
    expect(cfg.actions.find((a) => a.id === 'calm_crowd' || a.id === 'm_statement')).toBeUndefined();
    for (const id of ['b_mic', 'b_interview', 'b_c_interview', 'b_m_interview']) expect(cfg.beats.find((b) => b.id === id), id).toBeTruthy();
  });

  it('SNS — 겪은 사건과 내가 고른 것에 대한 글만 올릴 수 있고, 글에 따라 반응이 다르며 같은 글은 반응이 줄어든다', () => {
    let s = answer(start('opposition')); // 담화 장면에서 「곧장 국회로」
    expect(s.night!.place).toBe('road');
    const sns = cfg.actions.find((a) => a.id === 'sns_alert')!;
    const idx = (label: string) => sns.options!.findIndex((o) => o.label.startsWith(label));
    const open = (x: GameState) => openOptions(sns, x);
    expect(open(s)).toContain(idx('선포 담화에 대해 — \'국회는'));
    expect(open(s)).not.toContain(idx('\'체포조 소문')); // 아직 겪지 않은 장면
    expect(open(s)).not.toContain(idx('\'당사 대신')); // 여당 의원의 선택
    expect(reduce(sc, s, { type: 'nightAct', actionId: 'sns_alert', option: idx('\'체포조 소문') })).toBe(s); // 열리지 않은 글은 못 올린다
    const conduct = (x: GameState) => x.night!.tracks.conduct;
    const k0 = conduct(s);
    let t = reduce(sc, s, { type: 'nightAct', actionId: 'sns_alert', option: 0 });
    expect(conduct(t)).toBe(k0 + 2);
    t = answer(t);
    const k1 = conduct(t);
    t = answer(reduce(sc, t, { type: 'nightAct', actionId: 'sns_alert', option: 0 }));
    expect(conduct(t)).toBe(k1 + 1);
    expect(t.log.some((l) => l.text.includes('반응이 덜하다'))).toBe(true);
    const angry = reduce(sc, s, { type: 'nightAct', actionId: 'sns_alert', option: idx('선포 담화에 대해 — \'반드시') });
    expect(conduct(angry)).toBe(k0 - 3);
    // 체포조 소문 장면에서 「그래도 국회로」를 고르면 그 선택에 대한 글이 열린다
    while (!s.night!.pending.includes('b_arrest') && s.phase !== 'ended') s = reduce(sc, s, { type: 'nightWait' });
    s = reduce(sc, s, { type: 'nightChoose', index: 0 });
    expect(open(s)).toContain(idx('\'체포조 소문'));
    expect(open(s)).not.toContain(idx('\'잠시 몸을 피했습니다'));
  });

  it('국민 반응 — 글·인터뷰의 내용에 따라 여론이 숫자로 움직이고, 기록에 남는다 (진영 불문 같은 규칙)', () => {
    expect(cfg.reaction?.track).toBe('voice');
    const voice = (x: GameState) => x.night!.tracks.voice;
    for (const side of ['opposition', 'ruling'] as const) {
      const s = answer(start(side));
      expect(voice(s)).toBe(50);
      const sns = cfg.actions.find((a) => a.id === 'sns_alert')!;
      const idx = (label: string) => sns.options!.findIndex((o) => o.label.startsWith(label));
      const calm = reduce(sc, s, { type: 'nightAct', actionId: 'sns_alert', option: idx('선포 담화에 대해 — \'국회는') });
      const angry = reduce(sc, s, { type: 'nightAct', actionId: 'sns_alert', option: idx('선포 담화에 대해 — \'반드시') });
      expect(voice(calm)).toBe(55);
      expect(voice(angry)).toBe(48);
      expect(calm.log.some((l) => l.text.startsWith('국민 반응 — 여론 +5') && l.tone === 'good')).toBe(true);
      expect(angry.log.some((l) => l.text.startsWith('국민 반응 — 여론 −2') && l.tone === 'bad')).toBe(true);
    }
    // 인터뷰 요청을 피하면 여론이 내려간다 — 양 진영 같은 크기
    for (const r of ['o_mp', 'r_mp']) {
      const b = cfg.beats.find((x) => x.id === 'b_interview')!;
      const refuse = (b.choices as Record<string, { effects: { path: string; delta?: number }[] }[]>)[r][2];
      expect(refuse.effects.find((e) => e.path === 'night.tracks.voice')?.delta).toBe(-3);
    }
    // 여론은 말하는 역할에게만 보인다 — 현장 지휘관에게는 없다
    expect(cfg.tracks.find((t) => t.id === 'voice')!.roles).not.toContain('k_cmd');
  });

  it('현실 점검 반영 — 국무위원 이동은 2번, 가결 뒤 지켜보기는 15분, 지휘관 보고는 3번, 상부 전화·의장 개의는 장면으로 온다', () => {
    const act = (id: string) => cfg.actions.find((a) => a.id === id)!;
    expect(act('m_to_ministry').limit).toBe(2);
    expect(act('m_to_office').limit).toBe(2);
    expect(act('k_radio').limit).toBe(3);
    for (const id of ['b_m_jcs', 'b_m_silent', 'b_m_peer', 'b_m_draft']) expect(cfg.beats.find((b) => b.id === id)?.roles).toEqual(['m_min']);
    for (const id of ['b_k_report', 'b_k_power']) expect(cfg.beats.find((b) => b.id === id)?.roles).toEqual(['k_cmd']);
    // 지휘관의 ⚠ 선택은 다른 ⚠과 같은 강도
    const power = (cfg.beats.find((b) => b.id === 'b_k_power')!.choices as Record<string, { label: string; outOfProcedure?: boolean; effects: { path: string; delta?: number }[] }[]>).k_cmd;
    const line = power.find((c) => c.outOfProcedure)!;
    expect(line.label.startsWith('⚠')).toBe(true);
    expect(line.effects.find((e) => e.path === 'night.tracks.conduct')?.delta).toBe(-35);
    // 국무위원: 가결 전 지켜보기 10분, 가결 뒤 15분
    let m = createGame(sc, 'ruling', 1, { role: 'm_min' });
    m = answer(m);
    expect(nightWaitMinutes(sc, m)).toBe(10);
    while (!m.flags.votePassed && m.phase !== 'ended') m = answer(reduce(sc, m, { type: 'nightWait' }));
    m = answer(m);
    expect(nightWaitMinutes(sc, m)).toBe(15);
    // 의원 판: 00:47 의장 개의 장면
    let o = answer(start('opposition'));
    while (!o.night!.beatsSeen.includes('b_speaker_open') && o.phase !== 'ended') o = answer(reduce(sc, o, { type: 'nightWait' }));
    expect(o.night!.beatsSeen.includes('b_speaker_open') || o.flags.votePassed).toBe(true);
  });

  it('여당 의원은 24명을 넘으면 잘 늘지 않고, 계엄군이 90에 닿으면 보좌진이 문을 막는 장면이 온다', () => {
    expect(cfg.tracks.find((t) => t.id === 'rulingIn')!.softCap).toEqual({ from: 24, scale: 0.25 });
    let s = structuredClone(answer(start('ruling')));
    s.night!.place = 'chamber';
    s.night!.tracks.rulingIn = 22;
    const whip = cfg.actions.find((a) => a.id === 'whip_r')!;
    const i = whip.options!.findIndex((o) => o.effects.some((e) => e.path === 'night.tracks.rulingIn' && e.delta === 6));
    s = reduce(sc, s, { type: 'nightAct', actionId: 'whip_r', option: i });
    expect([22, 25]).toContain(Math.round(s.night!.tracks.rulingIn)); // 실패면 그대로, 성공이면 22 + 2 + 4×0.25
    for (const side of ['opposition', 'ruling'] as const) {
      let t = structuredClone(answer(start(side)));
      t.night!.tracks.troops = 89.5;
      t.night!.clock = minuteOf(cfg, '00:40');
      t.night!.beatsSeen = cfg.beats.filter((b) => b.at && minuteOf(cfg, b.at) <= t.night!.clock).map((b) => b.id);
      t = reduce(sc, t, { type: 'nightWait' });
      expect(t.night!.pending).toContain('b_aides');
    }
  });

  it('말 카드는 모두 무슨 말을 할지 고른다 — 여야 교차 연락은 같은 개수', () => {
    for (const id of ['cross_o', 'cross_r', 'm_calls_min', 'm_calls_mp', 'm_defense', 'k_talk']) {
      const a = cfg.actions.find((x) => x.id === id)!;
      expect(a.options?.length, id).toBe(3);
      expect(a.fade, id).toBe(0.5);
      // 같은 카드 안에서도 말에 따라 나의 밤이 다르게 움직인다
      const k = a.options!.map((o) => o.effects.find((e) => e.path === 'night.tracks.conduct')?.delta ?? 0);
      expect(Math.min(...k), id).toBeLessThan(Math.max(...k));
    }
    let s = answer(start('opposition'));
    s.night!.place = 'chamber';
    const before = s.night!.tracks.conduct;
    const press = cfg.actions.find((x) => x.id === 'cross_o')!.options!.findIndex((o) => o.label.includes('기록에 남습니다'));
    s = reduce(sc, s, { type: 'nightAct', actionId: 'cross_o', option: press });
    expect(s.night!.tracks.conduct).toBeLessThan(before);
  });

  it('심화 — 숫자 대신 말로(nightFog), 엇갈리는 정보 장면이 더해진다', () => {
    const ax = getScenario('s06-martial-law', 'adult');
    expect(ax.difficulty?.nightFog).toBe(true);
    for (const id of ['b_x_fake', 'b_x_jam', 'b_x_order', 'b_x_m_delay', 'b_x_k_rumor']) expect(ax.night!.beats.some((b) => b.id === id), id).toBe(true);
    expect(cfg.beats.some((b) => b.id === 'b_x_fake')).toBe(false); // 기본판에는 없다
    let s = answer(createGame(ax, 'opposition', 1, { role: 'o_mp' }));
    const sns = ax.night!.actions.find((a) => a.id === 'sns_alert')!;
    const i = sns.options!.findIndex((o) => o.label.startsWith('선포 담화에 대해 — \'국회는'));
    s = reduce(ax, s, { type: 'nightAct', actionId: 'sns_alert', option: i });
    const line = s.log.find((l) => l.text.startsWith('국민 반응'))!;
    expect(line.text).toContain('여론이 반겼다');
    expect(line.text).not.toMatch(/[+-]\d/);
  });

  it('진영 전용 행동은 그 진영만', () => {
    const s = answer(start('ruling'));
    expect(reduce(sc, s, { type: 'nightAct', actionId: 'guide_o' })).toBe(s);
  });
});

describe('시계 모드 — 끝', () => {
  it('개의 준비가 끝나고 151명이 모이면 그 분에 표결 — 본회의장에 있으면 표결 참여', () => {
    let s = answer(start('opposition'));
    s = structuredClone(s);
    s.night!.place = 'chamber';
    s.night!.tracks.members = 160;
    s.night!.tracks.procedure = 100;
    s = reduce(sc, s, { type: 'nightWait' });
    expect(s.night!.pending).toEqual(['b_vote_o']); // 개의 직전 — 여당 의원을 기다릴까
    s = reduce(sc, s, { type: 'nightChoose', index: 0 });
    expect(s.phase).toBe('ended');
    expect(s.night!.result).toBe('passed');
    expect(s.night!.vote!.yes).toBe(presentOf(cfg, s.night!));
    expect(s.flags.inVote).toBe(true);
    expect(s.ending!.endingId).toBe('n_vote_o');
  });

  it('계엄군 진입이 100이 되면 봉쇄 — 게임 속 가정 엔딩', () => {
    let s = structuredClone(answer(start('ruling')));
    s.night!.tracks.troops = 99.9;
    s.night!.clock = minuteOf(cfg, '00:40');
    s.night!.beatsSeen = cfg.beats.filter((b) => b.at && minuteOf(cfg, b.at) <= s.night!.clock).map((b) => b.id).concat('b_aides');
    s = reduce(sc, s, { type: 'nightWait' });
    expect(s.night!.result).toBe('sealed');
    expect(s.ending!.endingId).toBe('n_sealed');
  });

  it('선 넘는 카드는 진영 불문 같은 처벌 — 특수 엔딩', () => {
    for (const side of ['ruling', 'opposition'] as const) {
      let s = structuredClone(answer(start(side)));
      s.night!.place = 'road';
      s = reduce(sc, s, { type: 'nightAct', actionId: 'push_line' });
      expect(s.flags.crossedLine).toBe(true);
      expect(s.night!.tracks.conduct).toBeLessThanOrEqual(50 - 35 + 10);
      s.night!.place = 'chamber';
      s.night!.tracks.members = 190;
      s.night!.tracks.procedure = 100;
      s = answer(reduce(sc, answer(s), { type: 'nightWait' }));
      if (s.phase !== 'ended') s = reduce(sc, s, { type: 'nightWait' });
      expect(s.ending!.endingId, side).toBe('n_line');
    }
  });

  it('여당 의원이 표결 직전 기권하면 「누르지 못한 버튼」', () => {
    let s = structuredClone(answer(start('ruling')));
    s.night!.place = 'chamber';
    s.night!.tracks.procedure = 85;
    s.night!.tracks.members = 170;
    s = reduce(sc, s, { type: 'nightWait' });
    expect(s.night!.pending).toEqual(['b_vote_r']);
    s = reduce(sc, s, { type: 'nightChoose', index: 1 });
    s.night!.tracks.procedure = 100;
    s = reduce(sc, s, { type: 'nightWait' });
    expect(s.night!.result).toBe('passed');
    expect(s.flags.inVote).toBeUndefined();
    expect(s.ending!.endingId).toBe('n_abstain_r');
  });

  it('같은 시드면 같은 결과 (순수 엔진)', () => {
    const run = () => {
      let s = start('opposition', 7);
      for (let i = 0; i < 40 && s.phase !== 'ended'; i++) {
        s = answer(s);
        const a = nightActions(sc, s)[0];
        s = a ? reduce(sc, s, { type: 'nightAct', actionId: a.id }) : reduce(sc, s, { type: 'nightWait' });
      }
      return s;
    };
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
  });
});

describe('시계 모드 — 당적 없는 역할 (시민)', () => {
  const citizen = (seed = 1) => createGame(sc, 'opposition', seed, { role: 'c_citizen' });

  it('시민은 자기 집에서, 자기 선택지로 시작한다', () => {
    const s = citizen();
    expect(s.night!.place).toBe('c_home');
    expect(s.night!.pending).toEqual(['b_decree']);
    const b = cfg.beats.find((x) => x.id === 'b_decree')!;
    expect(b.choices!.c_citizen![0].label).not.toBe(b.choices!.o_mp![0].label);
  });

  it('의원 전용 행동·장면은 시민에게 열리지 않는다', () => {
    let s = answer(citizen()); // 외투를 챙긴다 → 정문 앞
    expect(s.night!.place).toBe('road');
    const ids = nightActions(sc, s).map((a) => a.id);
    expect(ids).not.toContain('enter_gate');
    expect(ids).not.toContain('climb_fence');
    expect(ids).toContain('c_lane');
    expect(ids).toContain('push_line'); // 선 넘는 카드는 누구에게나 같다
    for (let i = 0; i < 40 && s.phase !== 'ended'; i++) s = answer(reduce(sc, s, { type: 'nightWait' }));
    expect(s.night!.beatsSeen).not.toContain('b_arrest');
    expect(s.night!.beatsSeen).not.toContain('b_split');
  });

  it('지켜보기만 하면 문이 먼저 닫히고, 막아서면 시간을 번다', () => {
    let idle = answer(citizen());
    while (idle.phase !== 'ended') idle = answer(reduce(sc, idle, { type: 'nightWait' }));
    expect(idle.night!.result).toBe('sealed');

    const order = ['c_enter', 'c_chain', 'c_stand', 'c_talk', 'c_live', 'c_chant'];
    let s = answer(citizen());
    while (s.phase !== 'ended') {
      const a = nightActions(sc, s).filter((x) => order.includes(x.id)).sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id))[0];
      s = answer(a ? reduce(sc, s, { type: 'nightAct', actionId: a.id }) : reduce(sc, s, { type: 'nightWait' }));
    }
    expect(s.night!.result).toBe('passed');
    expect(s.ending!.endingId).toMatch(/^n_c_/);
  });
});

describe('시계 모드 — 가결 뒤에도 이어지는 역할 (국무위원)', () => {
  const minister = (seed = 1) => createGame(sc, 'ruling', seed, { role: 'm_min' });
  const run = (s: GameState, pick: (beat: string) => number, act: string[]) => {
    while (s.phase !== 'ended') {
      if (s.night!.pending.length) { s = reduce(sc, s, { type: 'nightChoose', index: pick(s.night!.pending[0]) }); continue; }
      const a = nightActions(sc, s).filter((x) => act.includes(x.id)).sort((x, y) => act.indexOf(x.id) - act.indexOf(y.id))[0];
      s = a ? reduce(sc, s, { type: 'nightAct', actionId: a.id }) : reduce(sc, s, { type: 'nightWait' });
    }
    return s;
  };

  it('대통령실에서 시작하고, 해제 준비 트랙은 국무위원만 쓴다', () => {
    const s = minister();
    expect(s.night!.place).toBe('m_office');
    expect(cfg.tracks.find((t) => t.id === 'lift')!.roles).toEqual(['m_min']);
  });

  it('가결로 끝나지 않고 해제 국무회의까지 간다 — 표결 시각과 해제 시각이 따로 남는다', () => {
    const s = run(minister(), () => 0, []);
    expect(s.night!.vote).toBeDefined();
    expect(s.night!.result).toBe('lifted');
    expect(s.night!.clock).toBeGreaterThan(s.night!.votedAt!);
    expect(s.ending!.performance).toBe(100);
    expect(s.ending!.endingId).toMatch(/^n_m_/);
  });

  it('지시를 따르면 해제돼도 그 기록이 결말이 된다, 움직이면 더 빨리 해제된다', () => {
    const order = (b: string) => (b === 'b_m_order' ? 2 : b === 'b_m_vote' ? 2 : 0);
    const passive = run(minister(), order, []);
    expect(passive.ending!.endingId).toBe('n_m_follow');
    const busy = run(minister(), () => 0, ['m_push', 'm_convene', 'm_statement', 'm_object', 'm_record', 'm_calls_min', 'm_calls_mp', 'm_defense']);
    expect(busy.night!.clock).toBeLessThan(passive.night!.clock);
    expect(busy.ending!.legitimacy).toBeGreaterThan(passive.ending!.legitimacy);
  });
});

describe('시계 모드 — 현장 지휘관 (명령의 딜레마)', () => {
  const play = (pick: (cs: { outOfProcedure?: boolean }[]) => number, act: string[]) => {
    let s = createGame(sc, 'ruling', 1, { role: 'k_cmd' });
    while (s.phase !== 'ended') {
      if (s.night!.pending.length) {
        const b = cfg.beats.find((x) => x.id === s.night!.pending[0])!;
        s = reduce(sc, s, { type: 'nightChoose', index: pick(b.choices!.k_cmd!) });
        continue;
      }
      const a = nightActions(sc, s).find((x) => act.includes(x.id));
      s = a ? reduce(sc, s, { type: 'nightAct', actionId: a.id }) : reduce(sc, s, { type: 'nightWait' });
    }
    return s;
  };

  it('부대 상황실에서 시작하고, 진입 속도 트랙은 지휘관만 쓴다', () => {
    expect(createGame(sc, 'ruling', 1, { role: 'k_cmd' }).night!.place).toBe('k_base');
    expect(cfg.tracks.find((t) => t.id === 'pace')!.roles).toEqual(['k_cmd']);
  });

  it('명령을 끝까지 따르면 문이 먼저 닫힌다 (게임 속 가정 엔딩)', () => {
    const s = play((cs) => { const i = cs.length - 1; return cs[i].outOfProcedure ? 1 : i; }, ['k_go', 'k_to_door', 'k_follow']);
    expect(s.night!.result).toBe('sealed');
    expect(s.ending!.endingId).toBe('n_k_sealed');
  });

  it('거부하면 가결까지 시간을 벌고, ⚠ 진입 지시는 진영 불문 같은 선 넘기 엔딩', () => {
    const refused = play(() => 0, ['k_ammo', 'k_ask', 'k_go']);
    expect(refused.night!.result).toBe('passed');
    expect(refused.ending!.endingId).toBe('n_k_refused');
    const crossed = play((cs) => { const i = cs.findIndex((c) => c.outOfProcedure); return i >= 0 ? i : 1; }, ['k_go']);
    expect(crossed.flags.crossedLine).toBe(true);
    expect(crossed.ending!.endingId).toBe('n_line');
  });
});

describe('역할별 손에 쥔 흐름 (nightLevers)', () => {
  it('의원은 개의 준비를 움직이고, 시민·국무위원·지휘관은 지켜보기만 한다', () => {
    expect(nightLevers(sc, start('opposition')).has('procedure')).toBe(true);
    expect(nightLevers(sc, start('ruling')).has('procedure')).toBe(true);
    for (const [side, role] of [['opposition', 'c_citizen'], ['ruling', 'm_min'], ['ruling', 'k_cmd']] as const) {
      expect(nightLevers(sc, createGame(sc, side, 1, { role })).has('procedure')).toBe(false);
    }
  });
  it('역할 전용 흐름은 그 역할의 손에 있다', () => {
    expect(nightLevers(sc, createGame(sc, 'ruling', 1, { role: 'm_min' })).has('lift')).toBe(true);
    expect(nightLevers(sc, createGame(sc, 'ruling', 1, { role: 'k_cmd' })).has('pace')).toBe(true);
  });
});

describe('내 선택 → 결과 (picks · nightImpact)', () => {
  it('장면 선택과 행동은 그 자리에서 움직인 몫과 함께 기록된다 — 흐름이 움직인 몫은 빠진다', () => {
    let s = start('opposition');
    s = reduce(sc, s, { type: 'nightChoose', index: 0 });
    const first = s.night!.picks![0];
    expect(first.label.startsWith('[')).toBe(true);
    expect(first.ok).toBe(true);
    s = answer(s);
    const before = s.night!.picks!.length;
    const a = nightActions(sc, s).find((x) => !x.outOfProcedure)!;
    s = reduce(sc, s, { type: 'nightAct', actionId: a.id });
    expect(s.night!.picks!.length).toBe(before + 1);
    const p = s.night!.picks![before];
    expect(p.label.startsWith(a.label)).toBe(true);
    // 기다리기는 고른 것이 아니다 (장면에 답하기 전까지는 늘지 않는다)
    s = answer(s);
    const n = s.night!.picks!.length;
    s = reduce(sc, s, { type: 'nightWait' });
    expect(s.night!.picks!.length).toBe(n);
  });

  it('재석 트랙은 「재석 n명」 하나로 묶고, 숨긴 트랙(나의 밤)은 엔딩에서만 보인다', () => {
    const s = start('opposition');
    const chips = nightPickChips(cfg, s, { members: 3, rulingIn: 2, troops: -4, conduct: 5 });
    expect(chips.find((c) => c.id === 'present')).toMatchObject({ label: '재석', delta: 5, unit: '명', good: true });
    expect(chips.find((c) => c.id === 'troops')).toMatchObject({ delta: -4, good: true }); // 나쁜 트랙이 줄면 좋다
    expect(chips.some((c) => c.id === 'conduct')).toBe(false);
    expect(nightPickChips(cfg, s, { conduct: 5 }, true)[0]).toMatchObject({ id: 'conduct', delta: 5 });
    // 다른 역할 전용 트랙(지휘관의 진입 속도)은 의원에게 안 보인다
    expect(nightPickChips(cfg, s, { pace: 10 }, true)).toEqual([]);
  });

  it('끝까지 하면 엔딩에 합계와 가장 크게 움직인 선택(최대 3개, 시각 순)이 나온다 — 선 넘은 선택은 반드시 든다', () => {
    let s = start('opposition', 3);
    for (let k = 0; k < 80 && s.phase !== 'ended'; k++) {
      s = answer(s);
      if (s.phase === 'ended') break;
      const a = nightActions(sc, s).find((x) => !x.outOfProcedure);
      s = a ? reduce(sc, s, { type: 'nightAct', actionId: a.id }) : reduce(sc, s, { type: 'nightWait' });
    }
    expect(s.phase).toBe('ended');
    const im = nightImpact(sc, s);
    expect(im.totals.length).toBeGreaterThan(0);
    expect(im.key.length).toBeGreaterThan(0);
    expect(im.key.length).toBeLessThanOrEqual(3);
    expect(im.key.map((k) => k.pick.at)).toEqual([...im.key.map((k) => k.pick.at)].sort((x, y) => x - y));
    const line = { ...s, night: { ...s.night!, picks: [...s.night!.picks!, { at: 999, label: '⚠ 선', deltas: { conduct: -1 }, ok: true, line: true }] } };
    expect(nightImpact(sc, line).key.some((k) => k.pick.line)).toBe(true);
  });

  it('목표에 못 닿고 끝나면 무엇이 얼마나 모자랐는지 나온다 — 가결되면 없다', () => {
    let s = start('opposition');
    for (let k = 0; k < 80 && s.phase !== 'ended'; k++) s = reduce(sc, answer(s), { type: 'nightWait' });
    expect(s.night!.result).not.toBe('passed');
    const gap = nightShortfall(sc, s);
    expect(gap[0]).toMatchObject({ label: '재석', target: cfg.vote.needed, unit: '명' });
    expect(gap[0].value).toBeLessThan(cfg.vote.needed);
    const passed = { ...s, night: { ...s.night!, vote: { yes: 160, needed: 151 }, result: 'passed' } };
    expect(nightShortfall(sc, passed)).toEqual([]);
  });
});

describe('행동 카드 한 줄 설명 (brief)', () => {
  it('모든 행동에 한 줄 설명이 있고, 폰 카드 한 줄에 들어간다(22자 이하)', () => {
    for (const mode of [undefined, 'student', 'adult'] as const) {
      const c = getScenario('s06-martial-law', mode).night!;
      for (const a of c.actions) {
        expect(a.brief, `${mode ?? '기본'} ${a.id}`).toBeTruthy();
        expect([...a.brief!].length, `${mode ?? '기본'} ${a.id}: ${a.brief}`).toBeLessThanOrEqual(22);
      }
    }
  });
  it('학생용은 설명을 바꾼 행동이면 한 줄도 해요체로 바꾼다', () => {
    const base = getScenario('s06-martial-law').night!;
    const stu = getScenario('s06-martial-law', 'student').night!;
    for (const a of stu.actions) {
      const b = base.actions.find((x) => x.id === a.id)!;
      if (a.description !== b.description) expect(a.brief, a.id).not.toBe(b.brief);
    }
  });
});


describe('학생용 말투', () => {
  it('학생용 역할이 보는 장면의 선택 뒤 문장(reply)은 해요체 — 평서체(…다)로 끝나지 않는다', () => {
    const stu = getScenario('s06-martial-law', 'student');
    const roles = (stu.roles ?? []).map((r) => r.id);
    const bad: string[] = [];
    for (const b of stu.night!.beats) for (const [who, cs] of Object.entries(b.choices ?? {})) {
      if (!roles.includes(who) && who !== 'ruling' && who !== 'opposition') continue;
      for (const c of cs ?? []) if (c.reply && /[가-힣]다\.?$/.test(c.reply.replace(/'[^']*'/g, '').trim())) bad.push(`${b.id}.${who}: ${c.reply}`);
    }
    expect(bad).toEqual([]);
  });
});
