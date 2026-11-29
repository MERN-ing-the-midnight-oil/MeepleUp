import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  envDir: "..",
  envPrefix: ["VITE_", "EXPO_PUBLIC_"],
  base: command === "build" ? "/matcher/" : "/",
  server: {
    port: 5174,
    host: true,
    strictPort: true,
  },
  // BGG token stays in local dev only. Production uses the bggLookup callable.
  define: command === "serve"
    ? {}
    : {
      "import.meta.env.EXPO_PUBLIC_BGG_API_TOKEN": "\"\"",
      "import.meta.env.EXPO_PUBLIC_BGGbearerToken": "\"\"",
    },
}));
