import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        ink: 'var(--ink)',
        muted: 'var(--ink-muted)',
        accent: 'var(--accent)',
        'accent-ink': 'var(--accent-ink)',
        blush: 'var(--blush)',
        line: 'var(--line)',
        ok: 'var(--ok)',
        warn: 'var(--warn)',
        bad: 'var(--bad)',
      },
      fontFamily: {
        sans: ['Inter Variable', 'Inter', 'Noto Naskh Arabic', 'system-ui', 'sans-serif'],
        heading: ['Fraunces Variable', 'Fraunces', 'Georgia', 'serif'],
        urdu: ['Noto Naskh Arabic', 'Noto Nastaliq Urdu', 'serif'],
      },
      borderRadius: {
        card: '12px',
        sheet: '16px',
        chip: '999px',
      },
      boxShadow: {
        soft: '0 2px 4px rgb(55 21 45 / 3%), 0 12px 32px -12px rgb(55 21 45 / 13%)',
      },
      transitionDuration: {
        quick: '180ms',
      },
    },
  },
  plugins: [],
} satisfies Config
