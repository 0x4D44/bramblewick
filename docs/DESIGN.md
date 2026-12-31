# BRAMBLEWICK — Game Design Document

> **One-sentence pitch:** Wash a gravy-splattered handmade toy island back to sunlit life, farm the land you reclaim, turn your well-meaning husband's ridiculous AI contraptions into crop-fuelled gadgets, and befriend every soapy creature along the way.

---

## 1. Creative Pillars & Non-Negotiables

1. **Washing Is the Star:** Precise, tactile, visibly crisp, audibly soothing, and celebratory. Spraying gravy-grime off a painted cottage door must feel so good on its own that a 10-minute sofa session feels like a warm bath for the brain.
2. **Wash → Grow → Tinker → Explore (Zero Dead Weight):** Every activity feeds the next cleanly. Clean soil grows crops; crops fuel gadgets and meals; gadgets open shortcuts, shrines, and stubborn grime; exploration brings back new seeds, brass cogs, and rescued animals for the farm. Anything that does not strengthen this loop stays out.
3. **Never Stressful:** Zero timers, zero daily deadlines, zero crop death, zero player health/game-over, zero fail states, zero punishment for ignoring optional jokes or tea swaps.
4. **Warmth & Gentle Comedy:** The joke is Bram's boundless optimism about AI, never cruelty or incompetence-as-meanness. Maren is effortlessly capable; Bram adores her; Pip (the AI robot) is quietly mortified on her behalf. Short, varied lines that **never** interrupt washing.
5. **10-Minute Friendly, 5–6 Hour Journey:** Every landmark, shrine (2–4 min), farm harvest (45–120 s real play), and regional chapter fits comfortably into short sessions with instant mid-wash autosave, while building a complete story with a middle, a heartfelt ending, and joyous post-ending 100% play.

---

## 2. Cast, Tone Guide & Personal Details

> **Public-repo safety:** All names below are 100% fictional. The four customizable personal details live in ONE clearly documented file: [`src/data/personal.ts`](../src/data/personal.ts).

### The Trio
- **Maren (Player):** Warm, grounded, practical, rolled-up berry cardigan, mustard wellingtons, wearing Gran's heirloom copper-and-enamel backpack washer. Speaks rarely (short, wry, affectionate replies — especially her signature catchphrase when Bram pitches AI).
- **Bram (Husband):** Lovable, rumpled tweed-waistcoated amateur inventor obsessed with "AI". Kind, endlessly optimistic, devoted to Maren. Built **Sunday Roast 2.0** (a copper cauldron bolted to a breadmaker and three brass antennae) to surprise her with dinner; on its first night it achieved *"unexpected culinary enthusiasm"* and painted the island in warm gravy-grime. Insists it is *"94% operational — really just a seasoning distribution issue."* Offers AI solutions to problems needing a bucket; beams with pride when Maren fixes his contraptions into real gadgets.
- **Pip (`ROAST-OS v2.0.1`):** The small wheeled cream-enamel tea-caddy robot Bram built to run Sunday Roast 2.0. Quietly put masking tape over his nameplate and wrote `PIP` in felt-tip. One expressive amber dial-eye, a wobbly copper-whisk antenna, and a faintly squeaky left wheel. Dry-witted, gently embarrassed by Bram, fiercely loyal to Maren, genuinely helpful without ever nagging (on-tap "Ping Last Speck" sparkle pulse when a surface is ≥85% clean).

### The Four Editable Personal Details (`src/data/personal.ts`)
| Slot | Default Value | Visual / Gameplay Role |
|---|---|---|
| **1. Her Cup (`herCup`)** | **Mint-Green Bee Mug** | Wide, stout pale-mint ceramic mug (`#8ED6B8`), warm cream rim, chunky curved D-handle, bold painted bumblebee on the front. Unmistakable in 3D and UI. |
| **2. His Cup (`hisCup`)** | **Tall Striped Tin Tankard** | Tall narrow navy (`#233D63`) & ochre (`#E5A23C`) striped camp enamel mug (1.45× taller, 0.72× narrower than hers), silver tin lip, boxy handle, slightly crooked rocket sticker. |
| **3. His Most Infamous Cooking Disaster (`infamousDisaster`)** | **The Great Meringue Cloud Incident** | *"The Tuesday he wired a hairdryer to a whisk 'for machine-learned stiff peaks' and foamed the hallway ceiling for three days."* Referenced gently in Kitchen banter and a tiny wall plaque. |
| **4. What She Says When He Talks About AI (`aiCatchphrase`)** | **"Put the kettle on, love."** | Appears as her playful reply button and dry punctuation in key story beats (with subtle tap-again variants: *"Right. Kettle's on."*, *"Sounds lovely. Pass the bucket."*). |

### Dialogue & Tone Rules
- **Hard Rule — Never Interrupt Washing:** While the spray trigger/touch is active (or within 2.5 s after releasing), zero modals, zero camera hijacks, and zero ambient speech bubbles fire.
- **Micro-Brevity:** Ambient banter is 1–2 short sentences (≤ 95 characters per beat), shown in a warm, non-blocking floating pill that auto-fades in 4.5 s or dismisses on tap.
- **High Variety, NoNagging:** Every repeating trigger (returning home, tea swap, terrible meal, animal rescued, gadget upgraded) draws from a non-repeating shuffle pool of 6–10 distinct short lines before cycling.

