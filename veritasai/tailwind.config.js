/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: { 950: '#05070b', 900: '#080b11', 850: '#0b0f17', 800: '#0f141e', 700: '#161c29', 600: '#1f2736', 500: '#2b3548' },
        ink: { 100: '#eef2f8', 200: '#cfd6e4', 300: '#a2adc2', 400: '#78839a', 500: '#566178' },
        ai: { DEFAULT: '#ff5a6e', soft: 'rgba(255,90,110,.14)' },
        real: { DEFAULT: '#34d6a0', soft: 'rgba(52,214,160,.14)' },
        warn: { DEFAULT: '#f5b94a', soft: 'rgba(245,185,74,.14)' },
        signal: { DEFAULT: '#6aa8ff', soft: 'rgba(106,168,255,.14)' },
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
