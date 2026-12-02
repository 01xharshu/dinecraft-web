import shaderCode from './shaders.wgsl?raw';
import { createTextureAtlasCanvas } from './textures';
import { extractFrustumPlanes, isBoxInFrustum } from './math';

export interface ChunkGpuBuffers {
  opaqueVB: GPUBuffer | null;
  opaqueIB: GPUBuffer | null;
  opaqueIndexCount: number;
  transVB: GPUBuffer | null;
  transIB: GPUBuffer | null;
  transIndexCount: number;
}

export interface RenderChunkEntry {
  cx: number;
  cz: number;
  gpu: ChunkGpuBuffers;
}

export interface RenderFrameParams {
  viewProj: Float32Array;
  invViewProj: Float32Array;
  cameraPos: [number, number, number];
  time: number;
  sunDir: [number, number, number];
  undergroundFactor: number;
  skyTop: [number, number, number];
  skyHorizon: [number, number, number];
  fogColor: [number, number, number];
  fogEnd: number;
  chunks: readonly RenderChunkEntry[];
  entityVertices: Float32Array; // 10 floats per vert: pos(3), normal(3), color(4)
  entityVertexCount: number;
}

export class WebGPURenderer {
  public device!: GPUDevice;
  private context!: GPUCanvasContext;
  private format!: GPUTextureFormat;
  private depthTex!: GPUTexture;
  private depthView!: GPUTextureView;

  private uniformBuffer!: GPUBuffer;
  private uniformBindGroup!: GPUBindGroup;

  private skyPipeline!: GPURenderPipeline;
  private opaquePipeline!: GPURenderPipeline;
  private transPipeline!: GPURenderPipeline;
  private entityPipeline!: GPURenderPipeline;

  private entityVB!: GPUBuffer;
  private entityVBCapacity = 0;

  private uniformData = new Float32Array(56);
  private frustumPlanes = new Float32Array(24);
  private visibleTransChunks: ChunkGpuBuffers[] = [];

  private width = 1;
  private height = 1;
  public gpuName = 'WebGPU';

  async init(canvas: HTMLCanvasElement): Promise<void> {
    if (!navigator.gpu) {
      throw new Error('WebGPU is not supported in this browser. Please use Chrome/Edge 113+ or enable WebGPU.');
    }
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) {
      throw new Error('No WebGPU GPU adapter found.');
    }
    this.gpuName = (adapter as unknown as { info?: { device?: string; vendor?: string } }).info?.device
      || (adapter as unknown as { info?: { vendor?: string } }).info?.vendor
      || 'WebGPU Hardware';

    this.device = await adapter.requestDevice();
    this.context = canvas.getContext('webgpu') as unknown as GPUCanvasContext;
    this.format = navigator.gpu.getPreferredCanvasFormat();

    this.context.configure({
      device: this.device,
      format: this.format,
      alphaMode: 'opaque',
    });

    // Texture atlas upload
    const atlasCanvas = createTextureAtlasCanvas();
    const atlasTex = this.device.createTexture({
      size: [atlasCanvas.width, atlasCanvas.height, 1],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.device.queue.copyExternalImageToTexture(
      { source: atlasCanvas },
      { texture: atlasTex },
      [atlasCanvas.width, atlasCanvas.height]
    );

    const sampler = this.device.createSampler({
      magFilter: 'nearest',
      minFilter: 'nearest',
      mipmapFilter: 'nearest',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });

    // Uniform buffer: 2 mat4 (128) + 5 vec4 (80) = 208 bytes -> 256 aligned
    this.uniformBuffer = this.device.createBuffer({
      size: 256,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    const bgl = this.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {} },
      ],
    });

