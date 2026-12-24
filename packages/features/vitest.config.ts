import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // A fresh `vm` context per file inside a reused process, instead of the
    // default process per file (`forks`): most files here take milliseconds,
    // so starting the process was most of the suite's time.
    //
    // `process.env` belongs to the process, so a variable a test changes
    // reaches the files that run after it in the same worker. No test here
    // changes one. The first that does has to bring a setup file whose
    // `afterAll` hands `process.env` back as the file found it.
    pool: "vmForks",
  },
});
