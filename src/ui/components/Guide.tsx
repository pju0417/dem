/**
 * 플레이 안내·피드백 UI — 목표(예상 엔딩), 효과 미리보기, 결과 카드, 보좌관 조언, 첫 플레이 안내.
 */
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState, type CSSProperties } from 'react';
import { previewEnding, type GameState, type Scenario } from '../../engine';
import { useGame, type Toast } from '../../store/gameStore';
import { Art } from '../art/Art';
import { advise, QUADRANT_LABEL, type Chip } from '../feedback';
import { Button, Modal, Panel, SIDE_LABEL, thresholds } from './common';

/** 효과 칩 — 초록은 나에게 좋은 변화, 빨강은 나쁜 변화 */
export function EffectChips({ chips, className = '', size = 'sm' }: { chips: Chip[]; className?: string; size?: 'sm' | 'md' }) {
  if (chips.length === 0) return null;
  return (
    <span className={`flex flex-wrap gap-1 ${className}`}>
      {chips.map((c, i) => (
        <span
          key={i}
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-bold leading-tight ${size === 'md' ? 'text-xs' : 'text-[10px]'} ${c.good ? 'border-good/30 bg-good/10 text-good' : 'border-bad/30 bg-bad/10 text-bad'}`}
        >
          {c.label}
          {c.delta !== undefined && <b className="tabular-nums">{c.delta > 0 ? `+${c.delta}` : c.delta}</b>}
        </span>
      ))}
    </span>
  );
}

function AxisBar({ label, value, hint, color }: { label: string; value: number; hint: string; color: string }) {
  const high = value >= 50;
  return (
    <div>
      <div className="flex items-baseline justify-between text-[11px]">
        <span className="font-black text-paper">{label}</span>
        <span className={`text-base font-black tabular-nums ${high ? 'text-good' : 'text-bad'}`}>{value}</span>
      </div>
      <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-white/5">
        <motion.div className="absolute inset-y-0 left-0 rounded-full" style={{ background: color }} animate={{ width: `${value}%` }} transition={{ type: 'spring', stiffness: 90, damping: 18 }} />
        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-lamp" title="50 — 이 선을 넘어야 '높음'" />
      </div>
      <div className="mt-0.5 text-[10px] leading-snug text-ink-400">{hint}</div>
    </div>
  );
}

/** 지금 회기가 끝난다면 — 엔딩을 가르는 두 축과 예상 엔딩 */
export function ObjectivePanel({ sc, s }: { sc: Scenario; s: GameState }) {
  const side = s.playerSide;
  const color = s.parties[side].color;
  const pv = previewEnding(sc, s);
  const left = sc.days - s.day + (s.phase === 'evening' ? 0 : 1);
  return (
    <Panel ornate className="p-3">
      <div className="flex items-center justify-between" data-testid="objective">
        <span className="text-[11px] font-black tracking-[0.18em] text-lamp-dim">🎯 목표 — 지금 회기가 끝난다면</span>
        <span className="text-[10px] text-ink-400">남은 날 {left}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <AxisBar
          label="성과"
          value={pv.performance}
          color={color}
          hint={side === 'ruling' ? '★법안을 통과시키면 오름 (수정안 통과는 60%)' : '여당 ★법안이 통과될 때마다 깎임 (수정안은 덜 깎임)'}
        />
        <AxisBar label="정당성" value={pv.legitimacy} color={color} hint="정당성 점수와 중도 신뢰의 평균. 무리수·스캔들에 깎임" />
      </div>
      <div className="mt-2.5 flex items-center gap-2 rounded-lg bg-black/30 px-2.5 py-2">
        <span className="rounded px-1.5 py-0.5 text-[10px] font-black text-ink-950" style={{ background: '#f2dfa7' }}>{QUADRANT_LABEL[pv.quadrant]}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-black text-paper" title={pv.ending.body}>예상 엔딩 「{pv.ending.title}」</span>
      </div>
      <p className="mt-1 text-[10px] text-ink-400">둘 다 50을 넘기는 것이 최선의 결말 · 헌재 판단·회기 후 수사는 아직 반영 전</p>
    </Panel>
  );
}

/** 보좌관 한마디 — 지금 할 만한 일 */
export function AdvisorBar({ sc, s }: { sc: Scenario; s: GameState }) {
  const list = advise(sc, s);
  if (list.length === 0) return null;
  const side = s.playerSide;
  const color = s.parties[side].color;
  return (
    <div className="flex gap-2.5 rounded-xl border border-lamp/25 bg-black/45 p-2.5" data-testid="advisor">
      <Art id={`aide-${side}`} tint={color} glyph="🕴" size="512²" className="h-10 w-10 shrink-0 rounded-full ring-2" style={{ '--tw-ring-color': color } as CSSProperties} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-[10px] font-black tracking-widest" style={{ color }}>보좌관</div>
        {list.map((a, i) => (
          <p key={i} className={`text-xs leading-snug ${a.tone === 'urgent' ? 'text-paper' : 'text-ink-300'}`}>
            {a.tone === 'urgent' ? '❗ ' : a.tone === 'done' ? '✅ ' : '💡 '}
            {a.text}
          </p>
        ))}
      </div>
    </div>
  );
}

function ToastCard({ t }: { t: Toast }) {
  const dismiss = useGame((x) => x.dismissToast);
  useEffect(() => {
    const id = setTimeout(() => dismiss(t.id), 6500);
    return () => clearTimeout(id);
  }, [t.id, dismiss]);
  const net = t.lines.some((l) => l.tone === 'bad') ? 'bad' : t.lines.some((l) => l.tone === 'good') ? 'good' : 'neutral';
  return (
    <motion.div
      layout
      initial={{ x: 60, opacity: 0, scale: 0.95 }}
      animate={{ x: 0, opacity: 1, scale: 1 }}
      exit={{ x: 60, opacity: 0 }}
      className="pointer-events-auto panel w-full overflow-hidden"
      style={{ background: 'linear-gradient(180deg, #1d222b, #12151b)', borderColor: net === 'bad' ? 'rgb(224 87 107 / 0.55)' : net === 'good' ? 'rgb(79 191 143 / 0.5)' : 'rgb(242 223 167 / 0.35)' }}
      data-testid="toast"
    >
      <button className="block w-full p-3 text-left" onClick={() => dismiss(t.id)} aria-label="결과 닫기">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-black tracking-widest text-lamp-dim">결과</span>
          <span className="min-w-0 flex-1 truncate text-sm font-black text-paper">{t.title}</span>
          <span className="text-ink-400">✕</span>
        </div>
        {t.lines.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-xs">
            {t.lines.slice(0, 3).map((l, i) => (
              <li key={i} className={l.tone === 'bad' ? 'text-bad' : l.tone === 'good' ? 'text-good' : 'text-ink-300'}>▸ {l.text}</li>
            ))}
          </ul>
        )}
        {t.chips.length > 0 ? <EffectChips chips={t.chips} className="mt-2" size="md" /> : <p className="mt-1.5 text-[11px] text-ink-400">수치 변화는 없음 — 효과는 저녁 본회의·뉴스에서 나타납니다.</p>}
      </button>
    </motion.div>
  );
}

/** 결과 카드 스택 — PC 오른쪽 위, 모바일은 위쪽 */
export function Toasts() {
  const toasts = useGame((x) => x.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-32 z-[45] flex flex-col items-end justify-end gap-2 sm:left-auto sm:right-4 sm:w-96 lg:bottom-12 lg:left-4 lg:right-auto" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => <ToastCard key={t.id} t={t} />)}
      </AnimatePresence>
    </div>
  );
}

/** 처음 하는 사람을 위한 4장짜리 안내. 헤더의 「?」로 다시 열 수 있다 */
export function HelpModal({ sc, s }: { sc: Scenario; s: GameState }) {
  const open = useGame((x) => x.tutorialOpen);
  const close = useGame((x) => x.closeTutorial);
  const [page, setPage] = useState(0);
  const side = s.playerSide;
  const me = s.parties[side];
  const color = me.color;
  const [majority, cloture] = thresholds(sc.totalSeats);

  const pages = [
    {
      glyph: '🎯',
      title: `당신은 ${me.name}의 원내 지도부`,
      body: (
        <>
          <p>{sc.days}일짜리 회기 동안 {SIDE_LABEL[side]}을 이끕니다. 회기가 끝나면 두 가지 점수로 엔딩이 갈립니다.</p>
          <ul className="mt-2 space-y-1.5">
            <li><b className="text-paper">성과</b> — {side === 'ruling' ? '★표시된 법안을 통과시킬수록 오릅니다. 처음엔 0에서 시작합니다.' : '지금은 높지만, 여당 ★법안이 통과될 때마다 깎입니다. 막거나 수정시켜 지키세요.'}</li>
            <li><b className="text-paper">정당성</b> — 국민이 보기에 정당했는가. 중도 신뢰와 정당성 점수의 평균입니다.</li>
          </ul>
          <p className="mt-2">화면 가운데 <b className="text-lamp">🎯 목표</b> 패널에 지금 기준 예상 엔딩이 늘 표시됩니다. 둘 다 50을 넘기면 최선입니다.</p>
        </>
      ),
    },
    {
      glyph: '🌅',
      title: '하루는 세 단계',
      body: (
        <ol className="space-y-2">
          <li><b className="text-paper">① 아침 브리핑</b> — 사건이 터집니다. 선택지마다 무엇이 오르고 내리는지 표시됩니다.</li>
          <li><b className="text-paper">② 전략 회의</b> — 행동력(AP, 하루 {sc.apPerDay}개)으로 행동 카드를 씁니다. 국회·언론·광장·회동 네 무대가 있습니다.</li>
          <li><b className="text-paper">③ 본회의·뉴스</b> — 「본회의 열기」를 누르면 상대가 움직이고, 상정된 법안이 표결되고, 하루 결산이 나옵니다.</li>
        </ol>
      ),
    },
    {
      glyph: '🗳',
      title: '숫자 두 개만 기억하세요',
      body: (
        <>
          <p><b className="text-paper">{majority.at}석(과반)</b> — 법안 통과선. 여당 단독으로는 모자라 <b className="text-paper">협력정당</b>의 표가 필요합니다.</p>
          <p className="mt-2"><b className="text-paper">{cloture.at}석(3/5)</b> — 야당의 필리버스터를 끝내는 종결선. 협력정당 관계가 50 아래로 떨어지면 이 선이 무너집니다.</p>
          <p className="mt-2">그래서 <b className="text-lamp">🤝 협력정당 관계</b>가 승부처입니다. 여당은 지키고, 야당은 흔드세요. 당내 결속이 60 아래면 여당에서 이탈표도 나옵니다.</p>
        </>
      ),
    },
    {
      glyph: '🃏',
      title: '선택의 결과를 읽는 법',
      body: (
        <>
          <p>모든 카드와 선택지에 <span className="rounded border border-good/30 bg-good/10 px-1 text-good">초록 칩</span>(나에게 이득)과 <span className="rounded border border-bad/30 bg-bad/10 px-1 text-bad">빨간 칩</span>(손해)이 붙어 있습니다.</p>
          <p className="mt-2">행동을 쓰면 오른쪽 위에 <b className="text-paper">결과 카드</b>가 뜨고, 저녁 뉴스에서 <b className="text-paper">오늘의 결산</b>을 보여 줍니다. 막히면 <b className="text-paper">보좌관</b>의 조언을 보세요.</p>
          <p className="mt-2 text-ink-400">⚠ 절차 밖 행동과 🕶 비공개 거래는 효과가 크지만, 들키거나 역풍을 맞으면 특수 엔딩으로 갑니다.</p>
        </>
      ),
    },
  ];
  const p = pages[page];
  const last = page === pages.length - 1;
  const finish = () => { setPage(0); close(); };

  return (
    <Modal open={open}>
      <div data-testid="tutorial">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black tracking-[0.2em] text-lamp-dim">처음 하는 분께 · {page + 1}/{pages.length}</span>
          <button className="min-h-11 px-2 text-xs text-ink-400 hover:text-paper" onClick={finish}>건너뛰기</button>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={page} initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -30, opacity: 0 }} transition={{ duration: 0.18 }}>
            <div className="mt-2 text-4xl">{p.glyph}</div>
            <h2 className="mt-1 text-2xl font-black">{p.title}</h2>
            <div className="mt-3 text-sm leading-relaxed text-ink-300">{p.body}</div>
          </motion.div>
        </AnimatePresence>
        <div className="mt-5 flex items-center gap-1.5">
          {pages.map((_, i) => <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= page ? color : 'rgb(255 255 255 / 0.08)' }} />)}
        </div>
        <div className="mt-4 flex gap-2">
          {page > 0 && <Button variant="ghost" className="flex-1" onClick={() => setPage(page - 1)}>◀ 이전</Button>}
          <Button className="flex-[2]" shine color={color} data-testid="tutorial-next" onClick={() => (last ? finish() : setPage(page + 1))}>
            {last ? '시작하기 ▶' : '다음 ▶'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
