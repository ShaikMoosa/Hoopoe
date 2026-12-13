import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The same React app runs in two places: inside the Tauri webview, and alone
// in a browser against the fixture backend so screenshots can be compared with
// the reference captures.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true },
});
