# Bramblewick — Handover Guide (`v1.0.1`)

**Live Game (Release):** `https://0x4d44.github.io/bramblewick/` *(storage prefix `bramblewick`, zero `PREVIEW` badge)*
**Preview Sandbox:** `https://0x4d44.github.io/bramblewick/preview/` *(isolated storage prefix `bramblewick-preview`; never reads or writes the live save)*
**Source Repository:** `https://github.com/0x4D44/bramblewick`

---

## 1. Installing on iPad Pro (Safari → Home Screen)

1. Open **`https://0x4d44.github.io/bramblewick/`** in **Safari** on the iPad Pro (wait ~2 seconds for the loading bar to finish caching for offline play).
2. Tap the **Share** button (square with upward arrow) in Safari's toolbar.
3. Scroll down and tap **Add to Home Screen** → confirm the name **Bramblewick** → tap **Add**.
4. Launch **Bramblewick** from the Home Screen icon.

**Browser vs. Home Screen behaviour:**
- **In Safari browser tabs:** a compact `← Almanac` pill appears in the top-left corner (`[0, 0, 109×41]`) to return to `https://0x4d44.github.io/`; all game controls stay clear of that corner in both landscape and portrait.
- **From the Home Screen icon (standalone PWA):** `/almanac-back.js` is automatically omitted so a stray top-left tap can never leave the game mid-wash.
- **Offline & Updates:** after the first launch finishes precaching (~1.18 MB raw / ~0.36 MB gzipped), the game plays 100% offline. Future updates download quietly in the background and apply cleanly on the next launch.
- **Backups:** open **Settings (⚙)** → **Back up my farm** to save a single `.bramblewick.json` file via the iPad Share Sheet (e.g. to iCloud Drive / Files), and **Restore my farm** to load it back on any device.

---

## 2. What Still Needs Checking on a Real Physical iPad Pro

> **Honest verification scope:** All automated and visual verification through `v1.0.1` ran in **macOS headless WebKit 27.2 and Chromium 161 iPad Pro emulation** (`1194×834` landscape & `834×1194` portrait, touch & pen pointer dispatch). **Nothing has been run on physical iPad Pro hardware yet.**

Run this quick 5-minute smoke pass on the real iPad Pro before handing it over:
- [ ] **Install & Standalone Check:** Add to Home Screen from Safari, launch from icon, confirm full-screen layout and **no** `← Almanac` pill in the top-left; open in a normal Safari tab and confirm `← Almanac` appears cleanly without covering HUD buttons.
- [ ] **Touch & Apple Pencil Ergonomics:** Verify 1-finger scrubbing on the Belfast Ceramic Sink, floating left-thumb movement stick, `💧 Spray` / `☁ Hop` / `2×4` Gadget Tray comfort, zero accidental Safari text-selection or bounce zoom, and optional Apple Pencil aiming feel.
- [ ] **Web Audio & Backgrounding:** Confirm water spray, chimes, and music unlock on first tap (respecting the iPad mute/volume state), and resume cleanly after switching apps or locking/unlocking the screen.
- [ ] **120Hz ProMotion & Thermals:** Play for 10–15 minutes across Kitchen, Farmstead Yard, and a region; confirm smooth 60–120 fps without noticeable warmth (toggle **Cool & Cosy 60 fps** in Settings if you prefer extra battery headroom).
- [ ] **Offline & iPad Share Sheet Backup:** Enable Airplane Mode, launch from the Home Screen icon, verify mid-wash progress persists across force-quit, and test **Settings → Back up my farm** into iCloud Drive / Files and **Restore my farm**.

---

## 3. Known Problems & Scope

See [`KNOWN_PROBLEMS.md`](KNOWN_PROBLEMS.md). There are zero known gameplay blockers, placeholders, or dead ends; the sole open item (`KP-001`) is completing the physical iPad Pro hardware smoke pass listed in Section 2.

---

## 4. Customising the 4 Personal Details & Republishing

All four personal inside jokes live in **one single-source file**: [`src/data/personal.ts`](src/data/personal.ts) *(public-safe fictional defaults currently shipped)*:
1. **`herCup`** — currently **Mint-Green Bee Mug** (stout pale-mint ceramic mug with bumblebee)
2. **`hisCup`** — currently **Tall Striped Tin Tankard** (tall navy/ochre striped enamel mug with crooked rocket; keep silhouette/colours clearly distinct from `herCup`)
3. **`infamousDisaster`** — currently **The Great Meringue Cloud Incident**
4. **`aiCatchphrase`** — currently **"Put the kettle on, love."**

*(Reminder: `0x4D44/bramblewick` is a **public** repository — avoid real names, photos, or private details if keeping it public.)*

### Rebuild, Verify & Republish
```bash
# In a clean worktree off origin/main after editing src/data/personal.ts:
nice -n 19 npm run check
nice -n 19 npm run test:migrations
nice -n 19 npm run build:release && npm run check:size

# Once merged to main (from clean main checkout):
nice -n 19 npm run deploy:release   # Snapshots previous live root into rollback/, publishes new /bramblewick/
nice -n 19 npm run deploy:preview   # Keeps /bramblewick/preview/ in sync
```

### Instant Rollback
Every `deploy:release` automatically snapshots the previous live release into `rollback/` on `gh-pages` (and each release is tagged, e.g. `v1.0.0`). To restore the previous live release immediately without touching `/preview/`:
```bash
npm run rollback:release
```
