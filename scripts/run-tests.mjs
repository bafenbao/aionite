// In-process replacement for `node --test scripts/*.test.ts`.
//
// Why: the `node --test` runner spawns one child process per test file and the sandbox denies
// piped stdio for subprocesses (EPERM). Importing every test file into this single process makes
// `node:test` register and run them in-process instead.
//
// How it works:
//   1. `import("node:test")` first, so the harness exists before any test file is evaluated.
//   2. Dynamically import every scripts/*.test.ts. Each file calls `test(...)` at module scope.
//   3. Do NOT call process.exit(): the harness runs the registered tests after this module settles
//      and sets process.exitCode = 1 for any failure, so the runner's own aggregate summary and
//      exit code are preserved.
//   4. Print our own PASS/FAIL verdict in an `exit` handler (fires after every test finished).
//
// Usage: node --experimental-strip-types scripts/run-tests.mjs
// Only Node built-ins are used.

import { readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const TEST_FILE = /\.test\.(?:ts|mts|js|mjs)$/;

const files = readdirSync(scriptsDir)
  .filter((name) => TEST_FILE.test(name))
  .sort()
  .map((name) => path.join(scriptsDir, name));

if (files.length === 0) {
  console.error(`No test files matching scripts/*.test.ts found in ${scriptsDir}`);
  process.exit(1);
}

// Register the test harness before the test files are evaluated.
await import("node:test");

const loadFailures = [];
console.log(`Running ${files.length} test file(s) in-process:\n`);
for (const file of files) {
  console.log(`# ${path.basename(file)}`);
  try {
    await import(pathToFileURL(file).href);
  } catch (error) {
    loadFailures.push({ file, error });
    console.error(`  failed to load ${path.basename(file)}`);
    console.error(error && error.stack ? error.stack : String(error));
  }
}

if (loadFailures.length > 0) {
  process.exitCode = 1;
}

let reported = false;
process.on("exit", (code) => {
  if (reported) return;
  reported = true;
  const failed = loadFailures.length;
  process.stdout.write(
    failed > 0
      ? `\nRESULT: FAIL - ${failed} test file(s) could not be loaded (see above); exit ${code}\n`
      : `\nRESULT: ${code === 0 ? "PASS" : "FAIL"} - all test files loaded, exit ${code}\n`
  );
});
