import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const rootDir = fileURLToPath(new URL('.', import.meta.url));
  const env = loadEnv(mode, rootDir, '');
  if (command === 'build' && !env.VITE_API_URL) {
    throw new Error('VITE_API_URL must be set for production builds');
  }
  return {
    plugins: [react()],
  };
});
