# How to run TailorFlow

TailorFlow has three parts, and all three must be running:

| Part | Folder | Runs on |
| ---- | ------ | ------- |
| Database | `database/tailorflow.sql` | PostgreSQL |
| API | `server/` | <http://localhost:5000> |
| Web app | `client/` | <http://localhost:5173> |

## What you need

- **PostgreSQL 16 or newer** (tested on 18), with the password you chose for the `postgres` user when you installed it.
- **Node.js 22 or newer**, which comes with `npm`. Check with `node --version`.
- An internet connection the first time, so `npm install` can download the packages.

The commands below are for PowerShell on Windows. `psql` is in `C:\Program Files\PostgreSQL\18\bin`; change `18` if your version is different. Run every command from the unzipped `TailorFlow` folder unless a step says otherwise.

## 1. Create the database

1. Create an empty database called `tailorflow`. In pgAdmin, right-click **Databases → Create → Database…** and name it `tailorflow`. Or run:

   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -c "CREATE DATABASE tailorflow;"
   ```

2. Build the tables, constraints, views, procedures and triggers, and load the sample data:

   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d tailorflow -f database/tailorflow.sql
   ```

   Or open `database/tailorflow.sql` in pgAdmin's Query Tool while connected to `tailorflow`, and press F5.

Running step 2 again resets the database to the sample data. The sample dates are relative to today, so the home page always has deliveries to show.

## 2. Start the API

In a terminal:

```powershell
cd server
npm install
Copy-Item .env.example .env
```

Open `server\.env` in a text editor and replace `your-postgres-password` with your PostgreSQL password. If PostgreSQL doesn't use port 5432, or your user isn't `postgres`, change those lines too. Then start the API:

```powershell
npm start
```

It prints `TailorFlow API listening on http://localhost:5000`. Leave this terminal open. To check it, open <http://localhost:5000/api/health>; it should show `"ok": true`.

## 3. Start the web app

In a **second** terminal, from the `TailorFlow` folder:

```powershell
cd client
npm install
npm run dev
```

Open <http://localhost:5173> in a browser. The home page shows the orders that need attention and the upcoming deliveries.

## If something goes wrong

| What you see | What to do |
| ------------ | ---------- |
| A "No connection" banner at the top of the web app | The API isn't running. Start it (step 2), then press **Try again**. |
| `/api/health` answers with a 503 error | The API can't reach the database. Check that PostgreSQL is running and that the password, port and user in `server\.env` are right. |
| `database "tailorflow" does not exist` | Do step 1 first. |
| `relation ... does not exist`, or an empty app | The database is empty. Run `database/tailorflow.sql` (step 1.2). |
| The API stops with `EADDRINUSE` | Another program uses port 5000. Close it, or set `PORT` in `server\.env` to another number and start the web app with `$env:API_URL="http://localhost:<that number>"; npm run dev`. |
| The web app opens on 5174 instead of 5173 | Port 5173 was taken, so Vite picked the next one. Use the address it prints. |
| `npm` or `node` is not recognised | Install Node.js 22 or newer, then open a new terminal. |

To stop TailorFlow, press **Ctrl+C** in both terminals.
