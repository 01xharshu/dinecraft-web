import { BLOCK_META, BlockId, HotbarSlot, WeaponType } from '../types';
import { getBlockIconUrl, getShopItemIconUrl } from '../render/textures';
import { CarEntity, DragonEntity, NpcBotEntity } from '../entities/entitySystem';
import { WorldManager } from '../world/worldManager';

export interface HudSnapshot {
  gold: number;
  diamonds: number;
  health: number;
  maxHealth: number;
  pickaxeLevel: number;
  armorLevel: number;
  activeWeapon: WeaponType;
  selectedSlot: number;
  hotbar: HotbarSlot[];
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYaw: number;
  carsCount: number;
  minersCount: number;
  dronesCount: number;
  inCar: CarEntity | null;
  nearCar: CarEntity | null;
  nearBot: NpcBotEntity | null;
  dragonThreat: boolean;
  nearestDragonDist: number;
  playerSheltered: boolean;
  dragons: DragonEntity[];
  bots: NpcBotEntity[];
  cars: CarEntity[];
  showMinimap: boolean;
  gpuName: string;
  fps: number;
}

export class HudUI {
  private root: HTMLElement;
  private goldEl!: HTMLElement;
  private diamondEl!: HTMLElement;
  private chipsEl!: HTMLElement;
  private compassEl!: HTMLElement;
  private dragonAlertEl!: HTMLElement;
  private minimapWrapEl!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private terrainCanvas!: HTMLCanvasElement;
  private terrainCtx!: CanvasRenderingContext2D;
  private terrainImg!: ImageData;
  private lastMapX = 999999;
  private lastMapZ = 999999;
  private lastMapLava = false;
  private biomeEl!: HTMLElement;
  private promptEl!: HTMLElement;
  private heartsEl!: HTMLElement;
  private hotbarEl!: HTMLElement;
  private heldEl!: HTMLElement;
  private carHudEl!: HTMLElement;
  private carSpeedEl!: HTMLElement;
  private carSurfaceEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private damageFlashEl!: HTMLElement;
  private routeEl!: HTMLElement;
  private lastHotbarHash = '';
  private lastChipsHash = '';
  private lastCompassHash = '';
  private lastRouteHash = '';
  private lastBiomeHash = '';
  private lastHeartsHash = '';
  private lastPromptHash = '';
  private lastHeldName = '';
  private minimapTick = 0;
  private onSelectSlot?: (idx: number) => void;

