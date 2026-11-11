import { buildApp } from "./app";
import { loadConfig } from "./config/env";
import { startJobs, type JobsHandle } from "./jobs/boss";

const config = loadConfig();
const { app, pool } = await buildApp(config);

let jobs: JobsHandle | null = null;
if (config.runJobs) {
  jobs = await startJobs(config, { pool });
  app.log.info("pg-boss started in-process");
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    app.log.info({ signal }, "shutting down");
    Promise.resolve()
      .then(() => jobs?.stop())
      .then(() => app.close())
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });
}

await app.listen({ port: config.apiPort, host: "127.0.0.1" });
app.log.info({ port: config.apiPort }, "CareerOS API listening on loopback");