    this.uniformBindGroup = this.device.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: { buffer: this.uniformBuffer } },
        { binding: 1, resource: sampler },
        { binding: 2, resource: atlasTex.createView() },
      ],
    });

    const pipelineLayout = this.device.createPipelineLayout({ bindGroupLayouts: [bgl] });
    const module = this.device.createShaderModule({ code: shaderCode });

    const worldVertexLayout: GPUVertexBufferLayout = {
      arrayStride: 28,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x2' },
        { shaderLocation: 2, offset: 20, format: 'float32' },
        { shaderLocation: 3, offset: 24, format: 'float32' },
      ],
    };

    const entityVertexLayout: GPUVertexBufferLayout = {
      arrayStride: 40,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x3' },
        { shaderLocation: 2, offset: 24, format: 'float32x4' },
      ],
    };

    this.skyPipeline = this.device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: { module, entryPoint: 'vs_sky' },
      fragment: { module, entryPoint: 'fs_sky', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
    });

    this.opaquePipeline = this.device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: { module, entryPoint: 'vs_world', buffers: [worldVertexLayout] },
      fragment: { module, entryPoint: 'fs_world', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.transPipeline = this.device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: { module, entryPoint: 'vs_world', buffers: [worldVertexLayout] },
      fragment: {
        module,
        entryPoint: 'fs_world',
        targets: [
          {
            format: this.format,
            blend: {
              color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-list', cullMode: 'none', frontFace: 'ccw' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' },
    });

    this.entityPipeline = this.device.createRenderPipeline({
      layout: pipelineLayout,
      vertex: { module, entryPoint: 'vs_entity', buffers: [entityVertexLayout] },
      fragment: { module, entryPoint: 'fs_entity', targets: [{ format: this.format }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    this.ensureEntityBuffer(65536);
    this.resize(canvas.width || 1280, canvas.height || 720);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    if (w === this.width && h === this.height && this.depthTex) return;
    this.width = w;
    this.height = h;
    if (this.depthTex) this.depthTex.destroy();
    this.depthTex = this.device.createTexture({
      size: [w, h, 1],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.depthView = this.depthTex.createView();
  }

  uploadChunkBuffers(
    old: ChunkGpuBuffers | undefined,
    opaqueVerts: Float32Array,
    opaqueInds: Uint32Array,
    transVerts: Float32Array,
    transInds: Uint32Array
  ): ChunkGpuBuffers {
    if (old) {
      old.opaqueVB?.destroy();
      old.opaqueIB?.destroy();
      old.transVB?.destroy();
      old.transIB?.destroy();
    }

    const makeBuf = (data: ArrayBufferView, usage: GPUBufferUsageFlags): GPUBuffer | null => {
      if (data.byteLength === 0) return null;
      const aligned = (data.byteLength + 3) & ~3;
      const buf = this.device.createBuffer({
        size: aligned,
        usage: usage | GPUBufferUsage.COPY_DST,
      });
      this.device.queue.writeBuffer(buf, 0, data.buffer, data.byteOffset, data.byteLength);
      return buf;
    };

    return {
      opaqueVB: makeBuf(opaqueVerts, GPUBufferUsage.VERTEX),
      opaqueIB: makeBuf(opaqueInds, GPUBufferUsage.INDEX),
      opaqueIndexCount: opaqueInds.length,
      transVB: makeBuf(transVerts, GPUBufferUsage.VERTEX),
      transIB: makeBuf(transInds, GPUBufferUsage.INDEX),
      transIndexCount: transInds.length,
    };
  }

  destroyChunkBuffers(bufs: ChunkGpuBuffers): void {
    bufs.opaqueVB?.destroy();
    bufs.opaqueIB?.destroy();
    bufs.transVB?.destroy();
    bufs.transIB?.destroy();
  }

  private ensureEntityBuffer(floatCount: number): void {
    const neededBytes = Math.max(4096, floatCount * 4);
    if (neededBytes <= this.entityVBCapacity) return;
    if (this.entityVB) this.entityVB.destroy();
    this.entityVBCapacity = neededBytes * 2;
    this.entityVB = this.device.createBuffer({
      size: this.entityVBCapacity,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
  }

  render(p: RenderFrameParams): void {
    const uData = this.uniformData;
    uData.set(p.viewProj, 0);
    uData.set(p.invViewProj, 16);
    uData[32] = p.cameraPos[0]; uData[33] = p.cameraPos[1]; uData[34] = p.cameraPos[2]; uData[35] = p.time;
    uData[36] = p.sunDir[0]; uData[37] = p.sunDir[1]; uData[38] = p.sunDir[2]; uData[39] = p.undergroundFactor;
    uData[40] = p.skyTop[0]; uData[41] = p.skyTop[1]; uData[42] = p.skyTop[2]; uData[43] = 1;
    uData[44] = p.skyHorizon[0]; uData[45] = p.skyHorizon[1]; uData[46] = p.skyHorizon[2]; uData[47] = 1;
    uData[48] = p.fogColor[0]; uData[49] = p.fogColor[1]; uData[50] = p.fogColor[2]; uData[51] = p.fogEnd;
    this.device.queue.writeBuffer(this.uniformBuffer, 0, uData);

    if (p.entityVertexCount > 0) {
      const floatCount = p.entityVertexCount * 10;
      this.ensureEntityBuffer(floatCount);
      this.device.queue.writeBuffer(this.entityVB, 0, p.entityVertices.buffer, p.entityVertices.byteOffset, floatCount * 4);
    }

    extractFrustumPlanes(p.viewProj, this.frustumPlanes);
    const planes = this.frustumPlanes;
    const transList = this.visibleTransChunks;
    transList.length = 0;

    const encoder = this.device.createCommandEncoder();
    const view = this.context.getCurrentTexture().createView();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view,
          clearValue: { r: p.fogColor[0], g: p.fogColor[1], b: p.fogColor[2], a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
      depthStencilAttachment: {
        view: this.depthView,
        depthClearValue: 1.0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    });

    pass.setBindGroup(0, this.uniformBindGroup);

    // 1. Sky dome
    pass.setPipeline(this.skyPipeline);
    pass.draw(3);

    // 2. Opaque world chunks (frustum-culled to skip offscreen chunks)
    pass.setPipeline(this.opaquePipeline);
    const chunks = p.chunks;
    for (let i = 0; i < chunks.length; i++) {
      const entry = chunks[i];
      const minX = entry.cx * 16;
      const minZ = entry.cz * 16;
      if (!isBoxInFrustum(planes, minX, 0, minZ, minX + 16, 96, minZ + 16)) continue;
      const c = entry.gpu;
      if (c.opaqueVB && c.opaqueIB && c.opaqueIndexCount > 0) {
        pass.setVertexBuffer(0, c.opaqueVB);
        pass.setIndexBuffer(c.opaqueIB, 'uint32');
        pass.drawIndexed(c.opaqueIndexCount);
      }
      if (c.transVB && c.transIB && c.transIndexCount > 0) {
        transList.push(c);
      }
    }

    // 3. Entities, Car, Miners, Drones, Dragons, Lasers, Particles, Selection Box
    if (p.entityVertexCount > 0) {
      pass.setPipeline(this.entityPipeline);
      pass.setVertexBuffer(0, this.entityVB);
      pass.draw(p.entityVertexCount);
    }

    // 4. Translucent Water & Lava pass (only visible chunks)
    if (transList.length > 0) {
      pass.setPipeline(this.transPipeline);
      for (let i = 0; i < transList.length; i++) {
        const c = transList[i];
        pass.setVertexBuffer(0, c.transVB!);
        pass.setIndexBuffer(c.transIB!, 'uint32');
        pass.drawIndexed(c.transIndexCount);
      }
    }

    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }
}
