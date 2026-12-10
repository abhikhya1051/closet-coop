import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run build` makes a normal multi-file build (GitHub Pages, Vercel, Netlify).
// `npm run build:single` inlines everything into one index.html (used for the claude.ai demo).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'single' ? 'dist-single' : 'dist' },
  test: { include: ['src/**/*.test.ts', 'src/**/*.test.tsx'] },
}))
