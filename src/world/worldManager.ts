import { BLOCK_META, BlockId, CHUNK_X, CHUNK_Y, CHUNK_Z } from '../types';
import { WasmWorldEngine } from '../wasm/wasmBridge';
import { ChunkGpuBuffers, RenderChunkEntry, WebGPURenderer } from '../render/webgpuRenderer';

export interface RaycastHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  blockId: BlockId;
  distance: number;
}

interface ChunkEntry {
  cx: number;
  cz: number;
  blocks: Uint8Array;
  dirty: boolean;
  gpu?: ChunkGpuBuffers;
}

export class WorldManager {
  public seed = 133742;
  private chunks = new Map<number, ChunkEntry>();
  private deltas = new Map<string, BlockId>(); // "x,y,z" -> BlockId for save export
  private deltasByChunk = new Map<number, Map<number, BlockId>>(); // chunkKey -> localIdx -> BlockId
  private renderList: RenderChunkEntry[] = [];
  private renderListDirty = true;

  private lastNeededPcx = 999999;
  private lastNeededPcz = 999999;
  private lastNeededRd = -1;
  private cachedNeeded: Array<{ cx: number; cz: number; key: number }> = [];

  constructor(
    private wasm: WasmWorldEngine,
    private renderer: WebGPURenderer
  ) {}

