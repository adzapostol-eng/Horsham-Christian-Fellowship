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

- **Giving method:** in **Giving**, choose **In person** or **By bank**. The Give page shows only the one you choose.
  - *In person:* write how to give (the offering at services, where to hand in cash or a cheque, who to ask).
  - *By bank:* write your bank details (account name, number, reference to use). Optionally add a **Bank or payment link** and button text, such as your bank's online payment page, and it shows as a button under the details.
- **Keep your own records:** use **Record a gift** for cash, cheque and bank-transfer gifts (amount, date, fund, optional donor name and email, note). They count in the totals, monthly chart, by-fund bars and CSV export, and can be deleted.
- Funds and currency are set in the same page. If nothing is written, the Give link is hidden.

Receipts and tax statements for donors are the church's responsibility; check your local rules.

## Church management

Besides the website and volunteer scheduling, the admin includes the basics of a church management system. Everything is stored in your own database file.

- **People:** a directory of members, regular attenders, visitors and children, with households, birthdays (and an upcoming-birthdays list), tags, private notes, search and filters, CSV export, and "Import volunteers" to copy your existing volunteer list in. A person can also be added to the volunteer list.
- **Attendance:** pick a date and a service (edit the list of services as you like), then mark people present by name, by scanning their QR badge, or add a first-time visitor on the spot. Shows totals, visitors, a 12-week chart, and members who have not been seen for 4 weeks. Print badges under **Check-in → Print QR badges**, choosing "Everyone in the directory".
- **Groups:** small groups and classes with a leader, meeting day, time and place, and members. A group can be shown on the public **Groups** page, where visitors send a request to join; you approve it in the admin and they are added to the directory.
- **Events:** create events with a capacity. Public events appear on the **Events** page with online sign-up (spaces are counted, duplicates and over-capacity are refused). The admin sees sign-ups live, ticks who came, and exports the list.
- **Messages:** pick an audience (everyone, a status, a group, an event's sign-ups, volunteers of a ministry, this month's birthdays), write a message, then open it in your own email or text app with everyone in Bcc, or copy the addresses and numbers. This site does not send email or texts itself.

- **Meet our team:** use the **Our team** page in the admin and press **Add more people** (pick someone in your directory or add a new person; **Save and add another** lets you enter several in a row). You can also open any person's profile and expand "Meet our team page", tick "Show this person on the public website", and add a title, short bio, order and an optional photo (shrunk and stored in your own database). The public **Our team** page, and its menu link, appear once someone is ticked. Only name, title, bio and photo are public.

Apart from people you deliberately put on the team page, public pages never show people's names or contact details. Sign-up forms have a spam trap and are rate limited.

## Edit website

**Edit website** in the admin has a form for the church name, tagline, about text, service times, address, email and phone, with a live preview of the public site beside it (switch between Home, Ministries, Serve, Our team, Events, Groups and Give). Only the Owner and Administrators can edit the website; they also see an **Edit website** shortcut button when signed in and browsing the public site. Ministries, the team, events, groups and the giving page are edited where that information lives (links are on the page).

## Visitor and member login

Anyone can create an account from **Sign in** in the website menu. Their **My account** page shows their details, the events and group requests they made while signed in, and lets them change their name, phone and password.

When someone creates an account and nobody in the directory has that email, they are added to People as a **member** and linked automatically. Because there is no email verification (the site sends no email), an account for an email that is already in the directory is not linked automatically (anyone could type someone else's email), so it sees no church data until staff link it. In **People → Website accounts**, a staff member links an account to the right person in the directory (the email match is suggested). Once linked, the person also sees their groups, where they are serving, their last attendance, a personal **check-in QR code** that works at the Attendance desk, and a link to check in to their shifts. Unlink or delete an account at any time. Sign-up forms are prefilled for signed-in visitors.

## Roles

Under **Settings → Team accounts** an administrator adds people and gives each a role. The server enforces the role on every request, and people only receive live updates for data their role can read.

| Role | Can do |
| --- | --- |
| Owner | Full control. The first account created is the owner. Only the owner can add or remove administrators or hand over ownership. There is always exactly one |
| Administrator | Everything else, including team accounts for non-admin roles, website details and data |
| Pastor / staff | Scheduling, people, groups, events, messages, giving and analytics. Cannot edit the website details or manage team accounts |
| Volunteer coordinator | Ministries, volunteers, shifts and volunteer check-in |
| Treasurer | Giving records and analytics only |
| Welcome desk | Attendance and check-in; can add visitors; cannot edit people or see giving |

The first account created is the owner. On a site that existed before this role, the earliest administrator becomes the owner automatically. The owner cannot be changed or removed; to give up ownership, the owner picks "Make owner (hand over)" next to someone else, and becomes an administrator. Changing someone's role signs them out so the new access applies.

## Check-in and check-out

Every volunteer gets a personal QR code. Under **Check-in → Print QR badges**, print the cards and hand them out (a lost card can be replaced with "New code", which stops the old one working).

- **On their own phone:** the volunteer scans their QR (or opens the saved link) and sees today's shifts with big Check in / Check out buttons. It opens an hour before the shift and closes three hours after it ends.
- **At a desk:** staff open **Check-in** and scan badges with the device camera (Chrome or Edge; on iPhone or Safari use a handheld USB scanner or paste the link). The first scan checks in, the next checks out.
- **Staff view:** who is expected, who is here, who has left, with manual Check in / Check out / Undo buttons. **Export hours** downloads a CSV of check-ins and minutes served.

Only people assigned to a shift (not declined) can check in to it. The camera needs the site to be on HTTPS (any real deployment is). The QR library in `admin/qrcode.js` is qrcode-generator (MIT, Kazuhiko Arase).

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

## Mobile app (installable)

The website and the admin install on a phone like an app (a Progressive Web App). No app store is involved.

- **Public site:** open it on the phone and use the footer link **Get the app**. iPhone: Safari → Share → Add to Home Screen. Android: Chrome → ⋮ → Install app.
- **Admin:** Settings → **Install app**, or open `/admin` and add it the same way. It opens full screen with the church's icon.
- Once installed, the public site shows a bottom tab bar (Home, Serve, Events/Ministries, Give/Groups, Me) and keeps working for public pages with no signal.
- Private pages (admin, accounts, QR check-in) are never stored on the device.
- This is not an App Store / Google Play listing. Those need developer accounts (Apple $99/yr, Google $25) and a native wrapper such as Capacitor.

## Rearranging

- **Drag the ⠿ handle** (mouse or finger) on any of the lists below, or use the arrows.
- **Edit website → Arrange pages:** reorder or hide the home page sections and the menu / app tabs (↑ ↓ and Hide/Show, with Reset).
- **Meet our team:** ↑ ↓ buttons reorder the people on the public Our team page.
- **Settings → Arrange menu:** reorder the admin side menu (saved on that device only).

## Editing roles

The owner can open Settings → **Edit roles** to tick what each role can do, rename roles, reset a built-in role to its default, or create new roles (for example "Youth leader"). Owner and Administrator always keep full access. A role that people still use can't be deleted. Changes apply immediately, and the server enforces them on every request.

## Ministry leader contacts

Each ministry or sub-ministry has a **Public contact** (name, email, optional phone) in its edit form. It's shown on the Ministries page and on open volunteer spots (a sub-ministry without one uses its parent's). Only what you type there is published; nothing comes from the people directory. The email link opens the visitor's own email app.

