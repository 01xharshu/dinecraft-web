// Dinecraft WASM World Generator & Mesher (AssemblyScript)
// Generates deterministic open-world terrain (mountains, river, road, bridges, trees,
// cave entrance descending into the underground Lava-world) and builds WebGPU vertex/index buffers.

export const CHUNK_X: i32 = 16;
export const CHUNK_Y: i32 = 96;
export const CHUNK_Z: i32 = 16;
export const CHUNK_VOL: i32 = CHUNK_X * CHUNK_Y * CHUNK_Z; // 24576
export const PAD_X: i32 = 18;
export const PAD_Z: i32 = 18;
export const PAD_VOL: i32 = PAD_X * CHUNK_Y * PAD_Z; // 31104

export const WATER_LEVEL: i32 = 38;
export const LAVA_LEVEL: i32 = 5;

// Block IDs (must match src/types.ts)
const AIR: u8 = 0;
const GRASS: u8 = 1;
const DIRT: u8 = 2;
const STONE: u8 = 3;
const COBBLESTONE: u8 = 4;
const SAND: u8 = 5;
const WOOD: u8 = 6;
const LEAVES: u8 = 7;
const PLANKS: u8 = 8;
const ROAD: u8 = 9;
const ROAD_STRIPE: u8 = 10;
const SNOW: u8 = 11;
const GOLD_ORE: u8 = 12;
const DIAMOND_ORE: u8 = 13;
const OBSIDIAN: u8 = 14;
const BASALT: u8 = 15;
const GLOWSTONE: u8 = 16;
const BEDROCK: u8 = 17;
const BRICK: u8 = 18;
const GLASS: u8 = 19;
const WATER: u8 = 20;
const LAVA: u8 = 21;

// Static memory buffers for zero-copy JS <-> WASM exchange
const CHUNK_BLOCKS_PTR: usize = memory.data(24576);
const PADDED_BLOCKS_PTR: usize = memory.data(31104);

// Max vertices per chunk pass (safe upper bound: 90,000 verts * 7 floats * 4 bytes = 2.52MB)
const MAX_VERTS: i32 = 90000;
const MAX_INDICES: i32 = 135000;

const OPAQUE_VERTS_PTR: usize = memory.data(90000 * 7 * 4);
const OPAQUE_INDS_PTR: usize = memory.data(135000 * 4);
const TRANS_VERTS_PTR: usize = memory.data(45000 * 7 * 4);
const TRANS_INDS_PTR: usize = memory.data(67500 * 4);

let outOpaqueVertCount: i32 = 0;
let outOpaqueIndCount: i32 = 0;
let outTransVertCount: i32 = 0;
let outTransIndCount: i32 = 0;

export function getChunkBlocksPtr(): usize { return CHUNK_BLOCKS_PTR; }
export function getPaddedBlocksPtr(): usize { return PADDED_BLOCKS_PTR; }
export function getOpaqueVertsPtr(): usize { return OPAQUE_VERTS_PTR; }
export function getOpaqueIndsPtr(): usize { return OPAQUE_INDS_PTR; }
export function getTransVertsPtr(): usize { return TRANS_VERTS_PTR; }
export function getTransIndsPtr(): usize { return TRANS_INDS_PTR; }
export function getOpaqueVertCount(): i32 { return outOpaqueVertCount; }
export function getOpaqueIndCount(): i32 { return outOpaqueIndCount; }
export function getTransVertCount(): i32 { return outTransVertCount; }
export function getTransIndCount(): i32 { return outTransIndCount; }

@inline
function hash2i(x: i32, z: i32, seed: i32): u32 {
  let h: u32 = <u32>(x * 374761393 + z * 668265263 + seed * 1442695041);
  h = (h ^ (h >> 13)) * 1274126177;
  return h ^ (h >> 16);
}

@inline
function hash3i(x: i32, y: i32, z: i32, seed: i32): u32 {
  let h: u32 = <u32>(x * 374761393 + y * 2147483647 + z * 668265263 + seed * 1442695041);
  h = (h ^ (h >> 13)) * 1274126177;
  return h ^ (h >> 16);
}

@inline
function rand01(x: i32, z: i32, seed: i32): f64 {
  return <f64>(hash2i(x, z, seed) & 0xFFFF) / 65535.0;
}

@inline
function rand3_01(x: i32, y: i32, z: i32, seed: i32): f64 {
  return <f64>(hash3i(x, y, z, seed) & 0xFFFF) / 65535.0;
}

@inline
function smoothstep(t: f64): f64 {
  return t * t * (3.0 - 2.0 * t);
}

@inline
function lerp(a: f64, b: f64, t: f64): f64 {
  return a + (b - a) * t;
}

function valueNoise2D(x: f64, z: f64, seed: i32): f64 {
  let xi: i32 = <i32>Math.floor(x);
  let zi: i32 = <i32>Math.floor(z);
  let xf: f64 = smoothstep(x - <f64>xi);
  let zf: f64 = smoothstep(z - <f64>zi);

  let v00 = rand01(xi, zi, seed);
  let v10 = rand01(xi + 1, zi, seed);
  let v01 = rand01(xi, zi + 1, seed);
  let v11 = rand01(xi + 1, zi + 1, seed);

  return lerp(lerp(v00, v10, xf), lerp(v01, v11, xf), zf);
}

function valueNoise3D(x: f64, y: f64, z: f64, seed: i32): f64 {
  let xi: i32 = <i32>Math.floor(x);
  let yi: i32 = <i32>Math.floor(y);
  let zi: i32 = <i32>Math.floor(z);
  let xf: f64 = smoothstep(x - <f64>xi);
  let yf: f64 = smoothstep(y - <f64>yi);
  let zf: f64 = smoothstep(z - <f64>zi);

  let c000 = rand3_01(xi, yi, zi, seed);
  let c100 = rand3_01(xi + 1, yi, zi, seed);
  let c010 = rand3_01(xi, yi + 1, zi, seed);
  let c110 = rand3_01(xi + 1, yi + 1, zi, seed);
  let c001 = rand3_01(xi, yi, zi + 1, seed);
  let c101 = rand3_01(xi + 1, yi, zi + 1, seed);
  let c011 = rand3_01(xi, yi + 1, zi + 1, seed);
  let c111 = rand3_01(xi + 1, yi + 1, zi + 1, seed);

  let x00 = lerp(c000, c100, xf);
  let x10 = lerp(c010, c110, xf);
  let x01 = lerp(c001, c101, xf);
  let x11 = lerp(c011, c111, xf);
  return lerp(lerp(x00, x10, yf), lerp(x01, x11, yf), zf);
}

