import './ui/styles.css';
import {
  BLOCK_META,
  BlockId,
  GameScreen,
  GameSettings,
  HotbarSlot,
  SaveGameData,
} from './types';
import { WasmWorldEngine } from './wasm/wasmBridge';
import { WebGPURenderer } from './render/webgpuRenderer';
import { mat4Invert, mat4LookAt, mat4Multiply, mat4Perspective } from './render/math';
import { WorldManager } from './world/worldManager';
import { SoundEngine } from './audio/soundEngine';
import { EntitySystem } from './entities/entitySystem';
import { GOLD_PER_DIAMOND, ShopItem } from './economy/shopSystem';
import { SaveSystem } from './storage/saveSystem';
import { HudUI } from './ui/hud';
import { MenusUI } from './ui/menus';

class DinecraftGame {
  private canvas: HTMLCanvasElement;
  private uiRoot: HTMLElement;
  private wasm = new WasmWorldEngine();
  private renderer = new WebGPURenderer();
  private sound = new SoundEngine();
  private saveSys = new SaveSystem();
  private world!: WorldManager;
  private entities!: EntitySystem;
  private hud!: HudUI;
  private menus!: MenusUI;

  private settings: GameSettings;
  private screen: GameScreen = 'title';
  private previousPauseOrTitle: 'title' | 'paused' = 'title';

  // World & Player State
  private worldName = 'Dinecraft Prime';
  private timeOfDay = 0.28; // bright morning sun
  private totalTime = 0;
  private player = {
    x: 0.5,
    y: 50,
    z: 0.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0.4,
    pitch: -0.05,
    onGround: false,
    health: 100,
    maxHealth: 100,
    gold: 85,
    diamonds: 2,
    selectedSlot: 0,
    pickaxeLevel: 1,
    armorLevel: 1,
    inCarId: null as string | null,
    hotbar: [] as HotbarSlot[],
  };
  private stats = {
    blocksMined: 0,
    dragonsSlain: 0,
    distanceDriven: 0,
  };

  // Input & Controls
  private keys = new Set<string>();
  private mouseDownLeft = false;
  private miningBlockKey = '';
  private miningProgress = 0;
  private firstPersonDriving = false;
  private lavaDamageCooldown = 0;
  private stepCooldown = 0;
  private autoSaveTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fpsDisplay = 60;

  constructor() {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.uiRoot = document.getElementById('ui-root') as HTMLElement;
    this.settings = this.saveSys.loadSettings();
    this.applyAudioSettings();
  }

  async boot(): Promise<void> {
    try {
      await Promise.all([this.wasm.init(), this.renderer.init(this.canvas)]);
    } catch (err) {
      this.uiRoot.innerHTML = `
        <div class="overlay-backdrop">
          <div class="mc-panel menu-card">
            <h2 class="menu-title" style="color:#ff5252;">WEBGPU INITIALIZATION ERROR</h2>
            <p style="font-size:13px;line-height:1.5;">${(err as Error).message}</p>
            <p style="font-size:12px;color:#b3aba0;">Dinecraft requires a WebGPU-enabled browser (Chrome/Edge 113+ or Safari 26+).</p>
          </div>
        </div>
      `;
      return;
    }

    this.world = new WorldManager(this.wasm, this.renderer);
    this.entities = new EntitySystem(this.world, this.sound);
    this.hud = new HudUI(this.uiRoot);
    this.menus = new MenusUI(this.uiRoot, {
      onNewWorld: (name, seed) => this.startNewWorld(name, seed),
      onContinueLocal: () => this.continueLocalSave(),
      onImportFile: (file) => this.handleImportFile(file),
      onResume: () => this.resumeGame(),
      onSaveLocal: () => {
        this.saveCurrentGame(true);
      },
      onExportFile: () => {
        this.sound.playUiClick();
        this.saveSys.exportSaveFile(this.buildSaveData());
        this.hud.showToast('Exported .dinecraft.json Save File!');
      },
      onQuitToTitle: () => {
        this.saveCurrentGame(false);
        this.openTitleScreen();
      },
      onOpenShop: () => this.openShop(),
      onOpenSettings: () => this.openSettings(),
      onCloseSubmenu: () => {
        if (this.previousPauseOrTitle === 'title') this.openTitleScreen();
        else this.openPauseMenu();
      },
      onBuyItem: (item) => this.buyShopItem(item),
      onConvertCurrency: (dir, amt) => this.convertCurrency(dir, amt),
      onUpdateSettings: (s) => {
        this.settings = s;
        this.saveSys.saveSettings(s);
        this.applyAudioSettings();
      },
      onClearLocalSave: () => {
        this.saveSys.clearLocalSave();
        this.hud.showToast('Cleared LocalStorage & Cookie Save!');
      },
      onRespawn: () => {
        this.player.health = this.player.maxHealth;
        this.player.x = 0.5;
        this.player.z = this.world.getRoadCenterZ(0.5) - 5;
        this.player.y = this.world.findHighestSolidY(this.player.x, this.player.z) + 1;
        this.player.vx = this.player.vy = this.player.vz = 0;
        this.player.inCarId = null;
        this.resumeGame();
      },
    });

    this.setupInputs();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    // Preload initial scenic world for AAA Title flyover
    this.initDefaultWorldData(133742);
    this.world.preloadArea(12, 10, 3);
    this.openTitleScreen();

    let lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      this.loop(dt);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private applyAudioSettings(): void {
    this.sound.masterVolume = this.settings.masterVolume;
    this.sound.sfxVolume = this.settings.sfxVolume;
  }

  private handleResize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(window.innerWidth * dpr);
    const h = Math.floor(window.innerHeight * dpr);
    this.canvas.width = w;
    this.canvas.height = h;
    this.renderer.resize(w, h);
  }

