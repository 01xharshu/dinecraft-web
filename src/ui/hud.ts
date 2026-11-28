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
  private biomeEl!: HTMLElement;
  private promptEl!: HTMLElement;
  private heartsEl!: HTMLElement;
  private hotbarEl!: HTMLElement;
  private carHudEl!: HTMLElement;
  private carSpeedEl!: HTMLElement;
  private carSurfaceEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private damageFlashEl!: HTMLElement;
  private routeEl!: HTMLElement;
  private lastHotbarHash = '';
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
    this.carHudEl = this.root.querySelector('#hud-car')!;
    this.carSpeedEl = this.root.querySelector('#hud-car-speed')!;
    this.carSurfaceEl = this.root.querySelector('#hud-car-surface')!;
    this.toastEl = this.root.querySelector('#hud-toasts')!;
    this.damageFlashEl = this.root.querySelector('#hud-damage-flash')!;
    this.routeEl = this.root.querySelector('#hud-route')!;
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
    this.goldEl.textContent = String(s.gold);
    this.diamondEl.textContent = String(s.diamonds);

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

    // Compass & Landmarks
    const caveDist = Math.round(Math.hypot(52 - s.playerX, 28 - s.playerZ));
    const roadDist = Math.round(Math.abs(s.playerZ - world.getRoadCenterZ(s.playerX)));
    const riverDist = Math.round(Math.abs(s.playerX - world.getRiverCenterX(s.playerZ)));
    this.compassEl.innerHTML = `
      <span class="wp-cave">🔥 Cave->Lava: ${caveDist}m</span>
      <span class="wp-road">🛣 Road: ${roadDist}m</span>
      <span class="wp-river">🌊 River: ${riverDist}m</span>
      <span class="wp-dragon">🐉 Dragon: ${s.nearestDragonDist < 900 ? Math.round(s.nearestDragonDist) + 'm' : 'Far'}</span>
    `;
    this.dragonAlertEl.classList.toggle('hidden', !s.dragonThreat);

    const landmarks = [
      { label: '🏛 India Gate', x: 30, z: 4 },
      { label: '⛺ Explorer Camp', x: 25, z: -18 },
      { label: '🕳 Cave Gate', x: 52, z: 28 },
      { label: '⛵ River Boat', x: world.getRiverCenterX(42), z: 42 },
    ];
    const nextLandmark = landmarks
      .map((landmark) => ({ ...landmark, distance: Math.round(Math.hypot(landmark.x - s.playerX, landmark.z - s.playerZ)) }))
      .sort((a, b) => a.distance - b.distance)[0];
    this.routeEl.textContent = `NEXT LANDMARK  ${nextLandmark.label}  ${nextLandmark.distance}m`;

    // Biome indicator
    let biome = 'Open Meadows';
    if (s.playerY < 22) biome = '🔥 Underground Lava-World';
    else if (s.playerY < 37 && caveDist < 42) biome = '🕳 Cave Descent';
    else if (roadDist <= 3) biome = '🛣 Paved Highway';
    else if (riverDist <= 7) biome = '🌊 River Crossing';
    else if (s.playerY >= 64) biome = '🏔 Snowy Mountain Peaks';
    this.biomeEl.textContent = `${biome} (${Math.round(s.playerX)}, ${Math.round(s.playerY)}, ${Math.round(s.playerZ)})`;

    // Hearts
    const heartSlots = 10;
    const filled = Math.ceil((s.health / s.maxHealth) * heartSlots);
    let heartsHtml = '';
    for (let i = 0; i < heartSlots; i++) {
      heartsHtml += `<span class="heart ${i < filled ? 'full' : 'empty'}">♥</span>`;
    }
    heartsHtml += `<span class="health-num">${Math.max(0, Math.round(s.health))}/${s.maxHealth}</span>`;
    this.heartsEl.innerHTML = heartsHtml;

    // Prompt banner
    const prompts: string[] = [];
    if (!s.inCar && s.nearCar) prompts.push('Press [F] to Drive Car');
    const nearShop = Math.hypot(s.playerX + 8, s.playerZ) < 8.5 && s.playerY > 30;
    if (nearShop) prompts.push('🏪 Village Shop — Press [E] or [B] to Buy Cars, Miners & Drones!');
    if (s.nearBot) prompts.push(`🤖 ${s.nearBot.name}: "Mine Gold & Diamond ores nearby, then buy Drones & Cars in the Shop [B]!"`);
    if (prompts.length > 0) {
      this.promptEl.textContent = prompts.join('  •  ');
      this.promptEl.classList.remove('hidden');
    } else if (s.dronesCount === 0 || s.carsCount === 0 || s.minersCount === 0) {
      this.promptEl.textContent = `🎯 Goal: Mine Gold & Diamond ores around Spawn (${s.gold}G / ${s.diamonds}D) → Press [B] to unlock Miner (32G), Drone (40G) & Car (45G)!`;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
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
    const heldEl = this.root.querySelector('#hud-held-name')!;
    heldEl.textContent = held && held.count > 0 ? BLOCK_META[held.blockId].name : 'Hand / Pickaxe';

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

    // Minimap (update every ~4 frames)
    this.minimapWrapEl.classList.toggle('hidden', !s.showMinimap);
    if (s.showMinimap && (++this.minimapTick % 4 === 0)) {
      this.drawMinimap(s, world);
    }
  }

  private drawMinimap(s: HudSnapshot, world: WorldManager): void {
    const ctx = this.minimapCtx;
    const size = 96;
    const scale = 2; // 2 blocks per pixel -> 192x192 blocks radar!
    const half = size / 2;

    if (s.playerY < 22) {
      ctx.fillStyle = '#240804';
      ctx.fillRect(0, 0, size, size);
      // Lava glow circles
      ctx.fillStyle = '#d84315';
      ctx.fillRect(10, 10, size - 20, size - 20);
    } else {
      for (let py = 0; py < size; py += 2) {
        for (let px = 0; px < size; px += 2) {
          const wx = s.playerX + (px - half) * scale;
          const wz = s.playerZ + (py - half) * scale;
          const roadDist = Math.abs(wz - world.getRoadCenterZ(wx));
          const riverDist = Math.abs(wx - world.getRiverCenterX(wz));
          if (roadDist <= 3.2) {
            ctx.fillStyle = '#454a52';
          } else if (riverDist <= 6.8) {
            ctx.fillStyle = '#1e88e5';
          } else {
            const h = world.getSurfaceHeight(wx, wz);
            ctx.fillStyle = h >= 66 ? '#e3f2fd' : (h >= 54 ? '#6d7578' : '#3e7a34');
          }
          ctx.fillRect(px, py, 2, 2);
        }
      }
    }

    const toMap = (wx: number, wz: number): [number, number] => [
      half + (wx - s.playerX) / scale,
      half + (wz - s.playerZ) / scale,
    ];

    // Cave Entrance marker
    const [cx, cz] = toMap(52, 28);
    if (cx >= 0 && cx <= size && cz >= 0 && cz <= size) {
      ctx.fillStyle = '#ff6d00';
      ctx.fillRect(cx - 3, cz - 3, 6, 6);
    }

    // Cars
    ctx.fillStyle = '#00e5ff';
    for (const c of s.cars) {
      const [mx, mz] = toMap(c.x, c.z);
      ctx.fillRect(mx - 2, mz - 2, 4, 4);
    }

    // Bots
    ctx.fillStyle = '#69f0ae';
    for (const b of s.bots) {
      const [mx, mz] = toMap(b.x, b.z);
      ctx.fillRect(mx - 1.5, mz - 1.5, 3, 3);
    }

    // Dragons
    ctx.fillStyle = '#ea80fc';
    for (const d of s.dragons) {
      const [mx, mz] = toMap(d.x, d.z);
      ctx.fillRect(mx - 2.5, mz - 2.5, 5, 5);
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
