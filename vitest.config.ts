import { defineConfig } from "vitest/config";

// Tests live outside convex/ and src/. One worker at a time: the reader tests load whole meetings.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    maxWorkers: 1,
    fileParallelism: false,
  },
});
