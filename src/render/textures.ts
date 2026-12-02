import { BlockId } from '../types';

export const ATLAS_SIZE = 256; // 16x16 grid of 16x16 pixel tiles
export const TILE_PX = 16;

function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, n | 0));
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  tileIndex: number,
  pixelFn: (px: number, py: number) => [number, number, number, number]
): void {
  const tx = (tileIndex & 15) * TILE_PX;
  const ty = (tileIndex >> 4) * TILE_PX;
  const img = ctx.createImageData(TILE_PX, TILE_PX);
  for (let py = 0; py < TILE_PX; py++) {
    for (let px = 0; px < TILE_PX; px++) {
      const [r, g, b, a] = pixelFn(px, py);
      const i = (py * TILE_PX + px) * 4;
      img.data[i] = clampByte(r);
      img.data[i + 1] = clampByte(g);
      img.data[i + 2] = clampByte(b);
      img.data[i + 3] = clampByte(a);
    }
  }
  ctx.putImageData(img, tx, ty);
}

export function createTextureAtlasCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d')!;

  // 0: Grass Top
  drawTile(ctx, 0, (x, y) => {
    const n = hash(x, y, 10);
    const blade = hash(x, y, 11) > 0.78 ? 18 : 0;
    return [76 + n * 24 + blade * 0.4, 152 + n * 34 + blade, 52 + n * 16, 255];
  });

  // 1: Grass Side
  drawTile(ctx, 1, (x, y) => {
    const n = hash(x, y, 20);
    const edge = 3 + Math.floor(hash(x, 0, 21) * 3);
    if (y < edge) {
      return [74 + n * 26, 150 + n * 30, 50 + n * 14, 255];
    }
    const pebble = hash(x, y, 22) > 0.85 ? -18 : 0;
    return [122 + n * 28 + pebble, 86 + n * 22 + pebble, 54 + n * 16 + pebble, 255];
  });

  // 2: Dirt
  drawTile(ctx, 2, (x, y) => {
    const n = hash(x, y, 30);
    const peb = hash(x, y, 31) > 0.84 ? -20 : (hash(x, y, 32) > 0.9 ? 16 : 0);
    return [124 + n * 28 + peb, 86 + n * 20 + peb, 55 + n * 15 + peb, 255];
  });

  // 3: Stone
  drawTile(ctx, 3, (x, y) => {
    const n = hash(x, y, 40);
    const streak = hash(x >> 1, y, 41) > 0.75 ? -14 : 0;
    const v = 118 + n * 30 + streak;
    return [v, v + 2, v + 5, 255];
  });

  // 4: Cobblestone
  drawTile(ctx, 4, (x, y) => {
    const border = ((x + (y >> 2) * 3) % 5 === 0) || (y % 4 === 0);
    const n = hash(x, y, 50);
    const v = border ? 74 + n * 18 : 118 + n * 34;
    return [v, v + 1, v + 4, 255];
  });

  // 5: Sand
  drawTile(ctx, 5, (x, y) => {
    const n = hash(x, y, 60);
    const speck = hash(x, y, 61) > 0.88 ? -16 : 0;
    return [218 + n * 20 + speck, 198 + n * 18 + speck, 138 + n * 16 + speck, 255];
  });

  // 6: Wood Bark
  drawTile(ctx, 6, (x, y) => {
    const ridge = (x % 3 === 0) ? -18 : 8;
    const n = hash(x, y >> 1, 70);
    return [96 + ridge + n * 20, 68 + ridge * 0.7 + n * 14, 40 + ridge * 0.5 + n * 10, 255];
  });

  // 7: Wood Rings
  drawTile(ctx, 7, (x, y) => {
    const dx = x - 7.5;
    const dy = y - 7.5;
    const d = Math.sqrt(dx * dx + dy * dy);
    const isBark = d > 6.4;
    if (isBark) return [88, 60, 34, 255];
    const ring = Math.floor(d) % 2 === 0 ? 14 : -8;
    return [168 + ring, 132 + ring, 82 + ring * 0.7, 255];
  });

  // 8: Leaves
  drawTile(ctx, 8, (x, y) => {
    const n = hash(x, y, 80);
    const dark = hash(x, y, 81) > 0.72 ? -28 : 0;
    return [46 + n * 26 + dark, 126 + n * 42 + dark, 38 + n * 20 + dark, 255];
  });

  // 9: Planks
  drawTile(ctx, 9, (x, y) => {
    const seam = y % 4 === 0 || (x === 0 && (y >> 2) % 2 === 0) || (x === 8 && (y >> 2) % 2 === 1);
    const n = hash(x, y, 90);
    const d = seam ? -30 : n * 16;
    return [176 + d, 136 + d * 0.8, 82 + d * 0.6, 255];
  });

  // 10: Road Asphalt
  drawTile(ctx, 10, (x, y) => {
    const n = hash(x, y, 100);
    const grit = hash(x, y, 101) > 0.85 ? 16 : 0;
    const v = 38 + n * 16 + grit;
    return [v, v + 1, v + 4, 255];
  });

  // 11: Road Stripe (yellow dashed center)
  drawTile(ctx, 11, (x, y) => {
    if (y >= 6 && y <= 9 && x >= 2 && x <= 13) {
      const n = hash(x, y, 110);
      return [242 + n * 10, 200 + n * 14, 42, 255];
    }
    const n = hash(x, y, 100);
    const v = 38 + n * 16;
    return [v, v + 1, v + 4, 255];
  });

  // 12: Snow
  drawTile(ctx, 12, (x, y) => {
    const n = hash(x, y, 120);
    return [230 + n * 24, 240 + n * 15, 250 + n * 5, 255];
  });

  // 13: Gold Ore
  drawTile(ctx, 13, (x, y) => {
    const ore = hash(x, y, 131) > 0.83 && x > 1 && x < 14 && y > 1 && y < 14;
    if (ore) {
      const shine = hash(x, y, 132) > 0.5 ? 25 : 0;
      return [245, 198 + shine, 36 + shine, 255];
    }
    const n = hash(x, y, 40);
    const v = 114 + n * 28;
    return [v, v + 2, v + 5, 255];
  });

  // 14: Diamond Ore
  drawTile(ctx, 14, (x, y) => {
    const ore = hash(x, y, 141) > 0.84 && x > 1 && x < 14 && y > 1 && y < 14;
    if (ore) {
      const shine = hash(x, y, 142) > 0.5 ? 30 : 0;
      return [56 + shine, 232 + shine * 0.6, 238, 255];
    }
    const n = hash(x, y, 40);
    const v = 112 + n * 28;
    return [v, v + 2, v + 5, 255];
  });

  // 15: Obsidian
  drawTile(ctx, 15, (x, y) => {
    const n = hash(x, y, 150);
    const glint = hash(x, y, 151) > 0.82 ? 28 : 0;
    return [26 + n * 16 + glint, 16 + n * 12 + glint * 0.5, 42 + n * 24 + glint * 1.4, 255];
  });

  // 16: Basalt
  drawTile(ctx, 16, (x, y) => {
    const n = hash(x, y >> 1, 160);
    const v = 54 + n * 26;
    return [v + 4, v, v + 2, 255];
  });

  // 17: Glowstone
  drawTile(ctx, 17, (x, y) => {
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    const n = hash(x, y, 170);
    if (border) return [185, 128, 42, 255];
    return [255, 212 + n * 40, 96 + n * 70, 255];
  });

  // 18: Bedrock
  drawTile(ctx, 18, (x, y) => {
    const n = hash(x, y, 180);
    const v = n > 0.6 ? 78 : (n > 0.3 ? 46 : 24);
    return [v, v, v + 2, 255];
  });

  // 19: Stone Brick
  drawTile(ctx, 19, (x, y) => {
    const mortar = y % 8 === 0 || (x % 8 === 0 && (y >> 3) % 2 === 0) || ((x + 4) % 8 === 0 && (y >> 3) % 2 === 1);
    const n = hash(x, y, 190);
    const v = mortar ? 86 : 132 + n * 22;
    return [v, v + 2, v + 4, 255];
  });

  // 20: Glass
  drawTile(ctx, 20, (x, y) => {
    const border = x === 0 || y === 0 || x === 15 || y === 15;
    const streak = (x + y === 6) || (x + y === 7) || (x + y === 20);
    if (border) return [165, 215, 232, 220];
    if (streak) return [230, 248, 255, 165];
    return [140, 205, 230, 72];
  });

  // 21: Water
  drawTile(ctx, 21, (x, y) => {
    const wave = Math.sin((x + y * 0.5) * 0.8) * 14;
    const n = hash(x, y, 210);
    return [34 + n * 16, 118 + wave + n * 20, 225 + n * 24, 192];
  });

  // 22: Molten Lava
  drawTile(ctx, 22, (x, y) => {
    const n = hash(x, y, 220);
    const hot = hash(x >> 1, y >> 1, 221) > 0.65;
    if (hot) return [255, 210 + n * 40, 48 + n * 40, 245];
    return [240 + n * 15, 88 + n * 55, 14 + n * 18, 245];
  });

  return canvas;
}

