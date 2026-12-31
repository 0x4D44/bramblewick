import * as THREE from 'three';
import type { CookingDisasterSpec, CupPersonalSpec } from '../data/personal';

/**
 * Deterministic PRNG (Mulberry32) so every procedural texture is crisp,
 * repeatable across sessions, and requires zero external image downloads.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface CanvasSurface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

function createCanvas2D(width: number, height: number): CanvasSurface | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    return { canvas, ctx };
  } catch {
    return null;
  }
}

function createFallbackTexture(hex: string, srgb = true): THREE.DataTexture {
  const c = new THREE.Color(hex);
  const data = new Uint8Array(4 * 4);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  for (let i = 0; i < 4; i += 1) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, 2, 2, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  srgb = true,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface KitchenTextureLibrary {
  /** Tiny 2x2 opaque white texture so non-textured PBR materials share 1 GPU shader program. */
  readonly whitePixel: THREE.Texture;
  readonly plasterWall: THREE.Texture;
  readonly plasterBump: THREE.Texture;
  readonly terracottaFloor: THREE.Texture;
  readonly terracottaBump: THREE.Texture;
  readonly sageWood: THREE.Texture;
  readonly butcherBlock: THREE.Texture;
  readonly hammeredCopper: THREE.Texture;
  readonly copperBump: THREE.Texture;
  readonly ceramicGlaze: THREE.Texture;
  readonly stoneHearth: THREE.Texture;
  readonly checkeredTeaTowel: THREE.Texture;
  readonly braidedRug: THREE.Texture;
  readonly pipNameplate: THREE.Texture;
  readonly meadowGrass: THREE.Texture;
  readonly gardenSoil: THREE.Texture;
  readonly cobbleStone: THREE.Texture;
  readonly softParticle: THREE.Texture;
  readonly sparkleParticle: THREE.Texture;
  createPersonalCupTexture(spec: CupPersonalSpec): THREE.Texture;
  createDisasterPlaqueTexture(spec: CookingDisasterSpec): THREE.Texture;
  dispose(): void;
}

/**
 * Generates and caches Bramblewick's handmade painted-clay, turned-wood,
 * brushed-copper, and speckled-enamel procedural textures (< 1 MB total VRAM).
 */
export function createKitchenTextureLibrary(): KitchenTextureLibrary {
  const owned: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(tex: T): T => {
    owned.push(tex);
    return tex;
  };

  const whitePixel = track(createFallbackTexture('#FFFFFF', true));
  const plasterWall = track(buildPlasterTexture());
  const plasterBump = track(buildPlasterBumpTexture());
  const terracottaFloor = track(buildTerracottaTexture());
  const terracottaBump = track(buildTerracottaBumpTexture());
  const sageWood = track(buildSageWoodTexture());
  const butcherBlock = track(buildButcherBlockTexture());
  const hammeredCopper = track(buildHammeredCopperTexture());
  const copperBump = track(buildHammeredCopperBumpTexture());
  const ceramicGlaze = track(buildCeramicGlazeTexture());
  const stoneHearth = track(buildStoneHearthTexture());
  const checkeredTeaTowel = track(buildCheckeredTowelTexture());
  const braidedRug = track(buildBraidedRugTexture());
  const pipNameplate = track(buildPipNameplateTexture());
  const meadowGrass = track(buildMeadowGrassTexture());
  const gardenSoil = track(buildGardenSoilTexture());
  const cobbleStone = track(buildCobbleStoneTexture());
  const softParticle = track(buildSoftParticleTexture());
  const sparkleParticle = track(buildSparkleTexture());

  return {
    whitePixel,
    plasterWall,
    plasterBump,
    terracottaFloor,
    terracottaBump,
    sageWood,
    butcherBlock,
    hammeredCopper,
    copperBump,
    ceramicGlaze,
    stoneHearth,
    checkeredTeaTowel,
    braidedRug,
    pipNameplate,
    meadowGrass,
    gardenSoil,
    cobbleStone,
    softParticle,
    sparkleParticle,
    createPersonalCupTexture(spec: CupPersonalSpec): THREE.Texture {
      return track(buildPersonalCupTexture(spec));
    },
    createDisasterPlaqueTexture(spec: CookingDisasterSpec): THREE.Texture {
      return track(buildDisasterPlaqueTexture(spec));
    },
    dispose(): void {
      for (let i = 0; i < owned.length; i += 1) {
        owned[i].dispose();
      }
      owned.length = 0;
    },
  };
}

function buildPlasterTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#F4EDE0');
  const { canvas, ctx } = surf;
  const rand = mulberry32(101);

  ctx.fillStyle = '#F4EDE0';
  ctx.fillRect(0, 0, 256, 256);

  // Soft hand-trowelled clay patches
  for (let i = 0; i < 180; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 14 + rand() * 34;
    const warm = rand() > 0.5 ? 'rgba(229, 214, 188, 0.22)' : 'rgba(255, 251, 242, 0.28)';
    ctx.fillStyle = warm;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.55 + rand() * 0.4), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle hand-plaster mineral flecks
  for (let i = 0; i < 520; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    const s = 1 + rand() * 1.8;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(182, 162, 134, 0.16)' : 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(x, y, s, s);
  }

  return finalizeTexture(canvas, 2, 2, true);
}

function buildPlasterBumpTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#808080', false);
  const { canvas, ctx } = surf;
  const rand = mulberry32(102);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 8 + rand() * 24;
    const v = Math.floor(110 + rand() * 36);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, 2, 2, false);
}

function buildTerracottaTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#D2734E');
  const { canvas, ctx } = surf;
  const rand = mulberry32(204);

  // Creamy warm mortar background
  ctx.fillStyle = '#E8D9BE';
  ctx.fillRect(0, 0, 256, 256);

  const tiles = 4;
  const tileSize = 256 / tiles;
  const gap = 5;
  const shades = ['#D2734E', '#C96A47', '#DA7F58', '#CC6E4B', '#D57952'];

  for (let ty = 0; ty < tiles; ty += 1) {
    for (let tx = 0; tx < tiles; tx += 1) {
      const x = tx * tileSize + gap * 0.5;
      const y = ty * tileSize + gap * 0.5;
      const w = tileSize - gap;
      const h = tileSize - gap;

      ctx.fillStyle = shades[Math.floor(rand() * shades.length)];
      roundRectPath(ctx, x, y, w, h, 6);
      ctx.fill();

      // Subtle hand-fired kiln gradient across each tile
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, 'rgba(255, 232, 198, 0.16)');
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(1, 'rgba(110, 48, 25, 0.16)');
      ctx.fillStyle = grad;
      roundRectPath(ctx, x, y, w, h, 6);
      ctx.fill();

      // Warm clay speckles
      for (let s = 0; s < 18; s += 1) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 236, 210, 0.18)' : 'rgba(122, 54, 28, 0.16)';
        ctx.beginPath();
        ctx.arc(x + 4 + rand() * (w - 8), y + 4 + rand() * (h - 8), 0.9 + rand() * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return finalizeTexture(canvas, 3.5, 3.5, true);
}

function buildTerracottaBumpTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#A0A0A0', false);
  const { canvas, ctx } = surf;
  ctx.fillStyle = '#484848';
  ctx.fillRect(0, 0, 256, 256);
  const tiles = 4;
  const tileSize = 256 / tiles;
  const gap = 5;
  ctx.fillStyle = '#C8C8C8';
  for (let ty = 0; ty < tiles; ty += 1) {
    for (let tx = 0; tx < tiles; tx += 1) {
      roundRectPath(ctx, tx * tileSize + gap * 0.5, ty * tileSize + gap * 0.5, tileSize - gap, tileSize - gap, 6);
      ctx.fill();
    }
  }
  return finalizeTexture(canvas, 3.5, 3.5, false);
}

function buildSageWoodTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#7DA88B');
  const { canvas, ctx } = surf;
  const rand = mulberry32(309);

  ctx.fillStyle = '#7DA88B';
  ctx.fillRect(0, 0, 256, 256);

  // Soft hand-brushed painted grain strokes
  for (let y = 0; y < 256; y += 2) {
    const shade = rand() > 0.5 ? 'rgba(255, 252, 236, 0.06)' : 'rgba(54, 88, 68, 0.08)';
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, 256, 1 + rand() * 1.6);
  }

  // Cosy cottage beadboard vertical grooves
  const planks = 6;
  const plankW = 256 / planks;
  for (let p = 0; p < planks; p += 1) {
    const x = p * plankW;
    ctx.fillStyle = 'rgba(42, 70, 52, 0.22)';
    ctx.fillRect(x, 0, 2.5, 256);
    ctx.fillStyle = 'rgba(244, 250, 238, 0.14)';
    ctx.fillRect(x + 2.5, 0, 2, 256);
  }

  return finalizeTexture(canvas, 1.5, 1.5, true);
}

function buildButcherBlockTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#C99255');
  const { canvas, ctx } = surf;
  const rand = mulberry32(417);

  const strips = 8;
  const stripH = 256 / strips;
  const tones = ['#C99255', '#D29C5F', '#BD8548', '#CE9658', '#C38B4E'];

  for (let i = 0; i < strips; i += 1) {
    const y = i * stripH;
    ctx.fillStyle = tones[i % tones.length];
    ctx.fillRect(0, y, 256, stripH);

    // Subtle oak grain lines
    for (let g = 0; g < 16; g += 1) {
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(128, 76, 30, 0.15)' : 'rgba(255, 232, 190, 0.12)';
      ctx.lineWidth = 0.8 + rand() * 1.2;
      ctx.beginPath();
      const gy = y + 3 + rand() * (stripH - 6);
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(85, gy + (rand() - 0.5) * 4, 170, gy + (rand() - 0.5) * 4, 256, gy);
      ctx.stroke();
    }

    // Strip glue line
    ctx.fillStyle = 'rgba(110, 66, 28, 0.18)';
    ctx.fillRect(0, y, 256, 1.2);
  }

  return finalizeTexture(canvas, 1.5, 1.5, true);
}

function buildHammeredCopperTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#D47D4A');
  const { canvas, ctx } = surf;
  const rand = mulberry32(523);

  ctx.fillStyle = '#D47D4A';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle circular hammered copper dimples
  for (let i = 0; i < 210; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 6 + rand() * 11;
    const grad = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, 1, x, y, r);
    grad.addColorStop(0, 'rgba(255, 214, 168, 0.25)');
    grad.addColorStop(0.65, 'rgba(212, 125, 74, 0.04)');
    grad.addColorStop(1, 'rgba(130, 56, 22, 0.20)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine horizontal brushed gleam
  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 224, 188, 0.07)' : 'rgba(118, 52, 20, 0.06)';
    ctx.fillRect(0, y, 256, 1);
  }

  return finalizeTexture(canvas, 1.5, 1.5, true);
}

function buildHammeredCopperBumpTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#808080', false);
  const { canvas, ctx } = surf;
  const rand = mulberry32(523);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 210; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 6 + rand() * 11;
    const grad = ctx.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, 'rgba(162, 162, 162, 0.45)');
    grad.addColorStop(1, 'rgba(98, 98, 98, 0.45)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(canvas, 1.5, 1.5, false);
}

function buildCeramicGlazeTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#FBF4E4');
  const { canvas, ctx } = surf;
  const rand = mulberry32(612);

  ctx.fillStyle = '#FBF5E8';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle kiln-warm porcelain mottling
  for (let i = 0; i < 65; i += 1) {
    ctx.fillStyle = 'rgba(235, 222, 198, 0.14)';
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 16 + rand() * 26, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine artisan stoneware speckles
  for (let i = 0; i < 340; i += 1) {
    ctx.fillStyle = rand() > 0.35 ? 'rgba(164, 140, 112, 0.22)' : 'rgba(116, 98, 82, 0.18)';
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 0.7 + rand() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, 1, 1, true);
}

function buildStoneHearthTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#DFD3BE');
  const { canvas, ctx } = surf;
  const rand = mulberry32(733);

  ctx.fillStyle = '#C9BCAA';
  ctx.fillRect(0, 0, 256, 256);

  const rows = 4;
  const rowH = 256 / rows;
  const stoneShades = ['#EDE3D0', '#E4D8C4', '#D9CCB5', '#EFE7D8'];

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * 32;
    for (let c = -1; c < 4; c += 1) {
      const x = c * 76 + offset + 3;
      const y = r * rowH + 3;
      ctx.fillStyle = stoneShades[Math.floor(rand() * stoneShades.length)];
      roundRectPath(ctx, x, y, 70, rowH - 6, 8);
      ctx.fill();
    }
  }
  return finalizeTexture(canvas, 2, 2, true);
}

function buildCheckeredTowelTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#FFF8EA');
  const { canvas, ctx } = surf;

  ctx.fillStyle = '#FFF8EA';
  ctx.fillRect(0, 0, 256, 256);

  const cell = 32;
  for (let y = 0; y < 256; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const rowEven = (y / cell) % 2 === 0;
      const colEven = (x / cell) % 2 === 0;
      if (rowEven && colEven) {
        ctx.fillStyle = '#C9524A';
        ctx.fillRect(x, y, cell, cell);
      } else if (rowEven || colEven) {
        ctx.fillStyle = 'rgba(201, 82, 74, 0.45)';
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }

  return finalizeTexture(canvas, 2, 2, true);
}

function buildBraidedRugTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#E7C582');
  const { canvas, ctx } = surf;

  ctx.fillStyle = '#E7C582';
  ctx.fillRect(0, 0, 256, 256);

  const rings = ['#7DA88B', '#FFF4DE', '#C9524A', '#E5B25D', '#7DA88B', '#F4E5C2', '#D47D4A'];
  for (let i = 0; i < rings.length; i += 1) {
    const r = 122 - i * 16;
    ctx.strokeStyle = rings[i];
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 128, Math.max(8, r), 0, Math.PI * 2);
    ctx.stroke();

    // Braided stitch marks
    ctx.strokeStyle = 'rgba(72, 48, 30, 0.16)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(128, 128, Math.max(8, r), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  return finalizeTexture(canvas, 1, 1, true, true);
}

function buildPipNameplateTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 128);
  if (!surf) return createFallbackTexture('#F5EBD6');
  const { canvas, ctx } = surf;

  // Cream enamel base
  ctx.fillStyle = '#F5EBD6';
  ctx.fillRect(0, 0, 256, 128);

  // Faint printed brass nameplate underneath: "ROAST-OS v2.0"
  ctx.fillStyle = 'rgba(132, 102, 68, 0.45)';
  ctx.font = '700 20px ui-monospace, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ROAST-OS v2.0', 128, 52);

  // Crooked masking tape strip slapped playfully across it
  ctx.save();
  ctx.translate(128, 66);
  ctx.rotate(-0.075);
  ctx.fillStyle = '#EDE2BD';
  ctx.shadowColor = 'rgba(60, 42, 24, 0.25)';
  ctx.shadowBlur = 4;
  ctx.fillRect(-94, -28, 188, 56);
  ctx.shadowBlur = 0;

  // Tape torn edges + felt-tip "PIP"
  ctx.strokeStyle = 'rgba(148, 128, 92, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(-94, -28, 188, 56);

  ctx.fillStyle = '#2B2520';
  ctx.font = '800 40px "Avenir Next Rounded", ui-rounded, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('PIP', 0, 3);
  ctx.restore();

  return finalizeTexture(canvas, 1, 1, true, true);
}

/**
 * Generates the wrap-around painted texture for Her Cup or His Cup directly
 * from `PERSONAL_DETAILS` (`src/data/personal.ts`) so editing personal.ts
 * immediately updates the 3D mugs in the kitchen!
 */
