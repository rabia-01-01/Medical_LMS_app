import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from .env files into process.env
dotenv.config({ path: path.resolve(__dirname, ".env") });
dotenv.config({ path: path.resolve(__dirname, "backend", ".env") });

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, "");
  const upiId = process.env.UPI_ID || env.UPI_ID || env.VITE_UPI_ID || "";

  return {
    root: path.resolve(__dirname, "frontend"),
    envDir: __dirname,
    plugins: [react(), tailwindcss()],
    define: {
      "process.env.UPI_ID": JSON.stringify(upiId),
    },
    build: {
      outDir: path.resolve(__dirname, "dist"),
      emptyOutDir: true,
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./frontend/src"),
        "@components": path.resolve(__dirname, "./frontend/src/components"),
        "@features": path.resolve(__dirname, "./frontend/src/features"),
        "@context": path.resolve(__dirname, "./frontend/src/context"),
        "@lib": path.resolve(__dirname, "./frontend/src/lib"),
        "@types": path.resolve(__dirname, "./frontend/src/types"),
      },
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: true,
      hmr: {
        port: 3000,
      },
      proxy: {
        "/api": {
          target: "http://localhost:5000",
          changeOrigin: true,
          secure: false,
          configure: (proxy) => {
            proxy.on("error", (_err, _req, res) => {
              if (res && !res.headersSent) {
                res.writeHead(503, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ proxyUnavailable: true }));
              }
            });
          },
        },
      },
    },
  };
});
