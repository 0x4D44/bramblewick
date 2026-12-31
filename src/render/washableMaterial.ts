import * as THREE from 'three';
import {
  DIRTY_PIXEL_THRESHOLD,
  decodeHalfWashedMask,
  encodeHalfWashedMask,
} from '../core/maskCodec';
import {
  SURFACE_MASK_DIMENSIONS,
  type GrimeType,
  type HalfWashedMaskSnapshot,
  type SurfaceMaskTier,
} from '../core/types';

export interface WashStampDelta {
  readonly previousRatio: number;
  readonly cleanRatio: number;
  readonly pixelsChanged: number;
}

export interface WashableMaterialOptions {
  readonly surfaceId: string;
  readonly maskTier: SurfaceMaskTier;
  readonly grimeType?: GrimeType;
  readonly color?: THREE.ColorRepresentation;
  readonly map?: THREE.Texture | null;
  readonly bumpMap?: THREE.Texture | null;
  readonly bumpScale?: number;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly vertexColors?: boolean;
  /** Softens outer UV border into an organic scalloped gravy splatter edge (used on open floor tiles). */
  readonly organicBorder?: boolean;
}

export interface WashableSurfaceHandle {
  readonly surfaceId: string;
  readonly maskTier: SurfaceMaskTier;
  readonly width: 32 | 64 | 128;
  readonly height: 32 | 64 | 128;
  readonly grimeType: GrimeType;
  readonly material: THREE.MeshStandardMaterial;
  /** Stamp clean brush at UV [0..1]; returns exact ratio change. */
  stampUv(u: number, v: number, radiusUv: number, strength: number): WashStampDelta;
  /** Exact clean ratio [0..1], matching maskCodec's <= 42 threshold. */
  getCleanRatio(): number;
  /** Instantly clears every pixel and optionally sweeps a golden-mint shimmer wave. */
  snapSpotless(withShimmer?: boolean): void;
  /** Resets surface to 100% grimy (0% clean). */
  resetDirty(): void;
  /** Sets Pip's Ping golden outline pulse strength [0..1]. */
  setPingPulse(intensity: number): void;
  /** Triggers a brief glossy bounce flash when plain water hits resistant grime (e.g. Sticky Glaze). */
  triggerResistFlash(): void;
  /** Exports raw width*height grime bytes (0 = spotless clean, 255 = full grime). */
  exportMaskBytes(): Uint8Array;
  /** Exports compact 2-bit RLE + Base64 HalfWashedMaskSnapshot compatible with SaveData. */
  exportHalfWashedSnapshot(): HalfWashedMaskSnapshot;
  /** Restores exact grime state from width*height bytes (0..255) without wet flash. */
  importMaskBytes(bytes: Uint8Array): number;
  /** Restores exact grime state from a persisted HalfWashedMaskSnapshot. */
  importHalfWashedSnapshot(snapshot: HalfWashedMaskSnapshot): number;
  /** Centroid of remaining dirty pixels in UV space, or null if spotless. */
  findDirtyUvCenter(): { u: number; v: number } | null;
  /** Re-uploads CPU mask mirror to GPU after webglcontextrestored. */
  reuploadToGpu(): void;
  /** Advances foam/wetness drying (~2.2 s), shimmer wave, and flushes dirty texture. */
  update(dtSec: number): void;
  dispose(): void;
}

/**
 * Dirty pixel threshold aligned with `src/core/maskCodec.ts` (`DIRTY_PIXEL_THRESHOLD = 42`).
 */
export const CLEAN_BYTE_THRESHOLD = DIRTY_PIXEL_THRESHOLD;

const GRIME_TYPE_INDEX: Record<GrimeType, number> = {
  roast_grime: 0,
  sticky_glaze: 1,
  baked_crust: 2,
  taffy_vine: 3,
  royal_crust: 4,
};

interface WashShaderUniforms {
  uWashMask: { value: THREE.DataTexture };
  uGrimeType: { value: number };
  uPingPulse: { value: number };
  uSnapShimmer: { value: number };
  uWashTime: { value: number };
  uOrganicBorder: { value: number };
  uResistFlash: { value: number };
}

const VERTEX_PARS_INJECT = /* glsl */ `
#ifndef USE_UV1
attribute vec2 uv1;
#endif
varying vec2 vWashUv;
`;

const VERTEX_UV_INJECT = /* glsl */ `
vWashUv = uv1;
`;

