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

## Analytics

The admin has an **Analytics** page with two tabs and a date range (7 days to 12 months):

- **Serving:** fill rate on past shifts, open spots in the next 4 weeks, coverage by week (confirmed, pending, open), fill rate by ministry and sub-ministry, shifts that need attention, roles that are hardest to fill, most active volunteers, volunteers who haven't served in 60 days, and sign-ups that came from the website.
- **Website:** visitors, page views, Serve-page visitors, sign-ups and the share of Serve visitors who signed up. It also shows visitors per day, a sign-up funnel, top pages, where visitors came from, and devices.
- **Exports:** CSV downloads of all shifts and all volunteers.

Website counting is first-party and anonymous. It sets no cookies, stores no IP addresses and sends nothing to other companies. A visitor is a hash that changes every day, so nobody can be followed across days. Visitors who send Do Not Track or Global Privacy Control, and obvious bots, are not counted. Visit records older than 13 months are deleted automatically. To see where a link's visitors come from, add `?utm_source=newsletter` to it.

## Giving

The public site has a **Give** page, and the admin has a **Giving** page. Nothing here uses a payment company or any online service: the site never handles card details.

- **Show how to give:** in **Giving**, set "Giving method" to "Bank, cheque or in person" and write your instructions (the offering at services, a cheque address, bank transfer details, who to ask). Optionally add a **Bank or payment link** with button text, such as your bank's online payment page, and it shows as a button under the text.
- **One link instead:** choose "One link to my own giving service" and paste a link; the Give page then shows a single "Give online" button.
- **Keep your own records:** use **Record a gift** for cash, cheque and bank-transfer gifts (amount, date, fund, optional donor name and email, note). They count in the totals, monthly chart, by-fund bars and CSV export, and can be deleted.
- Funds and currency are set in the same page. If nothing is written, the Give link is hidden.

Receipts and tax statements for donors are the church's responsibility; check your local rules.

## Security notes

- Passwords are hashed with scrypt. Sessions are HttpOnly, SameSite cookies that last 30 days.
- Sign-in and the public forms are rate-limited. The public forms also have a spam honeypot.
- The public API never exposes volunteers' names or contact details. It only shows roles, times and how many spots are open.
- Admin write requests must carry a custom header, and pages are served with a strict Content-Security-Policy.

## Project layout

```
server.js          routes, public API, admin API, live updates (Server-Sent Events)
lib/db.js          SQLite storage, users, sessions
lib/analytics.js   anonymous visit counting and the analytics reports
public/            public church website (HTML, CSS, JS)
admin/             admin app, login page, sample data generator
scripts/seed.js    loads the sample church from the command line
```
