// Usage: npm run backfill            -> import every order
//        npm run backfill -- "created_at:>=2026-01-01"   -> only matching orders
import { config } from "dotenv";
config({ path: ".env.local" });
config();

import { syncPage } from "../src/lib/sync";

async function main() {
  const search = process.argv[2];
  let cursor: string | null = null;
  let orders = 0;
  let lines = 0;

  for (;;) {
    const r = await syncPage(cursor, search);
    orders += r.orders;
    lines += r.lines;
    process.stdout.write(`\r${orders} orders, ${lines} rows`);
    if (r.done) break;
    cursor = r.nextCursor;
  }
  console.log("\nDone.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
