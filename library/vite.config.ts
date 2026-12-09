import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveAppVersion } from '../scripts/app-version.mjs';
import { localLibraryApiPlugin } from './devApiPlugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const appVersion = resolveAppVersion(ROOT_DIR);

export default defineConfig({
  root: __dirname,
  base: '/',
  plugins: [react(), localLibraryApiPlugin({ seo: true })],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion)
  },
  css: {
    postcss: path.resolve(__dirname, 'postcss.config.js')
  },
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true
  },
  server: {
    port: 3001,
    strictPort: false
  }
});
