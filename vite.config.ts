import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { pwa } from './scripts/vite-pwa';

export default defineConfig(({ mode }) => ({
  base: mode === 'single' ? './' : '/dem/',
  plugins: [react(), tailwindcss(), ...(mode === 'single' ? [viteSingleFile()] : [pwa()])],
  // 설치형 웹앱 파일(매니페스트·아이콘)은 단일 HTML에는 넣지 않는다
  publicDir: mode === 'single' ? false : 'public',
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
  test: { include: ['tests/**/*.test.ts'] },
}));
