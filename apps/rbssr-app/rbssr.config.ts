import { defineConfig } from "react-bun-ssr";

export default defineConfig({
  appDir: "app",
  port: Number(process.env.PORT ?? "4100"),
  host: "127.0.0.1",
});
