import { useState } from 'react';
import { actionCost, actionLock, actionOptions, actionOptionUses, actorParty, availableTalks, hasOptions, playerParty, issueById, playerCanTalk, playerCanUse, playerHandlesMedia, playerRole, roleAllows, type Action, type GameState, type Role, type Scenario, type Venue } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { Button, ConfirmModal, Modal, SIDE_LABEL, Stamp } from './common';
import { stageLine } from './Committee';
import { IssueBoard } from './IssueBoard';
import { TalkList } from './Talk';
import { CATEGORY } from './BillList';
import { EffectChips } from './Guide';
import { actionChips, effectChips, moodLine, toneChip } from '../feedback';
import { CostTag, TimeWarnings } from './Clock';
import { josa } from '../../engine/josa';

export const VENUES: { key: Venue; label: string; glyph: string; blurb: string; tint: string }[] = [
  { key: 'assembly', label: '국회', glyph: '🏛', blurb: '본회의장 — 상정·필리버스터·수정 협상', tint: '#3a414e' },
  { key: 'media', label: '언론', glyph: '📺', blurb: '방송·신문·SNS — 이슈 대응과 여론전', tint: '#4a5a7a' },
  { key: 'street', label: '광장', glyph: '📢', blurb: '거리·지역 현장 — 지지층과 민심', tint: '#5a6a4a' },
  { key: 'backroom', label: '회동·밀실', glyph: '🚪', blurb: '다른 정당 인사와의 만남, 그리고 기록되지 않는 거래', tint: '#4a3a4e' },
];
const COVERT = '#8B7FA8';

/** 무대 정보 — office는 역할의 home(대통령실·대선 캠프 등)으로 이름을 붙인다 */
export function venueInfo(key: Venue, role?: Role) {
  if (key === 'office') {
    const h = role?.home;
    return { key, label: h?.label ?? '집무실', glyph: h?.glyph ?? '🏢', blurb: h?.blurb ?? '', tint: '#5a4a3a' };
  }
  return VENUES.find((v) => v.key === key)!;
}

const KIND_GLYPH: Record<string, string> = {
  schedule: '📜', amend: '✍', filibuster: '🎙', persuadeAlly: '🤝', challenge: '⚖', forcePass: '🔨', occupy: '🚫',
};
const LABEL_GLYPH: [RegExp, string][] = [
  [/협력정당|협의/, '🤝'], [/의원총회/, '👥'], [/브리핑/, '📣'], [/속도전/, '⏩'], [/집회|보고대회/, '🪧'], [/온건파|접촉/, '🕴'],
  [/방송/, '🎥'], [/유튜브/, '📱'], [/물타기/, '🌫'], [/가짜뉴스/, '🗞'], [/현장/, '👟'], [/후원금/, '💴'], [/이면 거래/, '📝'], [/금품/, '💰'],
];
const glyphOf = (a: Action) => KIND_GLYPH[a.kind] ?? LABEL_GLYPH.find(([re]) => re.test(a.label))?.[1] ?? '◆';

