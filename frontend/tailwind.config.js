/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#141312',
        surface: {
          DEFAULT: '#1C1A18',
          hover: '#23201D',
          sunken: '#171514',
          raised: '#221F1C',
        },
        border: {
          DEFAULT: '#2E2A26',
          strong: '#3D3732',
          subtle: '#25221E',
        },
        ink: {
          DEFAULT: '#F0ECE6',
          muted: '#9C958C',
          dim: '#736C64',
        },
        terracotta: {
          DEFAULT: '#D95D39',
          hover: '#E26B48',
          pressed: '#C44F2D',
        },
        sage: {
          DEFAULT: '#4D9E6E',
        },
        ochre: {
          DEFAULT: '#D99B26',
        },
        crimson: {
          DEFAULT: '#D64545',
        },
        slate: {
          accent: '#5C7CFA',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        card: '8px',
        control: '6px',
      },
      transitionDuration: {
        fast: '150ms',
      },
    },
  },
  plugins: [],
};
