import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Le dossier dist/ est le module Foundry : Vite y place trame.js et trame.css,
// et y copie le contenu de public/ (module.json, traductions).
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    "process.env.NODE_ENV": JSON.stringify(mode === "development" ? "development" : "production"),
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: mode === "development",
    minify: mode !== "development",
    lib: {
      entry: "src/main.js",
      formats: ["es"],
      fileName: () => "trame.js",
      cssFileName: "trame",
    },
  },
}));
