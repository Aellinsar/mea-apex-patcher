import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { defineConfig } from 'vite';
import {
  createDynamicHmrPlugin,
  createTunnelSecurityPlugin,
  resolveAllowedHosts,
} from './tools/tunnel/viteTunnelPlugin.ts';

export const DEV_SERVER_PORT = 3005;
const ALLOWED_HOSTS = resolveAllowedHosts(import.meta.dirname);

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    react(),
    createTunnelSecurityPlugin({ baseDir: import.meta.dirname }),
    createDynamicHmrPlugin(DEV_SERVER_PORT),
  ],
  worker: {
    format: 'es',
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
    ],
  },
  server: {
    host: '0.0.0.0',
    port: DEV_SERVER_PORT,
    allowedHosts: ALLOWED_HOSTS,
    cors: false,
    fs: {
      strict: true,
      allow: [
        path.resolve(import.meta.dirname, 'index.html'),
        path.resolve(import.meta.dirname, 'src'),
        path.resolve(import.meta.dirname, 'public'),
        path.resolve(import.meta.dirname, 'node_modules'),
      ],
      deny: [
        '.env',
        '.env.*',
        '**/.env',
        '**/.env.*',
        '**/*.{apk,apks,aab,xapk,idsig,jks,keystore,p12,pfx,pem,key,token,yml,yaml,properties,bundle}',
        '**/.git/**',
        '**/.esedre/**',
        '**/local-baseline/**',
        '**/.local-tools/**',
        '**/natives/**',
        '**/tools/**',
        '**/scratch/**',
      ],
    },
    watch: {
      ignored: [
        '**/*.md',
        '**/local-baseline/**',
        '**/.local-tools/**',
        '**/natives/**',
        '**/tools/**',
        '**/.github/**',
        '**/scratch/**',
      ],
    },
  },
  preview: {
    host: '0.0.0.0',
    port: DEV_SERVER_PORT,
    allowedHosts: ALLOWED_HOSTS,
    cors: false,
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (!normalized.includes('node_modules')) return undefined;
          if (normalized.includes('/lucide-react')) return 'vendor-icons';
          if (normalized.includes('/mobx') || normalized.includes('/mobx-react-lite')) return 'vendor-mobx';
          if (normalized.includes('/fflate')) return 'vendor-zip';
          if (
            normalized.includes('/react/') ||
            normalized.includes('/react-dom/') ||
            normalized.includes('/scheduler/')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
