import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // the package reads its Hunspell files with Node's fs; the app imports them as text
  resolve: { alias: { '@dictionary-en': fileURLToPath(new URL('./node_modules/dictionary-en', import.meta.url)) } },
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  test: { environment: 'jsdom', setupFiles: ['src/test/setup.ts'] },
});
