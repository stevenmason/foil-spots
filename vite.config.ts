import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works under a GitHub Pages project path (/repo-name/).
// Two entries: the Foil Spots app (index.html) and Pocket Carve: Foil Paradise
// (game/index.html, served at /game/). They are separate bundles — the
// game (Three.js) is only downloaded when /game/ is visited, never by
// the main app.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        game: new URL('./game/index.html', import.meta.url).pathname,
      },
    },
  },
});