const iconCache = new Map<string, string>();

export function getBlockIconUrl(blockId: BlockId): string {
  const key = `b_${blockId}`;
  if (iconCache.has(key)) return iconCache.get(key)!;

  const atlas = createTextureAtlasCanvas();
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Map blockId to representative tile
  const tileMap: Partial<Record<BlockId, number>> = {
    [BlockId.GRASS]: 1,
    [BlockId.DIRT]: 2,
    [BlockId.STONE]: 3,
    [BlockId.COBBLESTONE]: 4,
    [BlockId.SAND]: 5,
    [BlockId.WOOD]: 6,
    [BlockId.LEAVES]: 8,
    [BlockId.PLANKS]: 9,
    [BlockId.ROAD]: 10,
    [BlockId.ROAD_STRIPE]: 11,
    [BlockId.SNOW]: 12,
    [BlockId.GOLD_ORE]: 13,
    [BlockId.DIAMOND_ORE]: 14,
    [BlockId.OBSIDIAN]: 15,
    [BlockId.BASALT]: 16,
    [BlockId.GLOWSTONE]: 17,
    [BlockId.BEDROCK]: 18,
    [BlockId.BRICK]: 19,
    [BlockId.GLASS]: 20,
    [BlockId.WATER]: 21,
    [BlockId.LAVA]: 22,
  };
  const tile = tileMap[blockId] ?? 3;
  const sx = (tile & 15) * TILE_PX;
  const sy = (tile >> 4) * TILE_PX;

  // Draw crisp isometric-ish mini block or flat pixelated tile with bevel
  ctx.drawImage(atlas, sx, sy, TILE_PX, TILE_PX, 2, 2, 28, 28);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 28, 28);

  const url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}