const FRAGMENT_PARS_INJECT = /* glsl */ `
uniform sampler2D uWashMask;
uniform float uGrimeType;
uniform float uPingPulse;
uniform float uSnapShimmer;
uniform float uWashTime;
uniform float uOrganicBorder;
uniform float uResistFlash;
varying vec2 vWashUv;

float bwHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float bwValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = bwHash21(i);
  float b = bwHash21(i + vec2(1.0, 0.0));
  float c = bwHash21(i + vec2(0.0, 1.0));
  float d = bwHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float bwFbm(vec2 p) {
  float v = 0.0;
  v += 0.62 * bwValueNoise(p);
  v += 0.28 * bwValueNoise(p * 2.13 + vec2(7.1, 3.7));
  v += 0.10 * bwValueNoise(p * 4.37 + vec2(2.4, 9.2));
  return v;
}
`;

const FRAGMENT_MAP_INJECT = /* glsl */ `
vec4 bwMaskSample = texture2D(uWashMask, vWashUv);
float bwRawGrime = bwMaskSample.r;
float bwWetness = bwMaskSample.g;

// Organic scalloped gravy edges even on lightweight 32x32 / 64x64 masks
float bwEdgeNoise = bwFbm(vWashUv * 18.0);
float bwDripDetail = bwValueNoise(vWashUv * 42.0 + vec2(1.7, 5.3));
float bwBorderFade = 1.0;
if (uOrganicBorder > 0.5) {
  // Tight organic scalloped puddle edge (< 3% edge margin, safely inside 96% Sparkle Snap!)
  vec2 centered = (vWashUv - 0.5) * 2.0;
  float lobeNoise = bwFbm(vWashUv * 5.8 + vec2(3.1, 1.4));
  float splatterDist = max(abs(centered.x), abs(centered.y)) + (lobeNoise - 0.5) * 0.09;
  bwBorderFade = 1.0 - smoothstep(0.955, 1.02, splatterDist);
}
// Keep EVERY remaining dirty pixel (> 42/255 = 0.165) clearly visible — zero invisible dirty ghosts!
float bwPerturbed = bwRawGrime * bwBorderFade + (bwEdgeNoise - 0.5) * 0.14 * bwBorderFade;
float bwGrimeCover = smoothstep(0.06, 0.28, bwPerturbed) * step(0.02, bwRawGrime * bwBorderFade);

// Rich glossy roasted-chestnut & caramel gravy in linear working color space (sRGB #5C341E -> #9B5B2B)
vec3 bwGrimeBase = mix(vec3(0.135, 0.052, 0.020), vec3(0.325, 0.132, 0.042), bwEdgeNoise * 0.72 + bwDripDetail * 0.28);
float bwGrimeRough = 0.23;

if (uGrimeType > 0.5 && uGrimeType < 1.5) {
  // Sticky Glaze: glistening amber-violet treacle sheen with animated caramel-berry wobble!
  float wobble = bwFbm(vWashUv * 12.0 + vec2(uWashTime * 0.18, -uWashTime * 0.14));
  bwGrimeBase = mix(vec3(0.46, 0.14, 0.16), vec3(0.76, 0.34, 0.08), wobble);
  bwGrimeBase += vec3(0.16, 0.05, 0.14) * smoothstep(0.58, 0.88, bwDripDetail);
  bwGrimeRough = 0.15;
} else if (uGrimeType >= 1.5 && uGrimeType < 2.5) {
  // Baked Crust: unmistakable sun-baked cracked terracotta-toffee hard shell with pale-biscuit fracture veins!
  float ridgeA = abs(bwFbm(vWashUv * 16.0 + vec2(2.3, 4.1)) - 0.5) * 2.0;
  float ridgeB = abs(bwValueNoise(vWashUv * 26.0 + vec2(7.1, 1.9)) - 0.5) * 2.0;
  float crackLine = 1.0 - smoothstep(0.04, 0.14, min(ridgeA, ridgeB));
  vec3 shellPlate = mix(vec3(0.29, 0.115, 0.045), vec3(0.16, 0.058, 0.024), bwEdgeNoise);
  vec3 fractureVein = vec3(0.68, 0.45, 0.24);
  bwGrimeBase = mix(shellPlate, fractureVein, crackLine * 0.85);
  bwGrimeRough = 0.88;
} else if (uGrimeType >= 2.5 && uGrimeType < 3.5) {
  // Taffy-Vine: unmistakable glossy spun-amber & berry-plum twisted botanical taffy tendrils!
  float vineWave = sin(vWashUv.x * 26.0 + vWashUv.y * 18.0 + bwEdgeNoise * 6.5);
  float strand = smoothstep(-0.15, 0.55, vineWave);
  vec3 berryTaffy = vec3(0.36, 0.062, 0.145);
  vec3 spunAmber = vec3(0.62, 0.24, 0.065);
  vec3 vineHighlight = vec3(0.45, 0.18, 0.34);
  bwGrimeBase = mix(berryTaffy, spunAmber, strand);
  bwGrimeBase += vineHighlight * smoothstep(0.65, 0.94, bwDripDetail) * 0.55;
  bwGrimeRough = 0.18;
} else if (uGrimeType >= 3.5) {
  // Royal Crust: epic iridescent royal-plum & gilded gold-leaf crust with animated prismatic glint!
  float goldVein = smoothstep(0.58, 0.88, bwFbm(vWashUv * 20.0 + vec2(uWashTime * 0.12, -uWashTime * 0.1)));
  float glint = smoothstep(0.72, 0.96, bwDripDetail);
  vec3 royalPlum = mix(vec3(0.14, 0.032, 0.125), vec3(0.28, 0.068, 0.22), bwEdgeNoise);
  vec3 gildedGold = vec3(0.78, 0.52, 0.14);
  bwGrimeBase = mix(royalPlum, gildedGold, goldVein * 0.65);
  bwGrimeBase += vec3(0.45, 0.34, 0.12) * glint;
  bwGrimeRough = 0.22;
}

// Warm golden-amber thickened rim right along the scalloped gravy edge
float bwEdgeBand = smoothstep(0.14, 0.34, bwPerturbed) * (1.0 - smoothstep(0.36, 0.62, bwPerturbed)) * step(0.02, bwRawGrime);
bwGrimeBase += vec3(0.12, 0.052, 0.014) * bwEdgeBand;

// Lively bubbly white-mint suds frontier along freshly scrubbed edges
float bwBubblePattern = smoothstep(0.34, 0.72, bwValueNoise(vWashUv * 54.0 + vec2(uWashTime * 0.35, -uWashTime * 0.25)));
float bwFrontierMask = smoothstep(0.04, 0.22, bwRawGrime) * (1.0 - smoothstep(0.42, 0.78, bwRawGrime));
float bwFoamCover = clamp(bwWetness * (bwFrontierMask * 1.15 + bwEdgeBand * 0.75) * (0.55 + 0.55 * bwBubblePattern), 0.0, 0.92);

// Freshly rinsed clean area sheen (dries over ~2.2 seconds)
float bwWetClean = (1.0 - bwGrimeCover) * bwWetness;

diffuseColor.rgb = mix(diffuseColor.rgb, bwGrimeBase, bwGrimeCover);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.99, 0.97), bwFoamCover);
// Freshly rinsed clean surfaces look crisp & subtly hydrated
diffuseColor.rgb *= (1.0 - bwWetClean * 0.045);
`;

