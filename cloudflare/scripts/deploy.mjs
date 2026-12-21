// Deploys the Worker: applies any new database migrations, loads the sample data if you
// asked for it and the database is empty, then publishes the Worker.
//
// Cloudflare runs this on every push to the branch (deploy command: npm run deploy).
// Set the build variable SEED_SAMPLE=1 in Cloudflare to load the made-up sample data.
// It only ever loads into an empty database, so it can never touch real data.

import { execFileSync } from "node:child_process";

const run = (args, opts = {}) =>
  execFileSync("npx", ["wrangler", ...args], { stdio: opts.capture ? "pipe" : "inherit", encoding: "utf8" });

run(["d1", "migrations", "apply", "DB", "--remote"]);

if (process.env.SEED_SAMPLE === "1") {
  const out = run(["d1", "execute", "DB", "--remote", "--json", "--command", "SELECT COUNT(*) AS n FROM competitions"], {
    capture: true,
  });
  const count = JSON.parse(out)[0].results[0].n;
  if (count === 0) {
    console.log("Database is empty: loading the sample data.");
    run(["d1", "execute", "DB", "--remote", "--file", "seed/sample.sql"]);
  } else {
    console.log(`Database already has ${count} competitions: sample data not loaded.`);
  }
}

run(["deploy"]);
