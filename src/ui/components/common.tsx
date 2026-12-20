import { AnimatePresence, motion } from 'framer-motion';
import type { CSSProperties, ReactNode } from 'react';
import type { BillStatus, GameState, Scenario, Side } from '../../engine';
import type { SeatGroup } from './Hemicycle';

export const SIDE_LABEL: Record<Side, string> = { ruling: '여당', opposition: '야당' };

/** 법안 상태 — 도장(stamp) 색 */
export const STATUS_LABEL: Record<BillStatus, { text: string; color: string }> = {
  pending: { text: '대기', color: '#a3aab7' },
  scheduled: { text: '오늘 상정', color: '#f2dfa7' },
  filibuster: { text: '무제한 토론', color: '#f0a35e' },
  passed: { text: '가결', color: '#4fbf8f' },
  withheld: { text: '보류', color: '#7c8494' },
};

export function seatGroups(sc: Scenario, s?: GameState): SeatGroup[] {
  const order = ['ruling', 'ally', 'independent', 'opposition'] as const;
  return order.map((role) => {
    const p = s ? s.parties[role] : sc.parties.find((x) => x.role === role)!;
    return { key: role, color: p.color, seats: p.seats, label: p.name };
  });
}

export function thresholds(total: number) {
  return [
    { at: Math.floor(total / 2) + 1, label: '과반' },
    { at: Math.ceil((total * 3) / 5), label: '3/5' },
    { at: Math.ceil((total * 2) / 3), label: '2/3' },
  ];
}

export function Button({
  children, onClick, disabled, variant = 'primary', className = '', color, shine, ...rest
}: {
  children: ReactNode; onClick?: () => void; disabled?: boolean;
  variant?: 'primary' | 'ghost' | 'danger'; className?: string; color?: string; shine?: boolean;
  'data-testid'?: string;
}) {
  const cls =
    variant === 'ghost'
      ? 'btn-ghost'
      : `btn-game ${shine ? 'btn-shine' : ''}`;
  const party = variant === 'danger' ? '#B83A4E' : color ?? '#4a5262';
  return (
    <button
      className={`${cls} text-sm ${className}`}
      style={variant !== 'ghost' ? ({ '--party': party } as CSSProperties) : undefined}
      onClick={onClick}
      disabled={disabled}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Panel({ children, className = '', ornate, style }: { children: ReactNode; className?: string; ornate?: boolean; style?: CSSProperties }) {
  return <div className={`panel ${ornate ? 'panel-ornate' : ''} ${className}`} style={style}>{children}</div>;
}

export function SectionTitle({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <h2 className={`section-title ${className}`}>{children}</h2>;
}

export function Modal({ open, children, wide, flush }: { open: boolean; children: ReactNode; wide?: boolean; flush?: boolean }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {/* 카드 뒤집기 연출 */}
          <motion.div
            role="dialog"
            aria-modal="true"
            className={`panel panel-ornate max-h-[92vh] w-full overflow-y-auto ${flush ? '' : 'p-5 sm:p-7'} ${wide ? 'max-w-2xl' : 'max-w-lg'}`}
            style={{ background: 'linear-gradient(180deg, #1d222b, #12151b)', transformPerspective: 1000 }}
            initial={{ rotateY: -80, scale: 0.9, opacity: 0 }}
            animate={{ rotateY: 0, scale: 1, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 150, damping: 18 }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** 게임 내 확인창 (window.confirm 대체) */
export function ConfirmModal({
  open, title, body, confirmLabel, danger, onConfirm, onCancel,
}: {
  open: boolean; title: string; body: ReactNode; confirmLabel: string; danger?: boolean;
  onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Modal open={open}>
      <p className={`text-xs font-black tracking-[0.2em] ${danger ? 'text-bad' : 'text-lamp-dim'}`}>{danger ? '⚠ 경고' : '확인'}</p>
      <h2 className="mt-1 text-2xl font-black">{title}</h2>
      <div className="mt-3 leading-relaxed text-ink-300">{body}</div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button variant="ghost" onClick={onCancel}>취소</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export function PartyChip({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-black" style={{ color }}>
      <span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[2px]" style={{ backgroundColor: color, boxShadow: `0 0 8px ${color}` }} />
      {name}
    </span>
  );
}

/** 행동력(AP) 보석 */
export function ApGem({ filled, color, size = 14, danger }: { filled: boolean; color: string; size?: number; danger?: boolean }) {
  const c = danger ? '#E0576B' : color;
  return (
    <span
      className="inline-block rotate-45 rounded-[3px] transition-all duration-300"
      style={{
        width: size,
        height: size,
        background: filled ? `linear-gradient(135deg, color-mix(in srgb, ${c} 50%, white), ${c} 60%)` : 'transparent',
        border: `2px solid ${filled ? c : 'rgb(255 255 255 / 0.22)'}`,
        boxShadow: filled ? `0 0 10px ${c}` : 'none',
      }}
    />
  );
}

/** 법안 도장. struck: 헌재에서 무효가 된 가결. against: 이 가결이 보는 사람에게 불리(야당이 막지 못한 법안) */
export function Stamp({ status, struck, against }: { status: BillStatus; struck?: boolean; against?: boolean }) {
  if (status === 'passed' && struck) return <span className="stamp shrink-0" style={{ color: '#f0a35e' }}>헌재 무효</span>;
  const s = STATUS_LABEL[status];
  return <span className="stamp shrink-0" style={{ color: status === 'passed' && against ? '#e0576b' : s.color }}>{s.text}</span>;
}

/** ⓘ — 누르면 설명을 펼치고 접는다 (터치 영역 44px) */
export function InfoButton({ open, onClick, label = '설명' }: { open: boolean; onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-label={`${label} ${open ? '접기' : '보기'}`}
      className="-my-3 -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base text-ink-400 transition hover:text-lamp"
    >
      <span className={`flex h-6 w-6 items-center justify-center rounded-full border text-[13px] font-black ${open ? 'border-lamp/60 text-lamp' : 'border-white/15'}`}>i</span>
    </button>
  );
}

/** 펼친 설명 — ⓘ와 짝 */
export function InfoText({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
          <div className="mt-2 space-y-1 rounded-lg bg-black/30 p-2.5 text-xs leading-relaxed text-ink-300">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