function fbm2D(x: f64, z: f64, seed: i32): f64 {
  let val: f64 = 0.0;
  let amp: f64 = 0.5;
  let freq: f64 = 1.0;
  for (let i = 0; i < 4; i++) {
    val += amp * valueNoise2D(x * freq, z * freq, seed + i * 97);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

// Road runs continuously across X, curving gently in Z
@inline
export function getRoadCenterZ(wx: f64): f64 {
  return Math.sin(wx * 0.022) * 14.0 + Math.cos(wx * 0.009) * 8.0;
}

// River runs roughly North-South along Z, curving in X
@inline
export function getRiverCenterX(wz: f64): f64 {
  return 26.0 + Math.sin(wz * 0.030) * 15.0 + Math.cos(wz * 0.014) * 7.0;
}

function rawTerrainHeight(wx: f64, wz: f64, seed: i32): f64 {
  let base = fbm2D(wx * 0.013, wz * 0.013, seed);
  let detail = fbm2D(wx * 0.045, wz * 0.045, seed + 501) * 4.5;

  // Dramatic mountains especially outside central valley
  let mNoise = fbm2D(wx * 0.0085, wz * 0.0085, seed + 911);
  let ridge = 1.0 - Math.abs(mNoise * 2.0 - 1.0);
  ridge = ridge * ridge;

  let distFromSpawn = Math.sqrt(wx * wx + wz * wz);
  let valleyFactor = Math.min(1.0, Math.max(0.0, (distFromSpawn - 22.0) / 48.0));

  let h = 39.5 + base * 12.0 + detail + ridge * 36.0 * valleyFactor;
  return h;
}

export function getRoadHeight(wx: f64, seed: i32): i32 {
  let rz = getRoadCenterZ(wx);
  let h = rawTerrainHeight(wx, rz, seed);
  // Keep road above river water level and smoothly capped
  let clamped = Math.max(<f64>(WATER_LEVEL + 3), Math.min(54.0, h));
  return <i32>Math.round(clamped);
}

export function getSurfaceHeight(wx: i32, wz: i32, seed: i32): i32 {
  let fx = <f64>wx;
  let fz = <f64>wz;

  let h = rawTerrainHeight(fx, fz, seed);

  // Carve River channel
  let rcx = getRiverCenterX(fz);
  let riverDist = Math.abs(fx - rcx);
  if (riverDist < 10.0) {
    let t = Math.max(0.0, (riverDist - 4.0) / 6.0);
    let st = smoothstep(t);
    let bedH = 33.0 + fbm2D(fx * 0.08, fz * 0.08, seed + 333) * 2.0;
    h = lerp(bedH, h, st);
  }

  // Blend smoothly to Road height
  let roadZ = getRoadCenterZ(fx);
  let roadDist = Math.abs(fz - roadZ);
  let roadH = <f64>getRoadHeight(fx, seed);
  if (roadDist < 9.5) {
    let rt = Math.max(0.0, (roadDist - 3.6) / 5.9);
    let srt = smoothstep(rt);
    // Do not raise riverbed outside bridge deck
    if (riverDist >= 6.0 || roadDist <= 3.6) {
      h = lerp(roadH, h, srt);
    }
  }

  let iy = <i32>Math.floor(h);
  if (iy < 25) iy = 25;
  if (iy > 89) iy = 89;
  return iy;
}

// Cave entrance at (52, 28) descending to Lava World at (86, 62, y=10)
function isInsideGrandCaveTunnel(wx: i32, wy: i32, wz: i32): i32 {
  // Returns: 0 = no, 1 = air cavity, 2 = cobblestone ramp floor, 3 = glowstone marker, 4 = obsidian arch
  let x0: f64 = 52.0;
  let z0: f64 = 28.0;
  let y0: f64 = 43.0;
  let x1: f64 = 88.0;
  let z1: f64 = 64.0;
  let y1: f64 = 9.0;

  let dx = x1 - x0;
  let dz = z1 - z0;
  let dy = y1 - y0;
  let lenSq = dx * dx + dz * dz;

  let px = <f64>wx - x0;
  let pz = <f64>wz - z0;
  let t = (px * dx + pz * dz) / lenSq;
  if (t < -0.06 || t > 1.06) return 0;

  let tc = Math.max(0.0, Math.min(1.0, t));
  let cx = x0 + dx * tc;
  let cz = z0 + dz * tc;
  let cy = y0 + dy * tc;

  let distXZ = Math.sqrt((<f64>wx - cx) * (<f64>wx - cx) + (<f64>wz - cz) * (<f64>wz - cz));
  if (distXZ > 4.6) return 0;

  let fy = <f64>wy - cy;

  // Tunnel floor (walkable ramp)
  if (fy >= -1.5 && fy < 0.0 && distXZ <= 3.3) {
    return 2;
  }

  // Tunnel air interior
  if (fy >= 0.0 && fy <= 4.6 && distXZ <= 3.3) {
    return 1;
  }

  // Glowstone lanterns along tunnel walls
  if (fy >= 2.0 && fy <= 3.2 && distXZ > 3.2 && distXZ <= 4.3) {
    let step = <i32>Math.round(tc * 12.0);
    if (Math.abs(tc * 12.0 - <f64>step) < 0.18) {
      return 3;
    }
  }

  // Obsidian archway at entrance & exit
  if ((t > -0.03 && t < 0.05) || (t > 0.95 && t < 1.03)) {
    if (fy >= -1.0 && fy <= 5.5 && distXZ >= 3.2 && distXZ <= 4.5) {
      return 4;
    }
  }

  return 0;
}

@inline
function isVillageExclusion(fx: f64, fz: f64): bool {
  return fx >= -18.0 && fx <= 22.0 && fz >= -12.0 && fz <= 24.0;
}

@inline
function isTreeAt(wx: i32, wz: i32, seed: i32): bool {
  // Deterministic forest placement + road/river/cave/village exclusion
  if (rand01(wx, wz, seed + 777) < 0.962) return false;
  let fx = <f64>wx;
  let fz = <f64>wz;
  if (isVillageExclusion(fx, fz)) return false;
  if (Math.abs(fz - getRoadCenterZ(fx)) < 6.0) return false;
  if (Math.abs(fx - getRiverCenterX(fz)) < 9.5) return false;
  if (Math.abs(fx - 52.0) < 9.0 && Math.abs(fz - 28.0) < 9.0) return false;
  let surf = getSurfaceHeight(wx, wz, seed);
  if (surf <= WATER_LEVEL + 1 || surf >= 64) return false;
  return true;
}

@inline
function setWorldBlockIfInChunk(
  wx: i32, wy: i32, wz: i32,
  baseX: i32, baseZ: i32,
  id: u8
): void {
  if (wy < 1 || wy >= CHUNK_Y) return;
  if (wx < baseX || wx >= baseX + CHUNK_X || wz < baseZ || wz >= baseZ + CHUNK_Z) return;
  setBlock(wx - baseX, wy, wz - baseZ, id);
}

function buildBoxStructure(
  x0: i32, y0: i32, z0: i32,
  x1: i32, y1: i32, z1: i32,
  wallBlock: u8,
  floorBlock: u8,
  roofBlock: u8,
  pillarBlock: u8,
  baseX: i32, baseZ: i32
): void {
  if (x1 < baseX || x0 >= baseX + CHUNK_X || z1 < baseZ || z0 >= baseZ + CHUNK_Z) return;
  for (let wx = x0; wx <= x1; wx++) {
    for (let wz = z0; wz <= z1; wz++) {
      if (wx < baseX || wx >= baseX + CHUNK_X || wz < baseZ || wz >= baseZ + CHUNK_Z) continue;
      let isEdgeX = wx == x0 || wx == x1;
      let isEdgeZ = wz == z0 || wz == z1;
      let isCorner = isEdgeX && isEdgeZ;

      // Clear foundation downward slightly
      for (let fy = y0 - 3; fy < y0; fy++) {
        setWorldBlockIfInChunk(wx, fy, wz, baseX, baseZ, COBBLESTONE);
      }

      for (let wy = y0; wy <= y1; wy++) {
        let blk: u8 = AIR;
        if (wy == y0) {
          blk = floorBlock;
        } else if (wy == y1) {
          blk = roofBlock;
        } else if (isCorner) {
          blk = pillarBlock;
        } else if (isEdgeX || isEdgeZ) {
          // Doorway on south (+Z) center & glass windows
          let midX = (x0 + x1) >> 1;
          let midZ = (z0 + z1) >> 1;
          if (wz == z1 && Math.abs(wx - midX) <= 1 && wy <= y0 + 2) {
            // A solid timber door with open side clearance makes every home readable.
            blk = wx == midX ? WOOD : AIR;
          } else if (wy == y0 + 2 && (Math.abs(wx - midX) <= 1 || Math.abs(wz - midZ) <= 1)) {
            blk = GLASS;
          } else {
            blk = wallBlock;
          }
        }
        setWorldBlockIfInChunk(wx, wy, wz, baseX, baseZ, blk);
      }
    }
  }
}

function buildUtilityPole(wx: i32, wz: i32, baseX: i32, baseZ: i32, seed: i32): void {
  let y = getSurfaceHeight(wx, wz, seed);
  for (let dy = 0; dy <= 8; dy++) setWorldBlockIfInChunk(wx, y + dy, wz, baseX, baseZ, dy == 8 ? GLOWSTONE : WOOD);
  for (let dx = -2; dx <= 2; dx++) {
    setWorldBlockIfInChunk(wx + dx, y + 7, wz, baseX, baseZ, WOOD);
    if (Math.abs(dx) == 2) setWorldBlockIfInChunk(wx + dx, y + 6, wz, baseX, baseZ, GLOWSTONE);
  }
}

function buildCamp(cx: i32, cz: i32, baseX: i32, baseZ: i32, seed: i32): void {
  let y = getSurfaceHeight(cx, cz, seed);
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    if (Math.abs(dx) == 3 || Math.abs(dz) == 3) setWorldBlockIfInChunk(cx + dx, y, cz + dz, baseX, baseZ, COBBLESTONE);
  }
  // Two canvas-like tent slopes and a warm fire ring.
  for (let dx = -2; dx <= 2; dx++) {
    let h = 3 - Math.abs(dx);
    for (let dy = 1; dy <= h; dy++) {
      setWorldBlockIfInChunk(cx + dx, y + dy, cz - 2, baseX, baseZ, LEAVES);
      setWorldBlockIfInChunk(cx + dx, y + dy, cz + 2, baseX, baseZ, LEAVES);
    }
  }
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    if (Math.abs(dx) + Math.abs(dz) == 1) setWorldBlockIfInChunk(cx + dx, y + 1, cz + dz, baseX, baseZ, COBBLESTONE);
  }
  setWorldBlockIfInChunk(cx, y + 1, cz, baseX, baseZ, GLOWSTONE);
}

