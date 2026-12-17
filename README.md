# CURA

CURA is a personal safety companion for living alone. It runs as a Java web
server with a browser interface: accounts, a waking-hours schedule, routine
check-ins, on-device sound alerts, trusted contacts with email alerts, a private
history calendar, an expanded resource library, and an optional digital helper.

The website is a preview. It has a mission page with the cause, an image gallery,
and the purpose behind the app, plus a waitlist page for early access to the Android
app. Account creation and sign-in are closed for now. The app is not linked for
download from the site. The Android shell opens the CURA server in a WebView,
so it currently shows the same public preview. The site still includes a web
manifest.

The server and all business logic are Java 21. The interface is HTML, CSS and
browser JavaScript, because a browser cannot run Java directly.

## Requirements

- Java 21 (JDK, not just the JRE)
- A current Chrome, Edge, Firefox or Safari
- A microphone for sound monitoring
- Git Bash, WSL, macOS or Linux for the `.sh` scripts
- A Resend account and API key for real email alerts (optional for local use)

No Maven, Gradle, Node or Python installation is needed to run CURA.
`tools/MakeShare.java` is optional and only regenerates the social image.

The APK build needs the Android SDK (build-tools 35 and platform 34) and
Python 3. It uses `aapt2`, `d8`, `zipalign` and `apksigner` directly, so Gradle
is not needed.

## Run

From the repository root:

```bash
./build.sh
./run.sh
```

Open <http://127.0.0.1:8080/>. Account creation and sign-in are closed, so the
page shows the public preview and waitlist. The server still runs the account
and alert engine for stored data.

On localhost, an open tab reloads by itself when a file in `web/` changes. This
is a development convenience only, and the server ignores it for non-local
requests.

Run on another port with either form:

```bash
./run.sh 9000
PORT=9000 ./run.sh
```

### Email alerts

