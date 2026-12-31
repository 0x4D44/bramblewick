# BRAMBLEWICK — Visual Direction & Art Bible

> **North Star:** *A sunlit handmade ceramic, turned-wood, and enamelled-tin toy diorama — warm, tactile, crisp, and joyful at 60–120 fps on iPad Pro.*

---

## 1. Visual Identity & Anti-Patterns

### What Bramblewick Looks Like
- **Materials feel held in the hand:** Matte painted stoneware, soft-bevelled beechwood blocks, satin enamelware with crisp rim highlights, chunky spun wool, and warm brushed copper.
- **Readable Chunky Silhouettes:** Slightly thickened rooflines, generous eaves, rounded fence posts, expressive oversized garden crops, and soft toy-like character proportions (~3.5 heads tall) that read crisply on an iPad Pro screen in both landscape and portrait.
- **Joyful Before-and-After Contrast:** Even *dirty* areas look inviting — coated in glossy, scalloped **chestnut-caramel gravy glaze** rather than dreary grey mud — so every sweep of water reveals a vivid pop of buttercream stone, sage paint, and sunny terracotta underneath.

### Strict Anti-Patterns (Instant Rejection at Playtest)
- **No sterile programmer primitives:** Never ship untextured flat cubes/cylinders with raw Phong sheen. Even simple wooden posts get tapered bevels, subtle vertex-AO darkening at their base, and tactile procedural grain.
- **No harsh neon or plastic mobile glare:** Keep saturation rich yet storybook-warm (max HSV saturation ~72% on architecture; reserve bright accents for crops, water sparkle, and soap suds).
- **No muddy dark-brown soup grime:** Grime must have specular highlights, warm roasted-amber undertones, and crisp foamy wash boundaries.
- **No busy UI chrome:** Frameless open world with rounded cream-and-sage tactile buttons (`≥ 48 pt` touch targets), gentle shadows, and clear negative space around `[0, 0, 109×41]` top-left in browser mode.

---

## 2. Regional Colour Palettes

| Zone | Ground / Masonry | Primary Architecture | Foliage / Nature | Signature Accent | Sky & Rim Light |
|---|---|---|---|---|---|
| **Farmstead & Kitchen** | Warm Buttercream `#FBF2DC` · Terracotta Tile `#D2734E` | Whitewashed Stone `#F4EDE0` · Sage Door `#7DA88B` | Meadow Green `#83B563` · Honey Oak `#C99255` | Brushed Copper `#D47D4A` · Apron Cream `#FFF8EA` | Warm Morning Cream `#FFF4DC` |
| **1. Sunmallow Orchard** | Sunlit Path Ochre `#E3C58E` · Dry Stone `#A8A095` | Cream Plaster `#F7EED8` · Barn Timber `#9A6B47` | Apple Leaf `#8BC067` · Lavender `#A38CC4` | Millstream Teal `#52A9B8` · Cider Gold `#ECC456` | Golden Meadow `#FFEEC8` |
| **2. Pebblecove Harbour** | Wet Slate `#6C7680` · Warm Sand `#EAD6B0` | Harbour Coral `#E4735D` · Seafoam `#7BC4B2` · Lighthouse Cream `#F9F4E8` | Coastal Scrub `#6D9C7E` · Atlantic Slate `#2E5B7A` | Buoy Red `#D95645` · Brass Lantern `#F0B944` | Crisp Sea-Blue `#CFE9F5` |
| **3. Mossglass Greenhouse** | Mossy Flagstone `#7D8F78` · Birch Bark `#EDE5D6` | Victorian Iron-Teal `#3A5F62` · Dewy Glass `#BCE8E4` | Deep Fern `#4D8E63` · Lichen `#A4C488` | Lantern Amber `#F7B84B` · Velvet Plum `#6B4E84` | Filtered Jade-Gold `#E8F4DC` |
| **4. Teapot Peak** | Highland Slate `#5A6E85` · Heather Soil `#877770` | Woollen Cream `#F4ECE0` · Stone Arch `#96999E` | Heather Lilac `#9A7AB0` · Highland Pine `#4E775D` | Windmill Ochre `#DFAC53` · Prism Pastel `#F4A8C4` / `#8DE0D4` | Alpine Periwinkle `#B8D5F2` |

---

## 3. Material & Shader Recipes

