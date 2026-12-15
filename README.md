# CURA

CURA is a personal safety companion for living alone. It runs as a Java web
server with a browser interface: accounts, a daily schedule, routine check-ins,
on-device sound alerts, emergency contacts, a private history calendar,
resources, and an optional digital helper.

The website is a preview. It has a waitlist page for early access to the Android
app. The app is not linked for download from the site. The app is a small Java shell that opens the same CURA interface on
the server, so one account works in the browser and on the phone.

The server and all business logic are Java 21. The interface is HTML, CSS and
browser JavaScript, because a browser cannot run Java directly.

## Requirements

- Java 21 (JDK, not just the JRE)
- A current Chrome, Edge, Firefox or Safari
- A microphone for sound monitoring
- Git Bash, WSL, macOS or Linux for the `.sh` scripts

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

Open <http://127.0.0.1:8080/>. Create an account, then set a wake-up and
bedtime in Settings.

On localhost, an open tab reloads by itself when a file in `web/` changes. This
is a development convenience only, and the server ignores it for non-local
requests.

Run on another port with either form:

```bash
./run.sh 9000
PORT=9000 ./run.sh
```

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | HTTP port |
| `CURA_HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` behind a trusted proxy. |
| `CURA_DATA_DIR` | `data` | Folder for `users.json` and the session key |
| `CURA_WEB_DIR` | `web` | Folder with the built interface |
| `GROQ_API_KEY` | empty | Enables the digital helper. Without it, the helper shows a clear unavailable message. |
| `CURA_MODEL` | `openai/gpt-oss-20b` | Model sent to the compatible AI endpoint |
| `CURA_GROQ_URL` | `https://api.groq.com/openai/v1` | OpenAI-compatible base URL |
| `CURA_SESSION_SECRET` | generated | At least 32 characters. Otherwise a random key is created in the data directory. |

Run the server from the repository root so the default `web` folder is found.
Close the tab or stop the process to stop all scheduled behaviour; nothing runs
in the background.

## The preview site and the app

The landing page is a preview, not the product. Its call to action is **Join the
waitlist**, which opens `/waitlist` and takes an email address. The signed APK is
still built into `web/download/cura.apk`, but no page links to it.

The APK opens the CURA server in a WebView. On first launch it asks for the
server address and remembers it. Change it later from the menu item **Server
address**. The app asks for microphone permission only when you start sound
monitoring, and it sends `sms:` and `tel:` links to the phone's own apps.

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

- **Accounts.** Username and password, PBKDF2 password hashes, signed
  HttpOnly session cookies valid for 30 days.
- **Schedule.** Wake-up and bedtime, including overnight windows. Routine
  check-ins are due about once an hour inside that window, starting an hour
  after sign-in.
- **Check-ins.** The open tab polls the server every 30 seconds. A due check-in
  opens a question; "I'm doing okay" records it. Ignoring or closing it lets it
  return later.
- **Sound alerts.** The browser measures level only. A very loud room opens a
  sound check-in. Audio is never recorded, stored, transcribed or uploaded.
  This only works while the tab is open and requires HTTPS or localhost.
- **Emergency contacts.** Two E.164 contacts. "I need help" prepares a message
  and opens the device's SMS app with a `sms:` link. You review and press send.
  CURA never sends a message on its own.
- **History.** A private calendar of answered check-ins. The report is kept in
  the account record and is only readable after sign-in.
- **Resources.** Links to public guidance on isolation, loneliness and staying
  connected. They open in a new tab.
- **Digital helper.** An optional proxy to an OpenAI-compatible chat endpoint.
  The API key stays on the server. The helper explains CURA and nearby care; it
  is not a crisis line and cannot send help.
- **Interface.** Responsive landing site and app, light and dark themes, native
  dialogs, keyboard focus handling, reduced-motion support, no external fonts
  or trackers, and a local GSAP copy for the landing motion.

## Limits and safety

CURA is not an emergency service, an alarm service or a medical device. It
cannot call anyone, send messages, or monitor a device in the background. If
someone is in danger, they should contact local emergency services.

Sound detection uses level and peak thresholds, not speech recognition or a
sound-classification model. Microphones and rooms vary; test it once where CURA
will be used. Browser autoplay and microphone rules can vary by browser and
platform.

## Data and security

Runtime files live in `data/` by default:

- `users.json` holds accounts, schedule times, contacts and history.
- `waitlist.json` holds the waitlist emails and the time each one arrived.
- `session.key` holds the random session-signing key.

Keep the data directory private and back it up. It is ignored by Git.

The server sets a strict Content Security Policy, `HttpOnly` and `SameSite=Lax`
cookies, `Secure` when the request is HTTPS, a 32 KB request limit, login and
assistant rate limits, an origin check for state-changing requests, and
`no-cache` headers for the interface files. Passwords use PBKDF2-HMAC-SHA256
with 310,000 iterations. Never put `GROQ_API_KEY` in the browser.

The site derives its canonical URL from `X-Forwarded-Proto` and the `Host`
header. Put it behind an HTTPS reverse proxy for microphone access outside
localhost. Set `CURA_HOST=0.0.0.0` only when the proxy or network is trusted.

## Tests

```bash
./test.sh
```

This compiles the Java sources and runs the regression checks. The suite covers
JSON handling, password hashing, schedule and due-time logic, cookies, request
limits, the waitlist and rate limiting. It prints `All 81 checks passed.` when
complete.

## Project layout

```
server/src/app/   Java server: HTTP, storage, logic, sessions, waitlist, tests
web/              HTML, CSS, browser modules, local GSAP, icons and social image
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
