import { chapterAllows, floorSlots } from './chapters';
import type { Action, ActionOption, Bill, Effect, GameState, Scenario, Side } from './types';
import { Rng } from './rng';
import { applyEffects, checkAll, nudge, otherSide } from './paths';
import { clamp } from './rules';
import { applyActionMedia } from './media';
import { noteTension } from './surprises';
import { floorReady, performCommittee, validCommittee } from './committee';
import { actorParty, applyReaction, planReaction } from './reaction';

export const billById = (sc: Scenario, id: string): Bill => {
  const b = sc.bills.find((x) => x.id === id);
  if (!b) throw new Error(`unknown bill ${id}`);
  return b;
};

export function log(s: GameState, text: string, side?: Side, tone: 'good' | 'bad' | 'neutral' = 'neutral') {
  s.log.push({ day: s.day, side, text, tone });
}

/** 행동이 지금 대상 법안에 쓸 수 있는지 */
export function validTarget(sc: Scenario, s: GameState, action: Action, billId?: string): boolean {
  if (!action.target) return true;
  if (!billId) return false;
  const st = s.bills[billId];
  if (!st || st.known === false) return false;
  const bill = billById(sc, billId);
  switch (action.target) {
    case 'pendingBill':
      return st.status === 'pending' && (action.kind !== 'schedule' || floorReady(sc, st));
    case 'committeeBill':
      return validCommittee(sc, s, action, billId);
    case 'scheduledBill':
      if (action.kind === 'filibuster') return st.status === 'scheduled' && !st.amended && !s.filibusterTargets.includes(billId);
      if (action.kind === 'forcePass') return st.status === 'scheduled' || st.status === 'filibuster';
      return st.status === 'scheduled';
    case 'passedBill':
      return st.status === 'passed' && !st.challenged && !st.struck;
    case 'amendableBill':
      return !!bill.amendment && !st.amended && !st.amendTried?.includes(action.side) && ['pending', 'scheduled', 'filibuster'].includes(st.status);
  }
}

/** 사건 선택에서 「내 쪽」에 해당하는 효과(경로가 self·…self) — SNS 글이 되울리는 것 */
const ownPath = (path: string) => path.startsWith('self.') || /^world\.\w+\.self$/.test(path);
const sum = (es: Effect[], re: RegExp) => es.reduce((n, e) => n + (re.test(e.path) ? e.delta ?? 0 : 0), 0);

/** 최근 사건으로 만든 글 고를 거리 (posts) */
function postOptions(s: GameState, a: Action, side: Side): ActionOption[] {
  const r = a.posts;
  if (!r) return [];
  const echo = r.echo ?? 0.6;
  const media: Effect[] = (r.media ?? 2) ? [{ path: 'world.media.self', delta: r.media ?? 2 }] : [];
  const out: ActionOption[] = [];
  for (const ev of (s.eventsMade ?? []).filter((x) => s.day - x.day <= r.days).slice(0, r.max ?? 3)) {
    const mine = ev.picks[side];
    if (mine) {
      const fx = mine.effects.filter((e) => e.delta !== undefined && ownPath(e.path)).map((e) => ({ path: e.path, delta: fadeDelta(e.delta!, echo) })).filter((e) => e.delta);
      const net = fx.reduce((n, e) => n + e.delta, 0);
      out.push({
        id: `ev.${ev.id}.mine`,
        label: `「${ev.title}」 — 내 선택을 알린다`,
        desc: `「${mine.label}」 — 그 선택이 남긴 반응을 한 번 더 키운다.`,
        effects: [...fx, ...media],
        tone: mine.tone,
        text: net > 0 ? '지지 글이 퍼진다' : net < 0 ? '되레 논란을 키웠다' : '반응이 덤덤하다',
      });
    }
    const theirs = ev.picks[otherSide(side)];
    if (theirs && r.jab) {
      // 상대가 그 선택으로 중도·정당성을 잃었으면 꼬집기가 먹히고, 얻었으면 트집으로 보인다
      const score = sum(theirs.effects, /^(self\.gauges\.centrist|world\.legitimacy\.self)$/);
      const [effects, text] = score < 0 ? [r.jab.hit, '상대의 무리수를 짚었다'] : score > 0 ? [r.jab.miss, '트집 잡기로 비쳤다'] : [r.jab.even, '공방으로 끝났다'];
      out.push({ id: `ev.${ev.id}.jab`, label: `「${ev.title}」 — 상대의 선택을 꼬집는다`, desc: `상대는 「${theirs.label}」을 골랐다.`, effects, text, tone: r.jabTone ?? 'attack' });
    }
  }
  return out;
}

/** 지금 고를 수 있는 내용 — 카드의 고를 거리(조건이 맞는 것) + 최근 사건 글 */
export function actionOptions(s: GameState, a: Action, side: Side = a.side): ActionOption[] {
  return [...(a.options ?? []).filter((o) => checkAll(s, o.when, side)), ...postOptions(s, a, side)];
}

