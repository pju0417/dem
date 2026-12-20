/**
 * 표결 장면 — 본회의장 그림 위로 찬성·반대가 한 표씩 올라가다 가결·부결 도장이 찍힌다.
 * 세 시나리오 공통: 법안·필리버스터 종결(S01·S04), 탄핵소추안(S04), 계엄 해제 요구 결의안(S06).
 * 화면을 누르면 숫자를 끝까지 넘기고, 도장이 찍힌 뒤 누르면 다음 표결로. 「건너뛰기」는 모두 넘긴다.
 */
import { animate, AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { GameState, Scenario } from '../../engine';
import { clockLabel, HEARING_ATTACKER, nomineeById, prosecutorOf, seatTotal } from '../../engine';
import { Art } from '../art/Art';
import { Hemicycle } from './Hemicycle';

export interface VoteShot {
  key: string;
  /** 머리 — 「법안 표결」 「필리버스터 종결 표결」 */
  kicker: string;
  title: string;
  yes: number;
  /** 반대. 없으면 반대 칸을 숨긴다(재석 전원 찬성 같은 표결) */
  no?: number;
  needed: number;
  /** 의석도 전체(재적, 퇴장이 있으면 재석) */
  total: number;
  /** 재석 — 의석도와 다를 때만 */
  present?: number;
  passed: boolean;
  /** 플레이어에게 좋은 결과인가 — 도장 색. 없으면 중립 */
  good?: boolean;
  passLabel?: string;
  failLabel?: string;
  /** 도장 아래 한 줄 */
  note?: string;
  /** 기준선 이름 — 「가결선」 「종결선」 */
  lineLabel?: string;
}

const GOOD = '#4fbf8f';
const BAD = '#e0576b';
const NEUTRAL = '#f2dfa7';

/** 오늘 본회의 표결 (법안·종결) — VoteRecord에서 */
export function billShots(sc: Scenario, s: GameState): VoteShot[] {
  const ruling = s.playerSide === 'ruling';
  return s.votes
    .filter((v) => v.day === s.day)
    .map((v, i) => {
      const bill = sc.bills.find((b) => b.id === v.billId);
      const cloture = v.kind === 'cloture';
      // 야당이라도 함께 찬성한 법안(야당 찬성이 절반 넘음)의 가결은 우리에게 좋은 일
      const together = v.breakdown.opposition > s.parties.opposition.seats / 2;
      const good = v.passed ? ruling || together : !ruling;
      const no = v.no ?? (v.present ?? sc.totalSeats) - v.yes;
      return {
        key: `${v.day}-${i}-${v.billId}-${v.kind}`,
        kicker: cloture ? '필리버스터 종결 표결' : '법안 표결',
        title: bill?.title ?? v.billId,
        yes: v.yes,
        no,
        needed: v.needed,
        total: v.present ?? sc.totalSeats,
        passed: v.passed,
        good,
        passLabel: cloture ? '종결' : '가결',
        lineLabel: cloture ? '종결선' : '가결선',
        failLabel: cloture ? '종결 실패' : '부결',
        note: cloture
          ? v.passed ? '무제한 토론이 끝났다 — 이어서 법안 표결' : `${v.needed - v.yes}표 모자라 — 토론은 계속된다`
          : v.passed ? (v.breakdown.defectors > 0 ? `여당 이탈 ${v.breakdown.defectors}표에도` : undefined) : `과반 ${v.needed}에 ${v.needed - v.yes}표 모자라`,
      };
    });
}

/** 탄핵소추안 표결 (S04) — 밤사이 열리므로 결과가 새로 생기면 다음 날 아침 앞에 튼다 */
export function caseShot(sc: Scenario, s: GameState): VoteShot | undefined {
  const cfg = sc.impeachCase;
  const st = s.impeachCase;
  if (!cfg || !st || st.voteDay === undefined || st.yes === undefined) return undefined;
  const passed = st.stage === 'passed';
  const mine = s.playerSide === prosecutorOf(cfg);
  return {
    key: `case-${st.voteDay}`,
    kicker: '탄핵소추안 표결',
    title: `${cfg.office} 탄핵소추안`,
    yes: st.yes,
    no: sc.totalSeats - st.yes,
    needed: cfg.passSeats,
    total: sc.totalSeats,
    passed,
    good: passed === mine,
    note: passed ? `${cfg.office} 직무 정지 — 헌법재판소 심판으로` : `기준 ${cfg.passSeats}에 ${cfg.passSeats - st.yes}표 모자라`,
  };
}

/** 예산안 표결 (S01 심화판) — 밤사이 열린다 */
export function budgetShot(sc: Scenario, s: GameState): VoteShot | undefined {
  const b = s.budget;
  if (!sc.budget || !b?.vote || !b.result) return undefined;
  const total = seatTotal(sc, s);
  const needed = Math.floor(total / 2) + 1;
  const passed = b.result !== 'failed';
  const ruling = s.parties.ruling.name;
  const opp = s.parties.opposition.name;
  return {
    key: `budget-${b.vote.day}`,
    kicker: '예산안 표결',
    title: '내년도 예산안',
    yes: b.vote.yes,
    no: b.vote.no,
    needed,
    total,
    passed,
    // 합의 처리는 양쪽 모두에게, 단독 처리는 여당에게, 부결(준예산)은 모두에게 나쁜 일
    good: b.result === 'agreed' ? true : b.result === 'solo' ? s.playerSide === 'ruling' : false,
    note:
      b.result === 'agreed'
        ? b.onTime ? '여야 합의 처리 — 법정 기한 안에' : '여야 합의 처리 — 기한은 넘겼지만'
        : b.result === 'solo'
          ? `${opp} 반대 속 ${ruling} 주도 처리`
          : `과반 ${needed}에 ${needed - b.vote.yes}표 모자라 — 준예산 편성`,
  };
}

/** 국무위원 탄핵소추안 표결 (S01 심화판 청문회) — 발의 다음 날 밤 */
export function hearingShot(sc: Scenario, s: GameState): VoteShot | undefined {
  const i = sc.hearing?.impeachment;
  const imp = s.hearing?.impeach;
  if (!i || !imp || imp.yes === undefined || (imp.result !== 'passed' && imp.result !== 'failed')) return undefined;
  const office = (nomineeById(sc, imp.nomineeId)?.office ?? '').replace(' 후보자', '');
  const total = seatTotal(sc, s);
  const passed = imp.result === 'passed';
  return {
    key: `hearing-impeach-${imp.day + 1}`,
    kicker: '국무위원 탄핵소추안 표결',
    title: `${office} 탄핵소추안`,
    yes: imp.yes,
    no: total - imp.yes,
    needed: i.passSeats,
    total,
    passed,
    good: passed === (s.playerSide === HEARING_ATTACKER),
    note: passed ? `${office} 직무 정지 — 헌법재판소 심판으로` : `과반 ${i.passSeats}에 ${i.passSeats - imp.yes}표 모자라`,
  };
}

/** 밤사이 열린 표결 — 다음 날 아침 앞에 튼다(탄핵소추안·예산안·국무위원 탄핵소추안) */
export const overnightShots = (sc: Scenario, s: GameState): (VoteShot | undefined)[] => [caseShot(sc, s), budgetShot(sc, s), hearingShot(sc, s)];

/** 계엄 해제 요구 결의안 표결 (S06 밤 모드) — 재석 전원 찬성 */
export function nightShot(sc: Scenario, s: GameState): VoteShot | undefined {
  const cfg = sc.night;
  const n = s.night;
  if (!cfg || !n?.vote) return undefined;
  return {
    key: 'night-vote',
    kicker: '결의안 표결',
    title: cfg.vote.title.replace(/^[^,]*,\s*/, '').replace(/\s*가결$/, ''),
    yes: n.vote.yes,
    needed: n.vote.needed,
    total: sc.totalSeats,
    present: n.vote.yes,
    passed: true,
    note: `재석 ${n.vote.yes}명 전원 찬성${n.votedAt !== undefined ? ` · ${clockLabel(cfg, n.votedAt)}` : ''}`,
  };
}

/** 이번 판에서 이미 튼 장면 — 같은 표결을 두 번 틀지 않게 (판마다 seed로 구분) */
const shown = new Set<string>();
const shownKey = (s: GameState, key: string) => `${s.scenarioId}:${s.seed ?? 0}:${key}`;
export function markShown(s: GameState, shots: VoteShot[]) {
  for (const x of shots) shown.add(shownKey(s, x.key));
}
export const notShown = (s: GameState, shots: (VoteShot | undefined)[]): VoteShot[] =>
  shots.filter((x): x is VoteShot => !!x && !shown.has(shownKey(s, x.key)));

/**
 * 결말로 바로 넘어가는 표결 — 해제 결의안(S06)이나 마지막 밤의 표결(S04 탄핵소추안, S01 예산안)은
 * 표결과 함께 판이 끝나 결말 화면이 먼저 뜬다. 결말(에필로그 영상보다 먼저) 위에 아직 못 튼 장면을 한 번 튼다.
 * 판을 하는 동안 이미 튼 표결은 shown에 있어 빠진다.
 */
export const endingShots = (sc: Scenario, s: GameState): VoteShot[] => notShown(s, [nightShot(sc, s), ...overnightShots(sc, s)]);

export function VoteScene({ shots, onDone }: { shots: VoteShot[]; onDone: () => void }) {
  const [idx, setIdx] = useState(0);
  const shot = shots[idx];
  const next = () => (idx + 1 < shots.length ? setIdx(idx + 1) : onDone());
  if (!shot) return null;
  return (
    <motion.div
      className="fixed inset-0 z-[60] overflow-hidden bg-black"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label="본회의 표결 장면"
      data-testid="vote-scene"
    >
      <div className="absolute inset-0">
        <Art id={['bg-plenary', 'bg-chamber']} tint="#2a303b" size="1600×900" className="h-full w-full">
          <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/45 to-black/85" />
        </Art>
      </div>
      {/* 영화 띠 */}
      <div className="absolute inset-x-0 top-0 h-[6vh] bg-black" />
      <div className="absolute inset-x-0 bottom-0 h-[6vh] bg-black" />
      <div className="absolute right-3 top-[calc(6vh+0.5rem)] z-10 flex items-center gap-2">
        {shots.length > 1 && <span className="text-xs font-bold tabular-nums text-ink-300">{idx + 1} / {shots.length}</span>}
        <button
          type="button"
          onClick={onDone}
          className="min-h-11 rounded-full border border-white/15 bg-black/50 px-4 text-sm font-bold text-ink-200 backdrop-blur hover:text-lamp"
          data-testid="vote-scene-skip"
        >
          건너뛰기 ⏭
        </button>
      </div>
      <AnimatePresence mode="wait">
        <Shot key={shot.key} shot={shot} onNext={next} />
      </AnimatePresence>
    </motion.div>
  );
}

function Shot({ shot, onNext }: { shot: VoteShot; onNext: () => void }) {
  const reduce = useReducedMotion();
  const [yes, setYes] = useState(reduce ? shot.yes : 0);
  const [no, setNo] = useState(reduce ? shot.no ?? 0 : 0);
  const [stamped, setStamped] = useState(!!reduce);
  const ctrl = useRef<{ stop: () => void }[]>([]);

  const finish = () => {
    ctrl.current.forEach((c) => c.stop());
    setYes(shot.yes);
    setNo(shot.no ?? 0);
    setStamped(true);
  };

  useEffect(() => {
    if (reduce) return;
    const dur = 2.4;
    const a = animate(0, shot.yes, { duration: dur, ease: [0.2, 0.6, 0.3, 1], onUpdate: (x) => setYes(Math.round(x)) });
    const b = animate(0, shot.no ?? 0, { duration: dur, ease: [0.2, 0.6, 0.3, 1], onUpdate: (x) => setNo(Math.round(x)) });
    ctrl.current = [a, b];
    const t = setTimeout(() => setStamped(true), dur * 1000 + 250);
    return () => { a.stop(); b.stop(); clearTimeout(t); };
  }, [shot, reduce]);

  // 도장이 찍히고 잠시 뒤 다음 표결로
  useEffect(() => {
    if (!stamped) return;
    const t = setTimeout(onNext, 2600);
    return () => clearTimeout(t);
  }, [stamped, onNext]);

  const color = shot.good === undefined ? NEUTRAL : shot.good ? GOOD : BAD;
  const label = shot.passed ? shot.passLabel ?? '가결' : shot.failLabel ?? '부결';
  const reached = yes >= shot.needed;

  return (
    <motion.button
      type="button"
      className="absolute inset-0 flex w-full cursor-pointer flex-col items-center justify-center px-5 text-center"
      onClick={() => (stamped ? onNext() : finish())}
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, x: -40 }}
      transition={{ duration: 0.4 }}
      aria-label={stamped ? `${shot.title} ${label} — 누르면 다음` : '누르면 결과 바로 보기'}
    >
      <motion.div initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }} className="text-xs font-black tracking-[0.3em] text-lamp">
        🏛 본회의 · {shot.kicker}
      </motion.div>
      <motion.h2
        initial={{ y: 10, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.3 }}
        className="mt-3 max-w-2xl break-keep text-3xl font-black leading-tight text-paper drop-shadow-[0_2px_8px_rgb(0_0_0/0.9)] sm:text-5xl"
      >
        「{shot.title}」
      </motion.h2>

      {/* 의석이 한 표씩 켜진다 — 찬성은 왼쪽부터, 반대는 오른쪽부터 */}
      <div className="mt-5 w-full max-w-lg">
        <Hemicycle
          groups={[
            { key: 'yes', color: reached ? GOOD : '#ece6d8', seats: yes },
            { key: 'wait', color: '#2a2f38', seats: Math.max(0, shot.total - yes - no) },
            { key: 'no', color: '#7c8494', seats: no },
          ]}
          thresholds={[{ at: shot.needed, label: `${shot.needed}` }]}
          center={{ value: yes, caption: `찬성 · ${shot.lineLabel ?? '가결선'} ${shot.needed}`, color: reached ? GOOD : '#ece6d8' }}
          className="w-full"
        />
      </div>
      <div className="mt-2 flex items-baseline gap-5 text-sm font-bold">
        <span className="text-ink-300">찬성 <b className="text-2xl tabular-nums" style={{ color: reached ? GOOD : '#ece6d8' }}>{yes}</b></span>
        {shot.no !== undefined && <span className="text-ink-300">반대 <b className="text-2xl tabular-nums text-ink-300">{no}</b></span>}
        <span className="text-ink-400">재석 {shot.present ?? shot.total}</span>
      </div>

      <div className="mt-6 flex min-h-28 flex-col items-center">
        <AnimatePresence>
          {stamped && (
            <motion.div
              initial={{ scale: 2.6, opacity: 0, rotate: -16 }}
              animate={{ scale: 1, opacity: 1, rotate: -5 }}
              transition={{ type: 'spring', stiffness: 320, damping: 15 }}
              className="stamp px-5 py-1.5"
              style={{ color, fontSize: '2.5rem', borderWidth: 4, boxShadow: `0 0 30px ${color}55` }}
              data-testid="vote-stamp"
            >
              {label}
            </motion.div>
          )}
        </AnimatePresence>
        {stamped && shot.note && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="mt-4 text-sm font-bold text-ink-200">
            {shot.note}
          </motion.p>
        )}
      </div>
      <p className="mt-4 text-xs text-ink-400">{stamped ? '화면을 누르면 다음' : '화면을 누르면 결과 바로 보기'}</p>
    </motion.button>
  );
}

/**
 * 밤사이 표결 장면 — 아침이 밝으면 지난밤 표결을 한 번 튼다.
 * 처음 그릴 때 이미 있던 표결(불러온 판)은 튼 것으로 치고 넘어간다.
 */
export function OvernightVoteScene({ sc, s }: { sc: Scenario; s: GameState }) {
  const [, setTick] = useState(0);
  useState(() => markShown(s, notShown(s, overnightShots(sc, s))));
  const shots = notShown(s, overnightShots(sc, s));
  const done = () => {
    markShown(s, shots);
    setTick((x) => x + 1);
  };
  return <AnimatePresence>{shots.length > 0 && <VoteScene key={shots[0].key} shots={shots} onDone={done} />}</AnimatePresence>;
}
