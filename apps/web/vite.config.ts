import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { llms } from './vite-plugin-llms.ts'
import { mockups } from './vite-plugin-mockups.ts'

/**
 * Base path is configurable so the same build works on a custom domain or on a
 * GitHub Pages project path. Relative `./` bases are for asset URLs only;
 * deep links need a host that serves index.html for unknown paths.
 */
export default defineConfig({
  plugins: [react(), mockups(), llms()],
  base: process.env.DEFI_DNA_BASE ?? '/',
  build: { outDir: 'dist', sourcemap: false, target: 'es2022' },
  server: { port: 5173, open: false },
})
