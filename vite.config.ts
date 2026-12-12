import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1" },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "ui", test: /node_modules\/(react-dom|react|scheduler|@radix-ui|@floating-ui)\// },
            { name: "parsers", test: /node_modules\/(jsonc-parser|zod|minimessage-js)\// },
          ],
        },
      },
    },
  },
});