function buildIndiaGate(cx: i32, cz: i32, baseX: i32, baseZ: i32, seed: i32): void {
  let y = getSurfaceHeight(cx, cz, seed);
  for (let dx = -6; dx <= 6; dx++) for (let dz = -1; dz <= 1; dz++) {
    for (let dy = 0; dy <= 8; dy++) {
      let edge = Math.abs(dx) >= 5;
      let arch = (Math.abs(dx) == 4 && dy >= 6) || (Math.abs(dx) <= 3 && dy == 8);
      if (edge || arch) setWorldBlockIfInChunk(cx + dx, y + dy, cz + dz, baseX, baseZ, dy == 8 ? GLOWSTONE : BRICK);
    }
  }
  // Clear the ceremonial archway beneath its crown.
  for (let dx = -3; dx <= 3; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 1; dy <= 6; dy++) {
    setWorldBlockIfInChunk(cx + dx, y + dy, cz + dz, baseX, baseZ, AIR);
  }
}

function buildRiverBoat(cx: i32, cz: i32, baseX: i32, baseZ: i32): void {
  let y = WATER_LEVEL + 1;
  for (let dz = -3; dz <= 3; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (Math.abs(dz) == 3 || Math.abs(dx) == 1) setWorldBlockIfInChunk(cx + dx, y, cz + dz, baseX, baseZ, PLANKS);
  }
  setWorldBlockIfInChunk(cx, y + 1, cz, baseX, baseZ, WOOD);
  setWorldBlockIfInChunk(cx, y + 3, cz, baseX, baseZ, WOOD);
  setWorldBlockIfInChunk(cx + 1, y + 2, cz, baseX, baseZ, LEAVES);
}

