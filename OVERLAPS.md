# Overlaps

Places where this app and another app, or the hub, hold the same data, do the same job, or could
feed each other (house standard 27). Written down, not acted on: building one is the maker's call,
after a plan. The hub's register is `../CoworkSyncHub/OVERLAPS.md`.

Reviewed: 2026-12-25

- [done] BodybuildingProgressCoach + GymTracker + the AI runner: scale data (weight, body fat, muscle, bone, water) -> both read the runner's `shared-body.json`, merged the same way (fills only empty values), for the athlete marked as me (2026-12)
- [planned] BodybuildingProgressCoach + GymTracker: tape measurements entered in GymTracker are not shared with any app yet -> GymTracker writes a `shared-measurements.json` (one owner: GymTracker; the same site ids, cm) and this app reads it for the athlete marked as me. Done here: the same sites, ids and units as GymTracker (lib/body.ts), so the file plugs straight in
- [idea] BodybuildingProgressCoach + GymTracker + hub: who the reader is (name, height, sex, birth date) is typed into each app -> one profile in font.js or a `shared-profile.json`; this app's "This is me" athlete would read it
- [idea] BodybuildingProgressCoach + GymTracker: posing photos and timelapses sit apart from the training blocks that explain them -> show the training block beside a progress timelapse, read-only from GymTracker's shared data (from the hub register)
- [idea] BodybuildingProgressCoach + HandwritingHelper + MarksmanApp + MicroMiniger + Tachyread: each takes a photo and straightens, crops or reads it its own way -> one shared capture helper in font.js (from the hub register)
- [done] BodybuildingProgressCoach + every app with cloud sync: this app's own Google sign-in and Drive code -> moved onto `appFont.cloud.syncDoc` (2026-11)
- [idea] BodybuildingProgressCoach + GymTracker + hub replay.js: this app's timelapse engine (range fitting, fades, MP4/WebM/GIF, progress and Cancel) does what standard 32's shared replay.js should -> lift it into the hub's replay.js once that exists, and use it from there
- [idea] BodybuildingProgressCoach + any other app that runs MediaPipe: each bundles its own ~11 MB wasm runtime and model -> one copy published on adervec.github.io, cached once by the browser for every app that needs it
