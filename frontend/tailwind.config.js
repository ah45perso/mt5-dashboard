/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: "#070b14",
          panel: "#111827",
          elevated: "#182235",
          border: "#243047",
          text: "#eef4fc",
          muted: "#94a6c2",
        },
        profit: "var(--profit-color, #10b981)",
        loss: "var(--loss-color, #ef4444)",
        accent: "rgb(var(--accent-rgb-space, 56 189 248) / <alpha-value>)",
      },
      fontFamily: {
        mono: ["Consolas", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
