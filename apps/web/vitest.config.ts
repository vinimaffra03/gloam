import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["**/*.test.ts", "**/*.test.tsx"],
    exclude: ["node_modules", ".next", "dist"],
    root: ".",
  },
  resolve: {
    extensions: [".ts", ".tsx", ".js"],
    conditions: ["import", "node", "default"],
  },
});
