import { Pool } from "pg";
import { loadConfig } from "./config/env";
import { startJobs } from "./jobs/boss";

/**
 * Standalone worker entry point. The API can run the queue in-process
 * (RUN_JOBS=true); this exists for running the worker as its own process.
 */
const config = loadConfig();
const pool = new Pool({ connectionString: config.databaseUrl });
const jobs = await startJobs(config, { pool });

process.stdout.write("CareerOS worker started\n");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    jobs
      .stop()
      .then(() => pool.end())
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });
}
