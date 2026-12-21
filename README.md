# Church website + volunteer scheduling

One small Node app that gives your church:

- **A public website** at `/`: home page with service times, "Serve this week", ministries and a plan-your-visit section, plus `/ministries` and `/serve` pages. Visitors can sign up for an open serving spot or say which ministries interest them, with no account needed.
- **An admin app** at `/admin`, behind a login:
  - **Today:** today's lineup, open spots, and new sign-ups from the website.
  - **Schedule:** weekly shifts, assigning volunteers, auto-fill, conflict warnings, and confirm/decline status.
  - **Ministries:** ministries with sub-ministries and groups nested as deep as you like, plus leaders, members and shifts.
  - **Volunteers:** a directory with each person's teams and unavailable dates.
  - **Settings:** your website text, admin accounts, your password and sample data.

There are no npm dependencies. It uses Node's built-in HTTP server and built-in SQLite, so it needs **Node 22.5 or newer**.

## Run it on your computer

```bash
npm start
```

Open http://localhost:3000/admin. The first visit asks you to create the first admin account. Then go to **Settings → Load sample church** to try it with sample data, or start adding your own ministries.

Optional: load the sample data from the command line (`--reset` clears ministries, volunteers and shifts first):

```bash
npm run seed -- --reset
```

## Put it on your own domain

All data lives in one SQLite file (default `data/flock.db`), so whatever host you choose needs **persistent disk storage**. Back that file up regularly.

**Render, Railway or Fly.io:** create a web service from this repository. Use the start command `npm start`, attach a persistent disk or volume mounted at `/data`, and set `DB_PATH=/data/flock.db`. Then add your domain in the host's dashboard.

**Docker (any VPS):**

```bash
docker build -t church-site .
```

```bash
docker run -d --name church-site -p 3000:3000 -v church-data:/data -e TRUST_PROXY=1 -e TZ=America/New_York church-site
```

Then put a reverse proxy with HTTPS in front of it, such as Caddy: `yourchurch.org { reverse_proxy localhost:3000 }`.

### Settings (environment variables)

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `DB_PATH` | `data/flock.db` | Where the SQLite database is stored |
| `TZ` | server's zone | Your church's time zone, so "today" and past shifts are right |
| `TRUST_PROXY` | off | Set to `1` behind a reverse proxy so rate limits see real visitor IPs |
| `COOKIE_SECURE` | auto | Set to `1` to always mark the login cookie Secure (HTTPS only) |

## Security notes

- Passwords are hashed with scrypt. Sessions are HttpOnly, SameSite cookies that last 30 days.
- Sign-in and the public forms are rate-limited. The public forms also have a spam honeypot.
- The public API never exposes volunteers' names or contact details. It only shows roles, times and how many spots are open.
- Admin write requests must carry a custom header, and pages are served with a strict Content-Security-Policy.

## Project layout

```
server.js          routes, public API, admin API, live updates (Server-Sent Events)
lib/db.js          SQLite storage, users, sessions
public/            public church website (HTML, CSS, JS)
admin/             admin app, login page, sample data generator
scripts/seed.js    loads the sample church from the command line
```
