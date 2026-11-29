// Starts the API: npm start / npm run dev
import { createApp } from './app';
import { port } from './config';
import { closePool } from './db';

const server = createApp().listen(port(), () => {
  console.log(`SprintBallot API listening on http://localhost:${port()}/api`);
});

// When the program is stopped (Ctrl+C or a stop signal), shut down cleanly
// so no process or database connection is left behind.
function shutDown() {
  server.close(() => {
    closePool().finally(() => process.exit(0));
  });
}

process.on('SIGINT', shutDown);
process.on('SIGTERM', shutDown);