function buildBambooGrove(cx: i32, cz: i32, baseX: i32, baseZ: i32, seed: i32): void {
  for (let dx = -3; dx <= 3; dx += 2) for (let dz = -3; dz <= 3; dz += 2) {
    let y = getSurfaceHeight(cx + dx, cz + dz, seed);
    for (let dy = 1; dy <= 6 + ((dx + dz + 8) % 3); dy++) setWorldBlockIfInChunk(cx + dx, y + dy, cz + dz, baseX, baseZ, dy % 3 == 0 ? LEAVES : WOOD);
    setWorldBlockIfInChunk(cx + dx + 1, y + 6, cz + dz, baseX, baseZ, LEAVES);
  }
}

function buildCastle(cx: i32, cz: i32, baseX: i32, baseZ: i32, seed: i32): void {
  let y = getSurfaceHeight(cx, cz, seed);
  // Defensive boundary walls and four towers.
  for (let dx = -12; dx <= 12; dx++) for (let dz = -12; dz <= 12; dz++) {
    if (Math.abs(dx) == 12 || Math.abs(dz) == 12) {
      for (let dy = 0; dy <= 5; dy++) setWorldBlockIfInChunk(cx + dx, y + dy, cz + dz, baseX, baseZ, BRICK);
    }
  }
  for (let tx = -10; tx <= 10; tx += 20) for (let tz = -10; tz <= 10; tz += 20) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = 0; dy <= 10; dy++) {
      if (Math.abs(dx) == 1 || Math.abs(dz) == 1) setWorldBlockIfInChunk(cx + tx + dx, y + dy, cz + tz + dz, baseX, baseZ, OBSIDIAN);
    }
    // Cannon barrel and muzzle beacon on each tower roof.
    setWorldBlockIfInChunk(cx + tx, y + 11, cz + tz, baseX, baseZ, GLOWSTONE);
    setWorldBlockIfInChunk(cx + tx, y + 11, cz + tz + 2, baseX, baseZ, OBSIDIAN);
    setWorldBlockIfInChunk(cx + tx, y + 11, cz + tz + 3, baseX, baseZ, OBSIDIAN);
  }
  buildBoxStructure(cx - 5, y, cz - 5, cx + 5, y + 8, cz + 5, BRICK, COBBLESTONE, OBSIDIAN, OBSIDIAN, baseX, baseZ);
}

function buildOreQuarryOutcrop(
  cx: i32, cz: i32,
  baseX: i32, baseZ: i32,
  seed: i32
): void {
  if (cx + 3 < baseX || cx - 3 >= baseX + CHUNK_X || cz + 3 < baseZ || cz - 3 >= baseZ + CHUNK_Z) return;
  let surf = getSurfaceHeight(cx, cz, seed);
  if (surf <= WATER_LEVEL + 1) return;

  for (let ox = -2; ox <= 2; ox++) {
    for (let oz = -2; oz <= 2; oz++) {
      let wx = cx + ox;
      let wz = cz + oz;
      if (wx < baseX || wx >= baseX + CHUNK_X || wz < baseZ || wz >= baseZ + CHUNK_Z) continue;
      let dist = Math.abs(ox) + Math.abs(oz);
      if (dist > 3) continue;
      let h = dist <= 1 ? 3 : (dist == 2 ? 2 : 1);
      for (let dy = 0; dy <= h; dy++) {
        let roll = rand3_01(wx, surf + dy, wz, seed + 555);
        let blk: u8 = STONE;
        if (roll > 0.72) blk = DIAMOND_ORE;
        else if (roll > 0.36) blk = GOLD_ORE;
        else if (dy == 0) blk = COBBLESTONE;
        setWorldBlockIfInChunk(wx, surf + dy, wz, baseX, baseZ, blk);
      }
    }
  }
  setWorldBlockIfInChunk(cx, surf + 4, cz, baseX, baseZ, GLOWSTONE);
}

@inline
function setBlock(lx: i32, y: i32, lz: i32, id: u8): void {
  store<u8>(CHUNK_BLOCKS_PTR + <usize>((lx * CHUNK_Z + lz) * CHUNK_Y + y), id);
}

@inline
function getBlock(lx: i32, y: i32, lz: i32): u8 {
  return load<u8>(CHUNK_BLOCKS_PTR + <usize>((lx * CHUNK_Z + lz) * CHUNK_Y + y));
}

