import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";
if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)
  throw new Error(
    "Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for the independent app database.",
  );
const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});
try {
  await client.executeMultiple(
    await readFile(
      new URL("../migrations/001_app.sql", import.meta.url),
      "utf8",
    ),
  );
  console.log("Independent app database migration completed.");
} finally {
  client.close();
}
