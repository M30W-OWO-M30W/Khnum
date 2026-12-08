import { defineConfig } from "vite";

// Builds the Foundry module: one ES module with three.js compiled in. PIXI is Foundry's global.
export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: true,
    target: "es2022",
    lib: { entry: "src/module.ts", formats: ["es"], fileName: () => "module.js" },
  },
  test: { include: ["test/unit/**/*.test.ts"] },
});
