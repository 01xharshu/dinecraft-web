# DINECRAFT

**A browser-native Minecraft-inspired open-world voxel sandbox powered by WebAssembly + WebGPU.**

Explore an infinite voxel world of mountains, rivers, forests, and paved highways—drive voxel cars across bridges, descend into a glowing underground **Lava-World**, hire autonomous **Miners**, deploy laser-firing **Guardian Drones** against **Sky Dragons**, trade in the **Gold & Diamond Shop**, and save/export your worlds seamlessly.

---

## Key Features

- **WASM Voxel Engine (`assembly/index.ts` → `public/world.wasm`)**
  - Compiled from AssemblyScript to WebAssembly for fast deterministic chunk generation (`16 × 96 × 16`) and face-culled meshing with baked voxel Ambient Occlusion (AO).
  - Separate opaque and translucent/emissive mesh passes for Water, Molten Lava, Glowstone, and Glass.
- **Hardware-Accelerated WebGPU Renderer (`src/render/webgpuRenderer.ts`, `src/render/shaders.wgsl`)**
  - Custom WGSL shaders for atmospheric sky dome, day/night cycle, distance fog, underground Lava-World warm lighting, animated water waves, emissive lava/lasers, and 3D voxel entities.
  - Procedural `256×256` nearest-filtered 16×16 pixel-art texture atlas (`src/render/textures.ts`).
- **Big Open World + Underground Lava-World**
  - **Surface Biomes**: Snow-capped mountains, winding river with sandbanks, oak trees, meadows, and a continuous asphalt highway with yellow stripes and a stone-brick river bridge.
  - **Cave → Lava-World**: Follow the road across the river to the glowstone-lit **Cave Entrance** near `(52, 28)` and descend down to `(88, 64, y=9)` into a subterranean **Lava-World** filled with molten lava seas, obsidian pillars, basalt islands, glowstone crystals, and rich **Gold & Diamond Ore** veins.
- **Vehicles, Bots, Dragons & Drones (`src/entities/entitySystem.ts`)**
  - **Drivable Cars**: Enter/exit with `F`, toggle 1st/3rd-person driving view with `V`, get a highway speed boost on roads, and watch the live speedometer HUD.
  - **Autonomous Miner Bots**: Scan nearby Gold Ore, Diamond Ore, Stone, and Basalt, mine automatically, and deposit rewards straight into your wallet.
  - **Sky Dragons & Guardian Drones**: Articulated flapping Dragons roam the sky, make single hunting passes before switching between you, friendly bots, and hostile mobs, and disengage if you run away or take shelter inside a building, shop, or cave. Guardian Drones orbit you and intercept Dragons and hostiles with cyan/magenta laser beams.
  - **Living World & Sellers**: Voxel Cows, Sheep, Pigs, and Chickens, patrolling NPC Bots (`Road Guide Ava`, `Bridge Guard Kai`, `Cave Scout Rex`, `Trader Leo`, `Lava Explorer Nia`), Zombies & Hulks, plus dedicated **Sellers** (`Shopkeeper Alex (Seller)` inside the Village Shop and `Arms Seller Marcus` outside) you can trade with directly.
- **Gold & Diamond Economy + Weapons Shop (`src/economy/shopSystem.ts`, `src/ui/`)**
  - Walk up to a **Seller** (`E`) or press `B` anytime to open the **Shop & Currency Exchange** (`8 Gold ↔ 1 Diamond` interconversion).
  - Purchase **Weapons** (`Battle Axe`, `Crystal Slingshot`, `Voxel Combat Shotgun`, `MP5 SMG`, `AK-47`, `Gatling Machine Gun`), **Cars**, **Auto-Miners**, **Guardian Drones**, **Pickaxe & Armor Upgrades**, **Golden Apple Medkits**, and **Block Bundles**.
  - Minecraft-styled pixel-beveled **Title Screen** (with live 3D flyover), **HUD** (hearts, hotbar, radar minimap, landmark compass, Dragon threat banner, speedometer), **Pause Menu**, and **Settings**.
- **Full Persistence (`src/storage/saveSystem.ts`)**
  - Saves world seed, block edits, player state, inventory, vehicles, bots, and stats to **`localStorage`** and syncs summary metadata & preferences to **browser cookies**.
  - **Export & Import Save Files** (`.dinecraft.json`) from both the Title Screen and Pause Menu.

---

## Controls

