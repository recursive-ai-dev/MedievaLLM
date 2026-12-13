/** @type {import('tailwindcss').Config} */
// Build-time Tailwind config (formerly the inline Play-CDN config in
// index.html). Regenerate assets/styles.css with: npm run build
module.exports = {
  content: ['./index.html'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        crypt: {
          950: '#070609',
          900: '#0d0c11',
          850: '#131119',
          800: '#1a1722',
          700: '#272333',
          600: '#383247',
        },
        bone: {
          100: '#f5efe1',
          200: '#e6dec8',
          300: '#cfc2a3',
          400: '#a89979',
          500: '#7d7056',
        },
        ember: {
          300: '#f6c467',
          400: '#d4af37',
          500: '#b58922',
          600: '#8c6210',
        },
        blight: {
          300: '#7ce8be',
          400: '#4fd19c',
          500: '#2e9e71',
          900: '#0c291e',
        },
        blood: {
          400: '#e05252',
          500: '#a82424',
          700: '#6e1313',
          900: '#2d0707',
        },
      },
      fontFamily: {
        display: ['"Cinzel Decorative"', 'serif'],
        serif: ['"Cinzel"', 'serif'],
        lore: ['"Cormorant Garamond"', 'serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
};