  private defaultHotbar(): HotbarSlot[] {
    return [
      { blockId: BlockId.GRASS, count: 32 },
      { blockId: BlockId.STONE, count: 32 },
      { blockId: BlockId.COBBLESTONE, count: 32 },
      { blockId: BlockId.PLANKS, count: 24 },
      { blockId: BlockId.ROAD, count: 24 },
      { blockId: BlockId.GLOWSTONE, count: 16 },
      { blockId: BlockId.OBSIDIAN, count: 12 },
      { blockId: BlockId.BRICK, count: 24 },
      { blockId: BlockId.GLASS, count: 16 },
    ];
  }

  private initDefaultWorldData(seed: number, name = 'Dinecraft Prime'): void {
    this.worldName = name;
    this.world.reset(seed);
    this.world.preloadArea(0, 0, 3);
    const spawnZ = this.world.getRoadCenterZ(0) - 5;
    const spawnY = this.world.findHighestSolidY(0, spawnZ) + 0.2;

    this.player = {
      x: 0.5,
      y: spawnY,
      z: spawnZ,
      vx: 0, vy: 0, vz: 0,
      yaw: 0.35,
      pitch: -0.05,
      onGround: false,
      health: 100,
      maxHealth: 100,
      gold: 85,
      diamonds: 2,
      selectedSlot: 0,
      pickaxeLevel: 1,
      armorLevel: 1,
      inCarId: null,
      hotbar: this.defaultHotbar(),
    };
    this.stats = { blocksMined: 0, dragonsSlain: 0, distanceDriven: 0 };

    // Spawn 1 starter parked Car on the road nearby + 1 starter Guardian Drone so user sees both immediately, while more can be bought in Shop!
    const roadZ = this.world.getRoadCenterZ(4);
    const roadY = this.world.getRoadHeight(4) + 1;
    this.entities.initWorldEntities(
      [{ id: 'starter_car', x: 4.5, y: roadY, z: roadZ, yaw: Math.PI * 0.5, color: '#e53935', tier: 1 }],
      [],
      [{ id: 'starter_drone', tier: 1 }]
    );
  }

  private startNewWorld(name: string, seed: number): void {
    this.sound.playUiClick();
    this.initDefaultWorldData(seed, name);
    this.resumeGame();
    this.hud.showToast(`Welcome to ${name}! Press [B] for Shop, [F] near Car to drive!`);
  }

  private continueLocalSave(): void {
    const save = this.saveSys.loadGameLocal();
    if (!save) return;
    this.sound.playUiClick();
    this.loadSaveData(save);
    this.resumeGame();
    this.hud.showToast(`Loaded "${save.worldName}" from LocalStorage!`);
  }

