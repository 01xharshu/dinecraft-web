import { CHUNK_X, CHUNK_Y, CHUNK_Z, CHUNK_VOLUME } from '../types';

export interface WasmMeshOutput {
  opaqueVertices: Float32Array;
  opaqueIndices: Uint32Array;
  transVertices: Float32Array;
  transIndices: Uint32Array;
}

interface WasmWorldExports {
  memory: WebAssembly.Memory;
  getChunkBlocksPtr(): number;
  getPaddedBlocksPtr(): number;
  getOpaqueVertsPtr(): number;
  getOpaqueIndsPtr(): number;
  getTransVertsPtr(): number;
  getTransIndsPtr(): number;
  getOpaqueVertCount(): number;
  getOpaqueIndCount(): number;
  getTransVertCount(): number;
  getTransIndCount(): number;
  generateChunk(cx: number, cz: number, seed: number): void;
  meshChunk(cx: number, cz: number): void;
  getSurfaceHeight(wx: number, wz: number, seed: number): number;
  getRoadCenterZ(wx: number): number;
  getRoadHeight(wx: number, seed: number): number;
  getRiverCenterX(wz: number): number;
}

export class WasmWorldEngine {
  private exports!: WasmWorldExports;
  public ready = false;

  async init(): Promise<void> {
    const resp = await fetch('./world.wasm');
    if (!resp.ok) {
      throw new Error(`Failed to load world.wasm: ${resp.status}`);
    }
    const bytes = await resp.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {
      env: {
        abort(_msg: number, _file: number, line: number, col: number) {
          console.error(`WASM abort at ${line}:${col}`);
        },
      },
    });
    this.exports = instance.exports as unknown as WasmWorldExports;
    this.ready = true;
  }

  generateChunk(cx: number, cz: number, seed: number): Uint8Array {
    this.exports.generateChunk(cx, cz, seed | 0);
    const ptr = this.exports.getChunkBlocksPtr();
    const view = new Uint8Array(this.exports.memory.buffer, ptr, CHUNK_VOLUME);
    return new Uint8Array(view); // copy out of shared static buffer
  }

  getPaddedBufferView(): Uint8Array {
    const ptr = this.exports.getPaddedBlocksPtr();
    return new Uint8Array(this.exports.memory.buffer, ptr, 18 * CHUNK_Y * 18);
  }

  meshChunkFromPadded(cx: number, cz: number): WasmMeshOutput {
    this.exports.meshChunk(cx, cz);
    const mem = this.exports.memory.buffer;

    const ovCount = this.exports.getOpaqueVertCount();
    const oiCount = this.exports.getOpaqueIndCount();
    const tvCount = this.exports.getTransVertCount();
    const tiCount = this.exports.getTransIndCount();

    const ovPtr = this.exports.getOpaqueVertsPtr();
    const oiPtr = this.exports.getOpaqueIndsPtr();
    const tvPtr = this.exports.getTransVertsPtr();
    const tiPtr = this.exports.getTransIndsPtr();

    return {
      opaqueVertices: ovCount > 0 ? new Float32Array(new Float32Array(mem, ovPtr, ovCount * 7)) : new Float32Array(0),
      opaqueIndices: oiCount > 0 ? new Uint32Array(new Uint32Array(mem, oiPtr, oiCount)) : new Uint32Array(0),
      transVertices: tvCount > 0 ? new Float32Array(new Float32Array(mem, tvPtr, tvCount * 7)) : new Float32Array(0),
      transIndices: tiCount > 0 ? new Uint32Array(new Uint32Array(mem, tiPtr, tiCount)) : new Uint32Array(0),
    };
  }

  getSurfaceHeight(wx: number, wz: number, seed: number): number {
    return this.exports.getSurfaceHeight(wx | 0, wz | 0, seed | 0);
  }

  getRoadCenterZ(wx: number): number {
    return this.exports.getRoadCenterZ(wx);
  }

  getRoadHeight(wx: number, seed: number): number {
    return this.exports.getRoadHeight(wx, seed | 0);
  }

  getRiverCenterX(wz: number): number {
    return this.exports.getRiverCenterX(wz);
  }
}
