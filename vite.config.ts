import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";

// Match Nginx's directory redirects before Vite falls back to the home page.
function directoryRedirect({ middlewares }: ViteDevServer | PreviewServer) {
  middlewares.use((request, response, next) => {
    const path = request.url?.split("?")[0];
    if (path !== "/legal" && path !== "/studio") return next();
    response.writeHead(301, { Location: request.url?.replace(path, path + "/") }).end();
  });
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: "directory-redirect",
      configureServer: directoryRedirect,
      configurePreviewServer: directoryRedirect,
    },
  ],
  server: { host: "127.0.0.1" },
  build: {
    rolldownOptions: {
      input: ["index.html", "studio/index.html", "legal/index.html"],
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
