import { GameSettings, WeaponType } from '../types';
import { GOLD_PER_DIAMOND, SHOP_ITEMS, ShopItem } from '../economy/shopSystem';
import { CookieSaveSummary } from '../storage/saveSystem';
import { getBlockIconUrl, getShopItemIconUrl } from '../render/textures';

export interface MenuCallbacks {
  onNewWorld: (worldName: string, seed: number) => void;
  onContinueLocal: () => void;
  onImportFile: (file: File) => void;
  onResume: () => void;
  onSaveLocal: () => void;
  onExportFile: () => void;
  onQuitToTitle: () => void;
  onOpenShop: () => void;
  onOpenSettings: () => void;
  onCloseSubmenu: () => void;
  onBuyItem: (item: ShopItem) => void;
  onConvertCurrency: (direction: 'goldToDiamond' | 'diamondToGold', amount: number) => void;
  onUpdateSettings: (settings: GameSettings) => void;
  onClearLocalSave: () => void;
  onRespawn: () => void;
}

export class MenusUI {
  private titleEl: HTMLElement;
  private pauseEl: HTMLElement;
  private shopEl: HTMLElement;
  private settingsEl: HTMLElement;
  private deadEl: HTMLElement;
  private fileInput: HTMLInputElement;

  private shopCategory: 'all' | 'weapons' | 'vehicles' | 'bots' | 'upgrades' | 'blocks' = 'all';
  private returnScreenFromSettings: 'title' | 'paused' = 'title';
  private lastShopContext: { unlockedWeapons: WeaponType[]; activeWeapon: WeaponType; sellerName?: string } = {
    unlockedWeapons: ['pickaxe'],
    activeWeapon: 'pickaxe',
  };

  constructor(parent: HTMLElement, private cb: MenuCallbacks) {
    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.json,.dinecraft';
    this.fileInput.className = 'hidden';
    this.fileInput.addEventListener('change', () => {
      const f = this.fileInput.files?.[0];
      if (f) this.cb.onImportFile(f);
      this.fileInput.value = '';
    });
    parent.appendChild(this.fileInput);

    this.titleEl = document.createElement('div');
    this.titleEl.className = 'overlay-backdrop title-screen';
    parent.appendChild(this.titleEl);

    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'overlay-backdrop hidden';
    parent.appendChild(this.pauseEl);

    this.shopEl = document.createElement('div');
    this.shopEl.className = 'overlay-backdrop hidden';
    parent.appendChild(this.shopEl);

    this.settingsEl = document.createElement('div');
    this.settingsEl.className = 'overlay-backdrop hidden';
    parent.appendChild(this.settingsEl);

    this.deadEl = document.createElement('div');
    this.deadEl.className = 'overlay-backdrop hidden';
    parent.appendChild(this.deadEl);
  }

  hideAll(): void {
    this.titleEl.classList.add('hidden');
    this.pauseEl.classList.add('hidden');
    this.shopEl.classList.add('hidden');
    this.settingsEl.classList.add('hidden');
    this.deadEl.classList.add('hidden');
  }