CURA sends alert email through [Resend](https://resend.com). Set these
variables on the server:

```bash
RESEND_API_KEY=re_your_key \
CURA_EMAIL_FROM="CURA <alerts@yourdomain.com>" \
CURA_PUBLIC_URL="https://cura.example.com" \
./run.sh
```

Resend's default test sender is `CURA <onboarding@resend.dev>`. It can usually
deliver only to your own Resend account email until you verify a domain and set
`CURA_EMAIL_FROM` to an address on that domain.

For local tests without a provider key, use the outbox transport:

```bash
CURA_EMAIL_TRANSPORT=outbox CURA_ALERT_GRACE_MINUTES=5 CURA_ALERT_TICK_SECONDS=5 ./run.sh 9000
```

Outbox mode treats every send as delivered. Every email is also appended to
`outbox.jsonl` in the data folder as JSON with the recipient, subject, text and
result, so you can copy the contact confirmation link from it.

Without `RESEND_API_KEY` and without outbox mode, CURA still runs. It marks
email delivery as not set up in Settings, and alert log entries show the
failure. Settings also states clearly when email delivery is not ready.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | HTTP port |
| `CURA_HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` behind a trusted proxy. |
| `CURA_DATA_DIR` | `data` | Folder for `users.json`, the session key, `outbox.jsonl` and alert state |
| `CURA_WEB_DIR` | `web` | Folder with the built interface |
| `GROQ_API_KEY` | empty | Enables the digital helper. Without it, the helper shows a clear unavailable message. |
| `CURA_MODEL` | `openai/gpt-oss-20b` | Model sent to the compatible AI endpoint |
| `CURA_GROQ_URL` | `https://api.groq.com/openai/v1` | OpenAI-compatible base URL |
| `CURA_SESSION_SECRET` | generated | At least 32 characters. Otherwise a random key is created in the data directory. |
| `RESEND_API_KEY` | empty | Resend API key for alert email |
| `CURA_EMAIL_FROM` | `CURA <onboarding@resend.dev>` | Sender name and address for alert email |
| `CURA_EMAIL_URL` | `https://api.resend.com/emails` | Send endpoint for a Resend-compatible service |
| `CURA_EMAIL_TRANSPORT` | empty | Set `outbox` to treat writes to `outbox.jsonl` as delivery for local tests |
| `CURA_PUBLIC_URL` | derived from request | Public base URL used in contact confirmation links |
| `CURA_ALERT_GRACE_MINUTES` | `15` | Default wait after a routine check-in before it counts as missed (5 to 60) |
| `CURA_ALERT_TICK_SECONDS` | `15` | How often the server checks schedules and sends alerts (minimum 2) |

Run the server from the repository root so the default `web` folder is found.
The server schedule and email alerts run while the server process runs, even
when no browser tab is open. Sound monitoring runs only while an open tab is
measuring the room.

## The preview site and the app

The landing page is a preview, not the product. Its call to action is **Join the
waitlist**, which opens `/waitlist` and takes an email address. The public site
also has a `/mission` page with the cause, a photo gallery, the purpose of CURA,
and key numbers. There is no sign-in or app entry on the public site.
The signed APK is still built into
`web/download/cura.apk`, but no page links to it.

The APK opens the CURA server in a WebView. On first launch it asks for the
server address and remembers it. Change it later from the menu item **Server
address**. With sign-in closed, the shell shows the public preview. The app asks
for microphone permission only when you start sound monitoring, and it sends
`sms:` and `tel:` links to the phone's own apps.

Build the APK:

```bash
bash android/build-apk.sh
```

The script writes `web/download/cura.apk` and signs it with a key in
`build/android/cura.jks`. Set `CURA_APP_URL` to change the default server
address that the app shows on first launch:

```bash
CURA_APP_URL=https://cura.example.com bash android/build-apk.sh
```

Keep the signing key. A new key means the phone must uninstall the old app
before it can install the new one.

## What is included

- **Accounts.** Account creation and sign-in are closed for now. The public site
  has no sign-in form, and the server has no login or password-reset route.
  Stored account records keep PBKDF2 password hashes and signed-session code.
- **Recovery code.** Recovery codes are stored only as hashes in account
  records. Password reset through the website is off.
- **Schedule.** Wake-up and bedtime (including overnight windows), check-in gap
  from 30 to 180 minutes, quiet days, and the browser's time zone. You can
  snooze the next check-in 30 minutes or pause prompts for 2 hours. Quiet days
  and pauses do not create missed check-ins.
- **Check-ins.** The server decides when a check-in is due inside your waking
  window. The open tab polls every 15 seconds, shows a check-in dialog, plays a
  short sound, and can show a browser notification if you allow it. Answers are
  okay or help; a check-in with no answer becomes a missed check-in after the
  grace period. A manual "Check in now" button is also available.
- **Trusted contacts.** Two contacts with name, phone and email. Email contacts
  get a confirmation link and count as confirmed only after they open
  `/contact?token=…` and choose Confirm. Contacts can decline or stop alerts
  from the same page. Phone-only contacts can get your prepared SMS.
- **Alert emails.** After a missed check-in, confirmed contacts get an email
  when automatic alerts are on. A help tap emails confirmed contacts right away,
  whether or not automatic alerts are on. If a missed check-in is later
  answered as okay, contacts who were alerted get an all-clear email. Settings
  has a Send test alert button, Resend email, and a recent alert log that shows
  sent, failed and skipped results. Email sends retry briefly on rate limits,
  server errors and network errors.
- **Help panel.** "I need help" records the help outcome and emails confirmed
  contacts. It also shows your saved emergency number as a call link, contact
  cards with Call and Message buttons, and a prepared SMS message you review
  and send yourself. If you allow location access, a map link is added to the
  alert email and message. CURA never places calls or sends SMS on its own.
- **Sound alerts.** The browser measures level only. A very loud room starts a
  5-second countdown you can cancel, then opens a sound check-in. You can pick
  a sensitivity level and run a 5-second room test. Audio is never recorded,
  stored, transcribed or uploaded. This only works while the tab is open and
  requires HTTPS or localhost.
- **History.** A private calendar and day list for answered, help and missed
  check-ins, with a seven-day summary, filters (All, Okay, Help, Missed,
  Manual), shared-location links, and CSV export.
- **Resources.** 21 resources across crisis support, loneliness, staying
  connected, health and carers, with search, topic filters and region labels.
  A crisis card shows your saved emergency number and common emergency numbers.
  Links open in a new tab.
- **Digital helper.** An optional proxy to an OpenAI-compatible chat endpoint.
  The API key stays on the server. The helper explains CURA, can suggest a
  schedule change that you apply with one button, and shares nearby-care
  guidance. It reads account facts without changing them. Crisis messages get
  a short, fixed reply with links to resources and a check-in. Chat stays in
  the browser tab only and is not saved to your account.
- **Safety settings and data.** Export your account data as JSON, delete your
  account with your password, and make a new recovery code. Deleting removes
  the account, contacts, history and alert log.
- **Interface.** Responsive landing site and app, light and dark themes, web
  manifest, native dialogs, keyboard focus handling, reduced-motion support, no
  external fonts or trackers, and a local GSAP copy for the landing motion.

## Limits and safety

CURA is not an emergency service, an alarm service or a medical device. It
cannot call anyone or contact emergency services. Email alerts go only to
contacts who confirm their email address, and delivery depends on the email
provider. If someone is in danger, they should contact local emergency services.

Sound detection uses level and peak thresholds, not speech recognition or a
sound-classification model. Microphones and rooms vary; run the room test where
CURA will be used. Sound monitoring stops when the tab closes. Browser
notifications only appear while a tab is open, and there is no service worker
or web push. A native Android background service for sound monitoring is not
built. Server-side check-ins and missed check-in emails continue while the
server process runs, even when the app is closed.

The links in Resources are public guidance from health and support
organizations. CURA does not control those sites and does not track the links
you open. Helpline numbers and hours can change.

## Data and security

Runtime files live in `data/` by default:

- `users.json` holds accounts, schedules, contacts, history and alert logs.
  Recovery codes are stored only as hashes.
- `waitlist.json` holds the waitlist emails and the time each one arrived.
- `outbox.jsonl` holds a copy of every alert email CURA tried to send,
  including confirmation links and message text. Treat it as private.
- `session.key` holds the random session-signing key.

Keep the data directory private and back it up. It is ignored by Git.

The server sets a strict Content Security Policy, `HttpOnly` and `SameSite=Lax`
cookies, `Secure` when the request is HTTPS, a 32 KB request limit, assistant
rate limits, an origin check for state-changing requests, and
`no-cache` headers for the interface files. Passwords use PBKDF2-HMAC-SHA256
with 310,000 iterations. Never put `GROQ_API_KEY` or `RESEND_API_KEY` in the
browser.

The site derives its canonical URL from `X-Forwarded-Proto` and the `Host`
header. Put it behind an HTTPS reverse proxy for microphone access outside
localhost. Set `CURA_HOST=0.0.0.0` only when the proxy or network is trusted.
Set `CURA_PUBLIC_URL` so contact confirmation links in email use the correct
public address.

## Tests

```bash
./test.sh
```

This compiles the Java sources and runs the regression checks. The suite covers
JSON handling, password hashing, schedule and due-time logic (including
overnight windows and quiet days), validators, cookies, request limits, the
waitlist, session versions, recovery codes, data export and account deletion,
the full alert lifecycle with a fake email transport (prompt, missed check-in,
confirmed-contact check, consent, all-clear, help with location, test email,
invite and decline, pause and resume, outbox file), and rate limiting. It prints
`All 153 checks passed.` when complete.

## Project layout

```
server/src/app/   Java server: HTTP, storage, logic, sessions, alerts, email,
                  waitlist, tests
web/              HTML, CSS, browser modules, local GSAP, icons, manifest and
                  social image
web/download/     The signed APK (not linked from the site)
android/          Android shell: manifest, resources, activity, APK build script
tools/            Optional Java share-image generator
build.sh          Compile the Java server
test.sh           Compile and run the checks
run.sh            Compile and start the server
```

To rebuild the 1200×630 share image:

```bash
java tools/MakeShare.java
```
