import type { Config } from 'tailwindcss';

/** A colour that reads its RGB triple from a CSS custom property of `src/styles/tokens.css`. */
const token = (name: string): string => `rgb(var(--color-${name}) / <alpha-value>)`;

/**
 * FRONTEND_STRUCTURE.md §21: the default palette is REPLACED, so off-brand colours (`slate`,
 * `blue`, …) do not exist in this project. Values: PROJECT_CONTEXT §10, base palette "Royal Wine"
 * (D-06). No dark mode (D-09).
 */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      white: token('white'),
      wine: {
        50: token('wine-50'),
        100: token('wine-100'),
        200: token('wine-200'),
        700: token('wine-700'),
        800: token('wine-800'),
        900: token('wine-900'),
      },
      blush: { 100: token('blush-100'), 200: token('blush-200'), 300: token('blush-300') },
      gold: { 100: token('gold-100'), 500: token('gold-500'), 700: token('gold-700') },
      ivory: { 50: token('ivory-50') },
      ink: { 600: token('ink-600'), 900: token('ink-900') },
      line: { 200: token('line-200'), 400: token('line-400') },
      stone: { 100: token('stone-100') },
      success: { 50: token('success-50'), 600: token('success-600'), 800: token('success-800') },
      warning: { 50: token('warning-50'), 600: token('warning-600'), 700: token('warning-700') },
      danger: { 50: token('danger-50'), 600: token('danger-600') },
    },
    fontFamily: {
      display: ['"Cormorant Garamond"', 'Georgia', '"Times New Roman"', 'serif'],
      body: ['Jost', '"Segoe UI"', 'system-ui', '-apple-system', 'sans-serif'],
    },
    extend: {
      maxWidth: { container: '1280px' },
      boxShadow: {
        1: '0 1px 2px rgb(43 26 31 / 0.06), 0 1px 3px rgb(43 26 31 / 0.08)',
        2: '0 6px 20px rgb(43 26 31 / 0.10)',
      },
      letterSpacing: { label: '0.1em', eyebrow: '0.18em' },
    },
  },
  plugins: [],
} satisfies Config;
