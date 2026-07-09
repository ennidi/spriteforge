import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        forge: {
          bg: "#10091f",
          panel: "#17102b",
          line: "#3a2f5f",
          ink: "#f7f2ff",
          muted: "#b8a9d8",
          ember: "#ffcc66",
          cyan: "#2df7d4",
          green: "#7df0ad"
        }
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(124, 92, 255, 0.28), 0 0 28px rgba(45, 247, 212, 0.08), 0 18px 60px rgba(0, 0, 0, 0.35)"
      }
    }
  },
  plugins: []
};

export default config;
