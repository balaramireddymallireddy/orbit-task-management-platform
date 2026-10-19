/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 300: '#5eead4',
          400: '#2dd4bf', 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e',
          800: '#115e59', 900: '#134e4a', 950: '#042f2e',
        },
        ink: {
          50: '#f7f7f9', 100: '#eeeef2', 200: '#dcdce4', 300: '#bcbcc9',
          400: '#9393a6', 500: '#6f6f85', 600: '#57576b', 700: '#464657',
          800: '#2f2f3d', 900: '#1c1c27', 950: '#111119',
        },
        accent: { 50: '#fff7ed', 100: '#ffedd5', 200: '#fed7aa', 300: '#fdba74', 400: '#fb923c', 500: '#f97316', 600: '#ea580c', 700: '#c2410c' },
      },
      boxShadow: {
        soft: 'none',
        lift: '0 4px 14px -6px rgba(17,17,25,0.14)',
        glow: '0 0 0 1px rgba(13,148,136,0.25), 0 8px 24px -6px rgba(13,148,136,0.45)',
      },
      borderRadius: { xl: '0.85rem', '2xl': '1.1rem' },
      keyframes: {
        'fade-in': { '0%': { opacity: 0, transform: 'translateY(4px)' }, '100%': { opacity: 1, transform: 'none' } },
        'slide-in': { '0%': { transform: 'translateX(100%)' }, '100%': { transform: 'none' } },
      },
      animation: {
        'fade-in': 'fade-in 0.18s ease-out',
        'slide-in': 'slide-in 0.22s cubic-bezier(0.22,1,0.36,1)',
      },
    },
  },
  plugins: [],
};
