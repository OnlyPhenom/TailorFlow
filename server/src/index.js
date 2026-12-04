// TailorFlow API entry point.
//
//   npm run dev     restarts automatically when a file changes
//   npm start       plain start

import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 5000);

createApp().listen(port, () => {
  console.log(`TailorFlow API listening on http://localhost:${port}`);
  console.log(
    `Database: ${process.env.PGDATABASE ?? '(PGDATABASE not set)'} on ` +
      `${process.env.PGHOST ?? 'localhost'}:${process.env.PGPORT ?? 5432}`,
  );
});
