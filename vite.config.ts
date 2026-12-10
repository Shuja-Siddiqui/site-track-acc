import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";

export default defineConfig({
  plugins: [
    react(),
    // ResizeObserver loops (e.g. sticky strip reflow in dialogs) arrive as
    // evt.error === null → plugin shows "(unknown runtime error)". Ignore those.
    runtimeErrorOverlay({
      filter(error) {
        const msg = error?.message ?? "";
        if (msg === "(unknown runtime error)") return false;
        if (/ResizeObserver/i.test(msg)) return false;
        return true;
      },
    }),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer(),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@shared": path.resolve(import.meta.dirname, "src", "shared"),
      "@site": path.resolve(import.meta.dirname, "src", "site-ops"),
      // Site-ops island was built against CRA + react-router / i18next.
      "react-router-dom": path.resolve(
        import.meta.dirname,
        "src",
        "site-ops",
        "shims",
        "react-router-dom.tsx",
      ),
      "react-i18next": path.resolve(
        import.meta.dirname,
        "src",
        "site-ops",
        "shims",
        "i18n.js",
      ),
      i18next: path.resolve(
        import.meta.dirname,
        "src",
        "site-ops",
        "shims",
        "i18next.js",
      ),
    },
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
  },
  server: {
    port: 3000,
    strictPort: false,
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
    proxy: {
      "/api": {
        target: process.env.VITE_API_URL || "http://localhost:5000",
        changeOrigin: true,
      },
    },
  },
});
