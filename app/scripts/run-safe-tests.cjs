const { spawnSync } = require("node:child_process");
const {
  loadTestEnvironment,
} = require("../backend/scripts/testDatabaseSafety.cjs");

let testEnvironment;
try {
  testEnvironment = loadTestEnvironment();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("Pass the test command after `npm test --`.");
  process.exit(2);
}

const result = spawnSync(command, args, {
  env: { ...process.env, ...testEnvironment, NODE_ENV: "test" },
  shell: process.platform === "win32",
  stdio: "inherit",
});

if (result.error) {
  console.error("Unable to start the guarded test command.");
  process.exit(1);
}

process.exit(result.status ?? 1);
