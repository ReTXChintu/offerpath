/** The version 3 config. Nothing reads it any more. */
module.exports = {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: { 500: '#0d9488', 700: '#0f766e' },
      },
      borderRadius: { card: '1.25rem' },
      screens: { tab: '600px' },
    },
  },
  plugins: [
    ({ addUtilities }) => addUtilities({ '.stack': { display: 'grid', gap: '1.5rem' } }),
  ],
};
