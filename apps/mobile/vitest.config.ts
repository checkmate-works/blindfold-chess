import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    // A fresh `vm` context per file inside a reused process. The default
    // (`forks`) starts a process per file and loads jsdom again in each, which
    // was two thirds of the suite's time (21 s against about 4 s).
    //
    // `process.env` belongs to the process, so a variable a test changes
    // reaches the files that run after it in the same worker. No test here
    // changes one. The first that does has to bring the `afterAll` in
    // `vitest.setup.ts` that hands `process.env` back as the file found it.
    pool: "vmForks",
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
  },
});