All world materials share a tiny library of **procedural 256×256 tileable micro-textures** generated once at startup (cached in memory, `< 1 MB` VRAM total, zero bloated image downloads):
1. **Painted Clay / Plaster:** Subtle hand-trowelled normal ripple + roughness `0.82–0.90`.
2. **Turned Timber:** Soft warm wood-grain diffuse modulation + roughness `0.68–0.78`.
3. **Glazed Ceramic / Enamel:** Smooth clear-specular sheen (`roughness: 0.24`, `metalness: 0.05`) with warm bevel rim-lighting.
4. **Brushed Copper / Brass:** Warm metallic (`metalness: 0.78`, `roughness: 0.30`) for Gran's backpack tank, kettle, workbench gears, and Pip's antenna.
5. **Wool / Felt (Animals & Cardigan):** Soft matte (`roughness: 0.96`) with subtle Fresnel fuzz rim-light so lambs, bunnies, and Maren's cardigan look huggably tactile.

### The Hero Shader: `WashableSurfaceMaterial`
Implemented as a single shared Three.js custom shader extension (`onBeforeCompile` on `MeshStandardMaterial` — **one single draw call per surface**, compiled once on startup):
- **Inputs:** Base handmade albedo + per-surface 2-channel `DataTexture` (`R = grime [0..1]`, `G = active foam/wetness [0..1]`) + `uGrimeType` uniform (`0=Roast`, `1=StickyGlaze`, `2=BakedCrust`, `3=TaffyVine`, `4=RoyalCrust`).
- **Organic Scalloped Edge:** High-frequency procedural simplex/value noise offsets the mask threshold (`smoothstep(0.42, 0.58, grime + noise * 0.14)`), producing crisp hand-painted gravy drips even on lightweight `64×64` textures!
- **Grime Appearance by Type:**
  - *Roast-Grime:* `#5C341E` base, `#9B5B2B` glossy specular (`roughness: 0.22`), warm amber Fresnel edge.
  - *Sticky Glaze:* `#B86D26` translucent amber-honey with animated slow specular wobble; turns creamy matte `#F3EFE4` when soaked by **Suds Cannon**.
  - *Baked Crust:* `#3E2417` cracked matte toffee (`roughness: 0.85`) with light tan fracture lines.
  - *Taffy-Vine:* `#73392D` braided glossy swirl with magenta-caramel rim highlight.
  - *Royal Crust:* Deep plum-chestnut `#4D2736` with golden oil-sheen iridescence.
- **Soapy Wash Frontier:** Where `0.15 < grime < 0.70` AND wetness `G > 0.1`, blends crisp airy **Mint-White Suds** (`#EFFDF8`) with subtle sparkling specular dots!
- **Fresh-Clean Wet Sheen:** Newly cleaned pixels (`grime == 0`, `G` decaying from `1 → 0` over 2.5 s) get a crisp wet glaze (`roughness` drops by `0.35`) and tiny star-glints.
- **Pip's Ping Highlight:** Uniform `uPingPulse [0..1]` gently outlines remaining dirty pixels (`grime > 0.25`) in warm glowing firefly gold (`#FFE066`) when the player taps Pip's Ping!

---

## 4. Hero Silhouettes & The Two Unmistakable Tea Cups

### Characters
- **Maren:** Sturdy toy-doll proportions (1.55 m world units tall). Berry-red knitted cardigan (`#C9524A`) over a pocketed buttercream apron (`#FFF6E2`), bright mustard rubber wellingtons (`#E6B038`), soft chestnut bun with a tiny sage ribbon. On her back: **Gran's Copper Backpack Washer** — chunky twin copper cylinders, curved pressure gauge needle, and a clear glass sloshing water chamber whose level & tint react to the equipped gadget!
- **Bram:** Slightly taller (1.72 m), gentle stoop, tweed sage-ochre waistcoat (`#93835E`), rolled cream shirtsleeves, slightly crooked round brass spectacles, red-checked tea towel tucked into his waistband, holding a clipboard or steaming mug.
- **Pip:** Compact 0.65 m tall hexagonal cream-enamel tea-caddy body (`#F5EBD6`), chamfered brass lid, two chunky dark-rubber wheels, one large expressive recessed amber dial-eye (dilates, squints deadpan, turns into a tiny heart in the Ending!), crooked masking-tape chest strip reading `PIP`, and a springy copper-whisk antenna that bobs with motion.

