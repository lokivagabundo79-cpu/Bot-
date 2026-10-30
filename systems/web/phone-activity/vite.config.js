import { defineConfig } from 'vite';
export default defineConfig({
  base: '/',
  build: { outDir: '../phone-ui', emptyOutDir: true, sourcemap: false },
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:3000' } }
});