  private async handleImportFile(file: File): Promise<void> {
    try {
      const save = await this.saveSys.importSaveFile(file);
      this.sound.playPurchase();
      this.loadSaveData(save);
      this.saveSys.saveGameLocal(save);
      this.resumeGame();
      this.hud.showToast(`Imported save "${save.worldName}"!`);
    } catch (err) {
      alert(`Import failed: ${(err as Error).message}`);
    }
  }

  private loadSaveData(save: SaveGameData): void {
    this.worldName = save.worldName || 'Dinecraft';
    this.timeOfDay = typeof save.timeOfDay === 'number' ? save.timeOfDay : 0.28;
    this.world.reset(save.seed, save.blockDeltas);
    this.world.preloadArea(save.player.x, save.player.z, 3);

    this.player = {
      ...this.player,
      ...save.player,
      vx: 0, vy: 0, vz: 0, onGround: false,
      hotbar: save.player.hotbar?.length === 9 ? save.player.hotbar : this.defaultHotbar(),
    };
    this.stats = save.stats || { blocksMined: 0, dragonsSlain: 0, distanceDriven: 0 };
    this.entities.initWorldEntities(save.cars, save.miners, save.drones);
  }

  private buildSaveData(): SaveGameData {
    return {
      version: 1,
      savedAt: new Date().toLocaleString(),
      worldName: this.worldName,
      seed: this.world.seed,
      timeOfDay: this.timeOfDay,
      player: {
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        health: this.player.health,
        maxHealth: this.player.maxHealth,
        gold: this.player.gold,
        diamonds: this.player.diamonds,
        selectedSlot: this.player.selectedSlot,
        hotbar: this.player.hotbar,
        pickaxeLevel: this.player.pickaxeLevel,
        armorLevel: this.player.armorLevel,
        inCarId: this.player.inCarId,
      },
      cars: this.entities.cars.map((c) => ({
        id: c.id, x: c.x, y: c.y, z: c.z, yaw: c.yaw, color: c.color, tier: c.tier,
      })),
      miners: this.entities.miners.map((m) => ({
        id: m.id, x: m.x, y: m.y, z: m.z, tier: m.tier, totalMined: m.totalMined,
      })),
      drones: this.entities.drones.map((d) => ({
        id: d.id, tier: d.tier,
      })),
      blockDeltas: this.world.exportDeltas(),
      stats: { ...this.stats },
    };
  }

  private saveCurrentGame(showToast: boolean): void {
    const data = this.buildSaveData();
    this.saveSys.saveGameLocal(data);
    if (showToast) {
      this.sound.playUiClick();
      this.hud.showToast('Saved to LocalStorage & Cookies!');
    }
  }

  private openTitleScreen(): void {
    this.screen = 'title';
    this.previousPauseOrTitle = 'title';
    this.sound.updateCarEngine(false, 0);
    if (document.pointerLockElement) document.exitPointerLock();
    this.hud.setVisible(false);
    this.menus.showTitle(
      this.saveSys.getCookieSummary(),
      this.saveSys.hasLocalSave(),
      this.renderer.gpuName
    );
  }

  private openPauseMenu(): void {
    this.screen = 'paused';
    this.previousPauseOrTitle = 'paused';
    this.sound.updateCarEngine(false, 0);
    if (document.pointerLockElement) document.exitPointerLock();
    this.menus.showPause({
      blocksMined: this.stats.blocksMined,
      dragonsSlain: this.stats.dragonsSlain,
      cars: this.entities.cars.length,
      drones: this.entities.drones.length,
      miners: this.entities.miners.length,
    });
  }

  private openShop(): void {
    this.screen = 'shop';
    this.sound.updateCarEngine(false, 0);
    if (document.pointerLockElement) document.exitPointerLock();
    this.menus.showShop(this.player.gold, this.player.diamonds);
  }

  private openSettings(): void {
    this.screen = 'settings';
    if (document.pointerLockElement) document.exitPointerLock();
    this.menus.showSettings(this.settings);
  }

  private resumeGame(): void {
    this.screen = 'playing';
    this.menus.hideAll();
    this.hud.setVisible(true);
    this.canvas.requestPointerLock?.();
  }