/** 고를 거리가 있는 카드인가 */
export const hasOptions = (a: Action) => !!(a.options?.length || a.posts);

const optionKey = (a: Action, o: ActionOption) => `${a.id}#${o.id}`;
/** 이 내용을 몇 번 썼나 (피로) */
export const optionUses = (s: GameState, a: Action, o: ActionOption) => s.usedCount?.[optionKey(a, o)] ?? 0;

/** 고른 내용 — id가 없으면 덜 쓴 것부터(같으면 앞의 것). AI·테스트 기본값 */
export function pickOption(s: GameState, a: Action, side: Side, id?: string): ActionOption | undefined {
  const open = actionOptions(s, a, side);
  if (id !== undefined) return open.find((o) => o.id === id);
  return open.reduce<ActionOption | undefined>((best, o) => (!best || optionUses(s, a, o) < optionUses(s, a, best) ? o : best), undefined);
}

/** 행동 사용 가능 여부 (AP 제외한 공통 조건) */
export function canUse(sc: Scenario, s: GameState, action: Action, side: Side, billId?: string): boolean {
  if (action.side !== side) return false;
  if (action.oncePerDay && s.usedToday.includes(action.id)) return false;
  if (actionLock(s, action)) return false;
  if (!chapterAllows(s, action)) return false;
  if ((action.tokenCost ?? 0) > s.world.filibusterTokens) return false;
  if (action.kind === 'schedule' && s.agenda.length >= floorSlots(sc, s)) return false;
  if (!checkAll(s, action.requires, side)) return false;
  if (hasOptions(action) && !actionOptions(s, action, side).length) return false;
  return validTarget(sc, s, action, billId);
}

function amendmentAccepted(sc: Scenario, s: GameState, bill: Bill, proposer: Side, rng: Rng): boolean {
  const accepter = otherSide(proposer);
  const a = s.parties[accepter];
  const exhausted = accepter === 'ruling' ? s.world.allyRelation < 50 : s.world.filibusterTokens <= 0;
  // 핵심 쟁점은 정체성이 걸려 웬만해서는 수정 합의가 안 된다 (양 진영 같은 기준)
  if (bill.core && sc.coreAmend) return rng.chance(sc.coreAmend.accept + (exhausted ? sc.coreAmend.exhausted : 0));
  // 양 진영 같은 기준: 받는 쪽에 덜 중요한 법안이거나 중도층이 떠나는 중이면 받아들인다.
  // 저지 수단이 무너지면(여당은 종결선, 야당은 필리버스터 토큰) 더 쉽게 받는다.
  let p = bill.weight[accepter] <= 2 || a.gauges.centrist < 40 ? 0.75 : 0.35;
  if (accepter === 'ruling' ? s.world.allyRelation < 50 : s.world.filibusterTokens <= 0) p += 0.2;
  return rng.chance(clamp(p * 100) / 100);
}

/** 되풀이 제한에 걸렸는가 — 걸렸으면 까닭(화면 표시용), 아니면 undefined */
export function actionLock(s: GameState, action: Action): { kind: 'cooldown' | 'spent'; text: string; day?: number } | undefined {
  const n = s.uses?.[action.id] ?? 0;
  if (action.maxUses !== undefined && n >= action.maxUses) return { kind: 'spent', text: action.maxUses === 1 ? '이번 판에 이미 함' : `이번 판 ${action.maxUses}번 다 씀` };
  const last = s.lastUsed?.[action.id];
  if (action.cooldown && last !== undefined && s.day - last <= action.cooldown) {
    const day = last + action.cooldown + 1;
    return { kind: 'cooldown', text: `${day}일째부터 다시`, day };
  }
  return undefined;
}