export function generateChunk(cx: i32, cz: i32, seed: i32): void {
  let baseX = cx * CHUNK_X;
  let baseZ = cz * CHUNK_Z;

  for (let lx = 0; lx < CHUNK_X; lx++) {
    let wx = baseX + lx;
    let fx = <f64>wx;
    let roadZ = getRoadCenterZ(fx);
    let roadH = getRoadHeight(fx, seed);
    let roadDist = Math.abs(<f64>(baseZ) - roadZ); // computed per z below

    for (let lz = 0; lz < CHUNK_Z; lz++) {
      let wz = baseZ + lz;
      let fz = <f64>wz;

      let surf = getSurfaceHeight(wx, wz, seed);
      let rcx = getRiverCenterX(fz);
      let riverDist = Math.abs(fx - rcx);
      roadDist = Math.abs(fz - roadZ);

      // Lava-World cavern parameters
      let dxLava = fx - 88.0;
      let dzLava = fz - 64.0;
      let distLavaHub = Math.sqrt(dxLava * dxLava + dzLava * dzLava);
      let isLavaHub = distLavaHub < 58.0;
      let caveN = valueNoise2D(fx * 0.045, fz * 0.045, seed + 404);
      let hasUndergroundCavern = isLavaHub || caveN > 0.56;
      let cavernCeiling: i32 = isLavaHub
        ? 20 - <i32>(Math.floor(valueNoise2D(fx * 0.12, fz * 0.12, seed + 412) * 3.0))
        : 17;

      for (let y = 0; y < CHUNK_Y; y++) {
        let block: u8 = AIR;

        if (y == 0) {
          block = BEDROCK;
        } else if (y <= 22) {
          // Underground Lava-World Zone
          if (hasUndergroundCavern && y >= 2 && y <= cavernCeiling) {
            // Pillars & volcanic islands inside the Lava-world
            let pillar = valueNoise2D(fx * 0.13, fz * 0.13, seed + 619);
            let island = valueNoise2D(fx * 0.08, fz * 0.08, seed + 625);
            // Keep landing pad solid at cave exit (86..92, 60..68)
            let atCaveExit = Math.abs(fx - 88.0) < 6.0 && Math.abs(fz - 64.0) < 6.0;

            if (atCaveExit && y <= 8) {
              block = y == 8 ? OBSIDIAN : BASALT;
            } else if (pillar > 0.78 && !atCaveExit) {
              block = (y == cavernCeiling || y <= 6) ? OBSIDIAN : BASALT;
            } else if (island > 0.62 && y <= 7) {
              block = y == 7 ? BASALT : STONE;
            } else if (y <= LAVA_LEVEL) {
              block = LAVA;
            } else if (y == cavernCeiling && rand3_01(wx, y, wz, seed + 888) > 0.93) {
              block = GLOWSTONE;
            } else {
              block = AIR;
            }
          } else {
            // Solid deep crust with rich ores
            let oreRoll = rand3_01(wx, y, wz, seed + 199);
            if (oreRoll > 0.968) {
              block = DIAMOND_ORE;
            } else if (oreRoll > 0.935) {
              block = GOLD_ORE;
            } else if (y <= 6) {
              block = BASALT;
            } else {
              block = STONE;
            }
          }
        } else if (y <= surf) {
          // Mid crust & Surface
          if (y < surf - 4) {
            let cave3d = valueNoise3D(fx * 0.075, <f64>y * 0.095, fz * 0.075, seed + 303);
            if (y > 23 && y < surf - 6 && cave3d > 0.74) {
              block = AIR;
            } else {
              let oreRoll = rand3_01(wx, y, wz, seed + 299);
              if (y < 32 && oreRoll > 0.975) {
                block = DIAMOND_ORE;
              } else if (oreRoll > 0.948) {
                block = GOLD_ORE;
              } else {
                block = STONE;
              }
            }
          } else if (y < surf) {
            if (surf <= WATER_LEVEL + 1 || riverDist < 8.5) {
              block = SAND;
            } else if (surf >= 66) {
              block = STONE;
            } else {
              block = DIRT;
            }
          } else {
            // Top surface block
            if (surf >= 66) {
              block = SNOW;
            } else if (surf <= WATER_LEVEL + 1 || riverDist < 8.0) {
              block = SAND;
            } else {
              block = GRASS;
            }
          }
        } else if (y <= WATER_LEVEL && riverDist < 7.5 && surf < WATER_LEVEL) {
          block = WATER;
        }

        // Road & Bridge overlay
        if (roadDist <= 3.6) {
          if (y == roadH) {
            if (roadDist <= 0.55 && ((wx & 7) < 4)) {
              block = ROAD_STRIPE;
            } else if (roadDist <= 2.6) {
              block = ROAD;
            } else {
              block = BRICK;
            }
          } else if (y > roadH && y <= roadH + 4) {
            // Clear tunnel/air above road; add bridge railing over river
            if (riverDist < 7.5 && roadDist > 2.6 && y == roadH + 1) {
              block = BRICK;
            } else {
              block = AIR;
            }
          } else if (y < roadH && y >= roadH - 3 && riverDist >= 6.5) {
            if (block == AIR || block == WATER) block = COBBLESTONE;
          } else if (riverDist < 7.5 && roadDist > 2.6 && y < roadH && y >= 32 && ((wx & 7) == 0)) {
            // Bridge support pillars into riverbed
            block = BRICK;
          }
        }

        // Grand Cave Tunnel carving & lining (overrides terrain cleanly)
        let caveHit = isInsideGrandCaveTunnel(wx, y, wz);
        if (caveHit == 1) {
          block = AIR;
        } else if (caveHit == 2) {
          block = COBBLESTONE;
        } else if (caveHit == 3) {
          block = GLOWSTONE;
        } else if (caveHit == 4) {
          block = OBSIDIAN;
        }

        setBlock(lx, y, lz, block);
      }
    }
  }

  // Second pass: Place Trees (scanning 2-block margin outside chunk so canopies never clip!)
  for (let wx = baseX - 2; wx < baseX + CHUNK_X + 2; wx++) {
    for (let wz = baseZ - 2; wz < baseZ + CHUNK_Z + 2; wz++) {
      if (!isTreeAt(wx, wz, seed)) continue;
      let surf = getSurfaceHeight(wx, wz, seed);
      let trunkH = 4 + <i32>(hash2i(wx, wz, seed + 55) % 3);

      // Trunk
      if (wx >= baseX && wx < baseX + CHUNK_X && wz >= baseZ && wz < baseZ + CHUNK_Z) {
        let lx = wx - baseX;
        let lz = wz - baseZ;
        for (let dy = 1; dy <= trunkH; dy++) {
          let yy = surf + dy;
          if (yy < CHUNK_Y) setBlock(lx, yy, lz, WOOD);
        }
      }

      // Leaves canopy
      for (let dy = trunkH - 1; dy <= trunkH + 2; dy++) {
        let yy = surf + dy;
        if (yy < 1 || yy >= CHUNK_Y) continue;
        let rad = dy == trunkH + 2 ? 1 : 2;
        for (let ox = -rad; ox <= rad; ox++) {
          for (let oz = -rad; oz <= rad; oz++) {
            if (rad == 2 && Math.abs(ox) == 2 && Math.abs(oz) == 2 && dy > trunkH) continue;
            let tx = wx + ox;
            let tz = wz + oz;
            if (tx < baseX || tx >= baseX + CHUNK_X || tz < baseZ || tz >= baseZ + CHUNK_Z) continue;
            let lx = tx - baseX;
            let lz = tz - baseZ;
            if (getBlock(lx, yy, lz) == AIR) {
              setBlock(lx, yy, lz, LEAVES);
            }
          }
        }
      }
    }
  }

  // Third pass: Roadside Streetlamps, Village Buildings, Watchtower, Ore Quarries & Cave Beacons
  for (let lx = 0; lx < CHUNK_X; lx++) {
    let wx = baseX + lx;
    let fx = <f64>wx;
    let roadZ = <i32>Math.round(getRoadCenterZ(fx));
    let roadH = getRoadHeight(fx, seed);
    let riverDist = Math.abs(fx - getRiverCenterX(<f64>roadZ));

    // Roadside Glowstone Streetlamps every 14 blocks
    if (wx % 14 == 0 && riverDist > 7.5) {
      let lampZ = roadZ - 4;
      if (lampZ >= baseZ && lampZ < baseZ + CHUNK_Z) {
        let lz = lampZ - baseZ;
        setBlock(lx, roadH + 1, lz, BRICK);
        setBlock(lx, roadH + 2, lz, WOOD);
        setBlock(lx, roadH + 3, lz, WOOD);
        setBlock(lx, roadH + 4, lz, GLOWSTONE);
      }
    }

    // Scattered Surface Shrubs & Ore Boulders in open world
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      let wz = baseZ + lz;
      let fz = <f64>wz;
      if (isVillageExclusion(fx, fz)) continue;
      if (Math.abs(fz - getRoadCenterZ(fx)) < 6.5) continue;
      if (Math.abs(fx - getRiverCenterX(fz)) < 9.5) continue;

      let surf = getSurfaceHeight(wx, wz, seed);
      if (surf > WATER_LEVEL + 1 && surf < 64) {
        let r = rand01(wx, wz, seed + 912);
        if (r > 0.994 && getBlock(lx, surf + 1, lz) == AIR) {
          setBlock(lx, surf + 1, lz, r > 0.9975 ? DIAMOND_ORE : GOLD_ORE);
        } else if (r > 0.978 && r <= 0.985 && getBlock(lx, surf + 1, lz) == AIR) {
          setBlock(lx, surf + 1, lz, LEAVES);
        }
      }
    }
  }

  // Starter Village Shop & Trading Hall near spawn (-12..-4, -3..3)
  let shopY = getSurfaceHeight(-8, 0, seed);
  buildBoxStructure(-12, shopY, -3, -4, shopY + 4, 3, PLANKS, BRICK, BRICK, WOOD, baseX, baseZ);
  setWorldBlockIfInChunk(-8, shopY + 5, 0, baseX, baseZ, GLOWSTONE);
  setWorldBlockIfInChunk(-6, shopY + 1, -1, baseX, baseZ, GOLD_ORE);
  setWorldBlockIfInChunk(-10, shopY + 1, -1, baseX, baseZ, DIAMOND_ORE);
  setWorldBlockIfInChunk(-8, shopY + 3, 4, baseX, baseZ, GLOWSTONE);

  // Village Cottages
  let cotAY = getSurfaceHeight(9, -1, seed);
  buildBoxStructure(6, cotAY, -4, 12, cotAY + 4, 2, PLANKS, COBBLESTONE, WOOD, WOOD, baseX, baseZ);
  setWorldBlockIfInChunk(9, cotAY + 3, 0, baseX, baseZ, GLOWSTONE);

  let cotBY = getSurfaceHeight(-11, 17, seed);
  buildBoxStructure(-14, cotBY, 14, -8, cotBY + 4, 20, COBBLESTONE, BRICK, PLANKS, WOOD, baseX, baseZ);
  setWorldBlockIfInChunk(-11, cotBY + 3, 17, baseX, baseZ, GLOWSTONE);

  // River Watchtower overlooking the bridge & mountains
  let twrY = getSurfaceHeight(17, 15, seed);
  buildBoxStructure(15, twrY, 13, 19, twrY + 9, 17, BRICK, COBBLESTONE, OBSIDIAN, BRICK, baseX, baseZ);
  setWorldBlockIfInChunk(17, twrY + 10, 15, baseX, baseZ, GLOWSTONE);

  // Landmark route: camps, power poles, the ceremonial India Gate, and a river boat.
  buildCamp(25, -18, baseX, baseZ, seed);
  buildCamp(-28, 30, baseX, baseZ, seed);
  buildCamp(42, 18, baseX, baseZ, seed);
  buildIndiaGate(30, 4, baseX, baseZ, seed);
  buildCastle(-42, 10, baseX, baseZ, seed);
  buildBambooGrove(-20, 28, baseX, baseZ, seed);
  buildBambooGrove(38, 30, baseX, baseZ, seed);
  for (let px = -28; px <= 42; px += 14) {
    let pz = <i32>Math.round(getRoadCenterZ(<f64>px)) - 5;
    buildUtilityPole(px, pz, baseX, baseZ, seed);
  }
  let boatZ = 42;
  let boatX = <i32>Math.round(getRiverCenterX(<f64>boatZ));
  buildRiverBoat(boatX, boatZ, baseX, baseZ);

  // Surface Gold & Diamond Ore Quarries near Spawn + Open World so player can mine & buy from Shop!
  buildOreQuarryOutcrop(-5, -10, baseX, baseZ, seed);
  buildOreQuarryOutcrop(10, -10, baseX, baseZ, seed);
  buildOreQuarryOutcrop(-19, 5, baseX, baseZ, seed);
  buildOreQuarryOutcrop(13, 23, baseX, baseZ, seed);
  buildOreQuarryOutcrop(38, -8, baseX, baseZ, seed);
  buildOreQuarryOutcrop(-28, -22, baseX, baseZ, seed);

  // Cave Entrance Beacon Pillars at (52, 28)
  let caveEntY = getSurfaceHeight(52, 28, seed);
  for (let py = 0; py <= 6; py++) {
    setWorldBlockIfInChunk(48, caveEntY + py, 24, baseX, baseZ, py == 6 ? GLOWSTONE : OBSIDIAN);
    setWorldBlockIfInChunk(56, caveEntY + py, 32, baseX, baseZ, py == 6 ? GLOWSTONE : OBSIDIAN);
  }
}

