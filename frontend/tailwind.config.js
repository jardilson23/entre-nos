/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "#174D40", 700: "#1d5d4d", 600: "#27856B", 50: "#e8f3ee", 100: "#cfe6dc" },
        gold: { DEFAULT: "#D3A45E", soft: "#f6ecdb" },
        paper: "#F3F6F4",
        ink: { DEFAULT: "#172C26", soft: "#64736D" },
        danger: { DEFAULT: "#C4504A", soft: "#faeceb" },
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
      borderRadius: { xl2: "1.25rem" },
      boxShadow: { soft: "0 1px 2px rgba(23,44,38,.04), 0 8px 24px -12px rgba(23,44,38,.12)" },
    },
  },
  plugins: [],
};
