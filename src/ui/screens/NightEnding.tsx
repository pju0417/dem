import { motion } from 'framer-motion';
import { getScenario } from '../../data/scenarios';
import { clockLabel, playerRole } from '../../engine';
import { useGame } from '../../store/gameStore';
import { Art } from '../art/Art';
import { identity, roleCardName, roleColor } from '../identity';
import { Button, Panel, SectionTitle } from '../components/common';
import { Questions } from '../components/Modes';

const RESULT: Record<string, { label: string; color: string }> = {
  passed: { label: '해제 요구 가결', color: '#4fbf8f' },
  sealed: { label: '본회의장 봉쇄', color: '#E0576B' },
  timeout: { label: '날이 밝았다', color: '#f0a35e' },
  lifted: { label: '계엄 해제', color: '#4fbf8f' },
};

function conductWord(v: number) {
  if (v >= 75) return '끝까지 자리를 지켰다';
  if (v >= 55) return '해야 할 일을 했다';
  if (v >= 40) return '망설임이 길었다';
  return '선을 넘었거나, 자리를 비웠다';
}

/** 시계 모드 엔딩 — 결과 × 나의 밤 */
export function NightEnding() {
  const { game: s, scenarioId, mode, pickRole, goTitle } = useGame();
  const sc = getScenario(scenarioId, mode);
  const cfg = sc.night!;
  if (!s?.ending || !s.night) return null;
  const n = s.night;
  const e = s.ending;
  const ending = sc.endings.find((x) => x.id === e.endingId)!;
  const color = roleColor(sc, playerRole(sc, s), s.playerSide);
  const who = identity(sc, s);
  const res = RESULT[n.result ?? 'timeout'];
  const special = !!ending.when;
  const good = n.result !== 'sealed' && n.result !== 'timeout';
  const timeline = s.log.filter((l) => l.at !== undefined && (l.side === s.playerSide || l.tone !== 'neutral'));

  return (
    <div className="relative min-h-screen">
      <Art id={`${sc.id}/ending-${ending.id}`} tint={good ? color : '#8a2f3d'} size="1600×900" className="h-[62vh] min-h-96 w-full">
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/20 via-ink-950/50 to-ink-950" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-4xl px-5 pb-6">
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs font-black tracking-[0.25em] text-lamp">
            {sc.title} · {who.title}{who.name ? ` ${who.name}` : ''}의 밤
          </motion.p>
          <motion.span
            className="stamp mt-3 text-sm"
            style={{ color: res.color }}
            initial={{ scale: 2.4, opacity: 0, rotate: -18 }}
            animate={{ scale: 1, opacity: 1, rotate: -4 }}
            transition={{ delay: 0.9, type: 'spring', stiffness: 260, damping: 14 }}
          >
            {res.label}
          </motion.span>
          <motion.h1
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.6 }}
            className="mt-2 text-4xl font-black sm:text-6xl"
            style={{ color: special && !good ? '#F08090' : '#ece6d8', textShadow: '0 4px 20px rgb(0 0 0 / 0.8)' }}
            data-testid="ending-title"
          >
            {ending.title}
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-3 max-w-2xl text-lg leading-relaxed text-ink-300">
            {ending.body}
          </motion.p>
        </div>
      </Art>

      <div className="mx-auto max-w-4xl px-5 pb-12">
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Panel ornate className="p-4 text-center">
            <div className="text-xs font-bold tracking-widest text-ink-400">{n.result === 'lifted' ? '해제 시각' : n.result === 'passed' ? '표결 시각' : '끝난 시각'}</div>
            <div className="mt-1 font-mono text-3xl font-black tabular-nums text-lamp">{clockLabel(cfg, n.result === 'lifted' ? n.clock : n.votedAt ?? n.clock)}</div>
            {n.result === 'lifted' && n.votedAt !== undefined && <div className="text-xs text-ink-400">국회 가결 {clockLabel(cfg, n.votedAt)}</div>}
          </Panel>
          <Panel ornate className="p-4 text-center">
            <div className="text-xs font-bold tracking-widest text-ink-400">재석 · 찬성</div>
            <div className="mt-1 text-3xl font-black tabular-nums text-paper">
              {n.vote ? `${n.vote.yes} · ${n.vote.yes}` : '—'}
            </div>
            <div className="text-xs text-ink-400">기준 {cfg.vote.needed}{s.flags.inVote ? ' · 당신도 찬성' : ''}</div>
          </Panel>
          <Panel ornate className="p-4 text-center">
            <div className="text-xs font-bold tracking-widest text-ink-400">나의 밤</div>
            <div className="mt-1 text-3xl font-black tabular-nums text-paper">{e.legitimacy}</div>
            <div className="text-xs text-ink-300">{conductWord(e.legitimacy)}</div>
          </Panel>
        </div>

        <section className="mt-10">
          <SectionTitle>그날 밤, 당신의 시간</SectionTitle>
          <ol className="mt-3 space-y-1.5 border-l-2 border-lamp/30 pl-4 text-sm">
            {timeline.map((l, i) => (
              <li key={i} className={`relative ${l.tone === 'bad' ? 'text-bad' : l.tone === 'good' ? 'text-good' : 'text-ink-300'}`}>
                <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-lamp/70" />
                <span className="mr-2 font-mono text-xs font-black text-lamp-dim">{clockLabel(cfg, l.at!)}</span>{l.text}
              </li>
            ))}
          </ol>
        </section>

        <Questions sc={sc} />

        <section className="mt-10">
          <SectionTitle>실제 역사에서는…</SectionTitle>
          <p className="mt-2 text-sm text-ink-400">게임 속 정당·인물은 가상입니다. 아래는 이 시나리오의 바탕이 된 실제 기록입니다.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {sc.realityCards.map((r) => (
              <Panel key={r.title} className="p-4">
                <div className="text-[12px] font-black tracking-[0.25em] text-lamp-dim">📁 실제 기록</div>
                <h3 className="mt-1 font-black text-paper">{r.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-300">{r.body}</p>
                <p className="mt-3 text-xs text-ink-400">출처: {r.source} · {r.date}{r.asOf ? ` · ${r.asOf}` : ''}</p>
              </Panel>
            ))}
          </div>
        </section>

        <div className="mt-10 grid gap-3 sm:grid-cols-2">
          {(sc.roles ?? []).filter((r) => r.id !== s.playerRole).map((r) => (
            <Button key={r.id} shine color={roleColor(sc, r, r.side)} className="text-base" onClick={() => pickRole(r.id)}>
              {roleCardName(sc, r)}의 밤으로 다시 하기
            </Button>
          ))}
          {s.playerRole && <Button color={color} onClick={() => pickRole(s.playerRole!)}>같은 자리에서 다시 하기</Button>}
          <Button variant="ghost" onClick={goTitle}>연대기로 돌아가기</Button>
        </div>
      </div>
    </div>
  );
}
