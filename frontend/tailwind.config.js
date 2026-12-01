/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#0B1120',
          900: '#101828',
          800: '#172554',
          700: '#1E3A8A',
        },
        brand: {
          blue: '#2563EB',
          cyan: '#06B6D4',
          bg: '#F8FAFC',
          gray: '#64748B',
        },
        status: {
          success: '#16A34A',
          warning: '#F59E0B',
          danger: '#DC2626',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(16, 24, 40, 0.06), 0 1px 2px -1px rgba(16, 24, 40, 0.04)',
        elevated: '0 10px 25px -5px rgba(16, 24, 40, 0.08), 0 4px 10px -6px rgba(16, 24, 40, 0.04)',
      },
    },
  },
  plugins: [],
};