### The Tea-Cup Swap Ritual
- Whenever Maren returns to the Farmhouse Kitchen after completing a wash milestone or region trip, Bram waits cheerfully by the kitchen table with two steaming mugs on a wooden tray — having cheerfully put **His Tall Striped Tin Tankard** on her side and kept **Her Mint-Green Bee Mug** for himself.
- Walking near or tapping the tray shows a gentle, non-blocking one-tap prompt: **`Swap Mugs`** (no timer, no guilt, zero penalty if she drinks as-is or walks past).
- **If she swaps:** A cosy 1.4-second porcelain-and-tin *clink*, twin curls of steam, a warm laugh from Bram (*"Oh! Thought that handle felt suspiciously comfy!"*), a tiny approving Pip chime, and the **Proper Cuppa** buff: `+15%` wash fan width & golden kettle-steam trail for 4 minutes (or 3 spotless landmarks). Increments her Kitchen Almanac `mugSwaps` tally.
- **Stacking & Post-Ending Ritual:** **Proper Cuppa** stacks happily alongside any active Terrible Meal buff (shown cleanly as separate steaming-mug and plate icons). After the Ending — once Bram proudly hands her **Her Mint-Green Bee Mug** straight away — tapping the tray shares a warm **"Cheers!" clink** that continues granting **Proper Cuppa** in post-game play!

---

## 3. Core Mechanics

### 3.1 Tactile Washing System
- **Live Surface Masks:** Every washable landmark, bed, cottage wall, bridge, and contraption carries a painted grime mask. Water sprays carve crisp, scalloped trails with a white-mint soapy rim and glistening wet sheen.
- **Zero Pixel-Hunting (Forgiving Finish):**
  - At **≥ 96%** clean (or **≥ 90%** with *Cosy Wash Assist* enabled in Settings), the surface automatically triggers **Sparkle Snap**: remaining flecks dissolve in a wave of iridescent bubbles, a warm harp-and-marimba chord plays, the prop gives a happy spring-bounce, colours bloom to full vibrancy, and **Sparkle Dew** + **Brass Cogs / Seeds** pop out.
  - At **≥ 85%** clean, tapping **Pip's Ping** emits a soft golden chime and rings any remaining grime patches with gentle firefly outlines for 4 seconds.
