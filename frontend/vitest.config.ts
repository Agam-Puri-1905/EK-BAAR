import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: [
        'src/utils/profile.ts',
        'src/auth.ts',
        'src/components/UserMenu.tsx',
        'src/components/Avatar.tsx',
        'src/pages/Profile.tsx',
        'src/pages/Landing.tsx',
        'src/context/AuthContext.tsx',
        'src/components/landing/ShoeboxSort.tsx',
      ],
    },
  },
});
