/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // light studio surfaces (token names kept so every component re-themes in one place)
        obsidian: { 950: '#F8FAFC', 900: '#F4F7FB', 850: '#FFFFFF', 800: '#FFFFFF', 700: '#F1F5F9', 600: '#E2E8F0', 500: '#CBD5E1' },
        line: '#E2E8F0',
        // ink-500 darkened from #7A869E (3.7:1) to pass WCAG AA (4.8:1) on white
        ink: { 100: '#162452', 200: '#1E2A4A', 300: '#3A4766', 400: '#5B6782', 500: '#66728A' },
        navy: { DEFAULT: '#162452', 700: '#1D2F66', 600: '#26397A', soft: 'rgba(22,36,82,.06)' },
        // teal DEFAULT stays the brand accent for decoration; text and filled buttons use teal-dark (AA 5.1:1 with white)
        teal: { DEFAULT: '#129FA9', dark: '#0B7A83', soft: 'rgba(18,159,169,.10)', ring: 'rgba(18,159,169,.28)' },
        gold: { DEFAULT: '#F5A623', dark: '#96600A', soft: 'rgba(245,166,35,.14)' },
        ai: { DEFAULT: '#C93A40', soft: 'rgba(224,72,78,.09)' },
        real: { DEFAULT: '#0B8560', soft: 'rgba(14,159,110,.10)' },
        warn: { DEFAULT: '#96600A', soft: 'rgba(245,166,35,.12)' },
        signal: { DEFAULT: '#0B7A83', soft: 'rgba(18,159,169,.10)' },
      },
      boxShadow: {
        card: '0 8px 24px rgba(22, 34, 79, 0.06)',
        lift: '0 14px 36px rgba(22, 34, 79, 0.12)',
        pill: '0 12px 32px rgba(22, 34, 79, 0.16), 0 2px 6px rgba(22, 34, 79, 0.06)',
      },
      fontFamily: {
        sans: ['Inter', 'Heebo', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      keyframes: {
        scan: { '0%': { transform: 'translateY(-100%)' }, '100%': { transform: 'translateY(100%)' } },
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(8px)' }, '100%': { opacity: '1', transform: 'translateY(0)' } },
      },
      animation: { scan: 'scan 2.2s linear infinite', fadeUp: 'fadeUp .45s cubic-bezier(.16,1,.3,1) both' },
    },
  },
  plugins: [],
};
