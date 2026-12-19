import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import { APP_NAME, TAGLINE } from './src/config/brand.ts'

const tokens = readFileSync(new URL('./src/styles/tokens.css', import.meta.url), 'utf8')
const accent = tokens.match(/--accent:\s*(#[\da-fA-F]{6})/)?.[1]

if (!accent) {
  throw new Error('The accent token must be a six-digit CSS color.')
}

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: TAGLINE,
        theme_color: accent,
        display: 'standalone',
      },
    }),
  ],
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: 'localhost',
    port: 3000,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    clearMocks: true,
    restoreMocks: true,
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
