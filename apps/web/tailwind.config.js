/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          // CollectFlow teal (see components/brand.tsx). 600+ keep white text readable (WCAG AA).
          50: '#ecfdfb',
          100: '#cff7f2',
          200: '#a2ede5',
          300: '#67dccf',
          400: '#2cc6b8',
          500: '#0ea5b0',
          600: '#0b7f8f',
          700: '#0a6876',
          800: '#0c5260',
          900: '#0f2a45',
          950: '#0f1e3d',
        },
      },
    },
  },
  plugins: [],
}