  private chunkKey(cx: number, cz: number): number {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  private blockKey(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  private indexDelta(x: number, y: number, z: number, bid: BlockId): void {
    const cx = Math.floor(x / CHUNK_X);
    const cz = Math.floor(z / CHUNK_Z);
    const ck = this.chunkKey(cx, cz);
    let cmap = this.deltasByChunk.get(ck);
    if (!cmap) {
      cmap = new Map<number, BlockId>();
      this.deltasByChunk.set(ck, cmap);
    }
    const lx = x - cx * CHUNK_X;
    const lz = z - cz * CHUNK_Z;
    cmap.set((lx * CHUNK_Z + lz) * CHUNK_Y + y, bid);
  }

  reset(seed: number, savedDeltas?: Array<[number, number, number, number]>): void {
    for (const c of this.chunks.values()) {
      if (c.gpu) this.renderer.destroyChunkBuffers(c.gpu);
    }
    this.chunks.clear();
    this.deltas.clear();
    this.deltasByChunk.clear();
    this.renderList.length = 0;
    this.renderListDirty = true;
    this.lastNeededRd = -1;
    this.seed = seed | 0;
    if (savedDeltas) {
      for (const [x, y, z, b] of savedDeltas) {
        this.deltas.set(this.blockKey(x, y, z), b as BlockId);
        this.indexDelta(x, y, z, b as BlockId);
      }
    }
  }

  exportDeltas(): Array<[number, number, number, number]> {
    const out: Array<[number, number, number, number]> = [];
    for (const [k, b] of this.deltas.entries()) {
      const [x, y, z] = k.split(',').map(Number);
      out.push([x, y, z, b]);
    }
    return out;
  }

  private ensureChunkData(cx: number, cz: number): ChunkEntry {
    const key = this.chunkKey(cx, cz);
    let entry = this.chunks.get(key);
    if (entry) return entry;

    const blocks = this.wasm.generateChunk(cx, cz, this.seed);
    // Apply only deltas falling inside this chunk (O(chunkDeltas))
    const cmap = this.deltasByChunk.get(key);
    if (cmap) {
      for (const [localIdx, bid] of cmap.entries()) {
        blocks[localIdx] = bid;
      }
    }

    entry = { cx, cz, blocks, dirty: true };
    this.chunks.set(key, entry);
    return entry;
  }

  getBlock(wx: number, wy: number, wz: number): BlockId {
    const y = wy | 0;
    if (y < 0) return BlockId.BEDROCK;
    if (y >= CHUNK_Y) return BlockId.AIR;
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    const cx = Math.floor(x / CHUNK_X);
    const cz = Math.floor(z / CHUNK_Z);
    const ck = this.chunkKey(cx, cz);
    const entry = this.chunks.get(ck);
    const lx = x - cx * CHUNK_X;
    const lz = z - cz * CHUNK_Z;
    const localIdx = (lx * CHUNK_Z + lz) * CHUNK_Y + y;
    if (!entry) {
      const cmap = this.deltasByChunk.get(ck);
      if (cmap) {
        const dk = cmap.get(localIdx);
        if (dk !== undefined) return dk;
      }
      return BlockId.AIR;
    }
    return entry.blocks[localIdx] as BlockId;
  }

  setBlock(wx: number, wy: number, wz: number, blockId: BlockId): void {
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);
    if (y <= 0 || y >= CHUNK_Y) return;

    this.deltas.set(this.blockKey(x, y, z), blockId);
    this.indexDelta(x, y, z, blockId);

    const cx = Math.floor(x / CHUNK_X);
    const cz = Math.floor(z / CHUNK_Z);
    const entry = this.chunks.get(this.chunkKey(cx, cz));
    if (entry) {
      const lx = x - cx * CHUNK_X;
      const lz = z - cz * CHUNK_Z;
      entry.blocks[(lx * CHUNK_Z + lz) * CHUNK_Y + y] = blockId;
      entry.dirty = true;

      if (lx === 0) this.markDirty(cx - 1, cz);
      if (lx === CHUNK_X - 1) this.markDirty(cx + 1, cz);
      if (lz === 0) this.markDirty(cx, cz - 1);
      if (lz === CHUNK_Z - 1) this.markDirty(cx, cz + 1);
    }
  }

  private markDirty(cx: number, cz: number): void {
    const c = this.chunks.get(this.chunkKey(cx, cz));
    if (c) c.dirty = true;
  }

  isSolidAt(wx: number, wy: number, wz: number): boolean {
    const b = this.getBlock(wx, wy, wz);
    return b !== BlockId.AIR && b !== BlockId.WATER && b !== BlockId.LAVA;
  }

  isLiquidAt(wx: number, wy: number, wz: number): BlockId | null {
    const b = this.getBlock(wx, wy, wz);
    if (b === BlockId.WATER || b === BlockId.LAVA) return b;
    return null;
  }

  getSurfaceHeight(wx: number, wz: number): number {
    return this.wasm.getSurfaceHeight(Math.floor(wx), Math.floor(wz), this.seed);
  }

  getRoadCenterZ(wx: number): number {
    return this.wasm.getRoadCenterZ(wx);
  }

  getRoadHeight(wx: number): number {
    return this.wasm.getRoadHeight(wx, this.seed);
  }

  getRiverCenterX(wz: number): number {
    return this.wasm.getRiverCenterX(wz);
  }

  findHighestSolidY(wx: number, wz: number, startY = 85): number {
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    for (let y = Math.min(CHUNK_Y - 1, startY); y >= 1; y--) {
      const b = this.getBlock(x, y, z);
      if (b !== BlockId.AIR && b !== BlockId.WATER && b !== BlockId.LAVA) {
        return y + 1;
      }
    }
    return this.getSurfaceHeight(x, z) + 1;
  }

  update(playerX: number, playerZ: number, renderDistance: number, maxBuildsPerFrame = 4): void {
    const pcx = Math.floor(playerX / CHUNK_X);
    const pcz = Math.floor(playerZ / CHUNK_Z);

    // Unload distant chunks
    const unloadDist = renderDistance + 2;
    for (const [key, entry] of this.chunks.entries()) {
      if (Math.abs(entry.cx - pcx) > unloadDist || Math.abs(entry.cz - pcz) > unloadDist) {
        if (entry.gpu) {
          this.renderer.destroyChunkBuffers(entry.gpu);
          this.renderListDirty = true;
        }
        this.chunks.delete(key);
      }
    }

    // Recompute sorted needed list only when player crosses chunk boundary or changes render distance
    if (pcx !== this.lastNeededPcx || pcz !== this.lastNeededPcz || renderDistance !== this.lastNeededRd) {
      this.lastNeededPcx = pcx;
      this.lastNeededPcz = pcz;
      this.lastNeededRd = renderDistance;
      const list: Array<{ cx: number; cz: number; key: number; dist: number }> = [];
      const maxR2 = (renderDistance + 0.5) * (renderDistance + 0.5);
      for (let dx = -renderDistance; dx <= renderDistance; dx++) {
        for (let dz = -renderDistance; dz <= renderDistance; dz++) {
          const d2 = dx * dx + dz * dz;
          if (d2 > maxR2) continue;
          const cx = pcx + dx;
          const cz = pcz + dz;
          list.push({ cx, cz, key: this.chunkKey(cx, cz), dist: d2 });
        }
      }
      list.sort((a, b) => a.dist - b.dist);
      this.cachedNeeded = list;
    }

    const needed = this.cachedNeeded;
    let generated = 0;
    for (let i = 0; i < needed.length; i++) {
      const item = needed[i];
      if (!this.chunks.has(item.key)) {
        this.ensureChunkData(item.cx, item.cz);
        generated++;
        if (generated >= maxBuildsPerFrame + 2) break;
      }
    }

    let meshed = 0;
    for (let i = 0; i < needed.length; i++) {
      const entry = this.chunks.get(needed[i].key);
      if (!entry || !entry.dirty) continue;
      this.meshChunk(entry);
      meshed++;
      if (meshed >= maxBuildsPerFrame) break;
    }
  }

  // Synchronous preload around spawn for instant AAA opening view
  preloadArea(centerX: number, centerZ: number, radius: number): void {
    const pcx = Math.floor(centerX / CHUNK_X);
    const pcz = Math.floor(centerZ / CHUNK_Z);
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        this.ensureChunkData(pcx + dx, pcz + dz);
      }
    }
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        const entry = this.chunks.get(this.chunkKey(pcx + dx, pcz + dz));
        if (entry && entry.dirty) this.meshChunk(entry);
      }
    }
  }

  private meshChunk(entry: ChunkEntry): void {
    const pad = this.wasm.getPaddedBufferView();
    const { cx, cz } = entry;

    // Copy center 16x96x16
    for (let lx = 0; lx < CHUNK_X; lx++) {
      const px = lx + 1;
      for (let lz = 0; lz < CHUNK_Z; lz++) {
        const pz = lz + 1;
        const srcOff = (lx * CHUNK_Z + lz) * CHUNK_Y;
        const dstOff = (px * 18 + pz) * CHUNK_Y;
        pad.set(entry.blocks.subarray(srcOff, srcOff + CHUNK_Y), dstOff);
      }
    }

    // Copy 4 neighbor border strips (if neighbor loaded; otherwise solid air/stone safe)
    const xm = this.chunks.get(this.chunkKey(cx - 1, cz));
    const xp = this.chunks.get(this.chunkKey(cx + 1, cz));
    const zm = this.chunks.get(this.chunkKey(cx, cz - 1));
    const zp = this.chunks.get(this.chunkKey(cx, cz + 1));

    for (let lz = 0; lz < CHUNK_Z; lz++) {
      const pz = lz + 1;
      if (xm) {
        const srcOff = ((CHUNK_X - 1) * CHUNK_Z + lz) * CHUNK_Y;
        pad.set(xm.blocks.subarray(srcOff, srcOff + CHUNK_Y), (0 * 18 + pz) * CHUNK_Y);
      } else {
        pad.fill(BlockId.AIR, (0 * 18 + pz) * CHUNK_Y, (0 * 18 + pz) * CHUNK_Y + CHUNK_Y);
      }
      if (xp) {
        const srcOff = (0 * CHUNK_Z + lz) * CHUNK_Y;
        pad.set(xp.blocks.subarray(srcOff, srcOff + CHUNK_Y), (17 * 18 + pz) * CHUNK_Y);
      } else {
        pad.fill(BlockId.AIR, (17 * 18 + pz) * CHUNK_Y, (17 * 18 + pz) * CHUNK_Y + CHUNK_Y);
      }
    }

    for (let lx = 0; lx < CHUNK_X; lx++) {
      const px = lx + 1;
      if (zm) {
        const srcOff = (lx * CHUNK_Z + (CHUNK_Z - 1)) * CHUNK_Y;
        pad.set(zm.blocks.subarray(srcOff, srcOff + CHUNK_Y), (px * 18 + 0) * CHUNK_Y);
      } else {
        pad.fill(BlockId.AIR, (px * 18 + 0) * CHUNK_Y, (px * 18 + 0) * CHUNK_Y + CHUNK_Y);
      }
      if (zp) {
        const srcOff = (lx * CHUNK_Z + 0) * CHUNK_Y;
        pad.set(zp.blocks.subarray(srcOff, srcOff + CHUNK_Y), (px * 18 + 17) * CHUNK_Y);
      } else {
        pad.fill(BlockId.AIR, (px * 18 + 17) * CHUNK_Y, (px * 18 + 17) * CHUNK_Y + CHUNK_Y);
      }
    }

    const mesh = this.wasm.meshChunkFromPadded(cx, cz);
    entry.gpu = this.renderer.uploadChunkBuffers(
      entry.gpu,
      mesh.opaqueVertices,
      mesh.opaqueIndices,
      mesh.transVertices,
      mesh.transIndices
    );
    entry.dirty = false;
    this.renderListDirty = true;
  }

  getRenderBuffers(): readonly RenderChunkEntry[] {
    if (this.renderListDirty) {
      this.renderList.length = 0;
      for (const c of this.chunks.values()) {
        if (c.gpu) {
          this.renderList.push({ cx: c.cx, cz: c.cz, gpu: c.gpu });
        }
      }
      this.renderListDirty = false;
    }
    return this.renderList;
  }

  getLoadedChunkCount(): number {
    return this.chunks.size;
  }

  raycast(
    origin: [number, number, number],
    dir: [number, number, number],
    maxDist = 6.5,
    minDist = 0.1
  ): RaycastHit | null {
    const step = 0.065;
    let prevX = Math.floor(origin[0] + dir[0] * minDist);
    let prevY = Math.floor(origin[1] + dir[1] * minDist);
    let prevZ = Math.floor(origin[2] + dir[2] * minDist);

    for (let t = minDist; t <= maxDist; t += step) {
      const px = origin[0] + dir[0] * t;
      const py = origin[1] + dir[1] * t;
      const pz = origin[2] + dir[2] * t;
      const bx = Math.floor(px);
      const by = Math.floor(py);
      const bz = Math.floor(pz);

      if (bx !== prevX || by !== prevY || bz !== prevZ) {
        const b = this.getBlock(bx, by, bz);
        if (b !== BlockId.AIR && !BLOCK_META[b].liquid) {
          return {
            x: bx,
            y: by,
            z: bz,
            nx: prevX - bx,
            ny: prevY - by,
            nz: prevZ - bz,
            blockId: b,
            distance: t,
          };
        }
        prevX = bx;
        prevY = by;
        prevZ = bz;
      }
    }
    return null;
  }
}