const FRAGMENT_ROUGHNESS_INJECT = /* glsl */ `
roughnessFactor = mix(roughnessFactor, bwGrimeRough, bwGrimeCover);
roughnessFactor = mix(roughnessFactor, 0.42, bwFoamCover);
roughnessFactor = max(0.07, roughnessFactor - bwWetClean * 0.36);
`;

const FRAGMENT_METALNESS_INJECT = /* glsl */ `
metalnessFactor *= (1.0 - bwGrimeCover * 0.88) * (1.0 - bwFoamCover * 0.9);
`;

const FRAGMENT_EMISSIVE_INJECT = /* glsl */ `
// Pip's Ping warm firefly-gold highlight on any remaining dirty spots
if (uPingPulse > 0.005 && bwRawGrime > 0.14) {
  float pingWave = 0.55 + 0.45 * sin(uWashTime * 7.5 + (vWashUv.x + vWashUv.y) * 14.0);
  float pingRim = smoothstep(0.14, 0.42, bwRawGrime);
  totalEmissiveRadiance += vec3(1.0, 0.82, 0.24) * uPingPulse * pingRim * (0.42 + 0.38 * pingWave);
}

// Celebratory golden-mint shimmer wave on Sparkle Snap!
if (uSnapShimmer > 0.005) {
  float wavePos = 1.0 - uSnapShimmer;
  float waveDelta = (vWashUv.y - wavePos) * 5.5;
  float band = exp(-(waveDelta * waveDelta));
  float twinkle = smoothstep(0.62, 0.92, bwValueNoise(vWashUv * 46.0 + vec2(uWashTime * 2.0, -uWashTime * 1.5)));
  vec3 shimmerCol = mix(vec3(0.45, 0.95, 0.78), vec3(1.0, 0.84, 0.32), band);
  totalEmissiveRadiance += shimmerCol * uSnapShimmer * (0.20 + 0.85 * band + 0.55 * twinkle);
}

// Resistant grime tactile bounce shimmer (magenta-berry Sticky Glaze, warm amber Baked Crust, rose-gold Taffy-Vine, prismatic violet-gold Royal Crust)
if (uResistFlash > 0.005 && bwRawGrime > 0.14) {
  vec3 resistTint = (uGrimeType >= 3.5)
    ? vec3(0.95, 0.72, 1.0)
    : (uGrimeType >= 1.5 && uGrimeType < 2.5)
      ? vec3(1.0, 0.68, 0.26)
      : (uGrimeType >= 2.5 && uGrimeType < 3.5)
        ? vec3(1.0, 0.45, 0.72)
        : vec3(0.95, 0.42, 0.65);
  totalEmissiveRadiance += resistTint * uResistFlash * bwGrimeCover * 0.68;
}

// Tiny crisp specular sparkle flecks on active suds bubbles
totalEmissiveRadiance += vec3(0.28, 0.34, 0.32) * bwFoamCover * smoothstep(0.76, 0.94, bwDripDetail);
`;

