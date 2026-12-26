# Third-party notices

Bodybuilding Progress Coach is released under the [Apache License 2.0](./LICENSE).
It uses third-party software and assets, summarized here for attribution.

**This repository does not redistribute any third-party source, fonts, models, or
media.** Dependencies are installed from npm (`node_modules/` is git-ignored), and
a few assets are fetched from third-party CDNs at run time. This document is a
good-faith summary, not a legal instrument; the authoritative license for each
package is the one shipped inside that package.

---

## Direct dependencies

All direct dependencies are under permissive licenses (MIT / Apache-2.0 /
BSD-2-Clause) and are compatible with this project's Apache-2.0 license.

| Package | Version | License | Scope |
|---|---|---|---|
| `@anthropic-ai/sdk` | 0.32.x | MIT | runtime (server) |
| `@mediapipe/tasks-vision` | 0.10.x | Apache-2.0 | runtime (client) |
| `cors` | 2.8.x | MIT | runtime (server) |
| `dotenv` | 16.x | BSD-2-Clause | runtime (server) |
| `express` | 4.x | MIT | runtime (server) |
| `multer` | 1.4.x | MIT | runtime (server) |
| `react` / `react-dom` | 18.3.x | MIT | runtime (client) |
| `react-router-dom` | 6.x | MIT | runtime (client) |
| `recharts` | 2.x | MIT | runtime (client) |
| `sharp` | 0.33.x | Apache-2.0 | runtime (server) |
| `concurrently` | 9.x | MIT | dev |
| `tsx` | 4.x | MIT | dev |
| `typescript` | 5.x | Apache-2.0 | dev |
| `vite` / `@vitejs/plugin-react` | 5.x / 4.x | MIT | dev |
| `vitest` | 2.x | MIT | dev |
| `@types/*` | — | MIT | dev (type defs only) |

The full transitive tree (≈289 packages) is pinned in `package-lock.json` and is
entirely permissive (MIT, ISC, BSD-2/3-Clause, Apache-2.0, 0BSD, CC-BY-4.0). A
machine-readable report can be regenerated at any time, e.g. with
`npx license-checker-rseidelsohn --summary`.

### Notable transitive components

- **libvips** — bundled by `sharp` as a prebuilt, platform-specific binary
  (`@img/sharp-*`). libvips is **LGPL-3.0-or-later**; `sharp` links it dynamically.
  It runs **server-side only** (never shipped to the browser) and is installed via
  npm rather than redistributed by this repository, so its copyleft terms are
  satisfied by the standard "user installs it themselves / it can be replaced"
  arrangement.
- **`caniuse-lite`** — browser-support data under **CC-BY-4.0**; used at build
  time by the toolchain, not shipped to users.

---

## Self-hosted assets (no third-party calls by default)

The app serves all of the following from its own origin, so with both opt-in
network features off (AI coaching, Google Drive backup) it makes **no third-party
network requests** at runtime:

| Asset | License | How it's provided |
|---|---|---|
| **Web fonts** — Bodoni Moda, Spectral, DM Mono | SIL Open Font License 1.1 | Committed under `client/public/fonts/` (latin + latin-ext `woff2`) with `OFL.txt`. Regenerate via `client/scripts/fetch-fonts.mjs`. |
| **MediaPipe WASM runtime** | Apache-2.0 | Copied from the installed `@mediapipe/tasks-vision` package at build time by `client/scripts/provision-mediapipe.mjs` (not committed). |
| **Pose landmarker model** (`pose_landmarker_lite.task`) | Apache-2.0 — Google MediaPipe model (see the model card) | Downloaded once at build time into `client/public/mediapipe/` (git-ignored; not committed). |

---

## Optional AI coaching

When an `ANTHROPIC_API_KEY` is configured, the optional written critique is
produced by **Anthropic's Claude API**. Use of that API is governed by Anthropic's
[Terms of Service](https://www.anthropic.com/legal/commercial-terms) and
[Usage Policy](https://www.anthropic.com/legal/aup). This feature is **off by
default**; with no key configured, no image is ever sent to Anthropic.

---

## Optional Google Drive backup

When Drive sync is enabled on the **Backup** page, the app loads Google's Identity
Services script from `accounts.google.com/gsi/client` (not redistributed here) and
calls the **Google Drive REST API** at `googleapis.com`. It requests only the
`drive.appdata` scope, so it can read and write **only its own private app-data
folder** — never the rest of your Drive. Use of these APIs is governed by
[Google's Terms of Service](https://policies.google.com/terms) and
[Privacy Policy](https://policies.google.com/privacy). This feature is **off by
default**; with it off, no request is made to Google.

The bundled OAuth **client ID** is a public identifier (it ships in client-side
JavaScript by design), not a credential — no client secret is used or stored. It
is shared with the sibling Tachyread and GymTracker apps and is refused by the app
on any origin other than `localhost` or the project's published origin.

---

## gifenc 1.0.3

Bundled into the app build for GIF export of timelapses (client/src/lib/timelapse.ts).
Copyright (c) 2021 Matt DesLauriers. MIT License: https://github.com/mattdesl/gifenc/blob/main/LICENSE.md

---

## Trademarks

Product names, logos, brands, competitions (e.g. "Mr. Olympia," "Ms. Olympia"),
and the "Sandow" trophy referenced anywhere in this project are the property of
their respective owners and are used **nominatively** for description, history,
and education. Their use here does not imply any affiliation or endorsement.
