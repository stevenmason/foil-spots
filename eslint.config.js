// Flat ESLint config: JS + TypeScript recommended, plus the React
// Hooks plugin's recommended set. Type-checked linting is deliberately
// not enabled — tsc already runs strict + noUnusedLocals in build.
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    rules: {
      // A missing dep is a stale-closure bug waiting to happen; make
      // it an error so intentional omissions need a disable comment
      // saying why, instead of passing silently as a warning.
      'react-hooks/exhaustive-deps': 'error',
      // The four React Compiler purity rules below are off, on
      // purpose. This app doesn't use the compiler, and each rule
      // flags a deliberate, documented pattern whose "fix" would
      // change behaviour rather than refactor it:
      // - purity: "now" is read during render throughout — the whole
      //   UI is forecast-relative to the current hour and refreshes
      //   when the query refetches. A ticking clock state would add
      //   re-renders the app deliberately doesn't have.
      // - refs / immutability: latest-value refs written during
      //   render (MapView's animation props, App's location key,
      //   Downwind's timeline max) so rAF/scroll/interval callbacks
      //   read current values without re-binding.
      // - set-state-in-effect: effect-driven orchestration that
      //   must wait for a render to land — scroll-after-expansion
      //   jumps, once-only deep-link/map-hour initialisation, URL
      //   canonicalisation.
      // Revisit if the React Compiler is ever adopted; the rest of
      // the recommended set (rules-of-hooks, exhaustive-deps,
      // static-components, use-memo, …) stays on.
      'react-hooks/purity': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  {
    // The 3D game (game/) is an extracted prototype with dynamic
    // state objects (S, audio, wave tables) typed as any and its own
    // non-strict tsconfig; tightening those types is future work as
    // scoring/upgrades land. Every other rule still applies there.
    files: ['game/**/*.{ts,tsx}'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    // This config file itself runs in Node, not the browser.
    files: ['eslint.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Playwright QA script: Node host, page.evaluate callbacks run
    // in the browser, so both global sets apply.
    files: ['game/scripts/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
);
