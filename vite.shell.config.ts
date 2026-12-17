import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const project = fileURLToPath(new URL(".", import.meta.url));
const appVersion = JSON.parse(readFileSync(resolve(project, "package.json"), "utf8")).version;

/** Static bundle loaded by Electron and Capacitor. No server, no auth, no database. */
export default defineConfig({
  root: resolve(project, "desktop"),
  base: "./",
  publicDir: resolve(project, "public"),
  define: {
    __IMBALANCED_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [tailwindcss(), react()],
  resolve: { tsconfigPaths: true },
  build: {
    outDir: resolve(project, "dist-shell"),
    emptyOutDir: true,
  },
});
