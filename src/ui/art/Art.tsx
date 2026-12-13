import type { CSSProperties, ReactNode } from 'react';

/**
 * 이미지 슬롯. `src/assets/art/<id>.<ext>` 가 있으면 그 그림을, 없으면 플레이스홀더를 그린다.
 * 슬롯 목록·권장 크기는 docs/ART_SLOTS.md (`npm run art:slots`).
 */
const files = import.meta.glob('../../assets/art/**/*.{webp,png,jpg,jpeg,avif,svg}', {
  eager: true, query: '?url', import: 'default',
}) as Record<string, string>;

const urls = new Map<string, string>();
for (const [path, url] of Object.entries(files)) {
  urls.set(path.replace('../../assets/art/', '').replace(/\.[^.]+$/, ''), url);
}

export const artUrl = (id: string) => urls.get(id);
const SHOW_SLOT_LABEL = import.meta.env.DEV;

interface Props {
  /** 슬롯 id. 배열이면 앞에서부터 있는 그림을 쓴다(폴백 체인). */
  id: string | string[];
  /** 플레이스홀더 색조 */
  tint?: string;
  /** 플레이스홀더 가운데 표시할 글리프(이모지·한 글자) */
  glyph?: ReactNode;
  /** 권장 크기 — 개발 모드 라벨에만 표시 */
  size?: string;
  className?: string;
  style?: CSSProperties;
  /** 그림 위에 얹을 내용 */
  children?: ReactNode;
  alt?: string;
  position?: string;
}

export function Art({ id, tint = '#3A3F4B', glyph, size, className = '', style, children, alt = '', position = 'center' }: Props) {
  const ids = Array.isArray(id) ? id : [id];
  const url = ids.map(artUrl).find(Boolean);
  return (
    <div className={`relative overflow-hidden ${className}`} style={style} data-art-slot={ids[0]}>
      {url ? (
        <img src={url} alt={alt} draggable={false} decoding="async" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: position }} />
      ) : (
        <div
          className="art-placeholder absolute inset-0"
          style={{ '--tint': tint } as CSSProperties}
          aria-hidden
        >
          {glyph && <div className="absolute inset-0 flex items-center justify-center text-[clamp(1.25rem,30%,4rem)] opacity-40">{glyph}</div>}
          {SHOW_SLOT_LABEL && (
            <div className="absolute right-1 top-1 max-w-[calc(100%-0.5rem)] truncate rounded bg-black/55 px-1.5 py-0.5 font-mono text-[12px] leading-tight text-white/70">
              🖼 {ids[0]}{size ? ` · ${size}` : ''}
            </div>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