// =========================================================================
// CHUNK MESHER (Reads PADDED_BLOCKS_PTR: 18 x 96 x 18)
// =========================================================================
@inline
function getPad(px: i32, y: i32, pz: i32): u8 {
  if (y < 0) return BEDROCK;
  if (y >= CHUNK_Y) return AIR;
  return load<u8>(PADDED_BLOCKS_PTR + <usize>((px * PAD_Z + pz) * CHUNK_Y + y));
}

@inline
function isSolidForCull(b: u8): bool {
  return b != AIR && b != GLASS && b != WATER && b != LAVA;
}

@inline
function isOpaqueOccluder(b: u8): bool {
  return b != AIR && b != GLASS && b != WATER && b != LAVA && b != LEAVES;
}

@inline
function getTileIndex(block: u8, face: i32): i32 {
  // face: 0=+Y(top), 1=-Y(bottom), 2=+X, 3=-X, 4=+Z, 5=-Z
  switch (block) {
    case GRASS: return face == 0 ? 0 : (face == 1 ? 2 : 1);
    case DIRT: return 2;
    case STONE: return 3;
    case COBBLESTONE: return 4;
    case SAND: return 5;
    case WOOD: return (face == 0 || face == 1) ? 7 : 6;
    case LEAVES: return 8;
    case PLANKS: return 9;
    case ROAD: return 10;
    case ROAD_STRIPE: return face == 0 ? 11 : 10;
    case SNOW: return 12;
    case GOLD_ORE: return 13;
    case DIAMOND_ORE: return 14;
    case OBSIDIAN: return 15;
    case BASALT: return 16;
    case GLOWSTONE: return 17;
    case BEDROCK: return 18;
    case BRICK: return 19;
    case GLASS: return 20;
    case WATER: return 21;
    case LAVA: return 22;
    default: return 3;
  }
}

