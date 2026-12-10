
import { defineConfig } from "prisma/config";

const { loadTestEnvironment } = require("./scripts/testDatabaseSafety.cjs");
const testEnvironment = loadTestEnvironment();

// Make the test database URL available to Prisma's schema.
process.env.DATABASE_URL = testEnvironment.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  engine: "classic",
  datasource: {
    url: testEnvironment.DATABASE_URL,
  },
});
