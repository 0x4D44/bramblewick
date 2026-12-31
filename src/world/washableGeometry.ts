import * as THREE from 'three';

export interface WashableSubPart {
  /** Non-indexed or indexed BufferGeometry in prop-local space. */
  readonly geometry: THREE.BufferGeometry;
  /** Relative area weight in the 100%-coverage uv1 wash mask atlas. */
  readonly areaWeight: number;
}

export interface VisibleBoxSpec {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly offsetZ?: number;
  readonly faces?: {
    readonly px?: boolean;
    readonly nx?: boolean;
    readonly py?: boolean;
    readonly ny?: boolean;
    readonly pz?: boolean;
    readonly nz?: boolean;
  };
  /** World-unit tiling scale for base procedural texture (uv channel 0). */
  readonly uvScale?: number;
  /** Warm vertex-AO darkening at bottom edges (0 = none, 0.22 = cosy floor contact). */
  readonly bottomAo?: number;
}

/**
 * Creates separate visible quad faces of a bevel-friendly box with world-scaled
 * base UVs (channel 0) and subtle warm baked vertex-AO at the base — omitting
 * unreachable back/bottom faces so 100% of washable grime pixels are reachable!
 */
export function buildVisibleBoxParts(spec: VisibleBoxSpec): WashableSubPart[] {
  const { width: w, height: h, depth: d } = spec;
  const ox = spec.offsetX ?? 0;
  const oy = spec.offsetY ?? 0;
  const oz = spec.offsetZ ?? 0;
  const uvScale = spec.uvScale ?? 1.0;
  const ao = spec.bottomAo ?? 0.14;
  const faces = {
    px: spec.faces?.px ?? true,
    nx: spec.faces?.nx ?? true,
    py: spec.faces?.py ?? true,
    ny: spec.faces?.ny ?? false,
    pz: spec.faces?.pz ?? true,
    nz: spec.faces?.nz ?? false,
  };

  const parts: WashableSubPart[] = [];
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hd = d * 0.5;

  const pushFace = (
    planeW: number,
    planeH: number,
    rotX: number,
    rotY: number,
    tx: number,
    ty: number,
    tz: number,
    verticalAo: boolean,
  ): void => {
    const g = new THREE.PlaneGeometry(planeW, planeH, 1, 1);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * planeW * uvScale, uv.getY(i) * planeH * uvScale);
    }

    // Subtle warm baked AO at the bottom edge so props sit solidly on terracotta tiles
    const colors = new Float32Array(g.getAttribute('position').count * 3);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i += 1) {
      const yNorm = verticalAo ? (pos.getY(i) + planeH * 0.5) / Math.max(0.001, planeH) : 1.0;
      const shade = 1.0 - ao * (1.0 - yNorm);
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade * (1.0 - ao * 0.08 * (1.0 - yNorm));
      colors[i * 3 + 2] = shade * (1.0 - ao * 0.18 * (1.0 - yNorm));
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const m = new THREE.Matrix4()
      .makeTranslation(tx + ox, ty + oy, tz + oz)
      .multiply(new THREE.Matrix4().makeRotationY(rotY))
      .multiply(new THREE.Matrix4().makeRotationX(rotX));
    g.applyMatrix4(m);
    parts.push({ geometry: g, areaWeight: Math.max(0.04, planeW * planeH) });
  };

  if (faces.pz) pushFace(w, h, 0, 0, 0, 0, hd, true);
  if (faces.nz) pushFace(w, h, 0, Math.PI, 0, 0, -hd, true);
  if (faces.px) pushFace(d, h, 0, Math.PI / 2, hw, 0, 0, true);
  if (faces.nx) pushFace(d, h, 0, -Math.PI / 2, -hw, 0, 0, true);
  if (faces.py) pushFace(w, d, -Math.PI / 2, 0, 0, hh, 0, false);
  if (faces.ny) pushFace(w, d, Math.PI / 2, 0, 0, -hh, 0, false);

  return parts;
}

/**
 * Adds subtle warm baked vertex-AO to any geometry (cylinders, lathes, rounded props)
 * based on local Y height so every handmade toy piece feels grounded and sculptural.
 */
