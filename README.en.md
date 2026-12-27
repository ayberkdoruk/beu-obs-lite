# BEUN OBS Lite

[Türkçe](README.md) · **English**

An independent student portal for Zonguldak Bülent Ecevit University, adapted from [Berke’s SAMÜ OBS Lite](https://github.com/berkevnl/samu-obs-lite). This is an unofficial project.

## Run locally

Install [Node.js 22 or 24](https://nodejs.org/), then run the following commands.

```sh
git clone https://github.com/ayberkdoruk/beu-obs-lite.git
cd beu-obs-lite
node server.mjs
```

On Windows you can also double-click **Baslat.cmd**. Keep the terminal open and visit [the local app](http://127.0.0.1:8799/). No additional packages or Cloudflare account are needed. Use your student number, OBS password and the sum shown in the security image. Refresh the image if it expires. Log out when finished, then press Ctrl+C in the terminal.

Your existing university browser session is separate. Use [official OBS](https://obs.beun.edu.tr/oibs/std/login.aspx) for e-Government sign-in, password recovery, registration and official transactions. Static hosting alone does not run the proxy.

## Features

View your academic summary, grades, published class averages, enrolled courses, attendance, personal and department timetables, exam dates, academic calendar, advisor, internships and the transcript PDF supplied by OBS. The dashboard includes university news and announcements. English and Turkish interfaces and light and dark themes are available.

Data availability depends on OBS. Changes to the portal layout may affect parsing. Confirm important dates and grades in the official system.

## Data flow

![Local data flow](docs/architecture.en.svg)

The browser sends the login form to a Node.js process on your computer. It forwards the form over HTTPS to obs.beun.edu.tr. The server does not write credentials or response bodies to disk. Keep it bound to 127.0.0.1. Do not expose it to your network.

The dashboard does not preload grades or enrollment. Opening grades normally requests all courses at once. Changing semesters sends one more request. Midterm and final boxes always appear. Practical exams and other assessments appear when listed. Missing scores and averages display as a dash. No grades are calculated locally or polled in the background.

The local server holds OBS cookies in memory. Each tab uses an identifier and an HttpOnly local cookie. Signing out, stopping the server, or making no OBS requests for 20 minutes ends the local session. Sign out before closing the tab on shared devices. Language and theme preferences remain in cookies. University news is fetched without OBS cookies. News images load from university content servers.

## Development

The frontend uses app.js and parser.js. The local server runs worker/src/index.js in Node.js. Rebuild the bundled CSS with `npx tailwindcss@3.4.17 -c tailwind.config.cjs -o utilities.css --minify`.

Run `node --test tests/proxy.test.mjs` for the proxy. With Python, Playwright and Chrome installed, run each tests/test_*.py script. Use fictional data in reports and tests. Keep personal HTML, screenshots, cookies and session-specific URLs private.

[MIT license](LICENSE) · [Tailwind CSS license](docs/Tailwind-LICENSE.txt)
