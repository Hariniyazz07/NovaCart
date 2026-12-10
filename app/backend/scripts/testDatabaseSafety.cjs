const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");

const TEST_DATABASE_NAME = "novacart_test_db";
const TEST_ENV_PATH = path.resolve(__dirname, "..", ".env.test");

function assertTestDatabaseUrl(databaseUrl) {
  if (typeof databaseUrl !== "string" || databaseUrl.length === 0) {
    throw new Error("Refusing test operation: test DATABASE_URL is missing.");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new Error("Refusing test operation: test DATABASE_URL is invalid.");
  }

  const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ""));
  if (parsedUrl.protocol !== "mysql:" || databaseName !== TEST_DATABASE_NAME) {
    throw new Error(
      `Refusing test operation: DATABASE_URL must target ${TEST_DATABASE_NAME}.`,
    );
  }

  return databaseUrl;
}

function loadTestEnvironment() {
  if (!fs.existsSync(TEST_ENV_PATH)) {
    throw new Error("Refusing test operation: backend/.env.test is missing.");
  }

  const testEnvironment = dotenv.parse(fs.readFileSync(TEST_ENV_PATH));
  assertTestDatabaseUrl(testEnvironment.DATABASE_URL);
  return testEnvironment;
}

if (require.main === module) {
  loadTestEnvironment();
  console.log(`Test database safety check passed for ${TEST_DATABASE_NAME}.`);
}

module.exports = { assertTestDatabaseUrl, loadTestEnvironment };
