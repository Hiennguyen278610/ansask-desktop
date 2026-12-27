import path from 'node:path';
import { mergeConfig } from 'vite';
import base from './vite.config';

export default mergeConfig(base, {
  resolve: {
    alias: [
      { find: '@/platform/media', replacement: path.resolve(__dirname, 'src/platform/android/index.ts') },
    ],
  },
});