/** 행동 실행 (플레이어·AI 공용). 검증은 호출 측 책임 */
export function performAction(sc: Scenario, s: GameState, action: Action, side: Side, billId: string | undefined, rng: Rng, optionId?: string) {
  // 여론의 결 — 말하는 순간의 분위기로 판정하고, 행동 효과 뒤에 더한다
  // 고를 거리가 있으면 고른 내용의 결로 판정한다
  const opt = action.kind === 'generic' && hasOptions(action) ? pickOption(s, action, side, optionId) : undefined;
  const reaction = planReaction(sc, s, side, opt?.tone ?? action.tone, actorParty(sc, side, action.roles));
  s.usedToday.push(action.id);
  (s.lastUsed ??= {})[action.id] = s.day;
  s.uses = { ...s.uses, [action.id]: (s.uses?.[action.id] ?? 0) + 1 };
  noteTension(sc, s, action);
  if (action.tokenCost) s.world.filibusterTokens -= action.tokenCost;
  const bill = billId ? billById(sc, billId) : undefined;
  const st = billId ? s.bills[billId] : undefined;
  const who = s.parties[side].name;

  switch (action.kind) {
    case 'schedule':
      st!.status = 'scheduled';
      s.agenda.push(billId!);
      log(s, `${who}, 「${bill!.title}」 본회의 상정 예고`, side);
      break;
    case 'filibuster':
      s.filibusterTargets.push(billId!);
      log(s, `${who}, 「${bill!.title}」 필리버스터 신청`, side);
      break;
    case 'amend': {
      (st!.amendTried ??= []).push(side);
      if (amendmentAccepted(sc, s, bill!, side, rng)) {
        st!.amended = true;
        if (s.filibusterTargets.includes(billId!)) {
          s.filibusterTargets = s.filibusterTargets.filter((x) => x !== billId);
          s.world.filibusterTokens += 1;
        }
        if (st!.status === 'filibuster') st!.status = 'pending';
        s.world.legitimacy.ruling = clamp(s.world.legitimacy.ruling + 8);
        s.world.legitimacy.opposition = clamp(s.world.legitimacy.opposition + 8);
        s.parties.ruling.gauges.base = clamp(s.parties.ruling.gauges.base - 5);
        s.parties.opposition.gauges.base = clamp(s.parties.opposition.gauges.base - 3);
        log(s, `여야, 「${bill!.title}」 수정안(${bill!.amendment!.title})에 합의`, side, 'good');
      } else {
        s.world.legitimacy[side] = clamp(s.world.legitimacy[side] + 3);
        log(s, `${s.parties[otherSide(side)].name}, 「${bill!.title}」 수정 제안 거부 — 같은 안을 다시 낼 수는 없다`, side, 'bad');
      }
      break;
    }
    case 'persuadeAlly':
      if (rng.chance(0.65)) {
        s.world.allyRelation = clamp(s.world.allyRelation - 15);
        log(s, `${s.parties.ally.name}, 여당과 거리 두기 — 협력 관계 흔들려`, side, 'good');
      } else {
        nudge(s, `world.legitimacy.${side}`, -3);
        log(s, `${s.parties[side].name}, ${s.parties.ally.name} 설득 실패 — "정치 공작" 비판 받아`, side, 'bad');
      }
      break;
    case 'challenge':
      st!.challenged = true;
      log(s, `${who}, 「${bill!.title}」 헌법재판소 권한쟁의·헌법소원 예고`, side);
      break;
    case 'forcePass':
      st!.status = 'passed';
      st!.forced = true;
      st!.passedDay = s.day;
      s.agenda = s.agenda.filter((x) => x !== billId);
      s.flags.forcePassUsed = true;
      log(s, `의결정족수 확인 없이 「${bill!.title}」 가결 선포 — 절차 하자 논란`, side, 'bad');
      break;
    case 'occupy':
      s.flags.occupyToday = true;
      s.flags.occupyUsed = true;
      log(s, `${who} 의원들, 본회의장 의장석 점거 — 표결 물리적 저지`, side, 'bad');
      break;
    case 'advance':
    case 'hold':
      performCommittee(sc, s, action, side, billId!);
      break;
    case 'generic':
      break;
  }
  if (action.kind === 'generic') {
    // 되풀이 피로: 같은 말을 여러 날 하면 반응이 시든다 (1회째 100% → 67% → 50% …)
    // 고를 거리가 있는 카드는 내용별로 센다 — 같은 카드라도 다른 내용이면 새로 반응한다
    const key = opt ? optionKey(action, opt) : action.id;
    const used = (s.usedCount ??= {})[key] ?? 0;
    s.usedCount[key] = used + 1;
    const k = fatigue(used);
    const fx = opt ? [...action.effects, ...opt.effects] : action.effects;
    applyEffects(s, k === 1 ? fx : fx.map((e) => (e.delta !== undefined ? { ...e, delta: fadeDelta(e.delta, k) } : e)), side);
    if (opt) log(s, `${who}, 「${action.label}」 — ${opt.label}${opt.text ? ` → ${opt.text}` : ''}`, side);
    if (used > 0) log(s, opt ? `${who}, 같은 내용이라 반응이 시들하다` : `${who}, 「${action.label}」 — 되풀이에 반응이 시들하다`, side, 'bad');
    const bf = action.backfire;
    if (bf && rng.chance(Math.min(0.9, bf.chance + 0.1 * used))) {
      applyEffects(s, bf.effects, side);
      log(s, `${who}, 「${action.label}」 역풍 — ${bf.text}`, side, 'bad');
    }
  } else applyEffects(s, action.effects, side);
  applyReaction(s, side, reaction);
  applyActionMedia(sc, s, action, side);
}

/**
 * 피로가 붙은 효과 크기 — 이득과 손해를 같은 방식으로 반올림한다(0.5는 0에서 먼 쪽으로).
 * Math.round만 쓰면 +0.5는 1, −0.5는 0이 되어 많이 되풀이한 카드가 대가 없이 이득만 남았다.
 */
export function fadeDelta(delta: number, k: number): number {
  const x = delta * k;
  return Math.sign(x) * Math.round(Math.abs(x)) || 0;
}

/** 같은 일반 행동을 n번 쓴 뒤의 효과 배율 */
export function fatigue(used: number): number {
  return 1 / (1 + 0.5 * used);
}
