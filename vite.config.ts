import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import {fileURLToPath} from 'node:url';
import {defineConfig, loadEnv} from 'vite';
import {readSupabaseConfig} from './src/composables/supabaseConfig';

export default defineConfig(({mode}) => {
  readSupabaseConfig(loadEnv(mode, '.', 'VITE_'));
  return {
    plugins: [vue(), tailwindcss()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
