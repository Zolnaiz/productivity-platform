/**
 * The design system's values: one steel grey, one cobalt blue, and the marking-tape yellow of a 5S floor.
 *
 * Every page names its colours by Tailwind's own names (gray, blue), so the scales are redefined here once instead of
 * in each page. The phone app carries the same values (mobile-flutter/lib/theme.dart): change them together.
 *
 * gray-500 is the faintest grey text may have on white, gray-50 and gray-100 (4.5:1 or better), and blue-600 the
 * lightest blue under white text; e2e/accessibility.spec.ts measures both on every page.
 *
 * @type {import('tailwindcss').Config}
 */
import colors from 'tailwindcss/colors';

const steel = {
  50: '#f5f7fa',
  100: '#eceff4',
  200: '#dde2ea',
  300: '#c3cbd7',
  400: '#96a2b4',
  500: '#5c697d',
  600: '#465266',
  700: '#344054',
  800: '#1c2637',
  900: '#111a2b',
  950: '#0a101c',
};

const cobalt = {
  50: '#eef3fe',
  100: '#dce6fd',
  200: '#bccffb',
  300: '#90aef7',
  400: '#7397f4',
  500: '#4068e4',
  600: '#2450cc',
  700: '#1c3fa6',
  800: '#1a3585',
  900: '#192f6b',
  950: '#111d42',
};

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        gray: steel,
        blue: cobalt,
        // Two names for one meaning looked like two meanings: an "indigo" beside a blue, an "emerald" beside a green.
        indigo: cobalt,
        emerald: colors.green,
        yellow: colors.amber,
        /** Floor-marking tape. For marks only (where somebody is, the brand): never for text or a warning. */
        tape: '#f5b90a',
      },
      // Tight corners, and tighter the smaller the thing: a chip 5px, a button or field 7px, a card 10px.
      borderRadius: {
        sm: '3px',
        md: '5px',
        lg: '7px',
        xl: '10px',
        '2xl': '12px',
      },
      boxShadow: {
        // Only what floats over the page (menus, dialogs) has a shadow; a card is told apart by its line.
        sm: 'none',
        lg: '0 10px 28px -8px rgb(17 26 43 / 0.22)',
        xl: '0 24px 56px -12px rgb(17 26 43 / 0.34)',
      },
      fontFamily: {
        // Drawn for Cyrillic first, with the Mongolian ө and ү; served by the app itself (main.tsx).
        sans: ['"Golos Text Variable"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
