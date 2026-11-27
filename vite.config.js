import { cpSync, existsSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Polices d'Excalidraw copiées dans dist/fonts. Xiaolai (chinois, 13 Mo) est laissée de côté :
// Excalidraw la charge alors depuis son CDN, seulement si on écrit en chinois.
const FONTS_SRC = "node_modules/@excalidraw/excalidraw/dist/prod/fonts";
const SKIPPED_FONTS = ["Xiaolai"];

function copyExcalidrawFonts() {
  return {
    name: "trame-copy-excalidraw-fonts",
    writeBundle() {
      if (!existsSync(FONTS_SRC)) throw new Error(`Polices introuvables : ${FONTS_SRC}`);
      cpSync(FONTS_SRC, "dist/fonts", {
        recursive: true,
        filter: (src) => !SKIPPED_FONTS.some((name) => src.replaceAll("\\", "/").includes(`/fonts/${name}`)),
      });
    },
  };
}

// Le dossier dist/ est le module Foundry : Vite y place trame.js et trame.css,
// et y copie le contenu de public/ (module.json, traductions).
export default defineConfig(({ mode }) => ({
  plugins: [react(), copyExcalidrawFonts()],
  define: {
    "process.env.NODE_ENV": JSON.stringify(mode === "development" ? "development" : "production"),
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: mode === "development",
    minify: mode !== "development",
    chunkSizeWarningLimit: 4000,
    lib: {
      entry: "src/main.js",
      formats: ["es"],
      fileName: () => "trame.js",
      cssFileName: "trame",
    },
    rollupOptions: {
      output: { chunkFileNames: "chunks/[name]-[hash].js" },
    },
  },
}));