  private convertCurrency(direction: 'goldToDiamond' | 'diamondToGold', amount: number): void {
    if (direction === 'goldToDiamond') {
      const cost = amount * GOLD_PER_DIAMOND;
      if (this.player.gold < cost) return;
      this.player.gold -= cost;
      this.player.diamonds += amount;
    } else {
      if (this.player.diamonds < amount) return;
      this.player.diamonds -= amount;
      this.player.gold += amount * GOLD_PER_DIAMOND;
    }
    this.sound.playCoin();
    this.menus.showShop(this.player.gold, this.player.diamonds);
  }

  private buyShopItem(item: ShopItem): void {
    if (this.player.gold < item.goldCost || this.player.diamonds < item.diamondCost) return;
    this.player.gold -= item.goldCost;
    this.player.diamonds -= item.diamondCost;

    const fwdX = Math.sin(this.player.yaw) * 3.5;
    const fwdZ = Math.cos(this.player.yaw) * 3.5;
    const sx = this.player.x + fwdX;
    const sz = this.player.z + fwdZ;
    const sy = this.world.findHighestSolidY(sx, sz, Math.floor(this.player.y) + 6);

    if (item.iconKind === 'car') {
      this.entities.spawnCar(sx, sy, sz, item.carColor || '#e53935', item.tier || 1);
      this.hud.showToast(`Spawned ${item.name}! Press [F] near it to drive.`);
    } else if (item.iconKind === 'miner') {
      this.entities.spawnMiner(sx, sy, sz, item.tier || 1);
      this.hud.showToast(`Deployed ${item.name}! Mining nearby ores automatically.`);
    } else if (item.iconKind === 'drone') {
      this.entities.spawnDrone(this.player.x, this.player.y, this.player.z, item.tier || 1);
      this.hud.showToast(`Launched ${item.name}! Protecting you from Dragons.`);
    } else if (item.id === 'pickaxe_up') {
      this.player.pickaxeLevel++;
      this.hud.showToast(`Pickaxe upgraded to Level ${this.player.pickaxeLevel}!`);
    } else if (item.id === 'armor_up') {
      this.player.armorLevel++;
      this.player.maxHealth += 20;
      this.player.health = Math.min(this.player.maxHealth, this.player.health + 20);
      this.hud.showToast(`Armor Level ${this.player.armorLevel}! Max Health: ${this.player.maxHealth}`);
    } else if (item.id === 'heal_full') {
      this.player.health = this.player.maxHealth;
      this.hud.showToast('Health fully restored!');
    } else if (item.blockId !== undefined) {
      const qty = item.id === 'bundle_road' ? 32 : 16;
      this.addBlockToHotbar(item.blockId, qty);
      this.hud.showToast(`Added ${item.name} to Hotbar!`);
    }

    this.sound.playPurchase();
    this.saveCurrentGame(false);
    this.menus.showShop(this.player.gold, this.player.diamonds);
  }

  private addBlockToHotbar(blockId: BlockId, count: number): void {
    const existing = this.player.hotbar.find((s) => s.blockId === blockId);
    if (existing) {
      existing.count += count;
      return;
    }
    const empty = this.player.hotbar.find((s) => s.count <= 0);
    if (empty) {
      empty.blockId = blockId;
      empty.count = count;
      return;
    }
    this.player.hotbar[this.player.selectedSlot] = {
      blockId,
      count: this.player.hotbar[this.player.selectedSlot].count + count,
    };
  }

  private setupInputs(): void {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);

      if (e.code === 'Escape') {
        if (this.screen === 'playing') {
          this.openPauseMenu();
        } else if (this.screen === 'shop' || this.screen === 'paused') {
          this.resumeGame();
        } else if (this.screen === 'settings') {
          if (this.previousPauseOrTitle === 'title') this.openTitleScreen();
          else this.openPauseMenu();
        }
        return;
      }

      if (this.screen === 'shop' && e.code === 'KeyB') {
        this.resumeGame();
        return;
      }

      if (this.screen !== 'playing') return;

      if (e.code === 'KeyB') {
        this.openShop();
        return;
      }

      if (e.code === 'KeyF') {
        this.toggleCar();
        return;
      }

      if (e.code === 'KeyV' && this.player.inCarId) {
        this.firstPersonDriving = !this.firstPersonDriving;
        return;
      }

