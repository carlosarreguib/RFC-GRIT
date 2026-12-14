// Runs the golden tests with the engine input read from the migrated Supabase database.
import { spawnSync } from "node:child_process";
const r = spawnSync("npx", ["vitest", "run", "tests/golden"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, GOLDEN_SOURCE: "db" },
});
process.exit(r.status ?? 1);