### Her Cup vs His Cup (Driven Directly from `src/data/personal.ts`)
Must be **instantly distinguishable in 0.2 seconds** from across the kitchen and in HUD icons — differing in **shape, height, proportion, handle geometry, colour, AND graphic motif**:
- **Her Cup — Mint-Green Bee Mug (`herCup`):**
  - Proportion: **Wide & stout** (`radius 0.058 m, height 0.088 m`).
  - Glaze: Pale glossy **mint green** (`#8ED6B8`) with a thick warm **cream ceramic lip** (`#FFF8E7`).
  - Handle: Chunky rounded **C/D-curve ceramic handle**.
  - Motif: Bold cheerful **yellow-and-charcoal painted bumblebee** (`#F4C430` / `#2D2926`) with tiny white wings on the front face.
- **His Cup — Tall Striped Tin Tankard (`hisCup`):**
  - Proportion: **Tall & narrow** (`radius 0.042 m, height 0.128 m` — nearly 1.5× taller and much slimmer!).
  - Glaze: Bold alternating **deep navy (`#233D63`) & warm ochre (`#E5A23C`) horizontal stripes** with a **chipped brushed-silver tin rim** (`#C9D0D6`).
  - Handle: Straight **boxy bent-metal camp handle**.
  - Motif: Tiny crookedly stuck silver-and-red **rocket decal** near the top stripe.

---

## 5. Lighting, Camera & iPad Pro Rendering Budgets

### Lighting & Atmosphere
- **Single Hero Sun:** One warm directional light (`#FFF4DE`, intensity `2.2`), shadow map `1024×1024` (`PCFSoftShadowMap`, bias tuned to zero acne), tight orthographic shadow box (`24 m × 24 m`) snapping to texel increments around Maren so shadows stay razor-clean without shimmer.
- **Hemisphere Bounce:** Sky `#D6EBFF` / Warm Ground `#C9A882` (intensity `1.05`) so shadowed faces stay rich and pastel — **never** pitch black.
- **Soft Distance Fog:** Warm horizon `FogExp2` matching each region's sky palette (`density 0.008–0.012`), blending island edges smoothly into sparkling turquoise-cream sea.
- **Baked Vertex Ambient Occlusion:** Ground contact rings, eaves, wall corners, and prop bases carry subtle warm-brown vertex-colour AO so everything sits solidly on the diorama without expensive screen-space SSAO.

### Camera Framing
- **Cosy Over-the-Shoulder / 3/4 Diorama Hybrid:** Default pitch `-28°`, distance `6.8 m` outdoors (`4.6 m` indoors in Kitchen & Shrines), smooth damped follow with smart wall-collision pull-in so walls never block Maren.
- **Precision Wash Zoom:** Holding Wash gently eases FOV / offset by ~8% toward the target reticle so aiming feels tactile without jarring cuts.

### Hard Performance Budgets (60–120 fps on iPad Pro Safari WebGL2)
| Metric | Target | Hard Ceiling | Enforcement |
|---|---|---|---|
| **Draw calls / frame** | `60 – 90` | `≤ 120` | Merge static region chunks; `InstancedMesh` for flora, pebbles, crops, bubbles, droplets |
| **Active triangles** | `45k – 80k` | `≤ 120k` | Chunk frustum culling + region visibility gating |
| **Per-frame JS allocations** | `0` | `< 1 KB` | Preallocated vector/matrix/raycast scratch pools + fixed-size particle ring buffers |
| **DPR (Retina scaling)** | `1.5 – 2.0` | Adaptive `1.15 – 2.0` | Dynamic DPR scaler trims resolution gently before frame rate dips or thermal spikes |
| **Shader programs** | `≤ 10` total | `≤ 14` total | Precompiled via `renderer.compile()` on splash screen — zero mid-game shader stalls |
| **Initial download size** | `< 15 MB` | `< 100 MB` | Procedural micro-textures + lean procedural/synthesized WebAudio + compact TS/Three.js bundle |

### UI Typography & Safe-Area Rules
- Warm rounded humanist sans-serif stack (`"Nunito", "Avenir Next Rounded", ui-rounded, system-ui, sans-serif`) for friendly storybook clarity at all 3 text-size settings (`100%`, `120%`, `140%`).
- Every touch target **`≥ 48 × 48 CSS px`** with `≥ 8 px` spacing.
- **Almanac Safe Zone (Browser Mode):** Keep top-left `[0, 0, max(124px, 109px + env(safe-area-inset-left) + 12px), max(54px, 41px + env(safe-area-inset-top) + 12px)]` 100% clear of all interactive buttons and status pills.
