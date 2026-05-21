import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{tsx,ts}",
    "./components/**/*.{tsx,ts}",
    "./lib/**/*.{tsx,ts}",
  ],
  theme: {
    extend: {
      colors: {
        na: {
          base: "#0B0B0D",
          elevated: "#111116",
          surface: "#16161C",
          overlay: "#1C1C25",
          subtle: "#1E1E28",
          "border-faint": "#1A1A24",
          "border-default": "#262636",
          "border-strong": "#363650",
          "text-primary": "#F0F0F6",
          "text-secondary": "#8080A0",
          "text-muted": "#404060",
          "text-code": "#A8E6CF",
          "accent-bright": "#22D3EE",
          "accent-default": "#0891B2",
          "accent-dim": "#164E63",
          online: "#10B981",
          warn: "#F59E0B",
          offline: "#F43F5E",
          pending: "#8B5CF6",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      animation: {
        "pulse-ring": "pulse-ring 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "pulse-ring-slow":
          "pulse-ring 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "pulse-ring-fast":
          "pulse-ring 1s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "fade-in": "fade-in 0.2s ease-out",
        "slide-in-left": "slide-in-left 0.15s ease-out",
        "slide-in-right": "slide-in-right 0.15s ease-out",
        "slide-up": "slide-up 0.2s ease-out",
        "score-fill": "score-fill 0.5s ease-out",
        "data-flash": "data-flash 0.3s ease-out",
        shimmer: "shimmer 2s linear infinite",
      },
      keyframes: {
        "pulse-ring": {
          "0%": { opacity: "0", transform: "scale(0.8)" },
          "50%": { opacity: "0.5" },
          "100%": { opacity: "0", transform: "scale(1.4)" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        "slide-in-left": {
          "0%": { opacity: "0", transform: "translateX(-8px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "slide-in-right": {
          "0%": { opacity: "0", transform: "translateX(8px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "score-fill": {
          "0%": { width: "0%" },
          "100%": { width: "var(--score-width)" },
        },
        "data-flash": {
          "0%": { backgroundColor: "rgba(var(--na-accent-bright-rgb), 0.15)" },
          "100%": { backgroundColor: "transparent" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      spacing: {
        sidebar: "220px",
        "sidebar-collapsed": "56px",
        topbar: "48px",
      },
      minWidth: {
        sidebar: "220px",
        "sidebar-collapsed": "56px",
      },
      transitionDuration: {
        sidebar: "150ms",
      },
    },
  },
  plugins: [],
};

export default config;
