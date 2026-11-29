import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#1e3a5f',
        accent: '#c9933a',
        bg: '#faf8f5',
        text: '#2d2d2d',
        success: '#5a8a6e',
        warning: '#d4953a',
        error: '#c05c4c',
        muted: '#8a8a8a',
        border: '#e2ddd5',
        'card-bg': '#ffffff',
      },
      fontFamily: {
        sans: [
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'Helvetica Neue',
          'Arial',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
