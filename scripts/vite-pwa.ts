/**
 * 설치형 웹앱(PWA) — 빌드할 때 서비스 워커(sw.js)를 만들고, index.html에 매니페스트·아이콘 태그를 넣는다.
 * - 빌드 결과물 전부와 public 파일을 미리 저장(precache) → 한 번 열면 오프라인에서도 플레이(배경음악은 빼고).
 * - 페이지(index.html)는 네트워크 먼저, 안 되면 저장본 → 배포하면 다음 열 때 새 버전.
 * - 글꼴(CDN)은 저장본을 먼저 쓰고 뒤에서 새로 받아 둔다.
 * 단일 HTML 빌드(build:single)에는 넣지 않는다.
 */
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';

function walk(dir: string): string[] {
  try {
    return readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  } catch {
    return [];
  }
}

export function swSource(version: string, assets: string[]): string {
  return `/* 정족수 서비스 워커 — 빌드가 만든 파일, 직접 고치지 말 것 */
const VERSION = ${JSON.stringify(version)};
const CACHE = 'jeongjoksu-' + VERSION;
const RUNTIME = 'jeongjoksu-runtime';
const ASSETS = ${JSON.stringify(assets)};
const scoped = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map(scoped))));
});

// 새 버전은 화면에서 「새로고침」을 누를 때 바로 넘어간다
self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('jeongjoksu-') && k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // 배경음악(구간 요청)은 브라우저가 직접 — 저장본으로 답하면 Safari에서 재생이 끊긴다
  if (req.destination === 'audio' || req.headers.has('range')) return;
  const url = new URL(req.url);

  // 페이지: 네트워크 먼저 (새 배포를 바로), 오프라인이면 저장본
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(CACHE).then((c) => c.put(scoped('index.html'), copy));
          return res;
        })
        .catch(() => caches.match(scoped('index.html'))),
    );
    return;
  }

  // 같은 출처 파일: 저장본 먼저 (파일 이름에 해시가 있어 바뀌면 이름이 바뀐다)
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        if (res.ok) caches.open(RUNTIME).then((c) => c.put(req, copy));
        return res;
      })),
    );
    return;
  }

  // 글꼴 CDN: 저장본을 바로 쓰고, 뒤에서 새로 받아 둔다
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(
      caches.open(RUNTIME).then((c) => c.match(req).then((hit) => {
        const net = fetch(req).then((res) => {
          if (res.ok || res.type === 'opaque') c.put(req, res.clone());
          return res;
        });
        return hit || net;
      })),
    );
  }
});
`;
}

export const PWA_HEAD = [
  '<link rel="manifest" href="./manifest.webmanifest" />',
  '<meta name="theme-color" content="#0b0d11" />',
  '<link rel="icon" type="image/svg+xml" href="./icons/icon.svg" />',
  '<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png" />',
  '<meta name="apple-mobile-web-app-capable" content="yes" />',
  '<meta name="mobile-web-app-capable" content="yes" />',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black" />',
  '<meta name="apple-mobile-web-app-title" content="정족수" />',
].join('\n    ');

/** 배경음악은 크고 구간 요청(Range)으로 받으므로 미리 저장하지 않고 서비스 워커도 거치지 않는다 */
const AUDIO = /\.(mp3|m4a|ogg)$/;

export function pwa(): Plugin {
  let publicDir = '';
  return {
    name: 'jeongjoksu-pwa',
    apply: 'build',
    enforce: 'post',
    configResolved(c) {
      publicDir = c.publicDir;
    },
    transformIndexHtml(html) {
      return html.replace('</head>', `    ${PWA_HEAD}\n  </head>`);
    },
    generateBundle(_, bundle) {
      const built = Object.keys(bundle);
      const pub = publicDir ? walk(publicDir).map((p) => relative(publicDir, p).split('\\').join('/')) : [];
      const assets = [...new Set(['index.html', ...built, ...pub])].filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !AUDIO.test(f)).sort();
      // 내용이 바뀌면 버전도 바뀐다 → 새 서비스 워커가 설치되고 「새 버전」 알림
      const h = createHash('sha256').update(assets.join('\n'));
      for (const f of built) {
        const o = bundle[f];
        h.update(o.type === 'chunk' ? o.code : typeof o.source === 'string' ? o.source : Buffer.from(o.source));
      }
      const version = h.digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: swSource(version, assets) });
    },
  };
}
