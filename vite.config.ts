import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works under a GitHub Pages project path (/repo-name/).
export default defineConfig({ plugins: [react()], base: './' });
