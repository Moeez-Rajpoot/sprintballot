// Express application factory. Accepts a custom chain reader for tests.
import cors from 'cors';
import express from 'express';
import { frontendUrl } from './config';
import { createChainReader, GovernanceReader } from './chain/governanceReader';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { buildRoutes } from './routes';

export function createApp(options: { reader?: GovernanceReader } = {}) {
  const app = express();

  app.disable('x-powered-by');

  const allowedOrigins = [frontendUrl(), 'http://localhost:3000', 'http://127.0.0.1:3000'];
  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json({ limit: '100kb' }));

  const reader = options.reader ?? createChainReader();
  app.use('/api', buildRoutes(reader));

  // Fallthrough 404 and error handlers must be registered last.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
