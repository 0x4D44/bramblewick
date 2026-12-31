# Known Problems & Open Limitations

Issues that are known, tracked, and not yet resolved are recorded here honestly.

## Active Items

- **KP-001 (Physical iPad Pro Hardware Verification Pending):** Touch feel, 120Hz ProMotion thermal stability over long sofa sessions, Safari WebAudio unlock under silent-switch/backgrounding, real Apple Pencil hover/pressure feel, iPad Share Sheet save backup/restore, and Add to Home Screen standalone launch have been verified extensively in macOS headless WebKit 27.2 & Chromium 161 iPad Pro emulation (`1194×834` & `834×1194`), NOT on physical iPad Pro hardware. See [`HANDOVER.md`](HANDOVER.md) for the exact 5-minute real-iPad smoke checklist.
- **KP-002 (Minor Cosmetic — Stacked Celebration Banners):** If a player leaves 4 or more simultaneous creature/climax celebration banners undismissed at once, the right-aligned banner stack can briefly overlap the bottom-right gadget tray edge until tapped or auto-cleared. All HUD, drawer, and Ending controls remain clickable (non-blocking; observed during the live `v1.0.2` touch-only playthrough).