  showTitle(cookieMeta: CookieSaveSummary | null, hasLocal: boolean, gpuName: string): void {
    this.hideAll();
    this.titleEl.classList.remove('hidden');

    const saveInfo = cookieMeta
      ? `Saved: "${cookieMeta.worldName}" • ${cookieMeta.gold}G / ${cookieMeta.diamonds}D • ${cookieMeta.cars} Cars, ${cookieMeta.drones} Drones`
      : hasLocal
      ? 'Local world save detected in storage'
      : 'No local save found yet';

    this.titleEl.innerHTML = `
      <div class="title-logo-wrap">
        <h1 class="title-logo">DINECRAFT</h1>
        <div class="title-badge">WEBGPU + WASM VOXEL SANDBOX • ${gpuName.toUpperCase()}</div>
      </div>
      <div class="mc-panel menu-card">
        <div class="field-row">
          <span>World Name</span>
          <input class="mc-input" id="inp-world-name" value="Dinecraft Prime" style="width:220px">
        </div>
        <div class="field-row">
          <span>World Seed</span>
          <input class="mc-input" id="inp-world-seed" type="number" value="133742" style="width:220px">
        </div>
        <button class="mc-btn mc-btn-primary" id="btn-new-world">▶ Launch New Open World</button>
        <button class="mc-btn mc-btn-gold" id="btn-continue-local" ${hasLocal ? '' : 'disabled'}>↻ Continue Local & Cookie Save</button>
        <div style="font-size:11px;color:#b8afa3;text-align:center;">${saveInfo}</div>
        <div class="row-btns">
          <button class="mc-btn mc-btn-cyan" id="btn-title-import">📂 Import Save File</button>
          <button class="mc-btn" id="btn-title-settings">⚙ Settings</button>
        </div>
        <div class="controls-grid">
          <div><b>WASD + Space</b> Move & Jump</div>
          <div><b>Click Hold / Right</b> Attack/Mine & Place</div>
          <div><b>Q / E</b> Switch Weapon / Talk to Seller</div>
          <div><b>V / F5</b> 3rd ↔ 1st Person</div>
          <div><b>F</b> Enter / Exit Car</div>
          <div><b>B / ESC</b> Shop & Pause Menu</div>
        </div>
      </div>
    `;

    this.titleEl.querySelector('#btn-new-world')!.addEventListener('click', () => {
      const name = (this.titleEl.querySelector('#inp-world-name') as HTMLInputElement).value.trim() || 'Dinecraft';
      const seed = parseInt((this.titleEl.querySelector('#inp-world-seed') as HTMLInputElement).value, 10) || 133742;
      this.cb.onNewWorld(name, seed);
    });
    this.titleEl.querySelector('#btn-continue-local')!.addEventListener('click', () => this.cb.onContinueLocal());
    this.titleEl.querySelector('#btn-title-import')!.addEventListener('click', () => this.fileInput.click());
    this.titleEl.querySelector('#btn-title-settings')!.addEventListener('click', () => {
      this.returnScreenFromSettings = 'title';
      this.cb.onOpenSettings();
    });
  }

  showPause(stats: { blocksMined: number; dragonsSlain: number; cars: number; drones: number; miners: number }): void {
    this.hideAll();
    this.pauseEl.classList.remove('hidden');
    this.pauseEl.innerHTML = `
      <div class="mc-panel menu-card">
        <div class="menu-header">
          <h2 class="menu-title">GAME PAUSED</h2>
          <span style="font-size:12px;color:#b3aba0;">Blocks: ${stats.blocksMined} • Dragons: ${stats.dragonsSlain}</span>
        </div>
        <button class="mc-btn mc-btn-primary" id="btn-resume">▶ Resume Game</button>
        <button class="mc-btn mc-btn-gold" id="btn-pause-shop">🛒 Open Shop & Exchange [B]</button>
        <button class="mc-btn mc-btn-cyan" id="btn-save-local">💾 Save State (LocalStorage + Cookies)</button>
        <div class="row-btns">
          <button class="mc-btn" id="btn-export-file">⬇ Export Save File</button>
          <button class="mc-btn" id="btn-import-file">⬆ Import Save File</button>
        </div>
        <button class="mc-btn" id="btn-pause-settings">⚙ Settings</button>
        <button class="mc-btn mc-btn-danger" id="btn-quit-title">⏏ Save & Return to Title</button>
      </div>
    `;

    this.pauseEl.querySelector('#btn-resume')!.addEventListener('click', () => this.cb.onResume());
    this.pauseEl.querySelector('#btn-pause-shop')!.addEventListener('click', () => this.cb.onOpenShop());
    this.pauseEl.querySelector('#btn-save-local')!.addEventListener('click', () => this.cb.onSaveLocal());
    this.pauseEl.querySelector('#btn-export-file')!.addEventListener('click', () => this.cb.onExportFile());
    this.pauseEl.querySelector('#btn-import-file')!.addEventListener('click', () => this.fileInput.click());
    this.pauseEl.querySelector('#btn-pause-settings')!.addEventListener('click', () => {
      this.returnScreenFromSettings = 'paused';
      this.cb.onOpenSettings();
    });
    this.pauseEl.querySelector('#btn-quit-title')!.addEventListener('click', () => this.cb.onQuitToTitle());
  }

