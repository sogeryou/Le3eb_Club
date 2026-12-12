import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'dist-server', 'client/dist', '**/node_modules', 'mobile/.expo', 'mobile/dist', 'mobile/ios', 'mobile/android', 'test-results', 'playwright-report', 'logs'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      // Classic hooks rules only. The React Compiler rules in react-hooks v7
      // (set-state-in-effect, immutability, ...) flag ~55 existing sites; turn
      // them on once the large components are split up.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      // Existing debt, tracked as warnings. `pnpm lint` caps the warning count
      // (--max-warnings in package.json), so it can only go down: when you
      // remove some, lower the cap in the same PR.
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
);