| Key / Input | Action |
| :--- | :--- |
| `W` `A` `S` `D` | Move (or Drive / Steer when in Car) |
| `Space` | Jump / Swim up / Car Brake |
| `Shift` | Sprint |
| `Mouse` | Look around (Pointer Lock) |
| `Left Click` (hold) | Break blocks / Attack or Fire equipped weapon |
| `Right Click` | Place selected Hotbar block |
| `Q` | Cycle unlocked weapons (`Pickaxe`, `Axe`, `Slingshot`, `Shotgun`, `MP5`, `AK-47`, `Machine Gun`) |
| `E` | Trade with nearby **Seller** / Village Shop |
| `1` – `9` / `Scroll` | Select Hotbar slot |
| `F` | Enter / Exit nearest Car |
| `V` / `F5` / `C` | Cycle Camera (`3rd Person Character` ↔ `1st Person Arm` ↔ `3rd Person Front`) |
| `B` | Open / Close Shop & Gold ↔ Diamond Exchange |
| `G` | Quick-save to LocalStorage & Cookies |
| `ESC` | Pause Menu / Back |

### Mobile Touch Controls
On phones and tablets (or when **Mobile Touch Controls** is enabled in Settings):
- **Left Virtual Joystick**: Walk / sprint / drive & steer Cars.
- **Right Screen Swipe**: Rotate camera smoothly.
- **On-Screen Action Buttons**: `FIRE` (hold/tap equipped weapon), `MINE` (hold), `PLACE`, `JUMP / BRAKE`, `DRIVE / EXIT` (when near a Car), `WPN` (cycle bought weapons), `SHOP / SELLER`, `CAM`, `PAUSE`, plus direct **tap-to-select Hotbar slots**.

---

## Quick Start

### Prerequisites
- **Node.js** 18+ and **npm**
- A **WebGPU-enabled browser** (Chrome / Edge 113+, or Safari with WebGPU enabled)

### Install & Run

```bash
# 1. Install dependencies
npm install

# 2. Build the WebAssembly world engine and start the Vite dev server
npm run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`).

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Compiles `assembly/index.ts` → `public/world.wasm` and starts Vite dev server |
| `npm run build` | Compiles WASM, runs TypeScript check (`tsc`), and builds production bundle into `dist/` |
| `npm run build:wasm` | Compiles only the AssemblyScript WASM module (`public/world.wasm`) |
| `npm run typecheck` | Runs `tsc --noEmit` |
| `npm run preview` | Serves the production `dist/` build locally |

---

## Project Structure

```text
dinecraft-web/
├── assembly/
│   └── index.ts               # AssemblyScript world generator & voxel mesher (→ public/world.wasm)
├── public/
│   └── world.wasm             # Compiled WebAssembly binary
├── src/
│   ├── main.ts                # Game loop, physics, input handling, and state orchestration
│   ├── types.ts               # Block definitions, settings, and save schema
│   ├── audio/
│   │   └── soundEngine.ts     # Procedural Web Audio synthesizer (SFX & car engine)
│   ├── economy/
│   │   └── shopSystem.ts      # Shop catalog & Gold ↔ Diamond conversion rates
│   ├── entities/
│   │   └── entitySystem.ts    # Cars, Miners, Drones, Dragons, Animals, NPC Bots, Lasers & Particles
│   ├── render/
│   │   ├── math.ts            # 4x4 perspective, lookAt, matrix multiply & invert
│   │   ├── shaders.wgsl       # WGSL shaders (sky, opaque blocks, translucent water/lava, entities)
│   │   ├── textures.ts        # Procedural 16x16 pixel-art texture atlas & UI icons
│   │   └── webgpuRenderer.ts  # WebGPU pipeline, depth buffer & GPU buffer management
│   ├── storage/
│   │   └── saveSystem.ts      # localStorage, browser cookies & .dinecraft.json file export/import
│   ├── ui/
│   │   ├── hud.ts             # In-game HUD, minimap, compass, hotbar & speedometer
│   │   ├── menus.ts           # Title screen, pause menu, shop modal & settings UI
│   │   └── styles.css         # Pixel-beveled Minecraft-inspired UI styles
│   ├── wasm/
│   │   └── wasmBridge.ts      # Zero-copy linear memory bridge to world.wasm
│   └── world/
│       └── worldManager.ts    # Chunk streaming, block deltas & voxel raycasting
├── asconfig.json
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## Save Files & Storage

- **Auto-save & Quick-save**: Automatically saves every 30 seconds during gameplay (and manually via `G` or the Pause Menu) into `localStorage` (`dinecraft_world_save_v1`) while mirroring save metadata and settings into browser cookies (`dinecraft_save_meta`, `dinecraft_prefs`).
- **Official Save Files**: Use **Export Save File** in the Pause Menu to download a portable `.dinecraft.json` file containing your world seed, modified blocks, inventory, Gold/Diamonds, Cars, Miners, Drones, and stats—and **Import Save File** from the Title or Pause screen to restore it anywhere.
