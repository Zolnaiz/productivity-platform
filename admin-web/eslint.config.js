/**
 * ESLint for the web (flat config, ESLint 9): the recommended JavaScript and TypeScript rules over the sources,
 * tests and build configs. Run by `npm run lint` and CI's frontend job with --max-warnings 0, so a warning fails
 * the build as an error would.
 *
 * Replaces .eslintrc.cjs, whose ESLint 8 pulled vulnerable cache packages (glob, rimraf) into `npm audit`. The
 * rules are the ones that file set; nothing is newly switched on or off.
 */
import js from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

// TypeScript only, as `--ext ts,tsx` had it: the .js/.mjs files are generated bundles and small Node scripts.
const typescript = ['**/*.{ts,tsx}'];

export default [
  { ignores: ['dist', 'node_modules', 'coverage', 'playwright-report', 'test-results'] },
  { ...js.configs.recommended, files: typescript },
  ...tseslint.configs['flat/recommended'].map((config) => ({ ...config, files: typescript })),
  {
    files: typescript,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node },
    },
    // Loaded as before, for inline directives; their rules stay off, as they were.
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'react-refresh/only-export-components': 'off',
    },
  },
];
