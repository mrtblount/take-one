import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// The upload tool names the backend it is building for in VITE_CONVEX_URL. The page's share image
// lives on the same deployment's .convex.site host, so that address is taken from the backend's
// here. Otherwise a production build would advertise whatever .env.local says, which is dev.
const backend = process.env.VITE_CONVEX_URL;
if (backend && !process.env.VITE_CONVEX_SITE_URL) {
  process.env.VITE_CONVEX_SITE_URL = backend.replace(/\.convex\.cloud\/?$/, ".convex.site");
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