export function applyWarmVertexAo(
  geometry: THREE.BufferGeometry,
  bottomY: number,
  topY: number,
  strength = 0.16,
  tintHex?: string,
): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const tint = tintHex ? new THREE.Color(tintHex) : new THREE.Color(1, 1, 1);
  const span = Math.max(0.001, topY - bottomY);

  for (let i = 0; i < pos.count; i += 1) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - bottomY) / span));
    const factor = 1.0 - strength * (1.0 - t) * (1.0 - t);
    colors[i * 3] = tint.r * factor;
    colors[i * 3 + 1] = tint.g * factor * (1.0 - strength * 0.08 * (1.0 - t));
    colors[i * 3 + 2] = tint.b * factor * (1.0 - strength * 0.18 * (1.0 - t));
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Merges all washable sub-parts of a kitchen prop into ONE `BufferGeometry`
 * (1 draw call!) while assigning a guaranteed 100%-coverage, non-overlapping
 * `uv1` atlas proportional to each part's surface area.
 *
 * Guarantees:
 * - Zero UV overlap (spraying the front never erases the top or sides)
 * - Zero dead pixels in [0..1]x[0..1] (100% of grime pixels are reachable!)
 * - Preserves world-scaled `uv` channel 0 for crisp procedural textures
 */
export function mergeWashableParts(parts: WashableSubPart[]): THREE.BufferGeometry {
  if (parts.length === 0) {
    throw new Error('mergeWashableParts requires at least one part');
  }

  // Partition parts into 1..3 balanced rows summing to exact 1.0 height,
  // and within each row columns summing to exact 1.0 width -> 100% UV coverage!
  const rowCount = parts.length <= 2 ? 1 : parts.length <= 6 ? 2 : 3;
  const rows: Array<{ indices: number[]; weightSum: number }> = Array.from(
    { length: rowCount },
    () => ({ indices: [], weightSum: 0 }),
  );

  // Greedy balance by largest area first for crisp texel density
  const sortedIdx = parts
    .map((p, idx) => ({ idx, w: Math.max(0.01, p.areaWeight) }))
    .sort((a, b) => b.w - a.w);

  for (const item of sortedIdx) {
    let minRow = rows[0];
    for (let r = 1; r < rows.length; r += 1) {
      if (rows[r].weightSum < minRow.weightSum) {
        minRow = rows[r];
      }
    }
    minRow.indices.push(item.idx);
    minRow.weightSum += item.w;
  }

  const activeRows = rows.filter((r) => r.indices.length > 0);
  const totalWeight = activeRows.reduce((s, r) => s + r.weightSum, 0);

  const rects: Array<{ u0: number; v0: number; u1: number; v1: number }> = new Array(parts.length);
  let curV = 0;
  for (let r = 0; r < activeRows.length; r += 1) {
    const row = activeRows[r];
    const rowH = r === activeRows.length - 1 ? 1.0 - curV : row.weightSum / totalWeight;
    let curU = 0;
    for (let c = 0; c < row.indices.length; c += 1) {
      const idx = row.indices[c];
      const w = Math.max(0.01, parts[idx].areaWeight);
      const colW = c === row.indices.length - 1 ? 1.0 - curU : w / row.weightSum;
      rects[idx] = { u0: curU, v0: curV, u1: curU + colW, v1: curV + rowH };
      curU += colW;
    }
    curV += rowH;
  }

  // Convert each part to non-indexed and normalize its local UV into its exact rect in uv1
  const nonIndexedParts: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (let p = 0; p < parts.length; p += 1) {
    const raw = parts[p].geometry;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    const pos = g.getAttribute('position');
    const count = pos.count;

    // Ensure uv0 exists
    let uv0 = g.getAttribute('uv');
    if (!uv0) {
      const fallbackUv = new Float32Array(count * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(fallbackUv, 2));
      uv0 = g.getAttribute('uv');
    }

    // Ensure color attribute exists
    if (!g.getAttribute('color')) {
      const white = new Float32Array(count * 3);
      white.fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(white, 3));
    }

    // Find uv0 bounds of this sub-part to normalize cleanly into [0..1] before mapping into atlas rect
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < count; i += 1) {
      const u = uv0.getX(i);
      const v = uv0.getY(i);
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const spanU = Math.max(0.0001, maxU - minU);
    const spanV = Math.max(0.0001, maxV - minV);
    const rect = rects[p];

    const uv1Arr = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      const nu = (uv0.getX(i) - minU) / spanU;
      const nv = (uv0.getY(i) - minV) / spanV;
      uv1Arr[i * 2] = rect.u0 + nu * (rect.u1 - rect.u0);
      uv1Arr[i * 2 + 1] = rect.v0 + nv * (rect.v1 - rect.v0);
    }
    g.setAttribute('uv1', new THREE.BufferAttribute(uv1Arr, 2));

    nonIndexedParts.push(g);
    totalVerts += count;
    raw.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uv0s = new Float32Array(totalVerts * 2);
  const uv1s = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexedParts) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv0 = g.getAttribute('uv');
    const uv1 = g.getAttribute('uv1');
    const col = g.getAttribute('color');
    const count = pos.count;

    for (let i = 0; i < count; i += 1) {
      const idx = offset + i;
      positions[idx * 3] = pos.getX(i);
      positions[idx * 3 + 1] = pos.getY(i);
      positions[idx * 3 + 2] = pos.getZ(i);

      normals[idx * 3] = norm.getX(i);
      normals[idx * 3 + 1] = norm.getY(i);
      normals[idx * 3 + 2] = norm.getZ(i);

      uv0s[idx * 2] = uv0.getX(i);
      uv0s[idx * 2 + 1] = uv0.getY(i);

      uv1s[idx * 2] = uv1.getX(i);
      uv1s[idx * 2 + 1] = uv1.getY(i);

      colors[idx * 3] = col.getX(i);
      colors[idx * 3 + 1] = col.getY(i);
      colors[idx * 3 + 2] = col.getZ(i);
    }

    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv0s, 2));
  merged.setAttribute('uv1', new THREE.BufferAttribute(uv1s, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Ensures any simple standalone washable geometry (like the terracotta floor or
 * lathe-turned copper kettle) carries a `uv1` attribute matching [0..1]x[0..1].
 */
export function ensureWashUv1(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geometry.getAttribute('uv1')) {
    const uv = geometry.getAttribute('uv');
    if (uv) {
      geometry.setAttribute('uv1', uv.clone());
    }
  }
  return geometry;
}

/**
 * Converts a disc or ring geometry (CircleGeometry / RingGeometry) into a
 * non-indexed geometry with seamless 100%-coverage polar `uv1` coordinates
 * (`u = angle / 2PI`, `v = (r - innerR) / (outerR - innerR)`).
 * Eliminates dead square corners & dead inner holes so 100% of mask pixels are reachable!
 */
export function makePolarWashableDisc(
  raw: THREE.BufferGeometry,
  innerRadius: number,
  outerRadius: number,
  plane: 'xy' | 'xz',
): THREE.BufferGeometry {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  raw.dispose();
  const pos = g.getAttribute('position');
  const count = pos.count;
  const uv1 = new Float32Array(count * 2);
  const spanR = Math.max(0.0001, outerRadius - innerRadius);

  // Process triangle-by-triangle so wrap-around triangles spanning 2PI -> 0 never fold across UV!
  for (let t = 0; t + 2 < count; t += 3) {
    const angs: [number, number, number] = [0, 0, 0];
    const rads: [number, number, number] = [0, 0, 0];
    let maxNonCenterAng = 0;
    let hasNonCenter = false;

    for (let k = 0; k < 3; k += 1) {
      const idx = t + k;
      const a = pos.getX(idx);
      const b = plane === 'xy' ? pos.getY(idx) : pos.getZ(idx);
      const r = Math.hypot(a, b);
      rads[k] = Math.max(0, Math.min(1, (r - innerRadius) / spanR));
      let ang = Math.atan2(b, a);
      if (ang < -1e-5) ang += Math.PI * 2;
      else if (ang < 0) ang = 0;
      angs[k] = ang;
      if (r > 1e-4) {
        if (!hasNonCenter || ang > maxNonCenterAng) {
          maxNonCenterAng = ang;
          hasNonCenter = true;
        }
      }
    }

    // Center vertex takes midpoint angle of the two outer vertices; fix 2PI seam wrap!
    const validAngs: number[] = [];
    for (let k = 0; k < 3; k += 1) {
      const idx = t + k;
      const r = Math.hypot(pos.getX(idx), plane === 'xy' ? pos.getY(idx) : pos.getZ(idx));
      if (r > 1e-4) validAngs.push(angs[k]);
    }
    let minA = Infinity;
    let maxA = -Infinity;
    for (const a of validAngs) {
      if (a < minA) minA = a;
      if (a > maxA) maxA = a;
    }
    const wraps = maxA - minA > Math.PI;
    for (let k = 0; k < 3; k += 1) {
      const idx = t + k;
      const r = Math.hypot(pos.getX(idx), plane === 'xy' ? pos.getY(idx) : pos.getZ(idx));
      let a = angs[k];
      if (r <= 1e-4) {
        // Center vertex of disc: average outer angles
        let sum = 0;
        for (const va of validAngs) sum += wraps && va < Math.PI ? va + Math.PI * 2 : va;
        a = validAngs.length > 0 ? sum / validAngs.length : 0;
      } else if (wraps && a < Math.PI) {
        a += Math.PI * 2;
      }
      uv1[idx * 2] = Math.max(0, Math.min(1, a / (Math.PI * 2)));
      uv1[idx * 2 + 1] = rads[k];
    }
  }

  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * Looks up the closest 3D world position on a washable mesh corresponding to
 * a UV1 coordinate (used so Pip zips straight over to the exact remaining smudge!).
 */
export function findWorldPointForWashUv(
  mesh: THREE.Mesh,
  u: number,
  v: number,
  out: THREE.Vector3,
): boolean {
  const geom = mesh.geometry;
  const uv1 = geom.getAttribute('uv1') ?? geom.getAttribute('uv');
  const pos = geom.getAttribute('position');
  if (!uv1 || !pos) return false;

  let bestDistSq = Infinity;
  let bestIdx = -1;
  for (let i = 0; i < uv1.count; i += 1) {
    const du = uv1.getX(i) - u;
    const dv = uv1.getY(i) - v;
    const d2 = du * du + dv * dv;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  if (bestIdx < 0) return false;
  out.set(pos.getX(bestIdx), pos.getY(bestIdx), pos.getZ(bestIdx));
  mesh.updateWorldMatrix(true, false);
  out.applyMatrix4(mesh.matrixWorld);
  return true;
}

/**
 * Ensures any geometry carries a white RGB `color` vertex attribute so all
 * opaque PBR meshes can share ONE compiled Three.js `MeshStandardMaterial`
 * shader program (`map + vertexColors`, keeping WebGL programs <= 10!).
 */
export function ensureVertexColors(
  geometry: THREE.BufferGeometry,
  tintHex: THREE.ColorRepresentation = '#FFFFFF',
): THREE.BufferGeometry {
  if (!geometry.getAttribute('color')) {
    const pos = geometry.getAttribute('position');
    const col = new THREE.Color(tintHex);
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 1) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return geometry;
}

/**
 * Merges static non-washable decorative meshes sharing the same material into a
 * single BufferGeometry to keep Kitchen draw calls well under the 120 budget.
 */
export function mergeStaticGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (const raw of geometries) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const count = g.getAttribute('position').count;
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    prepared.push(g);
    totalVerts += count;
    raw.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  colors.fill(1);

  let offset = 0;
  for (const g of prepared) {
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    const count = pos.count;
    for (let i = 0; i < count; i += 1) {
      const idx = offset + i;
      positions[idx * 3] = pos.getX(i);
      positions[idx * 3 + 1] = pos.getY(i);
      positions[idx * 3 + 2] = pos.getZ(i);
      normals[idx * 3] = norm.getX(i);
      normals[idx * 3 + 1] = norm.getY(i);
      normals[idx * 3 + 2] = norm.getZ(i);
      uvs[idx * 2] = uv.getX(i);
      uvs[idx * 2 + 1] = uv.getY(i);
    }
    offset += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export interface ColoredGeoPart {
  readonly geometry: THREE.BufferGeometry;
  readonly color: THREE.ColorRepresentation;
}

/**
 * Merges multiple sculpted sub-parts with per-part sRGB->linear vertex colors
 * into ONE draw-call `BufferGeometry` (ideal for rigid toy-character limbs,
 * heads, props, and painted kitchen clutter).
 */
export function mergeColoredGeometries(parts: ColoredGeoPart[]): THREE.BufferGeometry {
  const prepared: Array<{ geom: THREE.BufferGeometry; col: THREE.Color }> = [];
  let totalVerts = 0;

  for (const part of parts) {
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const count = g.getAttribute('position').count;
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    prepared.push({ geom: g, col: new THREE.Color(part.color) });
    totalVerts += count;
    part.geometry.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const { geom, col } of prepared) {
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    const uv = geom.getAttribute('uv');
    const count = pos.count;
    for (let i = 0; i < count; i += 1) {
      const idx = offset + i;
      positions[idx * 3] = pos.getX(i);
      positions[idx * 3 + 1] = pos.getY(i);
      positions[idx * 3 + 2] = pos.getZ(i);
      normals[idx * 3] = norm.getX(i);
      normals[idx * 3 + 1] = norm.getY(i);
      normals[idx * 3 + 2] = norm.getZ(i);
      uvs[idx * 2] = uv.getX(i);
      uvs[idx * 2 + 1] = uv.getY(i);
      colors[idx * 3] = col.r;
      colors[idx * 3 + 1] = col.g;
      colors[idx * 3 + 2] = col.b;
    }
    offset += count;
    geom.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Applies a local position / Euler rotation / scale transform in-place to a
 * geometry before merging it into a single-draw-call batch.
 */
export function transformGeometry(
  geometry: THREE.BufferGeometry,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])),
    new THREE.Vector3(scale[0], scale[1], scale[2]),
  );
  geometry.applyMatrix4(m);
  return geometry;
}

