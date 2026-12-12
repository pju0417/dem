import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

interface Props {
  label: string;
  value: number;
  color: string;
  hint?: string;
  icon?: string;
  dim?: boolean;
  /** 오늘 아침 값 — 주면 오늘 변화(▲▼)와 아침 위치 눈금을 계속 표시 */
  base?: number;
  /** 지지율처럼 '오늘 밤 예상치'임을 알리는 작은 꼬리표 */
  tag?: string;
}

const SEGMENTS = 20;

/** 분절형 게이지 — 값이 바뀌면 +n / −n 이 떠올랐다 사라진다 */
export function GaugeBar({ label, value, color, hint, icon, dim, base, tag }: Props) {
  const danger = value < 30;
  const prev = useRef(value);
  const [delta, setDelta] = useState<{ n: number; key: number } | null>(null);

  useEffect(() => {
    const d = value - prev.current;
    prev.current = value;
    if (d !== 0) {
      setDelta({ n: d, key: Date.now() });
      const t = setTimeout(() => setDelta(null), 2200);
      return () => clearTimeout(t);
    }
  }, [value]);

  const fill = danger ? '#E0576B' : color;
  // 상대 게이지(dim)는 오르면 나에게 손해 — 색을 뒤집는다
  const good = (d: number) => (dim ? d < 0 : d > 0);
  const lit = Math.round((value / 100) * SEGMENTS);

  return (
    <div className="relative" title={hint}>
      <div className={dim ? 'opacity-60' : ''}>
      <div className="flex items-baseline justify-between gap-1 whitespace-nowrap text-xs">
        <span className="flex items-center gap-1 font-bold text-ink-300">
          {icon && <span aria-hidden className="text-[13px]">{icon}</span>}
          {label}
          {tag && <span className="hidden rounded bg-white/5 px-1 text-[12px] font-bold text-ink-400 sm:inline">{tag}</span>}
        </span>
        <span className="flex items-baseline gap-1.5">
        {base !== undefined && value !== base && (
          <span className={`rounded px-1 text-[12px] font-black tabular-nums ${good(value - base) ? 'bg-good/15 text-good' : 'bg-bad/15 text-bad'}`} title="오늘 아침 대비">
            <span className="hidden sm:inline">오늘 </span>{value > base ? '▲' : '▼'}{Math.abs(value - base)}
          </span>
        )}
        <motion.span
          key={value}
          initial={{ scale: 1.5, color: '#f2dfa7' }}
          animate={{ scale: 1, color: danger ? '#E0576B' : '#ece6d8' }}
          className="text-sm font-black tabular-nums"
        >
          {value}
        </motion.span>
        </span>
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
      {/* 오늘 아침 위치 */}
      {base !== undefined && base !== value && (
        <span className="pointer-events-none absolute bottom-[-2px] h-[14px] w-[3px] -translate-x-1/2 rounded bg-lamp shadow-[0_0_6px_#f2dfa7]" style={{ left: `${base}%` }} title={`아침 ${base}`} />
      )}
      {/* 30 경계선 */}
      <span className="pointer-events-none absolute bottom-0 h-3.5 w-px bg-bad/60" style={{ left: '30%' }} />
      </div>
      <AnimatePresence>
        {delta && (
          <motion.span
            key={delta.key}
            className={`pointer-events-none absolute -top-5 right-0 rounded-md px-1.5 text-lg font-black shadow-lg ${good(delta.n) ? 'bg-good text-ink-950' : 'bg-bad text-white'}`}
            initial={{ y: 10, opacity: 0, scale: 0.6 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -14, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 15 }}
          >
            {delta.n > 0 ? `+${delta.n}` : `−${-delta.n}`}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
