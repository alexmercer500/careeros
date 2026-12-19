import { Pool } from "pg";
import { buildApp } from "./app";
import { loadConfig } from "./config/env";
import { startJobs, type JobsHandle } from "./jobs/boss";

const config = loadConfig();
const jobsPool = new Pool({ connectionString: config.databaseUrl, max: 3 });

// RUN_JOBS=false means a separate worker runs the queue; this process still adds
// to it. Without queue credentials, company checks run inside the request.
let jobs: JobsHandle | null = null;
if (config.runJobs || config.jobsDatabaseUrl) {
  jobs = await startJobs(config, { pool: jobsPool, work: config.runJobs });
}

const { app } = await buildApp(config, { feedQueue: jobs?.feedQueue });
app.log.info({ inProcess: config.runJobs, connected: jobs !== null }, "job queue ready");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    app.log.info({ signal }, "shutting down");
    Promise.resolve()
      .then(() => jobs?.stop())
      .then(() => app.close())
      .then(() => jobsPool.end())
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });
}

await app.listen({ port: config.apiPort, host: "127.0.0.1" });
app.log.info({ port: config.apiPort }, "CareerOS API listening on loopback");
