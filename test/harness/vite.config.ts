import { defineConfig } from "vite";
import { resolve } from "node:path";

// Builds the stand-alone test page (PixiJS 7 playing the part of Foundry's canvas).
export default defineConfig({
  root: resolve(__dirname),
  base: "./",
  publicDir: resolve(__dirname, "public"),
  build: {
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
    target: "es2022",
    chunkSizeWarningLimit: 2000,
    rollupOptions: { input: { index: resolve(__dirname, "index.html"), compare: resolve(__dirname, "compare.html"), view: resolve(__dirname, "view.html") } },
  },
});