/**
 * Creates a single shared-program `MeshStandardMaterial` extended with
 * Bramblewick's live `DataTexture` grime mask, bubbly suds frontier,
 * drying wet sheen, Pip's Ping highlight, and Sparkle-Snap shimmer wave.
 */
export function createWashableSurface(options: WashableMaterialOptions): WashableSurfaceHandle {
  const dim = SURFACE_MASK_DIMENSIONS[options.maskTier];
  const width = dim;
  const height = dim;
  const pixelCount = width * height;
  const grimeType = options.grimeType ?? 'roast_grime';

  // RGBA8 CPU mirror: R = grime [0..255], G = foam/wetness [0..255], B = 0, A = 255
  const rgba = new Uint8Array(pixelCount * 4);
  for (let i = 0; i < pixelCount; i += 1) {
    const o = i * 4;
    rgba[o] = 255;
    rgba[o + 1] = 0;
    rgba[o + 2] = 0;
    rgba[o + 3] = 255;
  }

  const maskTexture = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  maskTexture.magFilter = THREE.LinearFilter;
  maskTexture.minFilter = THREE.LinearFilter;
  maskTexture.wrapS = THREE.ClampToEdgeWrapping;
  maskTexture.wrapT = THREE.ClampToEdgeWrapping;
  maskTexture.generateMipmaps = false;
  maskTexture.flipY = false;
  maskTexture.needsUpdate = true;

  const uniforms: WashShaderUniforms = {
    uWashMask: { value: maskTexture },
    uGrimeType: { value: GRIME_TYPE_INDEX[grimeType] },
    uPingPulse: { value: 0 },
    uSnapShimmer: { value: 0 },
    uWashTime: { value: 0 },
    uOrganicBorder: { value: options.organicBorder ? 1 : 0 },
    uResistFlash: { value: 0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: options.color ?? '#FFFFFF',
    map: options.map ?? null,
    bumpMap: options.bumpMap ?? null,
    bumpScale: options.bumpScale ?? 0.015,
    roughness: options.roughness ?? 0.65,
    metalness: options.metalness ?? 0.04,
    vertexColors: options.vertexColors ?? false,
  });

  // Stable cache key ensures ALL washable props share ONE compiled WebGL program!
  material.customProgramCacheKey = () => 'bramblewick-washable-surface-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWashMask = uniforms.uWashMask;
    shader.uniforms.uGrimeType = uniforms.uGrimeType;
    shader.uniforms.uPingPulse = uniforms.uPingPulse;
    shader.uniforms.uSnapShimmer = uniforms.uSnapShimmer;
    shader.uniforms.uWashTime = uniforms.uWashTime;
    shader.uniforms.uOrganicBorder = uniforms.uOrganicBorder;
    shader.uniforms.uResistFlash = uniforms.uResistFlash;

    shader.vertexShader = shader.vertexShader
      .replace('#include <uv_pars_vertex>', `#include <uv_pars_vertex>\n${VERTEX_PARS_INJECT}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${VERTEX_UV_INJECT}`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS_INJECT}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${FRAGMENT_MAP_INJECT}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${FRAGMENT_ROUGHNESS_INJECT}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${FRAGMENT_METALNESS_INJECT}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAGMENT_EMISSIVE_INJECT}`);
  };

  const maxGrimeSum = pixelCount * 255;
  let grimeSum = maxGrimeSum;
  let dirtyGpu = false;
  let hasActiveWetness = false;
  let wetDryAccum = 0;

  // Matches `src/core/maskCodec.ts:computeCleanRatio` identically!
  const getCleanRatio = (): number => {
    const ratio = 1 - grimeSum / maxGrimeSum;
    return ratio < 0 ? 0 : ratio > 1 ? 1 : ratio;
  };

  const recomputeGrimeSum = (): void => {
    let sum = 0;
    for (let i = 0; i < pixelCount; i += 1) {
      sum += rgba[i * 4];
    }
    grimeSum = sum;
  };

  const stampUv = (u: number, v: number, radiusUv: number, strength: number): WashStampDelta => {
    const previousRatio = getCleanRatio();
    const clampedU = clamp01(u);
    const clampedV = clamp01(v);
    const clampedRadius = Math.max(0.01, Math.min(0.5, radiusUv));
    const clampedStrength = Math.max(0.05, Math.min(1.0, strength));

    // Exact same circular brush geometry as `GameState.stampSurface`
    const cx = clampedU * width;
    const cy = clampedV * height;
    const rx = clampedRadius * width;
    const ry = clampedRadius * height;
    const rSq = Math.max(1, rx * ry);

    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(width - 1, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(height - 1, Math.ceil(cy + ry));

    let pixelsChanged = 0;

    for (let py = minY; py <= maxY; py += 1) {
      const dy = py + 0.5 - cy;
      const rowOffset = py * width;
      for (let px = minX; px <= maxX; px += 1) {
        const dx = px + 0.5 - cx;
        const distSq = dx * dx + dy * dy;
        if (distSq > rSq) continue;

        const norm = Math.sqrt(distSq / rSq);
        const falloff = norm < 0.55 ? 1.0 : Math.max(0, 1.0 - (norm - 0.55) / 0.45);
        const o = (rowOffset + px) * 4;

        const oldGrime = rgba[o];
        if (oldGrime > 0) {
          const delta = Math.max(1, Math.round(255 * clampedStrength * falloff));
          const rawNext = oldGrime > delta ? oldGrime - delta : 0;
          // Snap pixels <= DIRTY_PIXEL_THRESHOLD (42) straight to 0 so zero faint dirty ghosts stall progress!
          const newGrime = rawNext <= DIRTY_PIXEL_THRESHOLD ? 0 : rawNext;
          if (newGrime !== oldGrime) {
            grimeSum -= oldGrime - newGrime;
            rgba[o] = newGrime;
            pixelsChanged += 1;
            dirtyGpu = true;
          }
        }

        // Raise active foam/wetness channel so rinsed tiles gleam & foam pops
        const targetWet = Math.min(255, Math.round(falloff * 255));
        if (targetWet > rgba[o + 1]) {
          rgba[o + 1] = targetWet;
          hasActiveWetness = true;
          dirtyGpu = true;
        }
      }
    }

    return {
      previousRatio,
      cleanRatio: getCleanRatio(),
      pixelsChanged,
    };
  };

  const snapSpotless = (withShimmer = true): void => {
    for (let i = 0; i < pixelCount; i += 1) {
      const o = i * 4;
      rgba[o] = 0;
      rgba[o + 1] = withShimmer ? 170 : 0;
    }
    grimeSum = 0;
    hasActiveWetness = withShimmer;
    uniforms.uPingPulse.value = 0;
    uniforms.uSnapShimmer.value = withShimmer ? 1.0 : 0;
    dirtyGpu = true;
    maskTexture.needsUpdate = true;
  };

  const resetDirty = (): void => {
    for (let i = 0; i < pixelCount; i += 1) {
      const o = i * 4;
      rgba[o] = 255;
      rgba[o + 1] = 0;
    }
    grimeSum = maxGrimeSum;
    hasActiveWetness = false;
    uniforms.uPingPulse.value = 0;
    uniforms.uSnapShimmer.value = 0;
    dirtyGpu = true;
    maskTexture.needsUpdate = true;
  };

  const setPingPulse = (intensity: number): void => {
    uniforms.uPingPulse.value = clamp01(intensity);
  };

  const triggerResistFlash = (): void => {
    uniforms.uResistFlash.value = 1.0;
  };

  const exportMaskBytes = (): Uint8Array => {
    const out = new Uint8Array(pixelCount);
    for (let i = 0; i < pixelCount; i += 1) {
      out[i] = rgba[i * 4];
    }
    return out;
  };

  const exportHalfWashedSnapshot = (): HalfWashedMaskSnapshot =>
    encodeHalfWashedMask(options.surfaceId, width, height, exportMaskBytes());

  const importMaskBytes = (bytes: Uint8Array): number => {
    const len = Math.min(pixelCount, bytes.length);
    for (let i = 0; i < len; i += 1) {
      const o = i * 4;
      rgba[o] = bytes[i];
      rgba[o + 1] = 0;
    }
    for (let i = len; i < pixelCount; i += 1) {
      const o = i * 4;
      rgba[o] = 255;
      rgba[o + 1] = 0;
    }
    recomputeGrimeSum();
    hasActiveWetness = false;
    uniforms.uSnapShimmer.value = 0;
    dirtyGpu = true;
    maskTexture.needsUpdate = true;
    return getCleanRatio();
  };

  const importHalfWashedSnapshot = (snapshot: HalfWashedMaskSnapshot): number => {
    const decoded = decodeHalfWashedMask(snapshot);
    return importMaskBytes(decoded);
  };

  const findDirtyUvCenter = (): { u: number; v: number } | null => {
    let sumX = 0;
    let sumY = 0;
    let dirtyWeight = 0;
    for (let py = 0; py < height; py += 1) {
      const rowOffset = py * width;
      for (let px = 0; px < width; px += 1) {
        const g = rgba[(rowOffset + px) * 4];
        if (g > DIRTY_PIXEL_THRESHOLD) {
          sumX += (px + 0.5) * g;
          sumY += (py + 0.5) * g;
          dirtyWeight += g;
        }
      }
    }
    if (dirtyWeight <= 0) return null;
    return {
      u: clamp01(sumX / dirtyWeight / width),
      v: clamp01(sumY / dirtyWeight / height),
    };
  };

  const reuploadToGpu = (): void => {
    maskTexture.needsUpdate = true;
    dirtyGpu = false;
  };

  const update = (dtSec: number): void => {
    const dt = Math.min(dtSec, 0.1);
    uniforms.uWashTime.value += dt;

    if (uniforms.uSnapShimmer.value > 0) {
      uniforms.uSnapShimmer.value = Math.max(0, uniforms.uSnapShimmer.value - dt * 0.95);
    }
    if (uniforms.uResistFlash.value > 0) {
      uniforms.uResistFlash.value = Math.max(0, uniforms.uResistFlash.value - dt * 2.4);
    }

    // Dry active wetness gently over ~2.2 seconds, stepping only when >= 1 byte decays
    if (hasActiveWetness) {
      wetDryAccum += dt * (255 / 2.2);
      const decay = Math.floor(wetDryAccum);
      if (decay >= 1) {
        wetDryAccum -= decay;
        let stillWet = false;
        for (let i = 0; i < pixelCount; i += 1) {
          const idx = i * 4 + 1;
          const w = rgba[idx];
          if (w > 0) {
            const next = w > decay ? w - decay : 0;
            rgba[idx] = next;
            if (next > 0) stillWet = true;
          }
        }
        hasActiveWetness = stillWet;
        dirtyGpu = true;
      }
    }

    if (dirtyGpu) {
      maskTexture.needsUpdate = true;
      dirtyGpu = false;
    }
  };

  const dispose = (): void => {
    maskTexture.dispose();
    material.dispose();
  };

  return {
    surfaceId: options.surfaceId,
    maskTier: options.maskTier,
    width,
    height,
    grimeType,
    material,
    stampUv,
    getCleanRatio,
    snapSpotless,
    resetDirty,
    setPingPulse,
    triggerResistFlash,
    exportMaskBytes,
    exportHalfWashedSnapshot,
    importMaskBytes,
    importHalfWashedSnapshot,
    findDirtyUvCenter,
    reuploadToGpu,
    update,
    dispose,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