@inline
function emitVertex(
  ptr: usize,
  vIdx: i32,
  x: f32,
  y: f32,
  z: f32,
  u: f32,
  v: f32,
  light: f32,
  flags: f32
): void {
  let off = ptr + <usize>(vIdx * 7 * 4);
  store<f32>(off, x);
  store<f32>(off + 4, y);
  store<f32>(off + 8, z);
  store<f32>(off + 12, u);
  store<f32>(off + 16, v);
  store<f32>(off + 20, light);
  store<f32>(off + 24, flags);
}

@inline
function emitQuadIndices(ptr: usize, iIdx: i32, baseV: u32, flip: bool): void {
  let off = ptr + <usize>(iIdx * 4);
  if (!flip) {
    store<u32>(off, baseV);
    store<u32>(off + 4, baseV + 1);
    store<u32>(off + 8, baseV + 2);
    store<u32>(off + 12, baseV);
    store<u32>(off + 16, baseV + 2);
    store<u32>(off + 20, baseV + 3);
  } else {
    store<u32>(off, baseV + 1);
    store<u32>(off + 4, baseV + 2);
    store<u32>(off + 8, baseV + 3);
    store<u32>(off + 12, baseV + 1);
    store<u32>(off + 16, baseV + 3);
    store<u32>(off + 20, baseV);
  }
}

@inline
function vertexAO(s1: bool, s2: bool, corner: bool): f32 {
  if (s1 && s2) return 0.45;
  let occ = (s1 ? 1 : 0) + (s2 ? 1 : 0) + (corner ? 1 : 0);
  if (occ == 0) return 1.0;
  if (occ == 1) return 0.82;
  if (occ == 2) return 0.64;
  return 0.45;
}