## Member statuses

In **People → Statuses** (owner and administrators) you can rename, add and delete statuses, including the built-in ones (Member, Regular attender, Visitor, Child, Inactive). You can only delete a status nobody has, so use **Move to Member** first. At least one status must remain, and deleted built-in ones can be restored. New people and welcome-desk additions start as Member (or the first remaining status).

## Logo and banner

**Edit website → Logo and banner** (owner and administrators) lets you upload your church logo and a banner picture. Pictures are shrunk automatically in the browser and stored in the database (nothing is sent to another service).

- **Logo:** website header and footer, admin menu, staff sign-in, check-in pages and the browser tab icon.
- **Banner:** behind the home page welcome section and every page heading.
- The home-screen app icon is separate; replace the files in `public/icon-*.png` (or run `scripts/make-icons.js`) to change it.
- The logo also goes on QR badges and the app icon: uploading a logo creates matching home-screen icons automatically (the church's colour on the background).

## Deleting on the Ministries page

Select a ministry, sub-ministry or group on the **Ministries** page and press **Delete** in its header. Its sub-ministries and groups move up a level, its shifts move with it, and members stay in the directory. You can undo for a few seconds.

## Ministry banners and logos

In a ministry's edit form, **Banner or logo** lets you upload a picture (shrunk automatically). It shows at the top of that ministry's card on the Ministries page, and as a small thumbnail on its sub-ministries and groups. Pictures are stored in the database; nothing is sent elsewhere.

## Editing the website live

Open **Edit website**. The preview shows the public site, with a bar at the top. Staff can click any highlighted text (church name, tagline, about us, service times, address) to change it in a box, and the change is saved for everyone straight away. The bar's **Manage … →** button opens the matching admin section, such as Our team, Ministries, Events, Groups or Giving. Visitors never see this.
- In the **Edit website** preview you can also click a **ministry name** (on the home page or the Ministries page) to edit that ministry, and a **team member's name** on Our team to edit them. The preview refreshes when you close the box.
- On the **Serve** page of the preview, click a volunteer spot's **role** to edit that shift (role, time, number needed, notes).
- In the **Edit website** preview you can now also click an **event** or **group** name (opens its editor), the **giving note**, **how to give** and **bank details** text, the **bank button**, and the **contact email, phone and address** on the home page.
- Still fixed text (not settings): the page titles and intro lines such as "Ways to serve", "Our events" and "Plan your visit".

## Favicons

Uploading a logo under **Edit website → Logo and banner** creates the full set of browser and home-screen icons automatically: 16 and 32 pixel tab icons, `/favicon.ico`, and the 192 and 512 pixel app icons (including the Apple touch icon). Each is the square church icon on the church's colour.

## Recurring events

In **Events**, set **Repeats** to *Every week* or *Every month* and choose a **Repeat until** date. The website lists each upcoming date (up to about four months ahead) and shows "Every Tuesday" or "Every month". Monthly events keep their day (a 31st falls on the last day of shorter months). Each date of a repeating event has its own sign-up list and its own spaces (the Spaces limit applies per date). The same person can sign up for several dates, but not twice for the same date. Each sign-up in the admin shows its date.

## Events banner and event pictures

- **Events page banner:** **Edit website → Logo and banner → Events page banner** sets a picture used only at the top of the Events page. The site-wide banner stays on the other pages.
- **Event pictures:** in an event's form, **Picture** adds an optional photo shown at the top of that event on the Events page. Pictures are shrunk automatically.

## Event form

The event form now has two tabs. **Details** has the title, date, where, all-day and multi-day options, start and end times, a **Recurring** section (weekly on chosen days of the week, or monthly, and an end date or *Never*), a picture and a description. **Registration** has the sign-up switch and the spaces for each date, plus the sign-up list when you edit an existing event.
