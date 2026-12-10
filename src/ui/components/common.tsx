import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import type { BillStatus, GameState, Scenario, Side } from '../../engine';
import type { SeatGroup } from './Hemicycle';

export const SIDE_LABEL: Record<Side, string> = { ruling: '여당', opposition: '야당' };

export const STATUS_LABEL: Record<BillStatus, { text: string; cls: string }> = {
  pending: { text: '대기', cls: 'bg-stone-200 text-stone-700' },
  scheduled: { text: '오늘 상정', cls: 'bg-sky-100 text-sky-800' },
  filibuster: { text: '무제한 토론 중', cls: 'bg-amber-100 text-amber-900' },
  passed: { text: '가결', cls: 'bg-emerald-100 text-emerald-800' },
  withheld: { text: '보류', cls: 'bg-stone-200 text-stone-500' },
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
  children, onClick, disabled, variant = 'primary', className = '', color,
}: {
  children: ReactNode; onClick?: () => void; disabled?: boolean;
  variant?: 'primary' | 'ghost' | 'danger'; className?: string; color?: string;
}) {
  const base = 'min-h-11 rounded-lg px-4 py-2 text-sm font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40';
  const styles = {
    primary: 'text-white shadow-sm hover:brightness-110',
    ghost: 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-50',
    danger: 'border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100',
  }[variant];
  return (
    <button
      className={`${base} ${styles} ${className}`}
      style={variant === 'primary' ? { backgroundColor: color ?? '#1c1917' } : undefined}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function Modal({ open, children, wide }: { open: boolean; children: ReactNode; wide?: boolean }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-3 sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-[#FBFAF7] p-5 shadow-2xl sm:p-7 ${wide ? 'max-w-2xl' : 'max-w-lg'}`}
            initial={{ rotateX: -70, y: 40, opacity: 0 }}
            animate={{ rotateX: 0, y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 160, damping: 20 }}
            style={{ transformPerspective: 900 }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function PartyChip({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-bold" style={{ color }}>
      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
      {name}
    </span>
  );
}
