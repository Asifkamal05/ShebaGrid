# Shebagrid (সেবাগ্রিড)

Urban local government complaint and pothole triage for Dhaka North City Corporation (DNCC) and Dhaka South City Corporation (DSCC).

## The problem

City corporations receive a flood of citizen complaints (potholes, open manholes, waterlogging, broken streetlights) through scattered channels. Reports pile up, repairs are delayed, and drainage maintenance gets marked "done" without anyone checking.

## What Shebagrid does

Citizens report a problem with a photo, a location and a short description in Bangla or English. Shebagrid then:

1. Finds the right ward from the GPS location.
2. Checks how serious the problem is using AI (photo and text).
3. Sends it to the ward engineer with a deadline, and escalates it to a senior engineer if the deadline is missed.
4. Lets a complaint be closed only with a photo of the finished work.
5. Shows officials a map of where problems are happening, including recurring hotspots ranked by risk.

Shebagrid supports **SDG 11 (Sustainable Cities and Communities)** by making city roads safer and repairs faster, and **SDG 16 (Peace, Justice and Strong Institutions)** by making city corporations more transparent and accountable for every complaint.


## Getting started

You need Node.js 22 or newer.

1. Clone the repository and install the packages:

   ```bash
   git clone https://github.com/Asifkamal05/ShebaGrid.git
   cd ShebaGrid
   npm ci
   ```

2. Create a file called `.env.local` in the project folder (ask the team for the values):

   ```
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
   # Optional: set to "off" to hide the demo accounts on the Sign in page
   NEXT_PUBLIC_DEMO_ACCOUNTS=on
   ```

3. Start the app and open http://localhost:3000:

   ```bash
   npm run dev
   ```

The database tables and functions are in `supabase/migrations`. Each file is run once, in order, in the Supabase SQL editor.

## Running the tests

```bash
npm run lint        # code style
npm run typecheck   # TypeScript errors
npm test            # unit tests (Vitest)
npm run build       # production build
```

The same checks run on GitHub Actions for every pull request. The test plan, manual test cases and results are in [docs/TESTING.md](docs/TESTING.md).

## Team

- Md. Meraj Mahir Haque
- Asif Kamal
- Md. Hamimul Haque Rahat
