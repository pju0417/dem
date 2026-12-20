import { motion } from 'framer-motion';
import { useState, type CSSProperties } from 'react';
import { getScenario } from '../../data/scenarios';
import type { Role } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { roleColor } from '../identity';
import { venueInfo } from '../components/ActionPanel';
import { ApGem, Button, Panel, SIDE_LABEL } from '../components/common';
import { josa } from '../../engine/josa';

/** 인물 선택 — 같은 진영 안에서 누구의 자리에 앉을지 */
export function RoleSelect() {
  const { scenarioId, mode, pendingSide, pendingRole, start, goTitle, pickScenario } = useGame();
  const sc = getScenario(scenarioId, mode);
  const side = pendingSide ?? 'ruling';
  const party = sc.parties.find((p) => p.role === side)!;
  const roles = (sc.roles ?? []).filter((r) => (sc.night && pendingRole ? r.id === pendingRole : r.side === side));
  const [picked, setPicked] = useState<string>(roles[0]?.id ?? '');
  const [name, setName] = useState('');
  const role = roles.find((r) => r.id === picked);
  const night = !!sc.night;
  const solo = night && role?.nonpartisan;
  const color = roleColor(sc, role, side);

  return (
    <div className="relative min-h-screen pb-28">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-80">
        <Art id={solo ? [`${sc.id}/side-${role!.id}`] : `${sc.id}/side-${side}`} tint={color} size="1200×675" className="h-full w-full">
          <div className="absolute inset-0 bg-gradient-to-b from-ink-950/50 via-ink-950/80 to-ink-950" />
        </Art>
      </div>
      <div className="relative mx-auto max-w-5xl px-5 py-6">
        <div className="flex gap-2">
          <button className="btn-ghost min-h-11 px-3 text-sm" onClick={() => pickScenario(sc.id)}>{night ? '← 역할 선택' : '← 진영 선택'}</button>
          <button className="btn-ghost min-h-11 px-3 text-sm" onClick={goTitle}>연대기</button>
        </div>
        <motion.div initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
          <p className="mt-6 text-xs font-black tracking-[0.3em]" style={{ color }}>{solo ? '당적 없음' : `${party.name} · ${SIDE_LABEL[side]}`}</p>
          <h1 className="mt-1 text-3xl font-black text-paper sm:text-4xl">{night ? '오늘 밤, 당신은' : '누구의 자리에 앉겠습니까?'}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-300">
            {night
              ? `${sc.night!.start}, 집에서 텔레비전을 보던 ${solo ? '시민' : '국회의원'} 한 사람. 시계는 멈추지 않습니다 — 행동마다 몇 분이 흐르고, 그 사이 국회 앞 상황도 바뀝니다.`
              : '맡은 인물이 직접 움직일 수 있는 무대와 카드가 다릅니다. 나머지 무대는 같은 당 동료가 매일 아침 알아서 움직이고, 당신은 그 결과를 보며 판단합니다.'}
          </p>
        </motion.div>

        <div className="mt-6 grid gap-4 md:grid-cols-3" role="radiogroup" aria-label="인물">
          {roles.map((r, i) => (
            <RoleCard key={r.id} sc={sc} r={r} i={i} color={roleColor(sc, r, side)} active={r.id === picked} onPick={() => setPicked(r.id)} />
          ))}
        </div>

        {role && (
          <Panel ornate className="mt-6 p-5">
            <label className="block text-xs font-black tracking-[0.2em] text-lamp-dim" htmlFor="player-name">이름 (선택)</label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
              <input
                id="player-name"
                data-testid="player-name"
                value={name}
                maxLength={8}
                onChange={(e) => setName(e.target.value)}
                placeholder="비워 두면 직함으로만 불립니다"
                className="min-h-12 flex-1 rounded-xl border border-white/15 bg-black/40 px-4 text-lg font-bold text-paper outline-none placeholder:text-sm placeholder:font-normal placeholder:text-ink-400 focus:border-lamp/60"
              />
              <span className="text-sm text-ink-300">
                → <b className="text-paper">{role.nonpartisan ? '' : `${party.name} `}{role.title}{name.trim() ? ` ${name.trim()}` : ''}</b>
              </span>
            </div>
          </Panel>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-ink-950/95 p-3">
        <div className="mx-auto max-w-5xl">
          <Button className="w-full text-base" shine color={color} disabled={!role} data-testid="start-role" onClick={() => role && start(side, role.id, name)}>
            {role ? (night ? `${role.title}${name.trim() ? ` ${name.trim()}` : ''}의 밤 시작 ▶` : `${josa(`${role.title}${name.trim() ? ` ${name.trim()}` : ''}`, '로')} 회기 시작 ▶`) : '인물을 고르세요'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function RoleCard({ sc, r, i, color, active, onPick }: {
  sc: ReturnType<typeof getScenario>; r: Role; i: number; color: string; active: boolean; onPick: () => void;
}) {
  const own = sc.actions.filter((a) => a.roles?.includes(r.id));
  return (
    <motion.button
      role="radio"
      aria-checked={active}
      data-role={r.id}
      onClick={onPick}
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: 0.1 + i * 0.08 }}
      className={`panel flex flex-col overflow-hidden text-left transition ${active ? '-translate-y-1' : 'opacity-80 hover:opacity-100'}`}
      style={active ? { borderColor: color, boxShadow: `0 0 0 2px ${color}, 0 20px 40px -20px ${color}` } as CSSProperties : undefined}
    >
      <Art id={`${sc.id}/role-${r.id}`} tint={color} glyph={r.home?.glyph ?? '🕴'} size="768²" position="center 12%" className="aspect-[4/3] w-full">
        <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-transparent to-transparent" />
        <h2 className="absolute bottom-2 left-4 text-2xl font-black text-white drop-shadow-[0_2px_6px_rgb(0_0_0/0.8)]">{r.title}</h2>
        {active && <span className="absolute right-3 top-3 rounded-full bg-lamp px-2 py-0.5 text-xs font-black text-ink-950">선택</span>}
      </Art>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="text-sm font-bold leading-snug text-paper">{r.summary}</p>
        <p className="text-xs leading-relaxed text-ink-300">{r.playstyle}</p>
        {!sc.night && <div className="mt-1 flex flex-wrap items-center gap-1">
          <span className="text-[12px] font-black text-ink-400">직접 맡는 무대</span>
          {r.controls.map((v) => {
            const info = venueInfo(v, r);
            return <span key={v} className="rounded-md bg-white/5 px-1.5 py-0.5 text-xs font-bold text-paper">{info.glyph} {info.label}</span>;
          })}
        </div>}
        {!sc.night && <div className="text-xs text-ink-400">나머지 무대: <b className="text-ink-300">{r.teammate}</b>{r.nonpartisan ? '가' : '(동료)가'} 움직임{r.nonpartisan && <> · 당적 없음</>}</div>}
        {own.length > 0 && (
          <div className="flex flex-wrap gap-1">
            <span className="text-[12px] font-black text-lamp-dim">전용 카드</span>
            {own.map((a) => <span key={a.id} className="rounded-md border border-lamp/30 px-1.5 py-0.5 text-xs text-lamp">{a.label}</span>)}
          </div>
        )}
        {sc.night ? (
          <div className="mt-auto pt-2 text-[12px] font-black text-ink-400">🕰 {sc.night.start} → {sc.night.end} · 행동마다 시간이 든다</div>
        ) : (
          <div className="mt-auto flex items-center gap-1.5 pt-2 text-[12px] font-black text-ink-400">
            하루 행동력 {Array.from({ length: r.ap ?? sc.apPerDay }).map((_, k) => <ApGem key={k} filled color={color} size={10} />)}
          </div>
        )}
      </div>
    </motion.button>
  );
}