  showShop(
    gold: number,
    diamonds: number,
    unlockedWeapons: WeaponType[] = this.lastShopContext.unlockedWeapons,
    activeWeapon: WeaponType = this.lastShopContext.activeWeapon,
    sellerName: string | undefined = this.lastShopContext.sellerName
  ): void {
    this.lastShopContext = { unlockedWeapons, activeWeapon, sellerName };
    this.hideAll();
    this.shopEl.classList.remove('hidden');

    const goldIcon = getShopItemIconUrl('gold');
    const diaIcon = getShopItemIconUrl('diamond');
    const filtered = SHOP_ITEMS.filter((it) => this.shopCategory === 'all' || it.category === this.shopCategory);

    const cardsHtml = filtered
      .map((item) => {
        const iconUrl =
          item.iconKind === 'block' && item.blockId !== undefined
            ? getBlockIconUrl(item.blockId)
            : getShopItemIconUrl(item.iconKind === 'block' ? 'gold' : item.iconKind);

        const isOwnedWeapon = Boolean(item.weaponType && unlockedWeapons.includes(item.weaponType));
        const isEquipped = Boolean(item.weaponType && activeWeapon === item.weaponType);
        const canAfford = isOwnedWeapon || (gold >= item.goldCost && diamonds >= item.diamondCost);

        const priceParts: string[] = [];
        if (isOwnedWeapon) {
          priceParts.push(`<span style="color:#a5d6a7;font-weight:700;">OWNED</span>`);
        } else {
          if (item.goldCost > 0) priceParts.push(`<span class="gold-val">${item.goldCost} GOLD</span>`);
          if (item.diamondCost > 0) priceParts.push(`<span class="diamond-val">${item.diamondCost} DIA</span>`);
        }

        const btnClass = isEquipped ? 'mc-btn-cyan' : isOwnedWeapon ? 'mc-btn-gold' : 'mc-btn-primary';
        const btnLabel = isEquipped ? 'EQUIPPED' : isOwnedWeapon ? 'EQUIP' : 'BUY';

        return `
          <div class="shop-item">
            <div class="shop-item-top">
              <img src="${iconUrl}" alt="">
              <div>
                <div class="shop-item-name">${item.name}</div>
                <div class="shop-item-desc">${item.description}</div>
              </div>
            </div>
            <div class="shop-item-foot">
              <div class="price-tag">${priceParts.join(' + ')}</div>
              <button class="mc-btn ${btnClass} buy-btn" data-id="${item.id}" ${isEquipped || !canAfford ? 'disabled' : ''}>${btnLabel}</button>
            </div>
          </div>
        `;
      })
      .join('');

    const headerTitle = sellerName
      ? `🛍️ ${sellerName.toUpperCase()} — ITEMS & WEAPONS`
      : '🛒 DINECRAFT SHOP & EXCHANGE';

    this.shopEl.innerHTML = `
      <div class="mc-panel menu-wide">
        <div class="menu-header">
          <h2 class="menu-title">${headerTitle}</h2>
          <button class="mc-btn mc-btn-danger" id="btn-shop-close">✕ Close [B]</button>
        </div>

        <div class="shop-wallet-bar">
          <div class="currency-row">
            <div class="currency-pill"><img src="${goldIcon}" alt=""><span class="gold-val">${gold}</span> GOLD</div>
            <div class="currency-pill"><img src="${diaIcon}" alt=""><span class="diamond-val">${diamonds}</span> DIAMONDS</div>
          </div>
          <div class="exchange-panel">
            <span style="font-size:12px;color:#d6cfc4;">EXCHANGE (${GOLD_PER_DIAMOND}G = 1D):</span>
            <button class="mc-btn mc-btn-cyan conv-btn" data-dir="goldToDiamond" data-amt="1" ${gold >= GOLD_PER_DIAMOND ? '' : 'disabled'}>${GOLD_PER_DIAMOND}G → 1D</button>
            <button class="mc-btn mc-btn-cyan conv-btn" data-dir="goldToDiamond" data-amt="5" ${gold >= GOLD_PER_DIAMOND * 5 ? '' : 'disabled'}>${GOLD_PER_DIAMOND * 5}G → 5D</button>
            <button class="mc-btn mc-btn-gold conv-btn" data-dir="diamondToGold" data-amt="1" ${diamonds >= 1 ? '' : 'disabled'}>1D → ${GOLD_PER_DIAMOND}G</button>
            <button class="mc-btn mc-btn-gold conv-btn" data-dir="diamondToGold" data-amt="5" ${diamonds >= 5 ? '' : 'disabled'}>5D → ${GOLD_PER_DIAMOND * 5}G</button>
          </div>
        </div>

        <div class="shop-tabs">
          <button class="mc-btn tab-btn ${this.shopCategory === 'all' ? 'mc-btn-gold' : ''}" data-cat="all">All</button>
          <button class="mc-btn tab-btn ${this.shopCategory === 'weapons' ? 'mc-btn-gold' : ''}" data-cat="weapons">⚔ Weapons</button>
          <button class="mc-btn tab-btn ${this.shopCategory === 'bots' ? 'mc-btn-gold' : ''}" data-cat="bots">⛏ Miners & 🛸 Drones</button>
          <button class="mc-btn tab-btn ${this.shopCategory === 'vehicles' ? 'mc-btn-gold' : ''}" data-cat="vehicles">🚗 Cars</button>
          <button class="mc-btn tab-btn ${this.shopCategory === 'upgrades' ? 'mc-btn-gold' : ''}" data-cat="upgrades">🛡 Upgrades</button>
          <button class="mc-btn tab-btn ${this.shopCategory === 'blocks' ? 'mc-btn-gold' : ''}" data-cat="blocks">🧱 Blocks</button>
        </div>

        <div class="shop-grid">${cardsHtml}</div>
      </div>
    `;

    this.shopEl.querySelector('#btn-shop-close')!.addEventListener('click', () => this.cb.onResume());
    this.shopEl.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopCategory = btn.getAttribute('data-cat') as typeof this.shopCategory;
        this.showShop(gold, diamonds, unlockedWeapons, activeWeapon, sellerName);
      });
    });
    this.shopEl.querySelectorAll('.conv-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dir = btn.getAttribute('data-dir') as 'goldToDiamond' | 'diamondToGold';
        const amt = Number(btn.getAttribute('data-amt'));
        this.cb.onConvertCurrency(dir, amt);
      });
    });
    this.shopEl.querySelectorAll('.buy-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const item = SHOP_ITEMS.find((x) => x.id === id);
        if (item) this.cb.onBuyItem(item);
      });
    });
  }

  showSettings(current: GameSettings): void {
    this.hideAll();
    this.settingsEl.classList.remove('hidden');
    const draft = { ...current };

    this.settingsEl.innerHTML = `
      <div class="mc-panel menu-wide" style="max-width:680px;">
        <div class="menu-header">
          <h2 class="menu-title">⚙ GAME SETTINGS</h2>
          <button class="mc-btn" id="btn-set-back">← Back</button>
        </div>
        <div class="settings-list">
          <div class="setting-item">
            <label>Render Distance (Chunks): <span id="val-rd">${draft.renderDistance}</span></label>
            <input type="range" id="set-rd" min="3" max="8" step="1" value="${draft.renderDistance}">
          </div>
          <div class="setting-item">
            <label>Field of View (FOV): <span id="val-fov">${draft.fov}°</span></label>
            <input type="range" id="set-fov" min="60" max="105" step="1" value="${draft.fov}">
          </div>
          <div class="setting-item">
            <label>Mouse Sensitivity: <span id="val-sens">${draft.mouseSensitivity.toFixed(1)}</span></label>
            <input type="range" id="set-sens" min="0.2" max="2.5" step="0.1" value="${draft.mouseSensitivity}">
          </div>
          <div class="setting-item">
            <label>Master Volume: <span id="val-vol">${Math.round(draft.masterVolume * 100)}%</span></label>
            <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${draft.masterVolume}">
          </div>
          <div class="setting-item">
            <label>SFX Volume: <span id="val-sfx">${Math.round(draft.sfxVolume * 100)}%</span></label>
            <input type="range" id="set-sfx" min="0" max="1" step="0.05" value="${draft.sfxVolume}">
          </div>
          <div class="setting-item">
            <label>Fog Density: <span id="val-fog">${draft.fogDensity.toFixed(1)}</span></label>
            <input type="range" id="set-fog" min="0.2" max="1.5" step="0.1" value="${draft.fogDensity}">
          </div>
          <div class="setting-item">
            <label>Day/Night Cycle Speed: <span id="val-day">${draft.dayCycleSpeed.toFixed(1)}x</span></label>
            <input type="range" id="set-day" min="0" max="2.0" step="0.1" value="${draft.dayCycleSpeed}">
          </div>
          <div class="setting-item">
            <label>Default Camera View</label>
            <select class="mc-input" id="set-cam">
              <option value="third_back" ${draft.cameraMode === 'third_back' ? 'selected' : ''}>3rd Person (Character)</option>
              <option value="first" ${draft.cameraMode === 'first' ? 'selected' : ''}>1st Person (Arm)</option>
              <option value="third_front" ${draft.cameraMode === 'third_front' ? 'selected' : ''}>3rd Person Front</option>
            </select>
          </div>
          <div class="setting-item">
            <label>Mobile Touch Controls</label>
            <select class="mc-input" id="set-touch">
              <option value="auto" ${draft.touchMode === 'auto' ? 'selected' : ''}>Auto (Touch Devices)</option>
              <option value="on" ${draft.touchMode === 'on' ? 'selected' : ''}>Always On</option>
              <option value="off" ${draft.touchMode === 'off' ? 'selected' : ''}>Off</option>
            </select>
          </div>
          <div class="setting-item">
            <label>Show Radar Minimap</label>
            <input type="checkbox" id="set-map" ${draft.showMinimap ? 'checked' : ''}>
          </div>
          <div class="setting-item">
            <label>Invert Mouse Y-Axis</label>
            <input type="checkbox" id="set-inv" ${draft.invertY ? 'checked' : ''}>
          </div>
          <div class="setting-item">
            <label>Reset Saved LocalStorage & Cookie Data</label>
            <button class="mc-btn mc-btn-danger" id="btn-clear-save">Clear Local Save</button>
          </div>
        </div>
      </div>
    `;

    const apply = () => this.cb.onUpdateSettings({ ...draft });
    const bindRange = (id: string, valId: string, fmt: (v: number) => string, setter: (v: number) => void) => {
      const inp = this.settingsEl.querySelector(id) as HTMLInputElement;
      const out = this.settingsEl.querySelector(valId)!;
      inp.addEventListener('input', () => {
        const v = Number(inp.value);
        setter(v);
        out.textContent = fmt(v);
        apply();
      });
    };

    bindRange('#set-rd', '#val-rd', (v) => String(v), (v) => (draft.renderDistance = v));
    bindRange('#set-fov', '#val-fov', (v) => `${v}°`, (v) => (draft.fov = v));
    bindRange('#set-sens', '#val-sens', (v) => v.toFixed(1), (v) => (draft.mouseSensitivity = v));
    bindRange('#set-vol', '#val-vol', (v) => `${Math.round(v * 100)}%`, (v) => (draft.masterVolume = v));
    bindRange('#set-sfx', '#val-sfx', (v) => `${Math.round(v * 100)}%`, (v) => (draft.sfxVolume = v));
    bindRange('#set-fog', '#val-fog', (v) => v.toFixed(1), (v) => (draft.fogDensity = v));
    bindRange('#set-day', '#val-day', (v) => `${v.toFixed(1)}x`, (v) => (draft.dayCycleSpeed = v));

    const camSel = this.settingsEl.querySelector('#set-cam') as HTMLSelectElement;
    camSel.addEventListener('change', () => {
      draft.cameraMode = camSel.value as GameSettings['cameraMode'];
      apply();
    });
    const touchSel = this.settingsEl.querySelector('#set-touch') as HTMLSelectElement;
    touchSel.addEventListener('change', () => {
      draft.touchMode = touchSel.value as GameSettings['touchMode'];
      apply();
    });
    const mapChk = this.settingsEl.querySelector('#set-map') as HTMLInputElement;
    mapChk.addEventListener('change', () => {
      draft.showMinimap = mapChk.checked;
      apply();
    });
    const invChk = this.settingsEl.querySelector('#set-inv') as HTMLInputElement;
    invChk.addEventListener('change', () => {
      draft.invertY = invChk.checked;
      apply();
    });

    this.settingsEl.querySelector('#btn-clear-save')!.addEventListener('click', () => {
      this.cb.onClearLocalSave();
    });

    this.settingsEl.querySelector('#btn-set-back')!.addEventListener('click', () => {
      if (this.returnScreenFromSettings === 'title') this.cb.onCloseSubmenu();
      else this.cb.onCloseSubmenu();
    });
  }

  showDead(dragonsSlain: number, blocksMined: number): void {
    this.hideAll();
    this.deadEl.classList.remove('hidden');
    this.deadEl.innerHTML = `
      <div class="mc-panel menu-card" style="text-align:center;">
        <h2 class="menu-title" style="color:#ff5252;font-size:30px;">YOU DIED!</h2>
        <p style="font-size:13px;color:#d6cfc4;">Blocks Mined: ${blocksMined} • Dragons Slain: ${dragonsSlain}</p>
        <p style="font-size:12px;color:#a5d6a7;">Your Gold, Diamonds, Cars, Miners & Drones are safe.</p>
        <button class="mc-btn mc-btn-primary" id="btn-respawn">↻ Respawn at Surface</button>
      </div>
    `;
    this.deadEl.querySelector('#btn-respawn')!.addEventListener('click', () => this.cb.onRespawn());
  }
}
