import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        aero: {
          bg: "#F5F7F8",
          surface: "#FFFFFF",
          primary: "#183447",
          "primary-hover": "#122837",
          secondary: "#8296AA",
          accent: "#397C83",
          "accent-hover": "#2E666C",
          text: "#172B38",
          muted: "#64748B",
          border: "#E2E8F0",
          soft: "#EDF2F5",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        card: "1.25rem", // 20px
        panel: "1.5rem", // 24px
        control: "0.75rem", // 12px
      },
      boxShadow: {
        soft: "0 1px 2px rgba(23, 43, 56, 0.04), 0 4px 16px rgba(23, 43, 56, 0.05)",
        "soft-hover":
          "0 4px 12px rgba(23, 43, 56, 0.07), 0 12px 28px rgba(23, 43, 56, 0.08)",
        hero: "0 20px 50px rgba(24, 52, 71, 0.14)",
        nav: "0 1px 0 rgba(226, 232, 240, 0.9)",
      },
      keyframes: {
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "route-flow": {
          "0%": { strokeDashoffset: "36" },
          "100%": { strokeDashoffset: "0" },
        },
      },
      animation: {
        "fade-in": "fade-in 0.25s ease-out",
        "route-flow": "route-flow 2s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