export function meshChunk(cx: i32, cz: i32): void {
  outOpaqueVertCount = 0;
  outOpaqueIndCount = 0;
  outTransVertCount = 0;
  outTransIndCount = 0;

  let baseX: f32 = <f32>(cx * CHUNK_X);
  let baseZ: f32 = <f32>(cz * CHUNK_Z);
  let tileSize: f32 = 1.0 / 16.0;
  let padUV: f32 = 0.0015;

  for (let lx = 0; lx < CHUNK_X; lx++) {
    let px = lx + 1;
    let wx = baseX + <f32>lx;
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      let pz = lz + 1;
      let wz = baseZ + <f32>lz;

      for (let y = 0; y < CHUNK_Y; y++) {
        let block = getPad(px, y, pz);
        if (block == AIR) continue;

        let isTrans = (block == WATER || block == LAVA || block == GLASS);
        let isEmissive = (block == GLOWSTONE || block == LAVA);
        // Shader material IDs: 1 = glowstone, 2 = flowing water, 3 = lava.
        // Keeping lava distinct permits animated molten highlights and heat glow.
        let flags: f32 = block == WATER ? 2.0 : (block == LAVA ? 3.0 : (isEmissive ? 1.0 : 0.0));

        // Underground ambient darkening below y=26 unless emissive
        let caveShade: f32 = y < 24 ? 0.65 : (y < 32 ? 0.82 : 1.0);
        if (isEmissive) caveShade = 1.45;

        let fy = <f32>y;
        let topH: f32 = (block == WATER || block == LAVA) ? 0.88 : 1.0;

        // 6 faces: 0=+Y, 1=-Y, 2=+X, 3=-X, 4=+Z, 5=-Z
        for (let face = 0; face < 6; face++) {
          let nx = px;
          let ny = y;
          let nz = pz;
          if (face == 0) ny += 1;
          else if (face == 1) ny -= 1;
          else if (face == 2) nx += 1;
          else if (face == 3) nx -= 1;
          else if (face == 4) nz += 1;
          else nz -= 1;

          let nb = getPad(nx, ny, nz);
          if (isTrans) {
            if (nb == block || isSolidForCull(nb)) continue;
          } else {
            if (isSolidForCull(nb)) continue;
          }

          let tile = getTileIndex(block, face);
          let tx = tile & 15;
          let ty = tile >> 4;
          let u0 = <f32>tx * tileSize + padUV;
          let v0 = <f32>ty * tileSize + padUV;
          let u1 = (<f32>(tx + 1)) * tileSize - padUV;
          let v1 = (<f32>(ty + 1)) * tileSize - padUV;

          let faceLight: f32 = 1.0;
          if (face == 0) faceLight = 1.0;
          else if (face == 1) faceLight = 0.58;
          else if (face == 2 || face == 3) faceLight = 0.82;
          else faceLight = 0.74;

          let baseLight = faceLight * caveShade;

          let ao0: f32 = 1.0;
          let ao1: f32 = 1.0;
          let ao2: f32 = 1.0;
          let ao3: f32 = 1.0;

          if (!isTrans && !isEmissive) {
            if (face == 0) {
              let xm = isOpaqueOccluder(getPad(px - 1, y + 1, pz));
              let xp = isOpaqueOccluder(getPad(px + 1, y + 1, pz));
              let zm = isOpaqueOccluder(getPad(px, y + 1, pz - 1));
              let zp = isOpaqueOccluder(getPad(px, y + 1, pz + 1));
              ao0 = vertexAO(xm, zm, isOpaqueOccluder(getPad(px - 1, y + 1, pz - 1)));
              ao1 = vertexAO(xm, zp, isOpaqueOccluder(getPad(px - 1, y + 1, pz + 1)));
              ao2 = vertexAO(xp, zp, isOpaqueOccluder(getPad(px + 1, y + 1, pz + 1)));
              ao3 = vertexAO(xp, zm, isOpaqueOccluder(getPad(px + 1, y + 1, pz - 1)));
            } else if (face == 1) {
              let xm = isOpaqueOccluder(getPad(px - 1, y - 1, pz));
              let xp = isOpaqueOccluder(getPad(px + 1, y - 1, pz));
              let zm = isOpaqueOccluder(getPad(px, y - 1, pz - 1));
              let zp = isOpaqueOccluder(getPad(px, y - 1, pz + 1));
              ao0 = vertexAO(xm, zp, isOpaqueOccluder(getPad(px - 1, y - 1, pz + 1)));
              ao1 = vertexAO(xm, zm, isOpaqueOccluder(getPad(px - 1, y - 1, pz - 1)));
              ao2 = vertexAO(xp, zm, isOpaqueOccluder(getPad(px + 1, y - 1, pz - 1)));
              ao3 = vertexAO(xp, zp, isOpaqueOccluder(getPad(px + 1, y - 1, pz + 1)));
            }
          }

          let vPtr = isTrans ? TRANS_VERTS_PTR : OPAQUE_VERTS_PTR;
          let iPtr = isTrans ? TRANS_INDS_PTR : OPAQUE_INDS_PTR;
          let vIdx = isTrans ? outTransVertCount : outOpaqueVertCount;
          let iIdx = isTrans ? outTransIndCount : outOpaqueIndCount;

          if (!isTrans && (vIdx + 4 > MAX_VERTS || iIdx + 6 > MAX_INDICES)) continue;
          if (isTrans && (vIdx + 4 > 45000 || iIdx + 6 > 67500)) continue;

          if (face == 0) {
            // +Y top (CCW looking from +Y)
            emitVertex(vPtr, vIdx + 0, wx,     fy + topH, wz,     u0, v0, baseLight * ao0, flags);
            emitVertex(vPtr, vIdx + 1, wx,     fy + topH, wz + 1, u0, v1, baseLight * ao1, flags);
            emitVertex(vPtr, vIdx + 2, wx + 1, fy + topH, wz + 1, u1, v1, baseLight * ao2, flags);
            emitVertex(vPtr, vIdx + 3, wx + 1, fy + topH, wz,     u1, v0, baseLight * ao3, flags);
          } else if (face == 1) {
            // -Y bottom
            emitVertex(vPtr, vIdx + 0, wx,     fy, wz + 1, u0, v1, baseLight * ao0, flags);
            emitVertex(vPtr, vIdx + 1, wx,     fy, wz,     u0, v0, baseLight * ao1, flags);
            emitVertex(vPtr, vIdx + 2, wx + 1, fy, wz,     u1, v0, baseLight * ao2, flags);
            emitVertex(vPtr, vIdx + 3, wx + 1, fy, wz + 1, u1, v1, baseLight * ao3, flags);
          } else if (face == 2) {
            // +X right
            emitVertex(vPtr, vIdx + 0, wx + 1, fy + topH, wz + 1, u0, v0, baseLight, flags);
            emitVertex(vPtr, vIdx + 1, wx + 1, fy,        wz + 1, u0, v1, baseLight, flags);
            emitVertex(vPtr, vIdx + 2, wx + 1, fy,        wz,     u1, v1, baseLight, flags);
            emitVertex(vPtr, vIdx + 3, wx + 1, fy + topH, wz,     u1, v0, baseLight, flags);
          } else if (face == 3) {
            // -X left
            emitVertex(vPtr, vIdx + 0, wx, fy + topH, wz,     u0, v0, baseLight, flags);
            emitVertex(vPtr, vIdx + 1, wx, fy,        wz,     u0, v1, baseLight, flags);
            emitVertex(vPtr, vIdx + 2, wx, fy,        wz + 1, u1, v1, baseLight, flags);
            emitVertex(vPtr, vIdx + 3, wx, fy + topH, wz + 1, u1, v0, baseLight, flags);
          } else if (face == 4) {
            // +Z front
            emitVertex(vPtr, vIdx + 0, wx,     fy + topH, wz + 1, u0, v0, baseLight, flags);
            emitVertex(vPtr, vIdx + 1, wx,     fy,        wz + 1, u0, v1, baseLight, flags);
            emitVertex(vPtr, vIdx + 2, wx + 1, fy,        wz + 1, u1, v1, baseLight, flags);
            emitVertex(vPtr, vIdx + 3, wx + 1, fy + topH, wz + 1, u1, v0, baseLight, flags);
          } else {
            // -Z back
            emitVertex(vPtr, vIdx + 0, wx + 1, fy + topH, wz, u0, v0, baseLight, flags);
            emitVertex(vPtr, vIdx + 1, wx + 1, fy,        wz, u0, v1, baseLight, flags);
            emitVertex(vPtr, vIdx + 2, wx,     fy,        wz, u1, v1, baseLight, flags);
            emitVertex(vPtr, vIdx + 3, wx,     fy + topH, wz, u1, v0, baseLight, flags);
          }

          let flipAO = (ao0 + ao2) < (ao1 + ao3);
          emitQuadIndices(iPtr, iIdx, <u32>vIdx, flipAO);

          if (isTrans) {
            outTransVertCount += 4;
            outTransIndCount += 6;
          } else {
            outOpaqueVertCount += 4;
            outOpaqueIndCount += 6;
          }
        }
      }
    }
  }
}
