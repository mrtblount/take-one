import { defineConfig } from "vitest/config";

// Tests live outside convex/ and src/. One worker at a time: the reader tests load whole meetings.
// Backend tests run the real Convex functions with convex-test; each such file asks for the
// edge-runtime environment in its first line.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
    server: { deps: { inline: ["convex-test"] } },
  },
});
