/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // From the company logo: iron grey and orange.
        ink: "#2B2B2A",
        iron: "#797979",
        mist: "#F1F1F0",
        brand: { DEFAULT: "#FF9400", dark: "#E0841C", text: "#8F4A00", tint: "#FEF4E8" },
      },
      fontFamily: {
        sans: ['"Public Sans Variable"', "system-ui", "sans-serif"],
        display: ['"Saira Variable"', "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
