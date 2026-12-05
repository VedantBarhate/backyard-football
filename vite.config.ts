import process from 'node:process';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { localRooms } from './server/local-rooms';

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    ...(command === 'serve' ? [localRooms(process.env.BACKYARD_OWNER_PASSPHRASE)] : []),
  ],
  server: { host: '127.0.0.1', port: 4173, strictPort: true },
}));