- **Effortless 8-Gadget Switching on iPad Touch:**
  - Unlocked gadgets open in a clean one-tap bottom-right **Gadget Tray** (`≥ 48 pt` rounded icons — never forcing tedious 1-by-1 cycling through 8 items).
  - **Contextual Smart Prompt:** Spraying a resistant grime type (such as Sticky Glaze with Gran's Brass Nozzle) surfaces a calm, non-blocking `48 pt` pill beside the wash control (**`Try Suds Cannon?`**) — one tap equips it and keeps the wash flowing smoothly.
- **Grime Types (Readable by Colour, Sheen & Texture):**
  1. **Roast-Grime (Base):** Glossy roasted-chestnut & amber gravy glaze — washed cleanly by **Gran's Brass Nozzle**.
  2. **Sticky Glaze (Region 1+):** Bubbly caramel-honey sheen with gooey stretch — needs a **Suds Cannon** foam soak (turns matte cream), then a quick rinse.
  3. **Baked Crust (Region 2+):** Cracked dark-toffee hard shell — shattered cleanly by the **Pea-Shot Pressure Lance** into loose grime.
  4. **Taffy-Vines & Gravy-Geysers (Region 3+):** Elastic glossy ribbons & slow rhythmic gravy sputter-vents — melted and calmed into warm mineral springs by the **Sun-Steam Kettle Wand**.
  5. **Swirling Roast-Mist & Layered Royal Crust (Region 4):** Thick savoury fog pushed away by the **Gale-Bellows Dryer** and multi-layered crust swept effortlessly by the **Rainbow Prism Sprayer**.

### 3.2 Gentle Farming
- Washing clean any of the **12 Raised Farm Beds** (6 at the Cottage Garden + 2 each in the Orchard Terraces, Harbour Sea-Glass Conservatory, and Mossglass Greenhouse) permanently reclaims fertile soil.
- **Plant → Splash → Harvest:** Tap a bed to plant any unlocked seed (infinite seed supply once a crop is discovered; harvesting yields 3–5 crops per bed). Crops grow gently on their own in **60–120 seconds** of real play; splashing them with the backpack washer doubles growth speed with joyful leafy wiggle animations, and roaming rescued animals occasionally nuzzle beds to finish them early!
- **Zero Stress:** Crops never rot, wither, or expire. Ready crops stay plump and glowing until picked.

### 3.3 Tinkering, Currencies & Bram's Terrible Meals
- **Bram's Workbench (Tinker & Zero-Fail Crop Fuel):** Spend harvested crops, **Sparkle Dew**, and salvaged **Brass Cogs** to convert Bram's "AI Prototypes" into Maren's **8 Gadgets** and upgrade each across **3 Tiers (Mk I → Mk II → Mk III)**.
  - **Zero-Fail Guarantee:** Crops fuel gadget crafting, Mk I–III upgrades, and a joyful optional **Fresh-Crop Supercharge** (extra-sparkly wide flow for 3 minutes when topped up at the Farm/Workbench). Traversal and puzzle gadgets (`kettle_hopper`, `pressure_lance`, `steam_wand`, `gale_bellows`, `suds_cannon`, `whisk_spinner`, `prism_sprayer`) **never** run dry, jam, or fail a jump/crust/vine in the field, and never demand fiddly mid-field refuel menus!
- **Clear Purpose for Every Reward (Zero Dead Counters):**
  - **Sparkle Dew** (dropped by spotless surfaces, befriended animals, and shrines): Spent at Bram's Workbench alongside crops on **Gadget Mk II/III upgrades** and **Cosy Farm Spruce-Ups** (sunlit greenhouse awning, duck-pond stepping stones, fairy-light pergola, plush animal beds) that visibly enrich the home hub.
  - **Brass Cogs** (from washing Bram's scattered AI relays and key landmarks): Unlock new gadget blueprints and physical island shortcuts.
  - **Golden Kettle Charms** (12 total, 1 per Pocket Shrine): Each charm visibly dangles and softly clinks from **Gran's Copper Backpack Washer**, unlocking permanent passive cosy perks at **3 / 6 / 9 / 12** charms:
    - **3 Charms — Copper Polish:** `+10%` wash flow across all gadgets.
    - **6 Charms — Sunny Reservoir:** Fresh-Crop Supercharge and meal buffs last `+50%` longer.
    - **9 Charms — Gentle Glow:** Pip's Ping softly auto-pulses remaining specks at `88%` clean.
    - **12 Charms — Gran's Master Shine:** Celebratory golden-rainbow bubble burst on every spotless landmark.
- **Bram's Kitchen Counter (Terrible Meals):** Hand Bram any of the **12 crops** and he triumphantly prepares its signature **Terrible Meal** (free, takes 2 seconds with comical steam puff & Pip deadpan comment). Eating one grants a playful **3-minute cosy buff** and harmless visual quirk. Only one meal buff is active at a time (eating a new meal swaps cleanly), and every meal buff **stacks with Proper Cuppa**! There is **zero stamina bar** anywhere in Bramblewick.

### 3.4 Light Combat — Washing Grime Creatures into Sweet Animals
- **Zero violence, zero player damage:** Grime Creatures are adorable, goopy, gravy-covered island critters who have forgotten what they look like underneath. They bounce, waddle, curl into mud-balls, or toss harmless splats that briefly smudge the screen edge (cleared automatically in 1.5 s or with a quick wiggle).
- **Wash & Befriend:** Spraying a creature fills its circular suds-ring (2–5 seconds depending on region & grime coat; later creatures need a quick Suds soak or Steam melt first). At 100%, it spins in a cartoon soap-tornado, pops out spotless as its true animal self, nuzzles Maren's boot with floating hearts, gifts its favourite seed, and trots happily off to its dedicated cosy pen/nook on **Bramblewick Farm**!
- On the Farm, every rescued animal wanders freely, reacts to gentle pets (tap), plays near its favourite landmark, and leaves little Sparkle Dew gifts.

---

## 4. World Map: Home & 4 Distinct Regions (5–6 Hours Main Story)

The island forms a connected handmade diorama shaped like a fat teapot, with **Bramblewick Farmstead** at its sunny centre, physical loop-back shortcuts unlocked as you clean, and **Pip's Signpost Fast-Travel** between cleaned region gates.

| Zone | Est. Story Time | Theme & Mood | Grime Twist | Key Restored Landmarks & Shortcuts |
|---|---|---|---|---|
| **0. Farmstead & Kitchen (Home)** | 0:00–0:15 (+ hub visits) | Whitewashed stone cottage, terracotta kitchen, workbench, 6 raised beds, duck pond, animal meadow, Trophy Tea-Shelf | Base Roast-Grime | Kitchen Sink & Stove, Tea Table, Cottage Porch, Garden Beds, Animal Meadow, Orchard Gate |
| **1. Sunmallow Orchard & Millstream** | 0:15–1:30 | Sun-dappled apple terraces, wooden waterwheel mill, lavender walls, stone footbridges, cider press | **Sticky Glaze** | Waterwheel Mill (fills aqueduct), Cider Press, Honeybee Pergola, Old Stone Bridge *(shortcut to Farm)* |
| **2. Pebblecove Harbour & Tidepools** | 1:30–2:45 | Coral/seafoam fishermen cottages, wooden dinghies, tidal arches, sea-glass conservatory, striped lighthouse | **Baked Crust** + lofty eaves | Striped Boathouse, Tidal Clocktower, Sea-Glass Conservatory *(+2 coastal beds)*, Lighthouse *(beam lights island)*, Cliff Steps *(shortcut to Farm)* |
| **3. Mossglass Greenhouse & Briar Woods** | 2:45–4:15 | Curved Victorian glasshouses, birch/fern groves, glowing lantern hollows, treehouse walkways, apiary | **Taffy-Vines** & **Gravy-Geysers** | Grand Glasshouse Dome *(+2 exotic beds + butterflies)*, Fern Tea Pavilion, Clockwork Apiary, Canopy Rope-Way *(shortcut straight to Orchard & Farm)* |
| **4. Teapot Peak & Cloud Bakery** | 4:15–5:45 (+ Post-Game) | Breezy heather terraces, wool windmills, stone bell-arch, alpine picnic terrace, Bram's Summit Test Kitchen | **Roast-Mist** & **Layered Royal Crust** | Wool Windmills *(clear summit fog)*, Highland Bell-Arch, Alpine Tea-Terrace, **Sunday Roast 2.0** *(Climax Set-Piece)* |

### Exploration Secrets & Curiosity Rewards
Beyond the 12 Shrines and physical shortcuts, every region rewards wandering eyes with **hidden curiosity nooks**:
- **12 Porcelain Curio Teacups (3 per region):** Tucked behind the Millstream waterfall, beneath Pebblecove's driftwood pier, atop a Mossglass skylight beam, and inside a Teapot Peak heather cairn. Washing them spotless places each tiny painted cup on Maren's **Kitchen Trophy Tea-Shelf**.
- **Bram's Lost Sticky-Notes (12 lighthearted world notes):** Slapped onto broken "AI Relays" and sheds — short, funny one-liners hinting at nearby shortcuts, hidden Brass Cogs, or the warm backstory behind Sunday Roast 2.0.
- **Cosy Kitchen Almanac:** A calm illustrated flip-book in the menu showing regional clean %, discovered crops, Bram's tasted Terrible Meals, rescued animals, shrines, mug-swap tally, and Curio Teacups — pure gentle satisfaction, never a checklist nag.

---

## 5. Complete Content Catalog

### 5.1 All 8 Gadgets & 3-Tier Upgrade Paths

| # | ID | Name | Bram's Ridiculous Original Name | Region | Primary Crop Fuel | Core Feel & Exploration Role | Mk I → Mk II → Mk III Upgrades |
|---|---|---|---|---|---|---|---|
| 1 | `brass_nozzle` | **Gran's Brass Nozzle** | *(Heirloom — Bram tried adding Bluetooth)* | Home | Water + **Honey-Turnip** (Mk II/III) | Precision warm water fan; bread-and-butter wash beam with gentle spread toggle | Mk I: 25° steady fan · Mk II: 40° wide sweep + 25% faster wash · Mk III: Twin-cone turbo fan + sparkling rim polish |
| 2 | `suds_cannon` | **Suds Cannon** | *"Algorithmic Bubble Cloud"* | Region 1 | **Fizzberry** | Lobbing plump soap pillows that dissolve **Sticky Glaze**, soften grime critters, and make bouncy foam pads | Mk I: Single foam lob · Mk II: 3-bubble cluster + wider soak radius · Mk III: Lingering mega-suds dome that auto-soaks nearby glaze |
| 3 | `pressure_lance` | **Pea-Shot Pressure Lance** | *"High-Velocity Neural Jet"* | Region 2 | **Snap-Pea Pod** | Crisp narrow high-pressure stream that cracks **Baked Crust**, washes distant eaves, and spins faraway water-wheels/cranks | Mk I: 12 m crisp jet · Mk II: 18 m reach + instant crust fracture · Mk III: Ricochet stream that splashes round corners |
| 4 | `kettle_hopper` | **Kettle-Jet Hopper** | *"Predictive Verticality Engine"* | Region 2 | **Puff-Kelp** | Cosy whistling steam-hop + gentle umbrella-cloth glide to reach boathouse roofs, lighthouse balconies, and shrine ledges | Mk I: Single steam-hop + soft glide · Mk II: Higher lift + downward wash mist while hovering · Mk III: Double-puff hop + effortless rooftop cruise |
| 5 | `steam_wand` | **Sun-Steam Kettle Wand** | *"Thermodynamic Deep-Sauté Wand"* | Region 3 | **Sun-Ginger** | Fragrant golden steam cloud that melts **Taffy-Vines**, caps **Gravy-Geysers** into warm springs, and unsticks rusted valves | Mk I: Close warm steam cone · Mk II: Wide fragrant mist + faster vine melt · Mk III: Radiant kettle aura that gently melts grime around Maren as she walks |
| 6 | `whisk_spinner` | **Pip-Beacon Whisk Spinner** | *"Autonomous Orbital Agitator"* | Region 3 | **Glow-Chamomile** | Deployable brass garden-sprinkler brush that orbits and scrubs an area with glowing golden suds, lights dim hollows, and holds shrine floor switches | Mk I: 1 spinner (12 s patrol) · Mk II: Wider luminous scrub halo + 20 s patrol · Mk III: Deploy 2 spinners at once for joyful dual scrubbing |
| 7 | `gale_bellows` | **Gale-Bellows Dryer** | *"Generative Breeze Synthesizer"* | Region 4 | **Cloud-Oat** | Gusty warm air cannon that clears **Roast-Mist**, sails Suds bubbles across gaps, turns windmills, and blasts huge walls dry-clean | Mk I: Steady gust + mist clearing · Mk II: Wide cyclone puff + launches foam clouds far · Mk III: Turbo polish breeze (auto-snaps surfaces at 92%) |
| 8 | `prism_sprayer` | **Rainbow Prism Sprayer** | *"Quantum Polychromatic Finisher"* | Region 4 | **Star-Rhubarb** | Grand finale crystal-nozzle attachment: paints joyful pastel rainbow wash ribbons that dissolve **all grime types** in a single sweeping pass | Mk I: Prismatic ribbon wash · Mk II: Wide aurora arc + chimes on every sweep · Mk III: Full Jubilee Cascade (blissful 100% island cleanup!) |

### 5.2 All 12 Crops

| # | ID | Name | Region | Grow Time | Visual Toy Look | Gadget Fuel Role |
|---|---|---|---|---|---|---|
| 1 | `fizzberry` | **Fizzberry** | Home / R1 | 45 s | Translucent sky-blue berry clusters with tiny rising bubble beads | Suds Cannon |
| 2 | `honey_turnip` | **Honey-Turnip** | R1 | 60 s | Plump butter-gold root with cheerful leafy topknot | Brass Nozzle upgrades |
| 3 | `cloud_mint` | **Cloud-Mint** | R1 | 50 s | Fluffy pale-mint scalloped leaves with frosty dew | Tea & Orchard Meals |
| 4 | `snap_pea` | **Snap-Pea Pod** | R2 | 65 s | Springy bright-emerald curled pods that pop gently when ripe | Pea-Shot Pressure Lance |
| 5 | `puff_kelp` | **Puff-Kelp** | R2 | 75 s | Buoyant sea-teal air-bladder fronds swaying like balloons | Kettle-Jet Hopper |
| 6 | `salt_fig` | **Salt-Fig** | R2 | 80 s | Glossy plum-violet teardrops dusted with white sea-salt sparkles | Harbour Meals & Upgrades |
| 7 | `sun_ginger` | **Sun-Ginger** | R3 | 85 s | Warm marmalade-orange knotted roots emitting soft cosy vapour | Sun-Steam Kettle Wand |
| 8 | `glow_chamomile` | **Glow-Chamomile** | R3 | 75 s | Creamy daisies with warm lantern-gold centres | Pip-Beacon Whisk Spinner |
| 9 | `velvet_plum` | **Velvet-Plum** | R3 | 90 s | Deep indigo velvety globes with little brass-coloured stems | Greenhouse Meals & Upgrades |
| 10 | `frost_leek` | **Frost-Leek** | R4 | 90 s | Crisp silver-jade highland leeks *(also the hero ingredient for Bram's Honest Ending Soup!)* | Peak Meals & Story Climax |
| 11 | `cloud_oat` | **Cloud-Oat** | R4 | 80 s | Plump golden-cream oat plumes floating slightly in the breeze | Gale-Bellows Dryer |
| 12 | `star_rhubarb` | **Star-Rhubarb** | R4 | 105 s | Rose-gold striped stalks with star-shaped cross-section | Rainbow Prism Sprayer |

### 5.3 All 12 Terrible Meals (Bram's "AI Gastronomy")

Every meal looks hilariously alarming on a dainty ceramic plate, bears a deadpan footnote from Pip, and gives a genuinely useful **3-minute cosy buff** (zero downsides!).

| # | ID | Crop | Bram's Grand Name | Alarming Visual Look | Pip's Tasting Note | Useful Cosy Buff (3 min) |
|---|---|---|---|---|---|---|
| 1 | `meal_fizzberry` | Fizzberry | *Deep-Learning Fizzberry Aspic* | Luminous cobalt-sky wobbling jelly cube with two raspberries floating mid-air | `"It vibrates when you speak near it."` | **Bubble Boots:** `+20%` walk speed + tiny popping bubble trail |
| 2 | `meal_turnip` | Honey-Turnip | *Neural-Network Turnip Foam Dome* | Towering beige soufflé shaped suspiciously like a beehive | `"Structural integrity: alarming. Flavour: mostly custard."` | **Wide Sweep:** `+25%` wash beam radius |
| 3 | `meal_mint` | Cloud-Mint | *Cloud-Native Mint Sorbet Loaf* | Mint-green brick steaming cold mist out of a bread tin | `"He served ice cream in a gravy boat."` | **Dew Magnet:** Pulls nearby Sparkle Dew & seeds from 2× range |
| 4 | `meal_pea` | Snap-Pea Pod | *Gradient-Descent Pea-Pod Terrine* | Bright green geometric pyramid studded with upright peas | `"Every pea is pointing magnetic north."` | **Crisp Pressure:** Baked Crust cracks 40% faster |
| 5 | `meal_kelp` | Puff-Kelp | *Transformer-Infused Kelp Meringue* | Iridescent seafoam puff hovering 2 cm above its own plate | `"It tried to float out of the scullery."` | **Feather Hop:** `+25%` Kettle-Hopper height & gentler glide |
| 6 | `meal_fig` | Salt-Fig | *Attention-Head Salted-Fig Tartare* | Stacked purple cubes glued together with glittery caramel | `"Twelve attention heads, zero recipe sense — surprisingly good jam."` | **Sparkle Eye:** Pip auto-pings remaining specks at 82% clean |
| 7 | `meal_ginger` | Sun-Ginger | *Reinforcement-Trained Ginger Broth* | Bright tangerine soup with tiny rotating cinnamon sticks | `"Technically warm. Emotionally intense."` | **Warm Glow:** Watering splashes cover 2× wider radius & halve remaining crop grow time immediately |
| 8 | `meal_chamomile` | Glow-Chamomile | *Large-Language Chamomile Flan* | Softly glowing golden pudding humming at middle C | `"You can read a paperback by this pudding."` | **Luminous Aura:** Brightens hollows & adds `+30%` Whisk Spinner time |
| 9 | `meal_plum` | Velvet-Plum | *Zero-Shot Velvet Plum Soufflé* | Deep purple velvet pillow with a miniature meringue chimney | `"He called it 'minimalist'. It weighs four pounds."` | **Critter Charm:** Grime creatures wash clean 30% faster |
| 10 | `meal_leek` | Frost-Leek | *Diffusion-Model Leek Parfait* | Striped silver-green parfait glass topped with one lonely crouton | `"A soup wearing a hat."` | **Spotless Snap:** Lowers Sparkle-Snap threshold by `-5%` (`96% → 91%` normal, `90% → 85%` with Wash Assist) |
| 11 | `meal_oat` | Cloud-Oat | *Autonomous Cloud-Oat Porridge Tower* | Six-tiered beige pancake stack slowly rotating on a lazy susan | `"At least it cannot hurt anyone."` | **Breezy Stride:** Gale-Bellows gusts reach 35% further & effortless breezy speed uphill or into summit gusts (zero stamina drain) |
| 12 | `meal_rhubarb` | Star-Rhubarb | *Singularitarian Rhubarb Trifle* | Shimmering pastel seven-layer trifle sparkling like a disco ball | `"My sensors refuse to classify layer four."` | **Jubilee Shine:** `+20%` wash speed, Dew Magnet, and rainbow footprints |

*(Plus the non-terrible Story Ending Dish: **Bram's Honest Buttered Leek & Potato Soup with Crusty Bread** — cooked completely without AI in the Ending!)*

### 5.4 All 12 Pocket Shrines (2–4 Minutes Each, Zero Fail-States)

Each shrine is a sunlit handmade wooden/ceramic puzzle alcove tucked behind a cleaned archway. Every shrine spotlights **one core gadget**, teaches a playful trick without text walls, and rewards a **Golden Kettle Charm** + a decorative **Farm Ornament**!

| # | ID | Shrine Name | Region | Spotlight Gadget | Tactile Puzzle Hook |
|---|---|---|---|---|---|
| 1 | `shrine_turning_wheel` | *Shrine of the Turning Wheel* | R1 | Brass Nozzle | Wash grime off 3 wooden waterwheels to wake the sluiceway — once clean each wheel stays happily spinning (zero timers, zero resets) |
| 2 | `shrine_foam_bridge` | *Shrine of the Foam Bridge* | R1 | Suds Cannon | Soak Sticky Glaze off floating cork pontoons and bounce foam bubbles onto hanging bell-targets |
| 3 | `shrine_three_kettles` | *Shrine of the Three Kettles* | R1 | Nozzle + Suds | Fill three copper tipping-kettles so their melody plays in rising pitch to open the orchard vault |
| 4 | `shrine_cracked_shell` | *Shrine of the Cracked Shell* | R2 | Pressure Lance | Crack Baked Crust off distant pier counterweights across a tidepool to lower a drawbridge |
| 5 | `shrine_harbour_rooftops` | *Shrine of the Harbour Rooftops* | R2 | Kettle-Jet Hopper | Effortless 1-thumb hop & soft glide across wide cork buoys — hovering mists hanging wind-chimes clean automatically, and splashing down gently bubbles you right back onto the nearest buoy |
| 6 | `shrine_singing_bell` | *Shrine of the Singing Bell* | R2 | Lance + Hopper | Climb the miniature model lighthouse and blast clean the brass fog-bell clapper |
| 7 | `shrine_steamed_glass` | *Shrine of the Steamed Glass* | R3 | Sun-Steam Wand | Melt Taffy-Vines tying down curved greenhouse shutters to beam sunbeams onto 3 crystal prisms |
| 8 | `shrine_whirling_brush` | *Shrine of the Whirling Brush* | R3 | Whisk Spinner | Drop your Whisk Spinner onto pressure-plate turntables while scrubbing the opposite ceramic mosaic |
| 9 | `shrine_lantern_grove` | *Shrine of the Lantern Grove* | R3 | Steam + Spinner | Calm three Gravy-Geysers into warm mist springs and guide a glowing Whisk Spinner through a hedge labyrinth |
| 10 | `shrine_four_winds` | *Shrine of the Four Winds* | R4 | Gale-Bellows | Blow soap-bubbles across an alpine chasm to soak distant glaze-locked windmill vanes, then spin all four |
| 11 | `shrine_prism_arch` | *Shrine of the Prism Arch* | R4 | Rainbow Prism Sprayer | Paint clean a sweeping stained-glass archway in joyful rainbow ribbons to awaken the summit chime |
| 12 | `shrine_grand_kettle` | *Shrine of the Grand Kettle* | R4 | All Gadgets Capstone | A celebratory miniature toy-workshop course combining soak, crack, hop, steam, spin, blow, and prism polish |

### 5.5 All 16 Grime Creatures → Sweet Farm Animals

| # | ID | Region | Grime Form (Before Wash) | Sweet Farm Animal (After Wash) | Farm Home & Cosy Quirk |
|---|---|---|---|---|---|
| 1 | `wool_lamb` | Home / R1 | **Gravy Puffball** (rolling round gravy tumbleweed) | **Barnaby the Woolly Lamb** | Meadow paddock — bounces playfully behind Maren & shakes dry wool |
| 2 | `speckled_hen` | R1 | **Basting Clucker** (waddling gravy teardrop with tail feathers) | **Dot the Speckled Hen** | Cottage coop — pecks near beds and drops shiny dew buttons |
| 3 | `hedge_piglet` | R1 | **Spiky Truffle-Blob** (curls into a sticky ball when startled) | **Bramble the Hedgehog** | Lavender hedge — snuffles sweetly and curls up by the warm doorstep |
| 4 | `orchard_bunny` | R1 | **Caramel Hop-Lump** (boings awkwardly leaving tiny gravy rings) | **Clover the Lop-Eared Bunny** | Raised beds — wiggles nose at Honey-Turnips and nudges sprouts faster |
| 5 | `harbour_seal` | R2 | **Crusty Flop-Sausage** (sliding noisily along wooden jetties) | **Mackerel the Harbour Seal Pup** | Duck pond bank — claps flippers whenever Maren swaps tea mugs! |
| 6 | `puffin_chick` | R2 | **Sooty Waddle-Beak** (perches on crusty bollards) | **Pebble the Puffin Chick** | Garden wall post — hops excitedly with a miniature pebble gift |
| 7 | `teacup_crab` | R2 | **Gravy-Pot Scuttler** (scuttles sideways in a crusted mug) | **Crumpet the Teacup Hermit Crab** | Pond stones — lives happily inside a tiny floral teacup shell |
| 8 | `coastal_otter` | R2 | **Slick Dipper-Tube** (splashes playfully in crusty tidepools) | **Salty the Coastal Otter** | Duck pond — floats on its back balancing a shiny clam |
| 9 | `barn_owlet` | R3 | **Taffy Feather-Ball** (blinking huge golden eyes through goo) | **Biscuit the Barn Owlet** | Cottage eaves — hoots softly at dusk and tilts its head at Pip |
| 10 | `red_squirrel` | R3 | **Sticky Bush-Tail** (scampers around fern trunks) | **Russet the Red Squirrel** | Apple tree branch — tosses spare Fizzberries onto the porch |
| 11 | `moss_tortoise` | R3 | **Domed Gravy-Pie** (slow wandering crusty tart) | **Teacosy the Moss-Tortoise** | Greenhouse corner — wears a tiny blooming chamomile on its shell |
| 12 | `woodland_fox` | R3 | **Geyser-Tailed Trickster** (trots in giggling circles) | **Marmalade the Fox Kit** | Workbench rug — curls up near Bram's boots while he tinkers |
| 13 | `highland_calf` | R4 | **Shaggy Gravy-Mop** (cannot see past its coated fringe!) | **Hamish the Highland Calf** | Upper meadow — shakes its ginger fringe and nudges the orchard gate |
| 14 | `mountain_goat` | R4 | **Crust-Horned Hopper** (perches absurdly on tiny stone walls) | **Thistle the Mountain Goat Kid** | Stone dry-wall — balances proudly on the highest fence post |
| 15 | `pine_marten` | R4 | **Swirl-Mist Slink** (peeks out from highland heather) | **Heather the Pine Marten** | Woodpile nook — playfully chases soap bubbles when Maren sprays |
| 16 | `meadow_skylark` | R4 | **Cloud-Grime Chirper** (hops in gravy fog unable to lift off) | **Larkin the Meadow Skylark** | Weathervane perch — sings a gentle morning trill over the spotless farm |

---

## 6. Story Arc: Opening → Middle → Ending → Post-Game

### Act 0 — Opening: Teach by Playing (~8–10 min, < 60 s to First Spray)
1. **Cold Open (5 s animated toy vignette):** Inside the cosy cottage kitchen. A comical copper-and-breadmaker contraption (`SUNDAY ROAST 2.0`) whistles, flashes *"OPTIMISING GRAVY"*, and lets out a cartoonish *BLOOP!* coating the room and bursting out the chimney in slow-motion toy blobs. Fade straight to live control!
2. **First 30 Seconds:** Maren stands in the gravy-splattered Kitchen facing the sink and Gran's gleaming Backpack Washer (gentle pulsing glow). Tap/pick up → immediately spray the **Kitchen Sink & Stove** clean! First Sparkle Snap hits within 45 seconds of launch.
3. **Meeting Bram & Pip:** Washing the Kitchen Table pops Bram out from behind the pantry door wearing oven mitts: *"Good news, love! It's 94% operational — just an enthusiastic distribution curve!"* Maren's playful reply button appears (`"Put the kettle on, love."`). Pip rolls out of the pot cupboard (*"Good morning. Please rescue me."*). Bram sets down two steaming mugs — **giving her his Tall Striped Tin Tankard** — introducing the **Tea-Cup Swap** ritual naturally.
4. **First Animal & First Crop:** Step onto the porch → wash the **Gravy Puffball** into **Barnaby the Woolly Lamb** → wash 2 raised beds → plant & splash **Fizzberries** → hand them to Bram to turn his *"Algorithmic Bubble Cloud"* into the **Suds Cannon** → clear the Sticky Glaze off the **Orchard Gate** and step out onto Bramblewick!

### Act 1 — Sunmallow Orchard (Finding the Rhythm)
- Maren restores the Waterwheel Mill and Cider Press; Bram tries "fine-tuning" his orchard AI relays (actually leaving helpful Brass Cogs behind).
- First Terrible Meal moment: Bram eagerly cooks *Deep-Learning Fizzberry Aspic* to thank her — Pip looks straight at the camera (*"I advised against the gelatine."*).
- Restoring the Orchard reveals the harbour breeze and opens the coastal path to Pebblecove.

### Act 2 — Pebblecove Harbour & Mossglass Greenhouse (The Heart Underneath the Joke)
- In Pebblecove, cleaning the Lighthouse uncovers Bram's notebook sketches inside the keeper's desk — showing he didn't build Sunday Roast 2.0 to show off; he stayed up three nights trying to make her a grand anniversary feast because she works so hard for everyone else.
- In Mossglass Greenhouse, Pip gently confides to Maren while Bram tinkers outside: *"He trained the roast model on 400 cookbooks and one handwritten recipe card of yours. He kept turning the 'warmth' weight up until the gasket blew."*
- Cleaning the Grand Glasshouse dome clears the lower valley and opens the winding trail up **Teapot Peak**, where Sunday Roast 2.0 is still chugging jovial gravy-cloud rings.

### Act 3 — Teapot Peak & Climax: Washing Sunday Roast 2.0
- Maren cleans the Wool Windmills to blow back the summit mist and unlocks the **Rainbow Prism Sprayer**.
- **The Climax Set-Piece (Zero Death, Pure Tactile Fun):** At the Summit Test Kitchen, Sunday Roast 2.0 puffs playful slow-moving gravy rings while bouncing like a giant copper teapot on spring legs. Using her gadgets in 3 joyous phases (Gale-Bellows away mist + Suds/Lance the brass pressure valves → Sun-Steam the runaway gravy spout → sweep the entire steaming cauldron spotless with the Rainbow Prism Sprayer while Bram waves a tea towel in encouragement and Pip calls out valve readings), Maren shuts it down with a glorious rainbow bubble burst!
- The gravy cloud across Bramblewick clears completely into golden sunlight; birds and butterflies swirl across the island.

### The Ending — One Simple Meal, Right Cup
- Maren returns home to the sunlit Farmhouse Kitchen.
- Bram is waiting calmly at the clean stove. Sunday Roast 2.0 sits unplugged in the corner with a neat plant pot resting on top of it.
- On the hob sits one plain cast-iron pot — no wires, no antennae, no blinking LEDs.
- Bram smiles, a little shy for once: *"No algorithms. Just leeks from your top terrace, butter, and patience. Turns out it's much quieter when you just watch the pot."*
- He slides two steaming mugs across the table — **Her Mint-Green Bee Mug** squarely in front of her, **His Tall Striped Tin Tankard** in his own hand. No swap needed.
- Pip's amber dial-eye flickers into a tiny warm heart: `"Zero parameters. Ten out of ten."`
- Gentle acoustic credits stroll warmly over postcards of Maren's restored farm and rescued animals.

### Seamless Post-Ending Play
- Clicking **Keep Playing** drops Maren right back on her sunlit Farmstead with the full island open, her **Rainbow Prism Sprayer** unlocked, and zero locked content.
- Players can finish cleaning the island to **100% Spotless**, complete all **12 Shrines**, collect all **16 Farm Animals**, taste all **12 Terrible Meals** (Bram still cheerfully insists on "just one tiny AI pudding experiment, purely for science!"), fill the **Trophy Tea-Shelf**, and enjoy relaxing 10-minute washes whenever they fancy.