export function getShopItemIconUrl(kind: 'car' | 'miner' | 'drone' | 'weapon' | 'gold' | 'diamond' | 'pickaxe' | 'armor' | 'heal'): string {
  const key = `s_${kind}`;
  if (iconCache.has(key)) return iconCache.get(key)!;

  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const px = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x * 2, y * 2, w * 2, h * 2);
  };

  if (kind === 'car') {
    px(2, 8, 12, 4, '#e53935');
    px(4, 5, 8, 3, '#ef5350');
    px(5, 6, 3, 2, '#90caf9');
    px(9, 6, 2, 2, '#90caf9');
    px(3, 11, 3, 3, '#212121');
    px(10, 11, 3, 3, '#212121');
    px(4, 12, 1, 1, '#bdbdbd');
    px(11, 12, 1, 1, '#bdbdbd');
    px(13, 9, 1, 1, '#fff59d');
  } else if (kind === 'miner') {
    px(5, 2, 6, 5, '#4fc3f7');
    px(6, 4, 1, 1, '#111');
    px(9, 4, 1, 1, '#111');
    px(4, 7, 8, 6, '#ffb300');
    px(5, 13, 2, 2, '#546e7a');
    px(9, 13, 2, 2, '#546e7a');
    px(12, 6, 2, 6, '#90a4ae');
  } else if (kind === 'drone') {
    px(2, 4, 4, 1, '#80deea');
    px(10, 4, 4, 1, '#80deea');
    px(5, 6, 6, 4, '#37474f');
    px(7, 7, 2, 2, '#ff1744');
    px(7, 10, 2, 4, '#00e5ff');
  } else if (kind === 'weapon') {
    px(2, 7, 10, 3, '#37474f');
    px(11, 8, 3, 2, '#90a4ae');
    px(4, 10, 2, 4, '#5d4037');
    px(7, 10, 2, 2, '#263238');
    px(3, 6, 4, 1, '#ffb300');
  } else if (kind === 'gold') {
    px(4, 3, 8, 10, '#fdd835');
    px(3, 5, 10, 6, '#fbc02d');
    px(5, 5, 6, 6, '#fff176');
    px(6, 6, 2, 2, '#ffffff');
  } else if (kind === 'diamond') {
    px(5, 3, 6, 2, '#80deea');
    px(3, 5, 10, 3, '#26c6da');
    px(4, 8, 8, 2, '#00acc1');
    px(6, 10, 4, 2, '#0097a7');
    px(7, 12, 2, 2, '#00838f');
    px(5, 5, 2, 2, '#e0f7fa');
  } else if (kind === 'pickaxe') {
    px(4, 3, 8, 2, '#26c6da');
    px(10, 5, 2, 2, '#26c6da');
    px(7, 5, 2, 9, '#8d6e63');
  } else if (kind === 'armor') {
    px(3, 3, 10, 3, '#4dd0e1');
    px(4, 6, 8, 7, '#00acc1');
    px(6, 3, 4, 2, '#111');
  } else {
    px(3, 4, 4, 4, '#e53935');
    px(9, 4, 4, 4, '#e53935');
    px(2, 6, 12, 4, '#e53935');
    px(4, 10, 8, 2, '#c62828');
    px(6, 12, 4, 2, '#b71c1c');
    px(4, 5, 2, 2, '#ffcdd2');
  }

  const url = c.toDataURL();
  iconCache.set(key, url);
  return url;
}