  constructor(parent: HTMLElement, onSelectSlot?: (idx: number) => void) {
    this.onSelectSlot = onSelectSlot;
    this.root = document.createElement('div');
    this.root.id = 'hud-layer';
    this.root.className = 'hidden';

    const goldIcon = getShopItemIconUrl('gold');
    const diamondIcon = getShopItemIconUrl('diamond');

    this.root.innerHTML = `
      <div class="crosshair"></div>
      <div class="damage-flash" id="hud-damage-flash"></div>
      <div class="hud-top-bar">
        <div class="hud-wallet">
          <div class="currency-row">
            <div class="currency-pill"><img src="${goldIcon}" alt="Gold"><span class="gold-val" id="hud-gold">0</span> GOLD</div>
            <div class="currency-pill"><img src="${diamondIcon}" alt="Diamond"><span class="diamond-val" id="hud-diamond">0</span> DIA</div>
          </div>
          <div class="hud-status-chips" id="hud-chips"></div>
        </div>
        <div class="compass-wrap">
          <div class="compass-bar" id="hud-compass"></div>
          <div class="dragon-alert hidden" id="hud-dragon-alert">⚠ SKY DRAGON ATTACKING!</div>
        </div>
        <div class="minimap-box" id="hud-minimap-box">
          <canvas id="minimap-canvas" width="96" height="96"></canvas>
          <div class="biome-tag" id="hud-biome">Open World</div>
        </div>
      </div>
      <div class="toast-container" id="hud-toasts"></div>
      <div class="route-panel" id="hud-route"></div>
      <div class="hud-bottom">
        <div class="prompt-banner hidden" id="hud-prompt"></div>
        <div class="vitals-row">
          <div class="hearts-bar" id="hud-hearts"></div>
          <div class="chip" id="hud-held-name">Empty</div>
        </div>
        <div class="hotbar" id="hud-hotbar"></div>
      </div>
      <div class="car-hud hidden" id="hud-car">
        <div style="font-size:11px;color:#ffd54f;font-weight:700;">VEHICLE DASHBOARD</div>
        <div class="car-speed" id="hud-car-speed">0 KM/H</div>
        <div style="font-size:11px;color:#c8e6c9;" id="hud-car-surface">OFF-ROAD</div>
        <div style="font-size:10px;color:#b0bec5;margin-top:4px;">[W/S] Drive • [A/D] Steer • [V] Cam • [F] Exit</div>
      </div>
    `;

    parent.appendChild(this.root);

    this.goldEl = this.root.querySelector('#hud-gold')!;
    this.diamondEl = this.root.querySelector('#hud-diamond')!;
    this.chipsEl = this.root.querySelector('#hud-chips')!;
    this.compassEl = this.root.querySelector('#hud-compass')!;
    this.dragonAlertEl = this.root.querySelector('#hud-dragon-alert')!;
    this.minimapWrapEl = this.root.querySelector('#hud-minimap-box')!;
    this.minimapCanvas = this.root.querySelector('#minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.biomeEl = this.root.querySelector('#hud-biome')!;
    this.promptEl = this.root.querySelector('#hud-prompt')!;
    this.heartsEl = this.root.querySelector('#hud-hearts')!;
    this.hotbarEl = this.root.querySelector('#hud-hotbar')!;
    this.heldEl = this.root.querySelector('#hud-held-name')!;
    this.carHudEl = this.root.querySelector('#hud-car')!;
    this.carSpeedEl = this.root.querySelector('#hud-car-speed')!;
    this.carSurfaceEl = this.root.querySelector('#hud-car-surface')!;
    this.toastEl = this.root.querySelector('#hud-toasts')!;
    this.damageFlashEl = this.root.querySelector('#hud-damage-flash')!;
    this.routeEl = this.root.querySelector('#hud-route')!;

    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = 48;
    this.terrainCanvas.height = 48;
    this.terrainCtx = this.terrainCanvas.getContext('2d')!;
    this.terrainImg = this.terrainCtx.createImageData(48, 48);
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  flashDamage(): void {
    this.damageFlashEl.style.opacity = '1';
    setTimeout(() => {
      this.damageFlashEl.style.opacity = '0';
    }, 180);
  }

  showToast(text: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    this.toastEl.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  update(s: HudSnapshot, world: WorldManager): void {
    const goldStr = String(s.gold);
    if (this.goldEl.textContent !== goldStr) this.goldEl.textContent = goldStr;
    const diaStr = String(s.diamonds);
    if (this.diamondEl.textContent !== diaStr) this.diamondEl.textContent = diaStr;

    const chipsHash = `${s.carsCount}|${s.minersCount}|${s.dronesCount}|${s.pickaxeLevel}|${s.armorLevel}|${s.activeWeapon}|${s.fps}`;
    if (chipsHash !== this.lastChipsHash) {
      this.lastChipsHash = chipsHash;
      this.chipsEl.innerHTML = `
        <span class="chip">🚗 ${s.carsCount}</span>
        <span class="chip">⛏ ${s.minersCount}</span>
        <span class="chip">🛸 ${s.dronesCount}</span>
        <span class="chip">Pick Lv.${s.pickaxeLevel}</span>
        <span class="chip">Armor Lv.${s.armorLevel}</span>
        <span class="chip">⚔ ${s.activeWeapon.replace('_', ' ').toUpperCase()} [Q]</span>
        <span class="chip">[V/F5] Cam</span>
        <span class="chip">[B] Shop</span>
        <span class="chip">[ESC] Pause</span>
        <span class="chip">${s.fps} FPS • ${s.gpuName.slice(0, 14)}</span>
      `;
    }

    // Compass & Landmarks
    const caveDist = Math.round(Math.hypot(52 - s.playerX, 28 - s.playerZ));
    const roadDist = Math.round(Math.abs(s.playerZ - world.getRoadCenterZ(s.playerX)));
    const riverDist = Math.round(Math.abs(s.playerX - world.getRiverCenterX(s.playerZ)));
    const dragonLabel = s.nearestDragonDist < 900 ? `${Math.round(s.nearestDragonDist)}m` : 'Far';
    const compassHash = `${caveDist}|${roadDist}|${riverDist}|${dragonLabel}`;
    if (compassHash !== this.lastCompassHash) {
      this.lastCompassHash = compassHash;
      this.compassEl.innerHTML = `
        <span class="wp-cave">🔥 Cave->Lava: ${caveDist}m</span>
        <span class="wp-road">🛣 Road: ${roadDist}m</span>
        <span class="wp-river">🌊 River: ${riverDist}m</span>
        <span class="wp-dragon">🐉 Dragon: ${dragonLabel}</span>
      `;
    }
    this.dragonAlertEl.classList.toggle('hidden', !s.dragonThreat);

    const boatX = world.getRiverCenterX(42);
    let bestLabel = '🏛 India Gate';
    let bestLandmarkDist = Math.round(Math.hypot(30 - s.playerX, 4 - s.playerZ));
    const dCamp = Math.round(Math.hypot(25 - s.playerX, -18 - s.playerZ));
    if (dCamp < bestLandmarkDist) { bestLandmarkDist = dCamp; bestLabel = '⛺ Explorer Camp'; }
    if (caveDist < bestLandmarkDist) { bestLandmarkDist = caveDist; bestLabel = '🕳 Cave Gate'; }
    const dBoat = Math.round(Math.hypot(boatX - s.playerX, 42 - s.playerZ));
    if (dBoat < bestLandmarkDist) { bestLandmarkDist = dBoat; bestLabel = '⛵ River Boat'; }

    const routeHash = `${bestLabel}|${bestLandmarkDist}`;
    if (routeHash !== this.lastRouteHash) {
      this.lastRouteHash = routeHash;
      this.routeEl.textContent = `NEXT LANDMARK  ${bestLabel}  ${bestLandmarkDist}m`;
    }

    // Biome indicator
    let biome = 'Open Meadows';
    if (s.playerY < 22) biome = '🔥 Underground Lava-World';
    else if (s.playerY < 37 && caveDist < 42) biome = '🕳 Cave Descent';
    else if (roadDist <= 3) biome = '🛣 Paved Highway';
    else if (riverDist <= 7) biome = '🌊 River Crossing';
    else if (s.playerY >= 64) biome = '🏔 Snowy Mountain Peaks';
    const rx = Math.round(s.playerX), ry = Math.round(s.playerY), rz = Math.round(s.playerZ);
    const biomeHash = `${biome}|${rx}|${ry}|${rz}|${s.playerSheltered ? 1 : 0}`;
    if (biomeHash !== this.lastBiomeHash) {
      this.lastBiomeHash = biomeHash;
      const safeTag = s.playerSheltered && s.playerY > 34 ? ' • Indoors' : '';
      this.biomeEl.textContent = `${biome}${safeTag} (${rx}, ${ry}, ${rz})`;
    }

    // Hearts
    const hpRounded = Math.max(0, Math.round(s.health));
    const heartsHash = `${hpRounded}/${s.maxHealth}`;
    if (heartsHash !== this.lastHeartsHash) {
      this.lastHeartsHash = heartsHash;
      const heartSlots = 10;
      const filled = Math.ceil((s.health / s.maxHealth) * heartSlots);
      let heartsHtml = '';
      for (let i = 0; i < heartSlots; i++) {
        heartsHtml += `<span class="heart ${i < filled ? 'full' : 'empty'}">♥</span>`;
      }
      heartsHtml += `<span class="health-num">${hpRounded}/${s.maxHealth}</span>`;
      this.heartsEl.innerHTML = heartsHtml;
    }

    // Prompt banner
    const prompts: string[] = [];
    if (!s.inCar && s.nearCar) prompts.push('Press [F] to Drive Car');
    const nearShop = Math.hypot(s.playerX + 8, s.playerZ) < 8.5 && s.playerY > 30;
    if (s.nearBot?.isSeller) {
      prompts.push(`🛍️ ${s.nearBot.name} — Press [E] or [B] to Buy Weapons, Drones, Cars & Items!`);
    } else if (nearShop) {
      prompts.push('🏪 Village Shop — Press [E] or [B] to Buy Weapons, Cars, Miners & Drones!');
    } else if (s.nearBot) {
      prompts.push(`🤖 ${s.nearBot.name}: "Run inside the Shop or stay under cover if a Dragon attacks!"`);
    }
    if (s.playerSheltered && s.nearestDragonDist < 42 && s.playerY > 34) {
      prompts.push('🏠 Sheltered Indoors — Sky Dragons cannot hit you here');
    }

    let promptText = '';
    if (prompts.length > 0) {
      promptText = prompts.join('  •  ');
    } else if (s.dronesCount === 0 || s.carsCount === 0 || s.minersCount === 0) {
      promptText = `🎯 Mine Gold & Diamond ores around Spawn (${s.gold}G / ${s.diamonds}D) → Visit Seller [E]/[B] for Weapons, Drones & Cars!`;
    }
    if (promptText !== this.lastPromptHash) {
      this.lastPromptHash = promptText;
      if (promptText) {
        this.promptEl.textContent = promptText;
        this.promptEl.classList.remove('hidden');
      } else {
        this.promptEl.classList.add('hidden');
      }
    }

    // Car Dashboard
    if (s.inCar) {
      this.carHudEl.classList.remove('hidden');
      const kmh = Math.round(Math.abs(s.inCar.speed) * 4.2);
      this.carSpeedEl.textContent = `${kmh} KM/H`;
      const onRoad = Math.abs(s.inCar.z - world.getRoadCenterZ(s.inCar.x)) <= 3.3;
      this.carSurfaceEl.textContent = onRoad ? '⚡ ON ROAD (HIGHWAY BOOST)' : '⛰ OFF-ROAD TERRAIN';
      this.carSurfaceEl.style.color = onRoad ? '#ffd54f' : '#a5d6a7';
    } else {
      this.carHudEl.classList.add('hidden');
    }

    // Hotbar
    const held = s.hotbar[s.selectedSlot];
    const heldName = held && held.count > 0
      ? `${BLOCK_META[held.blockId].name} • ⚔ ${s.activeWeapon.replace('_', ' ').toUpperCase()}`
      : `⚔ ${s.activeWeapon.replace('_', ' ').toUpperCase()}`;
    if (heldName !== this.lastHeldName) {
      this.lastHeldName = heldName;
      this.heldEl.textContent = heldName;
    }

    const hash = s.selectedSlot + ':' + s.hotbar.map((h) => `${h.blockId}x${h.count}`).join(',');
    if (hash !== this.lastHotbarHash) {
      this.lastHotbarHash = hash;
      this.hotbarEl.innerHTML = s.hotbar
        .map((slot, idx) => {
          const active = idx === s.selectedSlot ? 'active' : '';
          const icon = slot.count > 0 ? `<img src="${getBlockIconUrl(slot.blockId)}" alt="">` : '';
          const count = slot.count > 0 ? `<span class="slot-count">${slot.count}</span>` : '';
          return `<div class="hotbar-slot ${active}" data-slot="${idx}"><span class="slot-key">${idx + 1}</span>${icon}${count}</div>`;
        })
        .join('');
      this.hotbarEl.querySelectorAll('.hotbar-slot').forEach((el) => {
        el.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          const idx = Number(el.getAttribute('data-slot'));
          if (!Number.isNaN(idx)) this.onSelectSlot?.(idx);
        });
      });
    }

    // Minimap (update every ~6 frames; terrain layer cached unless moved >= 3 blocks)
    this.minimapWrapEl.classList.toggle('hidden', !s.showMinimap);
    if (s.showMinimap && (++this.minimapTick % 6 === 0)) {
      this.drawMinimap(s, world);
    }
  }

  private drawMinimap(s: HudSnapshot, world: WorldManager): void {
    const ctx = this.minimapCtx;
    const size = 96;
    const scale = 2; // 2 blocks per pixel -> 192x192 blocks radar!
    const half = size / 2;
    const isLava = s.playerY < 22;

    if (
      isLava !== this.lastMapLava ||
      Math.abs(s.playerX - this.lastMapX) >= 3 ||
      Math.abs(s.playerZ - this.lastMapZ) >= 3
    ) {
      this.lastMapX = s.playerX;
      this.lastMapZ = s.playerZ;
      this.lastMapLava = isLava;
      const data = this.terrainImg.data;
      for (let gy = 0; gy < 48; gy++) {
        for (let gx = 0; gx < 48; gx++) {
          const idx = (gy * 48 + gx) * 4;
          let r = 62, g = 122, b = 52;
          if (isLava) {
            const border = gx < 5 || gx >= 43 || gy < 5 || gy >= 43;
            r = border ? 36 : 216;
            g = border ? 8 : 67;
            b = border ? 4 : 21;
          } else {
            const wx = s.playerX + (gx * 2 - half) * scale;
            const wz = s.playerZ + (gy * 2 - half) * scale;
            const roadDist = Math.abs(wz - world.getRoadCenterZ(wx));
            const riverDist = Math.abs(wx - world.getRiverCenterX(wz));
            if (roadDist <= 3.2) {
              r = 69; g = 74; b = 82;
            } else if (riverDist <= 6.8) {
              r = 30; g = 136; b = 229;
            } else {
              const h = world.getSurfaceHeight(wx, wz);
              if (h >= 66) { r = 227; g = 242; b = 253; }
              else if (h >= 54) { r = 109; g = 117; b = 120; }
            }
          }
          data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 255;
        }
      }
      this.terrainCtx.putImageData(this.terrainImg, 0, 0);
    }

    ctx.imageSmoothingEnabled = false;
    const dxOff = ((this.lastMapX - s.playerX) / scale);
    const dzOff = ((this.lastMapZ - s.playerZ) / scale);
    ctx.drawImage(this.terrainCanvas, dxOff, dzOff, size, size);

    const toMapX = (wx: number) => half + (wx - s.playerX) / scale;
    const toMapZ = (wz: number) => half + (wz - s.playerZ) / scale;

    // Cave Entrance marker
    const cx = toMapX(52), cz = toMapZ(28);
    if (cx >= 0 && cx <= size && cz >= 0 && cz <= size) {
      ctx.fillStyle = '#ff6d00';
      ctx.fillRect(cx - 3, cz - 3, 6, 6);
    }

    // Cars
    ctx.fillStyle = '#00e5ff';
    for (const c of s.cars) {
      ctx.fillRect(toMapX(c.x) - 2, toMapZ(c.z) - 2, 4, 4);
    }

    // Bots & Sellers
    for (const b of s.bots) {
      ctx.fillStyle = b.isSeller ? '#ffd54f' : '#69f0ae';
      ctx.fillRect(toMapX(b.x) - 1.5, toMapZ(b.z) - 1.5, b.isSeller ? 4 : 3, b.isSeller ? 4 : 3);
    }

    // Dragons
    ctx.fillStyle = '#ea80fc';
    for (const d of s.dragons) {
      ctx.fillRect(toMapX(d.x) - 2.5, toMapZ(d.z) - 2.5, 5, 5);
    }

    // Player arrow at center
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-s.playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(4, 4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
