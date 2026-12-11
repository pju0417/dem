import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

interface Props {
  label: string;
  value: number;
  color: string;
  hint?: string;
  icon?: string;
  dim?: boolean;
}

const SEGMENTS = 20;

/** 분절형 게이지 — 값이 바뀌면 +n / −n 이 떠올랐다 사라진다 */
export function GaugeBar({ label, value, color, hint, icon, dim }: Props) {
  const danger = value < 30;
  const prev = useRef(value);
  const [delta, setDelta] = useState<{ n: number; key: number } | null>(null);

  useEffect(() => {
    const d = value - prev.current;
    prev.current = value;
    if (d !== 0) {
      setDelta({ n: d, key: Date.now() });
      const t = setTimeout(() => setDelta(null), 1600);
      return () => clearTimeout(t);
    }
  }, [value]);

  const fill = danger ? '#E0576B' : color;
  const lit = Math.round((value / 100) * SEGMENTS);

  return (
    <div className={`relative ${dim ? 'opacity-55' : ''}`} title={hint}>
      <div className="flex items-baseline justify-between text-xs">
        <span className="flex items-center gap-1 font-bold text-ink-300">
          {icon && <span aria-hidden className="text-[13px]">{icon}</span>}
          {label}
        </span>
        <motion.span
          key={value}
          initial={{ scale: 1.5, color: '#f2dfa7' }}
          animate={{ scale: 1, color: danger ? '#E0576B' : '#ece6d8' }}
          className="text-sm font-black tabular-nums"
        >
          {value}
        </motion.span>
      </div>
      <div className="mt-1 flex h-2.5 gap-[2px]" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        {Array.from({ length: SEGMENTS }).map((_, i) => (
          <span
            key={i}
            className="flex-1 rounded-[2px] transition-all duration-500"
            style={{
              transitionDelay: `${i * 15}ms`,
              background: i < lit ? `linear-gradient(180deg, color-mix(in srgb, ${fill} 60%, white), ${fill})` : 'rgb(255 255 255 / 0.07)',
              boxShadow: i < lit && i === lit - 1 ? `0 0 8px ${fill}` : 'none',
            }}
          />
        ))}
      </div>
      {/* 30 경계선 */}
      <span className="pointer-events-none absolute bottom-0 h-3.5 w-px bg-bad/60" style={{ left: '30%' }} />
      <AnimatePresence>
        {delta && !dim && (
          <motion.span
            key={delta.key}
            className={`pointer-events-none absolute right-8 top-0 text-sm font-black ${delta.n > 0 ? 'text-good' : 'text-bad'}`}
            initial={{ y: 6, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -8, opacity: 0 }}
            transition={{ duration: 0.6 }}
          >
            {delta.n > 0 ? `+${delta.n}` : `−${-delta.n}`}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
