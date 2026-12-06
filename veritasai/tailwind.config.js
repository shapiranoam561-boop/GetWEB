/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: { 950: '#0F1115', 900: '#0F1115', 850: '#161920', 800: '#161920', 700: '#1C2029', 600: '#262B36', 500: '#2F3542' },
        line: '#262B36',
        ink: { 100: '#F3F4F6', 200: '#E5E7EB', 300: '#B6BCC7', 400: '#9CA3AF', 500: '#6B7280' },
        ai: { DEFAULT: '#EF4444', soft: 'rgba(239,68,68,.10)' },
        real: { DEFAULT: '#10B981', soft: 'rgba(16,185,129,.10)' },
        warn: { DEFAULT: '#9CA3AF', soft: 'rgba(156,163,175,.10)' },
        signal: { DEFAULT: '#3B82F6', soft: 'rgba(59,130,246,.10)' },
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
