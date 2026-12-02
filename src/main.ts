import './ui/styles.css';
import {
  BLOCK_META,
  BlockId,
  CameraMode,
  GameScreen,
  GameSettings,
  HotbarSlot,
  SaveGameData,
  WeaponType,
  isMobileDevice,
} from './types';
import { WasmWorldEngine } from './wasm/wasmBridge';
import { WebGPURenderer } from './render/webgpuRenderer';
import { mat4Invert, mat4LookAt, mat4Multiply, mat4Perspective } from './render/math';
import { WorldManager } from './world/worldManager';
import { SoundEngine } from './audio/soundEngine';
import { EntitySystem, PlayerRenderState } from './entities/entitySystem';
import { GOLD_PER_DIAMOND, ShopItem } from './economy/shopSystem';
import { SaveSystem } from './storage/saveSystem';
import { HudUI } from './ui/hud';
import { MenusUI } from './ui/menus';
import { TouchControls } from './ui/touchControls';

// The shop entrance is on its south side (+Z), so this keeps a fresh spawn
// close to the trading hall while facing its doorway.
const SHOP_SPAWN_X = -8;
const SHOP_SPAWN_Z = 5;
const SHOP_SPAWN_YAW = Math.PI;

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
  private touch!: TouchControls;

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
    activeWeapon: 'pickaxe' as WeaponType,
    unlockedWeapons: ['pickaxe'] as WeaponType[],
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
  private cameraMode: CameraMode = 'third_back';
  private playerWalkPhase = 0;
  private playerIsMoving = false;
  private actionSwing = 0;
  private weaponCooldown = 0;
  private lavaDamageCooldown = 0;
  private stepCooldown = 0;
  private autoSaveTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fpsDisplay = 60;

  // Reusable per-frame matrix buffers to eliminate GC churn
  private projMat = new Float32Array(16);
  private viewMat = new Float32Array(16);
  private viewProjMat = new Float32Array(16);
  private invViewProjMat = new Float32Array(16);

  constructor() {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.uiRoot = document.getElementById('ui-root') as HTMLElement;
    this.settings = this.saveSys.loadSettings();
    this.cameraMode = this.settings.cameraMode || 'third_back';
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
    this.hud = new HudUI(this.uiRoot, (slotIdx) => {
      this.player.selectedSlot = slotIdx;
    });
    this.touch = new TouchControls(this.uiRoot, {
      onPlace: () => this.tryPlaceBlock(),
      onAttack: () => this.tryAttackDragon(),
      onCycleWeapon: () => this.cycleWeapon(),
      onCarToggle: () => this.toggleCar(),
      onCameraCycle: () => this.cycleCameraMode(),
      onOpenShop: () => this.openShop(),
      onPause: () => this.openPauseMenu(),
      onLookDelta: (dx, dy) => {
        const sens = 0.0048 * this.settings.mouseSensitivity;
        this.player.yaw -= dx * sens;
        const inv = this.settings.invertY ? 1 : -1;
        this.player.pitch = Math.max(-1.5, Math.min(1.5, this.player.pitch + dy * sens * inv));
      },
    });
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
        this.cameraMode = s.cameraMode;
        this.saveSys.saveSettings(s);
        this.applyAudioSettings();
        this.syncTouchVisibility();
      },
      onClearLocalSave: () => {
        this.saveSys.clearLocalSave();
        this.hud.showToast('Cleared LocalStorage & Cookie Save!');
      },
      onRespawn: () => {
        this.player.health = this.player.maxHealth;
        this.player.x = SHOP_SPAWN_X;
        this.player.z = SHOP_SPAWN_Z;
        this.player.y = this.world.findHighestSolidY(this.player.x, this.player.z) + 1;
        this.player.yaw = SHOP_SPAWN_YAW;
        this.player.pitch = -0.05;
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
    const maxDpr = isMobileDevice() ? 1.5 : 2;
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    const w = Math.floor(window.innerWidth * dpr);
    const h = Math.floor(window.innerHeight * dpr);
    this.canvas.width = w;
    this.canvas.height = h;
    this.renderer.resize(w, h);
    this.syncTouchVisibility();
  }

  private shouldShowTouchControls(): boolean {
    if (this.screen !== 'playing') return false;
    if (this.settings.touchMode === 'on') return true;
    if (this.settings.touchMode === 'off') return false;
    return isMobileDevice();
  }

  private syncTouchVisibility(): void {
    if (this.touch) {
      this.touch.setVisible(this.shouldShowTouchControls());
    }
  }

  private cycleCameraMode(): void {
    const order: CameraMode[] = ['third_back', 'first', 'third_front'];
    const nextIdx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.cameraMode = order[nextIdx];
    const label =
      this.cameraMode === 'third_back'
        ? '3rd Person (Minecraft Character)'
        : this.cameraMode === 'first'
        ? '1st Person'
        : '3rd Person Front';
    this.hud.showToast(`Camera: ${label}`);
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
    const spawnY = this.world.findHighestSolidY(SHOP_SPAWN_X, SHOP_SPAWN_Z) + 0.2;

    this.player = {
      x: SHOP_SPAWN_X,
      y: spawnY,
      z: SHOP_SPAWN_Z,
      vx: 0, vy: 0, vz: 0,
      yaw: SHOP_SPAWN_YAW,
      pitch: -0.05,
      onGround: false,
      health: 100,
      maxHealth: 100,
      gold: 0,
      diamonds: 0,
      selectedSlot: 0,
      pickaxeLevel: 1,
      armorLevel: 1,
      activeWeapon: 'pickaxe',
      unlockedWeapons: ['pickaxe'],
      inCarId: null,
      hotbar: this.defaultHotbar(),
    };
    this.stats = { blocksMined: 0, dragonsSlain: 0, distanceDriven: 0 };

    // Start with 0 Cars, 0 Miners, and 0 Drones — mine Gold & Diamond ores and buy them in the Shop [B]!
    this.entities.initWorldEntities([], [], []);
  }

  private startNewWorld(name: string, seed: number): void {
    this.sound.playUiClick();
    this.initDefaultWorldData(seed, name);
    this.resumeGame();
    this.hud.showToast(`Mine Gold & Diamond ores nearby, then press [B] to buy Cars, Miners & Drones!`);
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

    const unlocked = Array.isArray(save.player.unlockedWeapons) && save.player.unlockedWeapons.length > 0
      ? save.player.unlockedWeapons
      : (save.player.activeWeapon && save.player.activeWeapon !== 'pickaxe'
          ? ['pickaxe' as WeaponType, save.player.activeWeapon]
          : ['pickaxe' as WeaponType]);

    this.player = {
      ...this.player,
      ...save.player,
      vx: 0, vy: 0, vz: 0, onGround: false,
      hotbar: save.player.hotbar?.length === 9 ? save.player.hotbar : this.defaultHotbar(),
      unlockedWeapons: unlocked,
      activeWeapon: unlocked.includes(save.player.activeWeapon || 'pickaxe')
        ? (save.player.activeWeapon || 'pickaxe')
        : 'pickaxe',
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
        activeWeapon: this.player.activeWeapon,
        unlockedWeapons: this.player.unlockedWeapons,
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
    this.syncTouchVisibility();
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
    this.syncTouchVisibility();
    this.menus.showPause({
      blocksMined: this.stats.blocksMined,
      dragonsSlain: this.stats.dragonsSlain,
      cars: this.entities.cars.length,
      drones: this.entities.drones.length,
      miners: this.entities.miners.length,
    });
  }

  private openShop(sellerName?: string): void {
    this.screen = 'shop';
    this.sound.updateCarEngine(false, 0);
    if (document.pointerLockElement) document.exitPointerLock();
    this.syncTouchVisibility();
    this.menus.showShop(
      this.player.gold,
      this.player.diamonds,
      this.player.unlockedWeapons,
      this.player.activeWeapon,
      sellerName
    );
  }

  private openSettings(): void {
    this.screen = 'settings';
    if (document.pointerLockElement) document.exitPointerLock();
    this.syncTouchVisibility();
    this.menus.showSettings(this.settings);
  }

  private resumeGame(): void {
    this.screen = 'playing';
    this.menus.hideAll();
    this.hud.setVisible(true);
    this.syncTouchVisibility();
    if (!isMobileDevice()) {
      this.canvas.requestPointerLock?.();
    }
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
    this.menus.showShop(this.player.gold, this.player.diamonds, this.player.unlockedWeapons, this.player.activeWeapon);
  }

  private buyShopItem(item: ShopItem): void {
    // Allow equipping an already-unlocked weapon without paying again
    if (item.weaponType && this.player.unlockedWeapons.includes(item.weaponType)) {
      this.player.activeWeapon = item.weaponType;
      this.sound.playUiClick();
      this.hud.showToast(`Equipped ${item.name}!`);
      this.menus.showShop(this.player.gold, this.player.diamonds, this.player.unlockedWeapons, this.player.activeWeapon);
      return;
    }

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
      this.hud.showToast(`Launched ${item.name}! Protecting you from Dragons & Monsters.`);
    } else if (item.weaponType) {
      this.player.unlockedWeapons.push(item.weaponType);
      this.player.activeWeapon = item.weaponType;
      this.hud.showToast(`Bought & Equipped ${item.name}! Press [Q] to cycle weapons.`);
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
    this.menus.showShop(this.player.gold, this.player.diamonds, this.player.unlockedWeapons, this.player.activeWeapon);
  }

  private cycleWeapon(): void {
    const unlocked = this.player.unlockedWeapons;
    if (unlocked.length <= 1) {
      this.hud.showToast('Buy Battle Axe, Slingshot, Shotgun, MP5, AK47 or Gatling from Seller [E] / Shop [B]!');
      return;
    }
    const curIdx = unlocked.indexOf(this.player.activeWeapon);
    const nextIdx = (curIdx + 1) % unlocked.length;
    this.player.activeWeapon = unlocked[nextIdx];
    this.hud.showToast(`Equipped ${this.player.activeWeapon.replace('_', ' ').toUpperCase()} [Q]`);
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

      if (e.code === 'KeyE') {
        const nearSeller = this.entities.bots.find(
          (b) => b.isSeller && Math.hypot(b.x - this.player.x, b.y - this.player.y, b.z - this.player.z) < 5.5
        );
        const nearVillageShop = Math.hypot(this.player.x + 8, this.player.z) < 9 && this.player.y > 30;
        if (nearSeller) {
          this.openShop(nearSeller.name);
          return;
        }
        if (nearVillageShop) {
          this.openShop('Village Shop');
          return;
        }
      }

      if (e.code === 'KeyF') {
        this.toggleCar();
        return;
      }

      if (e.code === 'KeyV' || e.code === 'F5' || e.code === 'KeyC') {
        if (e.code === 'F5') e.preventDefault();
        this.cycleCameraMode();
        return;
      }

      if (e.code === 'KeyG') {
        this.saveCurrentGame(true);
        return;
      }

      if (e.code === 'KeyQ') {
        this.cycleWeapon();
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

  private getCameraSetup(): { camPos: [number, number, number]; lookTarget: [number, number, number]; lookDir: [number, number, number]; camToEyeDist: number } {
    const dir = this.getLookDir();
    const eye: [number, number, number] = [this.player.x, this.player.y + 1.62, this.player.z];

    if (this.screen === 'title') {
      const ang = this.totalTime * 0.14;
      const camPos: [number, number, number] = [
        Math.cos(ang) * 34 + 16,
        62 + Math.sin(ang * 1.5) * 4,
        Math.sin(ang) * 34 + 10,
      ];
      return { camPos, lookTarget: [22, 43, 18], lookDir: dir, camToEyeDist: 0 };
    }

    if (this.player.inCarId) {
      if (this.cameraMode === 'first') {
        const camPos: [number, number, number] = [this.player.x, this.player.y + 1.35, this.player.z];
        return {
          camPos,
          lookTarget: [camPos[0] + dir[0], camPos[1] + dir[1], camPos[2] + dir[2]],
          lookDir: dir,
          camToEyeDist: 0,
        };
      }
      const sign = this.cameraMode === 'third_front' ? 1 : -1;
      const dist = 6.5;
      const camPos: [number, number, number] = [
        this.player.x + dir[0] * dist * sign,
        this.player.y + 3.0 - dir[1] * 2.5 * sign,
        this.player.z + dir[2] * dist * sign,
      ];
      return {
        camPos,
        lookTarget: [this.player.x, this.player.y + 1.2, this.player.z],
        lookDir: dir,
        camToEyeDist: dist,
      };
    }

    if (this.cameraMode === 'first') {
      return {
        camPos: eye,
        lookTarget: [eye[0] + dir[0], eye[1] + dir[1], eye[2] + dir[2]],
        lookDir: dir,
        camToEyeDist: 0,
      };
    }

    // 3rd Person Back or Front with solid-block camera collision pull-forward
    const sign = this.cameraMode === 'third_front' ? 1 : -1;
    const desiredDist = 4.2;
    let safeDist = desiredDist;
    for (let d = 0.4; d <= desiredDist; d += 0.2) {
      const tx = eye[0] + dir[0] * d * sign;
      const ty = eye[1] + dir[1] * d * sign + 0.35;
      const tz = eye[2] + dir[2] * d * sign;
      if (this.world.isSolidAt(tx, ty, tz)) {
        safeDist = Math.max(0.6, d - 0.35);
        break;
      }
    }
    const camPos: [number, number, number] = [
      eye[0] + dir[0] * safeDist * sign,
      eye[1] + dir[1] * safeDist * sign + 0.35,
      eye[2] + dir[2] * safeDist * sign,
    ];
    const targetDir: [number, number, number] =
      this.cameraMode === 'third_front'
        ? [-dir[0], -dir[1], -dir[2]]
        : dir;
    return {
      camPos,
      lookTarget: [
        eye[0] + targetDir[0] * 8,
        eye[1] + targetDir[1] * 8,
        eye[2] + targetDir[2] * 8,
      ],
      lookDir: targetDir,
      camToEyeDist: safeDist,
    };
  }

  private getTargetRaycast(camSetup: ReturnType<DinecraftGame['getCameraSetup']>) {
    if (this.cameraMode === 'first') {
      const eye: [number, number, number] = [this.player.x, this.player.y + 1.62, this.player.z];
      return this.world.raycast(eye, camSetup.lookDir, 6.5, 0.1);
    }
    const rayDir: [number, number, number] = this.getLookDir();
    const eye: [number, number, number] = [this.player.x, this.player.y + 1.62, this.player.z];
    return this.world.raycast(eye, rayDir, 6.5, 0.1);
  }

  private tryAttackDragon(): void {
    this.actionSwing = 1.0;
    if (this.weaponCooldown > 0) return;
    const weapon = this.player.activeWeapon;
    const firearm = weapon === 'shotgun' || weapon === 'mp5' || weapon === 'ak47' || weapon === 'machine_gun';
    const range = weapon === 'slingshot' ? 38 : weapon === 'shotgun' ? 45 : weapon === 'mp5' ? 65 : weapon === 'ak47' ? 75 : weapon === 'machine_gun' ? 85 : weapon === 'axe' ? 10 : 45;
    const damage = weapon === 'slingshot' ? 18 : weapon === 'shotgun' ? 48 : weapon === 'mp5' ? 15 : weapon === 'ak47' ? 24 : weapon === 'machine_gun' ? 14 : weapon === 'axe' ? 34 : 18 + this.player.pickaxeLevel * 4;
    this.weaponCooldown = weapon === 'machine_gun' ? 0.1 : weapon === 'mp5' ? 0.12 : weapon === 'ak47' ? 0.18 : weapon === 'shotgun' ? 0.65 : 0.44;
    const spreadCos = firearm ? 0.96 : 0.94;
    const eye: [number, number, number] = [this.player.x, this.player.y + 1.62, this.player.z];
    const dir = this.getLookDir();
    const hit = this.entities.attackWithWeapon(eye, dir, range, damage, spreadCos, weapon);
    if (hit) {
      this.sound.playHit();
    } else if (firearm || weapon === 'slingshot') {
      this.sound.playLaser();
    }
  }

  private tryPlaceBlock(): void {
    if (this.player.inCarId) return;
    const slot = this.player.hotbar[this.player.selectedSlot];
    if (!slot || slot.count <= 0 || !BLOCK_META[slot.blockId].placeable) return;

    const eye: [number, number, number] = [this.player.x, this.player.y + 1.62, this.player.z];
    const hit = this.world.raycast(eye, this.getLookDir(), 6.5, 0.1);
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
    this.actionSwing = 1.0;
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

    // Merge virtual analog joystick input
    if (this.touch?.enabled) {
      const jx = this.touch.joyX;
      const jy = this.touch.joyY;
      if (Math.hypot(jx, jy) > 0.12) {
        mx += sinY * jy - cosY * jx;
        mz += cosY * jy + sinY * jx;
      }
    }

    const mLen = Math.hypot(mx, mz);
    const joyFullSprint = this.touch?.enabled && Math.hypot(this.touch.joyX, this.touch.joyY) > 0.88;
    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || joyFullSprint;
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

    const jumpActive = this.keys.has('Space') || (this.touch?.enabled && this.touch.jumpHeld);
    if (inWater) {
      this.player.vy -= 8 * dt;
      if (jumpActive) this.player.vy = 5.2;
      this.player.vy = Math.max(-4, this.player.vy);
    } else {
      this.player.vy -= 24 * dt;
      if (jumpActive && this.player.onGround) {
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
    this.playerIsMoving = mLen > 0;
    if (this.playerIsMoving) {
      this.playerWalkPhase += dt * (sprinting ? 12 : 8.5);
    } else {
      this.playerWalkPhase = 0;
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

    this.actionSwing = Math.max(0, this.actionSwing - dt * 4.2);
    this.weaponCooldown = Math.max(0, this.weaponCooldown - dt);

    const camSetup = this.getCameraSetup();
    let targetHit = null;
    if (this.screen === 'playing') {
      this.updatePlayerPhysics(dt);

      // Mining raycast & progressive block breaking
      const mineActive = (this.mouseDownLeft || (this.touch?.enabled && this.touch.mineHeld)) && this.player.activeWeapon !== 'machine_gun';
      const attackHeld = this.mouseDownLeft || (this.touch?.enabled && this.touch.attackHeld);
      const isAutoWeapon = this.player.activeWeapon === 'machine_gun' || this.player.activeWeapon === 'mp5' || this.player.activeWeapon === 'ak47';
      if (!this.player.inCarId) {
        targetHit = this.getTargetRaycast(camSetup);
        if (mineActive) {
          this.actionSwing = (this.totalTime * 3.8) % 1;
        }
        if (attackHeld && (isAutoWeapon || (this.touch?.enabled && this.touch.attackHeld))) {
          this.tryAttackDragon();
        }
        if (mineActive && targetHit) {
          const meta = BLOCK_META[targetHit.blockId];
          const k = `${targetHit.x},${targetHit.y},${targetHit.z}`;
          if (k !== this.miningBlockKey) {
            this.miningBlockKey = k;
            this.miningProgress = 0;
          }
          const speedMult = (this.player.activeWeapon === 'axe' ? 1.65 : 1) + (this.player.pickaxeLevel - 1) * 0.55;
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

    // Driving controls (keyboard + mobile virtual joystick)
    const joyThrottle = this.touch?.enabled && Math.abs(this.touch.joyY) > 0.15 ? this.touch.joyY : 0;
    const joySteer = this.touch?.enabled && Math.abs(this.touch.joyX) > 0.15 ? -this.touch.joyX : 0;
    const driveInput = {
      throttle: ((this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0)) || joyThrottle,
      steer: ((this.keys.has('KeyA') ? 1 : 0) - (this.keys.has('KeyD') ? 1 : 0)) || joySteer,
      brake: this.keys.has('Space') || (this.touch?.enabled && this.touch.jumpHeld),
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

    // Camera setup (recomputed after movement for zero frame lag)
    const { camPos, lookTarget } = this.getCameraSetup();

    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = mat4Perspective((this.settings.fov * Math.PI) / 180, aspect, 0.1, 260, this.projMat);
    const view = mat4LookAt(camPos, lookTarget, [0, 1, 0], this.viewMat);
    const viewProj = mat4Multiply(proj, view, this.viewProjMat);
    const invViewProj = mat4Invert(viewProj, this.invViewProjMat);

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

    const heldSlot = this.player.hotbar[this.player.selectedSlot];
    const playerRenderState: PlayerRenderState | null =
      this.screen === 'title'
        ? null
        : {
            x: this.player.x,
            y: this.player.y,
            z: this.player.z,
            yaw: this.player.yaw,
            pitch: this.player.pitch,
            walkPhase: this.playerWalkPhase,
            isMoving: this.playerIsMoving,
            actionSwing: this.actionSwing,
            heldBlock: heldSlot && heldSlot.count > 0 ? heldSlot.blockId : null,
            pickaxeLevel: this.player.pickaxeLevel,
            armorLevel: this.player.armorLevel,
            inCarId: this.player.inCarId,
            cameraMode: this.cameraMode,
            activeWeapon: this.player.activeWeapon,
          };

    const entityMesh = this.entities.buildRenderMesh(
      targetHit,
      this.miningProgress,
      playerRenderState,
      camPos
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
          (b) => Math.hypot(b.x - this.player.x, b.y - this.player.y, b.z - this.player.z) < 5.0
        ) || null;
      const nearVillageShop = Math.hypot(this.player.x + 8, this.player.z) < 9 && this.player.y > 30;
      this.touch.updateContext(Boolean(nearCar), Boolean(activeCar), Boolean(nearBot?.isSeller || nearVillageShop));

      this.hud.update(
        {
          gold: this.player.gold,
          diamonds: this.player.diamonds,
          health: this.player.health,
          maxHealth: this.player.maxHealth,
          pickaxeLevel: this.player.pickaxeLevel,
          armorLevel: this.player.armorLevel,
          activeWeapon: this.player.activeWeapon,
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
          playerSheltered: entRes.playerSheltered,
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
