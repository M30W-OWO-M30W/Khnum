import { defineConfig } from "vite";
import { resolve } from "node:path";

// Builds the repaint page that repaint.mjs opens in a headless browser.
export default defineConfig({
  root: resolve(__dirname),
  base: "./",
  build: {
    outDir: resolve(__dirname, "../../out/repaint"),
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 2000,
  },
});