      if (e.code === 'KeyG') {
        this.saveCurrentGame(true);
        return;
      }

      if (e.code.startsWith('Digit')) {
        const idx = parseInt(e.code.replace('Digit', ''), 10) - 1;
        if (idx >= 0 && idx < 9) this.player.selectedSlot = idx;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.screen !== 'playing') return;
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock?.();
        return;
      }
      if (e.button === 0) {
        this.mouseDownLeft = true;
        this.tryAttackDragon();
      } else if (e.button === 2) {
        this.tryPlaceBlock();
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseDownLeft = false;
        this.miningProgress = 0;
        this.miningBlockKey = '';
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (this.screen !== 'playing' || document.pointerLockElement !== this.canvas) return;
      const sens = 0.0022 * this.settings.mouseSensitivity;
      this.player.yaw -= e.movementX * sens;
      const inv = this.settings.invertY ? 1 : -1;
      this.player.pitch = Math.max(-1.5, Math.min(1.5, this.player.pitch + e.movementY * sens * inv));
    });

    window.addEventListener('wheel', (e) => {
      if (this.screen !== 'playing') return;
      if (e.deltaY > 0) this.player.selectedSlot = (this.player.selectedSlot + 1) % 9;
      else if (e.deltaY < 0) this.player.selectedSlot = (this.player.selectedSlot + 8) % 9;
    });
  }

  private toggleCar(): void {
    if (this.player.inCarId) {
      const car = this.entities.cars.find((c) => c.id === this.player.inCarId);
      this.player.inCarId = null;
      if (car) {
        this.player.x = car.x + 1.8;
        this.player.y = car.y + 0.5;
        this.player.z = car.z;
      }
      this.sound.updateCarEngine(false, 0);
      this.hud.showToast('Exited Car');
      return;
    }

    const near = this.entities.findNearestCar(this.player.x, this.player.y, this.player.z, 5.2);
    if (near) {
      this.player.inCarId = near.id;
      this.player.yaw = near.yaw;
      this.hud.showToast('Driving Car! [W/S] Gas/Brake, [A/D] Steer, [F] Exit');
    }
  }

  private getLookDir(): [number, number, number] {
    const cp = Math.cos(this.player.pitch);
    return [
      Math.sin(this.player.yaw) * cp,
      Math.sin(this.player.pitch),
      Math.cos(this.player.yaw) * cp,
    ];
  }

  private tryAttackDragon(): void {
    const eye: [number, number, number] = [this.player.x, this.player.y + 1.62, this.player.z];
    const dir = this.getLookDir();
    for (const dr of this.entities.dragons) {
      const vx = dr.x - eye[0];
      const vy = dr.y - eye[1];
      const vz = dr.z - eye[2];
      const dist = Math.hypot(vx, vy, vz);
      if (dist > 45) continue;
      const dot = (vx * dir[0] + vy * dir[1] + vz * dir[2]) / dist;
      if (dot > 0.94) {
        dr.hp -= 18 + this.player.pickaxeLevel * 4;
        dr.hitFlash = 0.2;
        this.sound.playHit();
        break;
      }
    }
  }

  private tryPlaceBlock(): void {
    if (this.player.inCarId) return;
    const slot = this.player.hotbar[this.player.selectedSlot];
    if (!slot || slot.count <= 0 || !BLOCK_META[slot.blockId].placeable) return;

    const eye: [number, number, number] = [this.player.x, this.player.y + 1.62, this.player.z];
    const hit = this.world.raycast(eye, this.getLookDir(), 6.5);
    if (!hit) return;

    const px = hit.x + hit.nx;
    const py = hit.y + hit.ny;
    const pz = hit.z + hit.nz;
    if (py <= 0 || py >= 95) return;

    // Prevent placing inside player AABB
    if (
      Math.abs(px + 0.5 - this.player.x) < 0.8 &&
      Math.abs(pz + 0.5 - this.player.z) < 0.8 &&
      py >= Math.floor(this.player.y) &&
      py <= Math.floor(this.player.y + 1.8)
    ) {
      return;
    }

    this.world.setBlock(px, py, pz, slot.blockId);
    slot.count--;
    this.sound.playPlace();
  }

  private updatePlayerPhysics(dt: number): void {
    if (this.player.inCarId) {
      const car = this.entities.cars.find((c) => c.id === this.player.inCarId);
      if (car) {
        this.player.x = car.x;
        this.player.y = car.y + 0.35;
        this.player.z = car.z;
        this.stats.distanceDriven += Math.abs(car.speed) * dt;
        this.sound.updateCarEngine(true, Math.abs(car.speed));
        return;
      }
      this.player.inCarId = null;
    }

    this.sound.updateCarEngine(false, 0);

    const sinY = Math.sin(this.player.yaw);
    const cosY = Math.cos(this.player.yaw);
    let mx = 0;
    let mz = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) { mx += sinY; mz += cosY; }
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) { mx -= sinY; mz -= cosY; }
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) { mx += cosY; mz -= sinY; }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) { mx -= cosY; mz += sinY; }

    const mLen = Math.hypot(mx, mz);
    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const speed = sprinting ? 8.8 : 5.8;
    if (mLen > 0) {
      mx = (mx / mLen) * speed;
      mz = (mz / mLen) * speed;
    }

    const inWater = this.world.isLiquidAt(this.player.x, this.player.y + 0.5, this.player.z) === BlockId.WATER;
    const inLava = this.world.isLiquidAt(this.player.x, this.player.y + 0.3, this.player.z) === BlockId.LAVA;

    if (inLava) {
      this.lavaDamageCooldown -= dt;
      if (this.lavaDamageCooldown <= 0) {
        this.lavaDamageCooldown = 0.55;
        this.damagePlayer(14);
      }
    }

    if (inWater) {
      this.player.vy -= 8 * dt;
      if (this.keys.has('Space')) this.player.vy = 5.2;
      this.player.vy = Math.max(-4, this.player.vy);
    } else {
      this.player.vy -= 24 * dt;
      if (this.keys.has('Space') && this.player.onGround) {
        this.player.vy = 8.8;
        this.player.onGround = false;
      }
    }

    // Move X/Z with AABB collision
    const r = 0.32;
    const stepMove = (dx: number, dz: number) => {
      const nx = this.player.x + dx;
      if (!this.collidesPlayer(nx, this.player.y, this.player.z, r)) {
        this.player.x = nx;
      } else if (this.player.onGround && !this.collidesPlayer(nx, this.player.y + 1.05, this.player.z, r)) {
        // Gentle auto-step up 1-block stairs/ramps
        this.player.x = nx;
        this.player.y += 1.01;
      }

      const nz = this.player.z + dz;
      if (!this.collidesPlayer(this.player.x, this.player.y, nz, r)) {
        this.player.z = nz;
      } else if (this.player.onGround && !this.collidesPlayer(this.player.x, this.player.y + 1.05, nz, r)) {
        this.player.z = nz;
        this.player.y += 1.01;
      }
    };

    stepMove(mx * dt, mz * dt);

    // Move Y
    const ny = this.player.y + this.player.vy * dt;
    if (this.collidesPlayer(this.player.x, ny, this.player.z, r)) {
      if (this.player.vy < 0) {
        this.player.y = Math.floor(ny) + 1.001;
        this.player.onGround = true;
      }
      this.player.vy = 0;
    } else {
      this.player.y = ny;
      this.player.onGround = false;
    }

    if (this.player.onGround && mLen > 0 && !inWater) {
      this.stepCooldown -= dt;
      if (this.stepCooldown <= 0) {
        this.stepCooldown = sprinting ? 0.28 : 0.38;
        this.sound.playStep();
      }
    }
  }

  private collidesPlayer(x: number, y: number, z: number, r: number): boolean {
    const minX = Math.floor(x - r);
    const maxX = Math.floor(x + r);
    const minY = Math.floor(y);
    const maxY = Math.floor(y + 1.72);
    const minZ = Math.floor(z - r);
    const maxZ = Math.floor(z + r);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (this.world.isSolidAt(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  private damagePlayer(rawAmount: number): void {
    const mitigation = Math.max(0.35, 1 - (this.player.armorLevel - 1) * 0.14);
    const dmg = Math.max(1, rawAmount * mitigation);
    this.player.health = Math.max(0, this.player.health - dmg);
    this.sound.playHit();
    this.hud.flashDamage();
    if (this.player.health <= 0 && this.screen === 'playing') {
      this.screen = 'dead';
      if (document.pointerLockElement) document.exitPointerLock();
      this.sound.updateCarEngine(false, 0);
      this.menus.showDead(this.stats.dragonsSlain, this.stats.blocksMined);
    }
  }

  private loop(dt: number): void {
    this.totalTime += dt;
    this.timeOfDay = (this.timeOfDay + dt * 0.008 * this.settings.dayCycleSpeed) % 1;

    // FPS meter
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.fpsDisplay = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    let targetHit = null;
    if (this.screen === 'playing') {
      this.updatePlayerPhysics(dt);

      // Mining raycast & progressive block breaking
      if (!this.player.inCarId) {
        const eye: [number, number, number] = [this.player.x, this.player.y + 1.62, this.player.z];
        targetHit = this.world.raycast(eye, this.getLookDir(), 6.5);
        if (this.mouseDownLeft && targetHit) {
          const meta = BLOCK_META[targetHit.blockId];
          const k = `${targetHit.x},${targetHit.y},${targetHit.z}`;
          if (k !== this.miningBlockKey) {
            this.miningBlockKey = k;
            this.miningProgress = 0;
          }
          const speedMult = 1 + (this.player.pickaxeLevel - 1) * 0.55;
          this.miningProgress += (dt * speedMult) / Math.max(0.15, meta.hardness);
          if (this.miningProgress >= 1) {
            this.world.setBlock(targetHit.x, targetHit.y, targetHit.z, BlockId.AIR);
            this.entities.spawnBlockParticles(targetHit.x, targetHit.y, targetHit.z, targetHit.blockId, 12);
            this.sound.playBreak(meta.goldReward >= 15 || meta.diamondReward > 0);
            this.player.gold += meta.goldReward;
            this.player.diamonds += meta.diamondReward;
            this.stats.blocksMined++;
            if (meta.placeable) {
              this.addBlockToHotbar(targetHit.blockId, 1);
            }
            if (meta.diamondReward > 0) {
              this.hud.showToast(`+${meta.diamondReward} Diamonds & +${meta.goldReward} Gold!`);
            }
            this.miningProgress = 0;
            this.miningBlockKey = '';
          }
        } else {
          this.miningProgress = 0;
        }
      }

      // Auto-save every 30 seconds
      this.autoSaveTimer += dt;
      if (this.autoSaveTimer >= 30) {
        this.autoSaveTimer = 0;
        this.saveCurrentGame(false);
      }
    }

    // Driving controls
    const driveInput = {
      throttle: (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0),
      steer: (this.keys.has('KeyA') ? 1 : 0) - (this.keys.has('KeyD') ? 1 : 0),
      brake: this.keys.has('Space'),
    };

    const entRes = this.entities.update(
      dt,
      this.totalTime,
      this.player.x,
      this.player.y,
      this.player.z,
      this.player.inCarId,
      driveInput,
      this.screen === 'playing'
    );

    if (entRes.goldEarned > 0 || entRes.diamondsEarned > 0) {
      this.player.gold += entRes.goldEarned;
      this.player.diamonds += entRes.diamondsEarned;
      this.stats.blocksMined += entRes.blocksMined;
      if (entRes.dragonsSlain > 0) {
        this.stats.dragonsSlain += entRes.dragonsSlain;
        this.hud.showToast(`🐉 Dragon Slain! +${entRes.goldEarned} Gold & +${entRes.diamondsEarned} Diamonds!`);
      }
    }
    if (entRes.playerDamage > 0 && this.screen === 'playing') {
      this.damagePlayer(entRes.playerDamage);
    }

    // Stream chunks around camera/player
    this.world.update(this.player.x, this.player.z, this.settings.renderDistance, 4);

    // Camera setup (AAA Title cinematic flyover vs Gameplay 1st/3rd person)
    let camPos: [number, number, number];
    let lookTarget: [number, number, number];
    if (this.screen === 'title') {
      const ang = this.totalTime * 0.14;
      camPos = [Math.cos(ang) * 34 + 16, 62 + Math.sin(ang * 1.5) * 4, Math.sin(ang) * 34 + 10];
      lookTarget = [22, 43, 18];
    } else if (this.player.inCarId && !this.firstPersonDriving) {
      const dir = this.getLookDir();
      camPos = [
        this.player.x - dir[0] * 6.5,
        this.player.y + 3.2 - dir[1] * 3.0,
        this.player.z - dir[2] * 6.5,
      ];
      lookTarget = [
        this.player.x + dir[0] * 6,
        this.player.y + 1.6 + dir[1] * 2,
        this.player.z + dir[2] * 6,
      ];
    } else {
      const dir = this.getLookDir();
      camPos = [this.player.x, this.player.y + 1.62, this.player.z];
      lookTarget = [camPos[0] + dir[0], camPos[1] + dir[1], camPos[2] + dir[2]];
    }

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = mat4Perspective((this.settings.fov * Math.PI) / 180, aspect, 0.1, 260);
    const view = mat4LookAt(camPos, lookTarget);
    const viewProj = mat4Multiply(proj, view);
    const invViewProj = mat4Invert(viewProj);

    // Atmosphere & Day/Night + Lava-World underground tint
    const sunAngle = this.timeOfDay * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const dayBlend = Math.max(0, Math.min(1, sunY * 1.6 + 0.45));
    const underground = this.screen === 'title' ? 0 : Math.max(0, Math.min(1, (26 - this.player.y) / 10));

    const skyTop: [number, number, number] = [
      0.06 + 0.22 * dayBlend,
      0.1 + 0.44 * dayBlend,
      0.2 + 0.72 * dayBlend,
    ];
    const skyHorizon: [number, number, number] = [
      0.16 + 0.56 * dayBlend,
      0.2 + 0.62 * dayBlend,
      0.32 + 0.62 * dayBlend,
    ];
    const fogColor: [number, number, number] = [
      skyHorizon[0] * (1 - underground) + 0.24 * underground,
      skyHorizon[1] * (1 - underground) + 0.06 * underground,
      skyHorizon[2] * (1 - underground) + 0.02 * underground,
    ];

    const entityMesh = this.entities.buildRenderMesh(
      targetHit,
      this.miningProgress,
      this.player.inCarId,
      this.firstPersonDriving
    );

    this.renderer.render({
      viewProj,
      invViewProj,
      cameraPos: camPos,
      time: this.totalTime,
      sunDir: [sunX, Math.max(0.15, sunY), 0.35],
      undergroundFactor: underground,
      skyTop,
      skyHorizon,
      fogColor,
      fogEnd: (this.settings.renderDistance * 16) / Math.max(0.35, this.settings.fogDensity),
      chunks: this.world.getRenderBuffers(),
      entityVertices: entityMesh.data,
      entityVertexCount: entityMesh.vertexCount,
    });

    if (this.screen === 'playing') {
      const activeCar = this.player.inCarId
        ? this.entities.cars.find((c) => c.id === this.player.inCarId) || null
        : null;
      const nearCar = !activeCar
        ? this.entities.findNearestCar(this.player.x, this.player.y, this.player.z, 5.2)
        : null;
      const nearBot =
        this.entities.bots.find(
          (b) => Math.hypot(b.x - this.player.x, b.y - this.player.y, b.z - this.player.z) < 4.5
        ) || null;

      this.hud.update(
        {
          gold: this.player.gold,
          diamonds: this.player.diamonds,
          health: this.player.health,
          maxHealth: this.player.maxHealth,
          pickaxeLevel: this.player.pickaxeLevel,
          armorLevel: this.player.armorLevel,
          selectedSlot: this.player.selectedSlot,
          hotbar: this.player.hotbar,
          playerX: this.player.x,
          playerY: this.player.y,
          playerZ: this.player.z,
          playerYaw: this.player.yaw,
          carsCount: this.entities.cars.length,
          minersCount: this.entities.miners.length,
          dronesCount: this.entities.drones.length,
          inCar: activeCar,
          nearCar,
          nearBot,
          dragonThreat: entRes.dragonThreat,
          nearestDragonDist: entRes.nearestDragonDist,
          dragons: this.entities.dragons,
          bots: this.entities.bots,
          cars: this.entities.cars,
          showMinimap: this.settings.showMinimap,
          gpuName: this.renderer.gpuName,
          fps: this.fpsDisplay,
        },
        this.world
      );
    }
  }
}

new DinecraftGame().boot();
