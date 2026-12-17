// Runs the database golden tests (expected values from tests/fixtures-db, see fixtures:extract:db).
import { spawnSync } from "node:child_process";
const r = spawnSync(
  "npx",
  ["vitest", "run", "tests/golden/db-snapshot.test.ts", "tests/golden/performance.test.ts"],
  {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, GOLDEN_SOURCE: "db" },
  },
);
process.exit(r.status ?? 1);
