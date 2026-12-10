import { motion } from 'framer-motion';

interface Props {
  label: string;
  value: number;
  color: string;
  hint?: string;
  dim?: boolean;
}

export function GaugeBar({ label, value, color, hint, dim }: Props) {
  const danger = value < 30;
  return (
    <div className={dim ? 'opacity-60' : ''} title={hint}>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold text-stone-700">{label}</span>
        <span className={`tabular-nums font-bold ${danger ? 'text-rose-700' : 'text-stone-800'}`}>{value}</span>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-stone-200">
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: danger ? '#BE123C' : color }}
          initial={false}
          animate={{ width: `${value}%` }}
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
        />
      </div>
    </div>
  );
}
