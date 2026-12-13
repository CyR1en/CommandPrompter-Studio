import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";

// Match Nginx's directory redirect before Vite falls back to the editor.
function legalRedirect({ middlewares }: ViteDevServer | PreviewServer) {
  middlewares.use((request, response, next) => {
    if (request.url?.split("?")[0] !== "/legal") return next();
    response.writeHead(301, { Location: request.url.replace("/legal", "/legal/") }).end();
  });
}

export default defineConfig({
  plugins: [
    react(),
    { name: "legal-redirect", configureServer: legalRedirect, configurePreviewServer: legalRedirect },
  ],
  server: { host: "127.0.0.1" },
  build: {
    rolldownOptions: {
      input: ["index.html", "legal/index.html"],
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
