import { defineConfig } from "drizzle-kit";

// Generation is offline. Only the migration runner receives database credentials.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  strict: true,
});
