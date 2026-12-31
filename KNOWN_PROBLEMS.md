# Known Problems & Open Limitations

Issues that are known, tracked, and not yet resolved are recorded here honestly.

## Active Items

- **KP-001 (Physical iPad Pro Hardware Verification Pending):** Touch ergonomics, 120Hz ProMotion thermal stability, Safari WebAudio unlock under silent-switch/backgrounding, real Apple Pencil hover/pressure feel, iPad Share Sheet save backup/restore, and Add to Home Screen standalone launch have been verified extensively in macOS WebKit 27.2 & Chromium 161 iPad Pro emulation (`1194×834` & `834×1194`) and still require final smoke verification on physical iPad Pro hardware (tracked explicitly in `HANDOVER.md`).
- **KP-002 (Live Root Release Scheduled for Stage 5):** During Stages 0–4, only the preview channel (`https://0x4d44.github.io/bramblewick/preview/`) is published. Root `/` (`https://0x4d44.github.io/bramblewick/`) stays intentionally unpublished until Stage 5 v1.0 release (zero placeholder / "coming soon" pages).
- **KP-003 (Stage 4 Polish Items Currently In Progress):** Two minor non-blocking items noted during Stage 3D QA (`src/ui/endingOverlay.ts` double-possessive `"your Her Bee Mug"` wording, `stage3d-v6.json` envelope channel metadata & Alpine Tea-Terrace prop collider/push-out on restore) are scheduled and active in the Stage 4 polish pass.
