import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { scenarios } from '../src/data/scenarios';

describe('배경음악 슬롯', () => {
  it('src/assets/bgm의 음악 파일 이름은 시나리오 id다', () => {
    const ids = new Set(scenarios.map((s) => s.id));
    const tracks = readdirSync('src/assets/bgm').filter((f) => /\.(mp3|m4a|ogg)$/.test(f));
    for (const f of tracks) expect(ids.has(f.replace(/\.[^.]+$/, '')), f).toBe(true);
  });
});
