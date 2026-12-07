// Builds the Express app without starting it, so tests can load it too.
// src/index.js starts it on a port.

import cors from 'cors';
import express from 'express';

import { query } from './db.js';
import { errorHandler, notFoundRoute } from './errors.js';
import customers from './routes/customers.js';
import garments from './routes/garments.js';
import garmentTypes from './routes/garment-types.js';
import orders from './routes/orders.js';
import workers from './routes/workers.js';

export function createApp() {
  const app = express();

  app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173' }));
  app.use(express.json());

  // Quick check that the API can reach the database.
  app.get('/api/health', async (req, res) => {
    const { rows } = await query('SELECT current_database() AS database, CURRENT_DATE AS today');
    res.json({ ok: true, ...rows[0] });
  });

  // The routes for each area are added here by their own stories.
  app.use('/api/customers', customers);
  app.use('/api/garments', garments);
  app.use('/api/garment-types', garmentTypes);
  app.use('/api/orders', orders);
  app.use('/api/workers', workers);

  app.use('/api', notFoundRoute);
  app.use(errorHandler);

  return app;
}