export function ActionPanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const dispatch = useGame((x) => x.dispatch);
  const [picking, setPicking] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ a: Action; billId?: string } | null>(null);
  const role = playerRole(sc, s);
  const [picked, setVenue] = useState<Venue | 'team'>(role?.controls[0] ?? 'assembly');
  const media = !!sc.media;
  // 역할이 있으면 플레이어가 직접 쓸 수 있는 카드만 (맡지 않은 무대는 동료 몫)
  const all = sc.actions.filter((a) => a.side === s.playerSide && roleAllows(sc, s, a));
  const talksAt = (k: Venue) => availableTalks(sc, s).some((t) => t.venue === k);
  // 맡은 무대, 그리고 맡지 않았어도 내가 쓸 카드·면담이 있는 무대만 탭으로. 나머지는 「동료」 탭 하나로 접는다
  const stages = [...(role?.home ? [venueInfo('office', role)] : []), ...VENUES];
  const venues = stages.filter(
    (x) => !role || role.controls.includes(x.key) || all.some((a) => (a.venue ?? 'assembly') === x.key) || talksAt(x.key),
  );
  const teamVenues = role ? stages.filter((x) => !venues.includes(x)) : [];
  const venue: Venue = picked === 'team' ? 'assembly' : picked;
  const onTeam = picked === 'team' && teamVenues.length > 0;
  const mine = onTeam ? [] : media || role ? all.filter((a) => (a.venue ?? 'assembly') === venue) : all;
  const v = venueInfo(venue, role);
  const controlled = !role || role.controls.includes(venue);
  const mateName = role ? (role.nonpartisan ? role.teammate : `${role.teammate}(동료)`) : '';
  const teamToday = s.log.filter((l) => l.day === s.day && l.byTeammate);
  const issuesAgainstMe = s.issues.filter((i) => issueById(sc, i.id)?.against === s.playerSide).length;
  const myOps = s.covertOps.filter((o) => o.side === s.playerSide);
  const color = s.parties[s.playerSide].color;

  const targets = (a: Action) => sc.bills.filter((b) => playerCanUse(sc, s, a.id, b.id));
  const usable = (a: Action) => (a.target ? targets(a).length > 0 : playerCanUse(sc, s, a.id));

  const run = (a: Action, billId?: string) => {
    if (a.outOfProcedure || a.covert) {
      setPicking(null);
      return setConfirm({ a, billId });
    }
    dispatch({ type: 'act', actionId: a.id, billId });
    setPicking(null);
  };
  const say = (a: Action, option: string) => {
    dispatch({ type: 'act', actionId: a.id, option });
    setChoosing(null);
  };

  const mood = moodLine(sc, s, s.playerSide, playerParty(sc, s));
  return (
    <>
      {mood && s.phase === 'strategy' && (
        <p className="mb-2 rounded-lg bg-lamp/10 px-3 py-2 text-xs font-bold leading-snug text-lamp" data-testid="mood-line">🧭 오늘 여론: {mood}</p>
      )}
      {(media || role) && (
        <>
          {/* 무대 선택 */}
          <div className="grid gap-1 rounded-xl border border-white/10 bg-black/40 p-1" style={{ gridTemplateColumns: `repeat(${venues.length + (teamVenues.length ? 1 : 0)}, minmax(0, 1fr))` }} role="tablist">
            {venues.map((x) => {
              const mineHere = !role || role.controls.includes(x.key);
              const n = all.filter((a) => (a.venue ?? 'assembly') === x.key && s.phase === 'strategy' && usable(a)).length
                + availableTalks(sc, s).filter((t) => t.venue === x.key && playerCanTalk(sc, s, t.id)).length;
              const alert = x.key === 'media' && issuesAgainstMe > 0;
              return (
                <button
                  key={x.key}
                  role="tab"
                  aria-selected={picked === x.key}
                  data-venue={x.key}
                  onClick={() => { setVenue(x.key); setPicking(null); }}
                  className={`relative flex min-h-11 flex-col items-center justify-center rounded-lg px-1 text-xs font-black leading-tight transition ${picked === x.key ? 'bg-white/10 text-paper ring-1 ring-lamp/50' : 'text-ink-400 hover:text-ink-300'}`}
                >
                  <span className="text-base">{x.glyph}</span>
                  {x.label}
                  {!mineHere && <span className="text-[12px] font-bold text-ink-400">{role?.nonpartisan ? SIDE_LABEL[s.playerSide] : '동료'}</span>}
                  {n > 0 && picked !== x.key && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-lamp" />}
                  {alert && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-bad px-1 text-[12px] text-white">{issuesAgainstMe}</span>}
                </button>
              );
            })}
            {teamVenues.length > 0 && (
              <button
                role="tab"
                aria-selected={onTeam}
                data-venue="team"
                onClick={() => { setVenue('team'); setPicking(null); }}
                className={`relative flex min-h-11 flex-col items-center justify-center rounded-lg px-1 text-xs font-black leading-tight transition ${onTeam ? 'bg-white/10 text-paper ring-1 ring-lamp/50' : 'text-ink-400 hover:text-ink-300'}`}
              >
                <span className="text-base">🤝</span>
                {role?.nonpartisan ? SIDE_LABEL[s.playerSide] : '동료'}
                <span className="text-[12px] font-bold text-ink-400">{teamVenues.map((x) => x.label).join('·')}</span>
                {teamToday.length > 0 && !onTeam && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-lamp" />}
              </button>
            )}
          </div>
          {onTeam && role && (
            <div className="mt-2.5 rounded-xl border border-white/10 bg-black/30 p-3 text-xs" data-testid="teammate-note">
              <div className="font-black text-paper">🤝 {teamVenues.map((x) => `${x.glyph} ${x.label}`).join(' · ')} — {josa(mateName, '가')} 맡습니다</div>
              <p className="mt-0.5 text-ink-400">{josa(role.nonpartisan ? role.teammate : '동료', '는')} 매일 아침 먼저 움직입니다. 당신은 맡은 무대에 집중하세요.</p>
              <ul className="mt-2 space-y-0.5 text-ink-300">
                <li className="text-[12px] font-black text-lamp-dim">오늘 {josa(role.teammate, '가')} 한 일</li>
                {teamToday.length === 0 && <li className="text-ink-400">아직 없음</li>}
                {teamToday.map((l, i) => <li key={i}>▸ {l.text}</li>)}
              </ul>
              {teamVenues.some((x) => x.key === 'media') && s.issues.length > 0 && (playerHandlesMedia(sc, s) ? (
                <div className="mt-3">
                  <div className="mb-1.5 text-xs font-black tracking-widest text-lamp-dim">📰 이슈 보드</div>
                  <IssueBoard sc={sc} s={s} />
                </div>
              ) : (
                <p className="mt-2 text-xs text-ink-400">📰 언론 이슈 {s.issues.length}건 — 대응은 {josa(mateName, '가')} 합니다.</p>
              ))}
            </div>
          )}
          {!onTeam && <Art id={venue === 'office' && role ? `${sc.id}/home-${role.id}` : `venue-${venue}`} tint={v.tint} glyph={v.glyph} size="1200×300" className="mt-2.5 h-20 rounded-xl ring-1 ring-white/10">
            <div className="absolute inset-0 bg-gradient-to-r from-ink-950/85 via-ink-950/40 to-transparent" />
            <div className="absolute inset-y-0 left-4 flex flex-col justify-center">
              <div className="text-lg font-black text-paper">{v.glyph} {v.label}</div>
              <div className="text-xs text-ink-300">{sc.venueBlurbs?.[venue] ?? v.blurb}</div>
            </div>
          </Art>}
          {!onTeam && !controlled && role && (
            <div className="mt-2.5 rounded-xl border border-white/10 bg-black/30 p-3 text-xs" data-testid="teammate-note">
              <div className="font-black text-paper">🤝 이 무대는 {josa(role.nonpartisan ? role.teammate : `${role.teammate}(동료)`, '가')} 맡고 있습니다</div>
              <p className="mt-0.5 text-ink-400">{josa(role.nonpartisan ? role.teammate : '동료', '는')} 매일 아침 먼저 움직입니다. {mine.length > 0 ? '아래 카드로 직접 지시할 수 있습니다.' : '여기서는 지켜보며 다른 무대에서 힘을 보태세요.'}</p>
              {teamToday.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-ink-300">
                  <li className="text-[12px] font-black text-lamp-dim">오늘 {josa(role.teammate, '가')} 한 일</li>
                  {teamToday.map((l, i) => <li key={i}>▸ {l.text}</li>)}
                </ul>
              )}
            </div>
          )}
          {!onTeam && <TalkList sc={sc} s={s} venue={venue} />}
          {!onTeam && venue === 'media' && (
            <div className="mt-2.5">
              <div className="mb-1.5 text-xs font-black tracking-widest text-lamp-dim">📰 이슈 보드</div>
              <IssueBoard sc={sc} s={s} />
              <div className="mb-1.5 mt-3 text-xs font-black tracking-widest text-lamp-dim">🎬 언론 행동</div>
            </div>
          )}
          {!onTeam && venue === 'backroom' && myOps.length > 0 && (
            <div className="mt-2.5 rounded-xl border border-dashed p-2.5 text-xs text-ink-300" style={{ borderColor: COVERT }}>
              <b style={{ color: COVERT }}>🕶 아직 드러나지 않은 일 {myOps.length}건</b> — 저녁마다, 그리고 회기가 끝난 뒤에도 발각될 수 있습니다.
            </div>
          )}
        </>
      )}
      <div className={`grid grid-cols-2 gap-2.5 ${media || role ? 'mt-2.5' : ''}`}>
        {mine.map((a) => {
          const ok = s.phase === 'strategy' && usable(a);
          const used = s.usedToday.includes(a.id);
          const lock = actionLock(s, a);
          const oop = !!a.outOfProcedure;
          const covert = !!a.covert;
          const accent = oop ? '#E0576B' : covert ? COVERT : color;
          return (
            <div
              key={a.id}
              className={`panel group flex flex-col overflow-hidden ${oop ? 'col-span-2' : ''} ${oop ? 'hazard' : ''} ${covert ? 'border-dashed' : ''}`}
              style={
                oop ? { borderColor: 'rgb(224 87 107 / 0.45)' }
                  : covert ? { borderColor: `color-mix(in srgb, ${COVERT} 60%, transparent)`, background: 'linear-gradient(180deg, #17141d, #0e0c12)' }
                  : undefined
              }
            >
              <button
                disabled={!ok}
                data-action={a.id}
                onClick={() => (a.target ? setPicking(a.id) : hasOptions(a) && !a.outOfProcedure && !a.covert ? setChoosing(a.id) : run(a))}
                className={`flex w-full flex-1 text-left transition enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed ${oop ? 'flex-row' : 'flex-col'}`}
              >
                <Art
                  id={`${sc.id}/action-${a.id}`}
                  tint={accent}
                  glyph={glyphOf(a)}
                  size="480×320"
                  className={`shrink-0 ${oop ? 'w-24 self-stretch' : 'aspect-[16/8] max-h-28 w-full'} ${ok ? '' : 'grayscale'}`}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-transparent to-transparent" />
                  <div className="absolute left-2 top-2 flex gap-1.5 rounded-full bg-black/70 px-2 py-1.5">
                    <CostTag sc={sc} s={s} apCost={a.apCost} cost={sc.clock && s.clock ? actionCost(sc, s, a) : undefined} color={accent} size={9} />
                    {a.tokenCost ? <span className="ml-0.5 text-[12px] font-black leading-none text-lamp">+🎙</span> : null}
                  </div>
                  {covert && (
                    <span className="absolute bottom-1.5 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[12px] font-black" style={{ color: COVERT }}>
                      🕶 비공개 · 발각 {Math.round(a.covert!.risk * 100)}%/일
                    </span>
                  )}
                  {used ? <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[12px] font-bold text-ink-300">오늘 사용</span>
                    : lock && <span className="absolute right-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[12px] font-bold text-ink-300" data-lock={lock.kind}>{lock.text}</span>}
                </Art>
                <span className={`block flex-1 p-2.5 ${ok ? '' : 'opacity-45'}`}>
                  <span className={`block text-sm font-black leading-tight ${oop ? 'text-bad' : 'text-paper'}`}>{a.label}</span>
                  <span className="mt-1 block text-xs leading-snug text-ink-300">{a.description}</span>
                  <EffectChips chips={actionChips(sc, a, s.playerSide, s)} className="mt-1.5" />
                  {ok && <TimeWarnings sc={sc} s={s} cost={sc.clock && s.clock ? actionCost(sc, s, a) : undefined} kind={a.kind} />}
                  {hasOptions(a) && ok && (
                    <span className="mt-1.5 inline-block text-[12px] font-bold" style={{ color: accent }}>
                      ▶ {a.recap ? '무엇을 올릴지 고르기' : '무슨 내용으로'} ({actionOptions(sc, s, a, s.playerSide).length})
                    </span>
                  )}
                  {a.target && ok && (
                    <span className="mt-1.5 inline-block text-[12px] font-bold" style={{ color: accent }}>
                      ▶ 대상 법안 고르기 ({targets(a).length})
                    </span>
                  )}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      <OptionPicker
        sc={sc}
        s={s}
        action={choosing ? sc.actions.find((a) => a.id === choosing) : undefined}
        color={color}
        onPick={say}
        onClose={() => setChoosing(null)}
      />
      <BillPicker
        sc={sc}
        s={s}
        action={picking ? sc.actions.find((a) => a.id === picking) : undefined}
        bills={picking ? targets(sc.actions.find((a) => a.id === picking)!) : []}
        color={color}
        onPick={(a, billId) => run(a, billId)}
        onClose={() => setPicking(null)}
      />
      <ConfirmModal
        open={!!confirm}
        danger
        title={confirm?.a.label.replace('⚠ ', '') ?? ''}
        body={
          confirm?.a.covert ? (
            <>
              기록에 남지 않는 <b style={{ color: COVERT }}>비공개 행동</b>입니다. 효과는 바로 나타나지만,
              저녁마다 <b className="text-bad">{Math.round(confirm.a.covert.risk * 100)}%</b> 확률로 발각되고 회기가 끝난 뒤에도 수사가 이어집니다.
              발각되면 스캔들 보도와 함께 정당성·중도 신뢰가 크게 깎이고, 특수 엔딩으로 이어집니다.
            </>
          ) : (
            <>이 행동은 <b className="text-bad">절차 밖의 선택</b>입니다. 되돌릴 수 없고 특수 엔딩으로 이어집니다. 정말 실행할까요?</>
          )
        }
        confirmLabel={confirm?.a.covert ? '은밀히 진행한다' : '실행한다'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) dispatch({ type: 'act', actionId: confirm.a.id, billId: confirm.billId });
          setConfirm(null);
          setPicking(null);
        }}
      />
    </>
  );
}

/**
 * 고를 거리 고르기 — 같은 카드라도 내용에 따라 반응이 다르다(같은 내용을 되풀이하면 시든다).
 * 「내 선택 알리기」 카드(recap)는 최근 내가 고른 것 + 의견을 보이고, 글마다 지금 여론의 반응을 미리 보인다.
 */
function OptionPicker({
  sc, s, action, color, onPick, onClose,
}: {
  sc: Scenario; s: GameState; action?: Action; color: string;
  onPick: (a: Action, option: string) => void; onClose: () => void;
}) {
  const side = s.playerSide;
  const opts = action ? actionOptions(sc, s, action, side) : [];
  const party = action ? actorParty(sc, side, action.roles, s) : side;
  const mood = moodLine(sc, s, side, party);
  const posts = !!action?.recap;
  return (
    <Modal open={!!action}>
      {action && (
        <div data-testid="option-picker">
          <p className="text-xs font-black tracking-[0.2em] text-lamp-dim">{posts ? '무엇을 올릴까' : '무슨 내용으로'}</p>
          <h2 className="mt-1 text-2xl font-black">{action.label}</h2>
          <p className="mt-1 text-sm text-ink-300">{action.description}</p>
          {!posts && <p className="mt-1 text-xs text-ink-400">같은 카드라도 내용에 따라 반응이 다릅니다. 같은 내용을 되풀이하면 반응이 시듭니다.</p>}
          {mood && <p className="mt-2 rounded-lg bg-lamp/10 px-3 py-2 text-xs font-bold text-lamp">🧭 {mood}</p>}
          <div className="mt-3 space-y-2">
            {opts.map((o) => {
              const used = actionOptionUses(s, action, o);
              const tone = toneChip(sc, s, side, o.tone ?? action.tone, party, o.recap);
              return (
                <button
                  key={o.id}
                  data-option={o.id}
                  onClick={() => onPick(action, o.id)}
                  className="flex min-h-12 w-full flex-col items-start gap-1 rounded-xl border border-white/15 bg-black/40 p-3 text-left transition hover:border-lamp/60"
                  style={used || posts ? undefined : { borderColor: `color-mix(in srgb, ${color} 35%, transparent)` }}
                >
                  <span className="text-sm font-black text-paper">
                    {o.recap && <span className="mr-1.5 rounded px-1 text-[12px]" style={{ background: color }}>내 선택</span>}
                    {o.label}
                  </span>
                  {(o.desc ?? o.description) && <span className="text-xs text-ink-300">{o.desc ?? o.description}</span>}
                  <EffectChips
                    chips={[
                      ...(tone ? [tone] : []),
                      ...effectChips([...action.effects, ...o.effects], side, side, sc),
                      ...(used ? [{ label: `같은 내용 ${used + 1}번째 — 반응 줄어듦`, good: false }] : []),
                    ]}
                  />
                </button>
              );
            })}
          </div>
          <button onClick={onClose} className="mt-3 min-h-11 w-full rounded-xl text-sm font-black text-ink-300 hover:text-paper">닫기</button>
        </div>
      )}
    </Modal>
  );
}

/** 대상 법안 고르기 — 화면 가운데 창으로 띄워 어떤 화면 크기에서도 바로 보이게 */
function BillPicker({
  sc, s, action, bills, color, onPick, onClose,
}: {
  sc: Scenario; s: GameState; action?: Action; bills: Scenario['bills']; color: string;
  onPick: (a: Action, billId: string) => void; onClose: () => void;
}) {
  const side = s.playerSide;
  return (
    <Modal open={!!action}>
      {action && (
        <>
          <p className="text-xs font-black tracking-[0.2em] text-lamp-dim">대상 법안 선택</p>
          <h2 className="mt-1 text-2xl font-black">{action.label}</h2>
          <p className="mt-1 text-sm text-ink-300">{action.description}</p>
          <EffectChips chips={actionChips(sc, action, side, s)} className="mt-2" size="md" />
          <div className="mt-4 space-y-2">
            {bills.length === 0 && <p className="rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-ink-400">지금 고를 수 있는 법안이 없습니다.</p>}
            {bills.map((b) => (
              <button
                key={b.id}
                data-pick-bill={b.id}
                onClick={() => onPick(action, b.id)}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:translate-x-1 hover:border-lamp/60 hover:bg-white/[0.07]"
              >
                <Art id={`bill-${b.category}`} tint={CATEGORY[b.category]?.tint ?? color} glyph={CATEGORY[b.category]?.glyph} size="256²" className="h-11 w-11 shrink-0 rounded-lg ring-1 ring-white/10" />
                <span className="min-w-0 flex-1">
                  <span className="block font-black text-paper">{b.title}</span>
                  <span className="block truncate text-xs text-ink-300">{b.summary}</span>
                  <span className="mt-0.5 block text-xs text-lamp-dim">
                    {'★'.repeat(b.weight[side])}<span className="opacity-30">{'★'.repeat(3 - b.weight[side])}</span>
                    {action.kind === 'amend' && b.amendment ? ` · 수정안: ${b.amendment.title}` : ''}
                    {stageLine(sc, s, s.bills[b.id]) ? ` · 🏛 ${stageLine(sc, s, s.bills[b.id])}` : ''}
                  </span>
                </span>
                <Stamp status={s.bills[b.id].status} struck={s.bills[b.id].struck} />
              </button>
            ))}
          </div>
          <Button variant="ghost" className="mt-5 w-full" onClick={onClose}>취소</Button>
        </>
      )}
    </Modal>
  );
}
