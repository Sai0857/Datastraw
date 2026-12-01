import { env } from './config/env.js';
import { disconnectDatabase } from './config/database.js';
import { createApp } from './app.js';

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`[server] DataStraw Workforce API listening on http://127.0.0.1:${env.port}`);
  console.log(`[server] Environment: ${env.nodeEnv}`);
});

async function gracefulShutdown(signal) {
  console.log(`[server] Received ${signal}. Closing server...`);
  server.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
