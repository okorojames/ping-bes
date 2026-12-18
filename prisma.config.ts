import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Prisma CLI commands such as migrate dev and migrate deploy
    // use the session-pooler connection.
    url: env("DIRECT_URL"),
  },
});
