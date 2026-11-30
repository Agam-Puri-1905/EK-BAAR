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
        // #6b6b6b passes WCAG AA (≈5.1:1) on the page background; the old #8a8a8a did not.
        muted: '#6b6b6b',
        border: '#e2ddd5',
        'card-bg': '#ffffff',
        // Darker text-safe versions of accent / success (≥4.5:1 on white and on bg).
        'accent-text': '#8a5d1a',
        'success-text': '#3d6b51',
        ink: '#14283f',
        paper: '#f3efe7',
      },
      maxWidth: {
        page: '72rem',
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
