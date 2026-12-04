/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        terminal: {
          bg: "#0b0f17",
          panel: "#111827",
          elevated: "#182235",
          border: "#243047",
          text: "#e5ecf6",
          muted: "#8ea0bd",
        },
        profit: "#10b981",
        loss: "#ef4444",
        accent: "#38bdf8",
      },
      fontFamily: {
        mono: ["Consolas", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
