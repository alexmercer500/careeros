import { buildApp } from "./app";
import { loadConfig } from "./config/env";

const config = loadConfig();
const { app } = await buildApp(config);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    app.log.info({ signal }, "shutting down");
    app
      .close()
      .then(() => process.exit(0))
      .catch(() => process.exit(1));
  });
}

await app.listen({ port: config.apiPort, host: "127.0.0.1" });
app.log.info({ port: config.apiPort }, "CareerOS API listening on loopback");