function buildPersonalCupTexture(spec: CupPersonalSpec): THREE.Texture {
  const surf = createCanvas2D(512, 256);
  if (!surf) return createFallbackTexture(spec.visual.primaryHex);
  const { canvas, ctx } = surf;
  const v = spec.visual;
  const rand = mulberry32(spec.name.length * 997 + 13);

  // Base glaze coat
  ctx.fillStyle = v.primaryHex;
  ctx.fillRect(0, 0, 512, 256);

  if (v.silhouette === 'tall-camp-tin' || v.motif === 'stripes-only' || v.motif === 'crooked-rocket') {
    // Bold horizontal stripes for His Tall Striped Tin Tankard
    const stripeCount = 6;
    const stripeH = 256 / stripeCount;
    for (let i = 0; i < stripeCount; i += 1) {
      if (i % 2 === 1) {
        ctx.fillStyle = v.secondaryHex;
        ctx.fillRect(0, i * stripeH, 512, stripeH * 0.72);
      }
    }
    // Chipped brushed-tin upper rim band
    ctx.fillStyle = v.rimHex;
    ctx.fillRect(0, 0, 512, 22);
    // Tiny charming enamel wear flecks along rim
    ctx.fillStyle = '#4B5560';
    for (let i = 0; i < 9; i += 1) {
      ctx.beginPath();
      ctx.ellipse(24 + i * 54 + rand() * 14, 21, 5 + rand() * 5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Speckled artisan stoneware glaze for Her Mint-Green Bee Mug
    for (let i = 0; i < 240; i += 1) {
      ctx.fillStyle = rand() > 0.4 ? 'rgba(255, 250, 238, 0.28)' : 'rgba(65, 112, 92, 0.16)';
      ctx.beginPath();
      ctx.arc(rand() * 512, 24 + rand() * 212, 1 + rand() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // Thick warm cream ceramic lip band at top
    ctx.fillStyle = v.rimHex;
    ctx.fillRect(0, 0, 512, 28);
    ctx.fillStyle = 'rgba(130, 108, 84, 0.18)';
    ctx.fillRect(0, 28, 512, 3);
  }

  // Paint the signature front emblem centered on front face (u = 0.5 -> x = 256)
  // and mirrored lightly or cleanly positioned so it reads vividly from the kitchen!
  const cx = 256;
  const cy = 138;

  if (v.motif === 'bumblebee') {
    drawBumblebeeMotif(ctx, cx, cy, v.motifPrimaryHex, v.motifDetailHex, v.secondaryHex);
  } else if (v.motif === 'crooked-rocket') {
    drawCrookedRocketMotif(ctx, cx, cy - 12, v.motifPrimaryHex, v.motifDetailHex, v.rimHex);
  } else if (v.motif === 'daisy-ring') {
    for (let i = 0; i < 6; i += 1) {
      drawDaisy(ctx, 44 + i * 85, 134, v.motifPrimaryHex, v.motifDetailHex);
    }
  } else if (v.motif === 'tiny-teapot') {
    drawTinyTeapotMotif(ctx, cx, cy, v.motifPrimaryHex, v.motifDetailHex);
  }

  return finalizeTexture(canvas, 1, 1, true, false);
}

function drawBumblebeeMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  goldHex: string,
  inkHex: string,
  wingHex: string,
): void {
  // Dotted joyful flight loop behind the bee
  ctx.save();
  ctx.strokeStyle = inkHex;
  ctx.lineWidth = 3.5;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(cx - 108, cy + 28);
  ctx.bezierCurveTo(cx - 86, cy - 18, cx - 54, cy + 28, cx - 42, cy + 4);
  ctx.stroke();
  ctx.setLineDash([]);

  // Translucent fluttering cream-white wings
  ctx.fillStyle = wingHex;
  ctx.strokeStyle = inkHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx - 12, cy - 34, 18, 25, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx + 14, cy - 32, 16, 23, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Plump golden bee body
  ctx.fillStyle = goldHex;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 42, 30, 0, 0, Math.PI * 2);
  ctx.fill();

  // Charcoal stripes clipped inside body
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, 41, 29, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = inkHex;
  ctx.fillRect(cx - 24, cy - 35, 11, 70);
  ctx.fillRect(cx - 4, cy - 35, 11, 70);
  ctx.fillRect(cx + 16, cy - 35, 10, 70);
  ctx.restore();

  // Crisp charcoal outline
  ctx.strokeStyle = inkHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 42, 30, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Cute smiling face & antennae on the right end
  ctx.fillStyle = inkHex;
  ctx.beginPath();
  ctx.arc(cx + 28, cy - 6, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + 31, cy + 5, 5, 0.1 * Math.PI, 0.85 * Math.PI);
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();
}

function drawCrookedRocketMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  redHex: string,
  creamHex: string,
  silverHex: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  // Deliberately slightly crooked sticker angle!
  ctx.rotate(0.24);

  // Sticker backing glow
  ctx.fillStyle = creamHex;
  ctx.strokeStyle = '#1E2A3A';
  ctx.lineWidth = 3;
  roundRectPath(ctx, -36, -54, 72, 108, 16);
  ctx.fill();
  ctx.stroke();

  // Exhaust flame
  ctx.fillStyle = '#F4B942';
  ctx.beginPath();
  ctx.moveTo(-10, 26);
  ctx.lineTo(0, 46);
  ctx.lineTo(10, 26);
  ctx.closePath();
  ctx.fill();

  // Side fins
  ctx.fillStyle = redHex;
  ctx.beginPath();
  ctx.moveTo(-14, 6);
  ctx.lineTo(-27, 28);
  ctx.lineTo(-10, 24);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, 6);
  ctx.lineTo(27, 28);
  ctx.lineTo(10, 24);
  ctx.closePath();
  ctx.fill();

  // Silver fuselage
  ctx.fillStyle = silverHex;
  ctx.beginPath();
  ctx.ellipse(0, -4, 15, 32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1E2A3A';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Red nosecone
  ctx.fillStyle = redHex;
  ctx.beginPath();
  ctx.moveTo(-12, -24);
  ctx.quadraticCurveTo(0, -46, 12, -24);
  ctx.closePath();
  ctx.fill();

  // Porthole window
  ctx.fillStyle = '#52A9B8';
  ctx.beginPath();
  ctx.arc(0, -6, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawDaisy(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  petalHex: string,
  centerHex: string,
): void {
  ctx.save();
  ctx.fillStyle = petalHex;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, 7, 11, a + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = centerHex;
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTinyTeapotMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  bodyHex: string,
  accentHex: string,
): void {
  ctx.save();
  ctx.fillStyle = bodyHex;
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 4, 28, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - 19, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Tiny wooden wall plaque behind the spice shelf driven directly from
 * `PERSONAL_DETAILS.infamousDisaster` (`src/data/personal.ts`).
 */
function buildDisasterPlaqueTexture(spec: CookingDisasterSpec): THREE.Texture {
  const surf = createCanvas2D(512, 256);
  if (!surf) return createFallbackTexture('#C99255');
  const { canvas, ctx } = surf;

  // Warm honey-oak frame
  ctx.fillStyle = '#A86F3B';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#FBF2DC';
  roundRectPath(ctx, 18, 18, 476, 220, 14);
  ctx.fill();
  ctx.strokeStyle = '#7DA88B';
  ctx.lineWidth = 5;
  roundRectPath(ctx, 28, 28, 456, 200, 10);
  ctx.stroke();

  // Playful meringue cloud doodle at top
  ctx.fillStyle = '#FFFDF7';
  ctx.strokeStyle = '#B89B74';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(236, 72, 16, 0, Math.PI * 2);
  ctx.arc(256, 62, 20, 0, Math.PI * 2);
  ctx.arc(276, 72, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#7A5438';
  ctx.font = '700 20px "Avenir Next Rounded", ui-rounded, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('IN LOVING MEMORY OF', 256, 114);

  // Word-wrap disaster name cleanly
  ctx.fillStyle = '#3B281B';
  ctx.font = '800 28px "Avenir Next Rounded", ui-rounded, sans-serif';
  const words = spec.name.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > 420 && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 2).forEach((text, idx) => {
    ctx.fillText(text, 256, 152 + idx * 34);
  });

  ctx.fillStyle = '#7DA88B';
  ctx.font = '600 17px "Avenir Next Rounded", ui-rounded, sans-serif';
  ctx.fillText('— "Ambient ceiling insulation." —', 256, 214);

  return finalizeTexture(canvas, 1, 1, true, true);
}

function buildMeadowGrassTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#83B563');
  const { canvas, ctx } = surf;
  const rand = mulberry32(811);

  ctx.fillStyle = '#83B563';
  ctx.fillRect(0, 0, 256, 256);

  // Soft painterly sunlight & clover patches
  for (let i = 0; i < 190; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 10 + rand() * 28;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(154, 198, 108, 0.25)' : 'rgba(98, 146, 72, 0.20)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.7, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cheerful miniature wildflower & clover flecks
  for (let i = 0; i < 110; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.78 ? 'rgba(255, 248, 220, 0.65)' : 'rgba(116, 168, 84, 0.42)';
    ctx.beginPath();
    ctx.arc(x, y, 1.4 + rand() * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, 5, 5, true);
}

function buildGardenSoilTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#6D4B32');
  const { canvas, ctx } = surf;
  const rand = mulberry32(822);

  ctx.fillStyle = '#6D4B32';
  ctx.fillRect(0, 0, 256, 256);

  // Neat hand-raked fertile soil rows
  for (let y = 0; y < 256; y += 24) {
    ctx.fillStyle = 'rgba(72, 46, 28, 0.34)';
    ctx.fillRect(0, y, 256, 8);
    ctx.fillStyle = 'rgba(136, 98, 66, 0.22)';
    ctx.fillRect(0, y + 10, 256, 6);
  }

  for (let i = 0; i < 360; i += 1) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(54, 34, 20, 0.30)' : 'rgba(154, 114, 78, 0.24)';
    ctx.beginPath();
    ctx.arc(rand() * 256, rand() * 256, 1.0 + rand() * 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTexture(canvas, 1, 1, true);
}

function buildCobbleStoneTexture(): THREE.Texture {
  const surf = createCanvas2D(256, 256);
  if (!surf) return createFallbackTexture('#DFC394');
  const { canvas, ctx } = surf;
  const rand = mulberry32(833);

  ctx.fillStyle = '#C7AE83';
  ctx.fillRect(0, 0, 256, 256);

  const shades = ['#E8D2A6', '#DFC697', '#EFE0BD', '#D5BA8A'];
  for (let row = 0; row < 5; row += 1) {
    const offset = (row % 2) * 26;
    for (let col = -1; col < 5; col += 1) {
      const x = col * 62 + offset + 3;
      const y = row * 51 + 3;
      ctx.fillStyle = shades[Math.floor(rand() * shades.length)];
      roundRectPath(ctx, x, y, 55, 44, 12);
      ctx.fill();
    }
  }
  return finalizeTexture(canvas, 2.5, 2.5, true);
}

function buildSoftParticleTexture(): THREE.Texture {
  const surf = createCanvas2D(64, 64);
  if (!surf) return createFallbackTexture('#FFFFFF');
  const { canvas, ctx } = surf;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.55, 'rgba(246, 253, 255, 0.72)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return finalizeTexture(canvas, 1, 1, true, true);
}

function buildSparkleTexture(): THREE.Texture {
  const surf = createCanvas2D(64, 64);
  if (!surf) return createFallbackTexture('#FFE98A');
  const { canvas, ctx } = surf;

  ctx.clearRect(0, 0, 64, 64);
  // Warm glow halo
  const glow = ctx.createRadialGradient(32, 32, 2, 32, 32, 26);
  glow.addColorStop(0, 'rgba(255, 252, 224, 0.95)');
  glow.addColorStop(0.45, 'rgba(255, 224, 102, 0.45)');
  glow.addColorStop(1, 'rgba(255, 224, 102, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);

  // Crisp 4-point storybook star
  ctx.fillStyle = '#FFFDF0';
  ctx.beginPath();
  ctx.moveTo(32, 4);
  ctx.quadraticCurveTo(34, 28, 60, 32);
  ctx.quadraticCurveTo(34, 36, 32, 60);
  ctx.quadraticCurveTo(30, 36, 4, 32);
  ctx.quadraticCurveTo(30, 28, 32, 4);
  ctx.closePath();
  ctx.fill();

  return finalizeTexture(canvas, 1, 1, true, true);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
