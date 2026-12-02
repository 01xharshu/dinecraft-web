export const CHUNK_X = 16;
export const CHUNK_Y = 96;
export const CHUNK_Z = 16;
export const CHUNK_VOLUME = CHUNK_X * CHUNK_Y * CHUNK_Z; // 24576
export const WATER_LEVEL = 38;
export const LAVA_LEVEL = 5;

export enum BlockId {
  AIR = 0,
  GRASS = 1,
  DIRT = 2,
  STONE = 3,
  COBBLESTONE = 4,
  SAND = 5,
  WOOD = 6,
  LEAVES = 7,
  PLANKS = 8,
  ROAD = 9,
  ROAD_STRIPE = 10,
  SNOW = 11,
  GOLD_ORE = 12,
  DIAMOND_ORE = 13,
  OBSIDIAN = 14,
  BASALT = 15,
  GLOWSTONE = 16,
  BEDROCK = 17,
  BRICK = 18,
  GLASS = 19,
  WATER = 20,
  LAVA = 21,
}

export interface BlockMeta {
  id: BlockId;
  name: string;
  hardness: number; // seconds to break by hand
  goldReward: number;
  diamondReward: number;
  placeable: boolean;
  transparent: boolean;
  liquid: boolean;
  emissive: boolean;
}

export const BLOCK_META: Record<BlockId, BlockMeta> = {
  [BlockId.AIR]: { id: BlockId.AIR, name: 'Air', hardness: 0, goldReward: 0, diamondReward: 0, placeable: false, transparent: true, liquid: false, emissive: false },
  [BlockId.GRASS]: { id: BlockId.GRASS, name: 'Grass Block', hardness: 0.45, goldReward: 1, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.DIRT]: { id: BlockId.DIRT, name: 'Dirt', hardness: 0.4, goldReward: 1, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.STONE]: { id: BlockId.STONE, name: 'Stone', hardness: 0.9, goldReward: 2, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.COBBLESTONE]: { id: BlockId.COBBLESTONE, name: 'Cobblestone', hardness: 1.0, goldReward: 2, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.SAND]: { id: BlockId.SAND, name: 'Sand', hardness: 0.4, goldReward: 1, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.WOOD]: { id: BlockId.WOOD, name: 'Oak Log', hardness: 0.85, goldReward: 3, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.LEAVES]: { id: BlockId.LEAVES, name: 'Oak Leaves', hardness: 0.25, goldReward: 1, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.PLANKS]: { id: BlockId.PLANKS, name: 'Oak Planks', hardness: 0.7, goldReward: 2, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.ROAD]: { id: BlockId.ROAD, name: 'Asphalt Road', hardness: 1.1, goldReward: 2, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.ROAD_STRIPE]: { id: BlockId.ROAD_STRIPE, name: 'Road Stripe', hardness: 1.1, goldReward: 2, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.SNOW]: { id: BlockId.SNOW, name: 'Snow Block', hardness: 0.35, goldReward: 2, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.GOLD_ORE]: { id: BlockId.GOLD_ORE, name: 'Gold Ore', hardness: 1.25, goldReward: 25, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.DIAMOND_ORE]: { id: BlockId.DIAMOND_ORE, name: 'Diamond Ore', hardness: 1.6, goldReward: 15, diamondReward: 3, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.OBSIDIAN]: { id: BlockId.OBSIDIAN, name: 'Obsidian', hardness: 2.5, goldReward: 12, diamondReward: 1, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.BASALT]: { id: BlockId.BASALT, name: 'Volcanic Basalt', hardness: 1.0, goldReward: 3, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.GLOWSTONE]: { id: BlockId.GLOWSTONE, name: 'Glowstone', hardness: 0.5, goldReward: 8, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: true },
  [BlockId.BEDROCK]: { id: BlockId.BEDROCK, name: 'Bedrock', hardness: 99999, goldReward: 0, diamondReward: 0, placeable: false, transparent: false, liquid: false, emissive: false },
  [BlockId.BRICK]: { id: BlockId.BRICK, name: 'Stone Bricks', hardness: 1.0, goldReward: 3, diamondReward: 0, placeable: true, transparent: false, liquid: false, emissive: false },
  [BlockId.GLASS]: { id: BlockId.GLASS, name: 'Glass', hardness: 0.3, goldReward: 2, diamondReward: 0, placeable: true, transparent: true, liquid: false, emissive: false },
  [BlockId.WATER]: { id: BlockId.WATER, name: 'Water', hardness: 99999, goldReward: 0, diamondReward: 0, placeable: false, transparent: true, liquid: true, emissive: false },
  [BlockId.LAVA]: { id: BlockId.LAVA, name: 'Molten Lava', hardness: 99999, goldReward: 0, diamondReward: 0, placeable: false, transparent: true, liquid: true, emissive: true },
};

export interface HotbarSlot {
  blockId: BlockId;
  count: number;
}

export type CameraMode = 'third_back' | 'first' | 'third_front';
export type TouchMode = 'auto' | 'on' | 'off';
export type WeaponType = 'pickaxe' | 'axe' | 'slingshot' | 'shotgun' | 'mp5' | 'ak47' | 'machine_gun';

export interface GameSettings {
  renderDistance: number; // 3..8 chunks radius
  fov: number; // 60..105 degrees
  mouseSensitivity: number; // 0.2..2.5
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  shadowsEnabled: boolean;
  fogDensity: number; // 0.2..1.5
  showMinimap: boolean;
  invertY: boolean;
  dayCycleSpeed: number; // 0..2
  cameraMode: CameraMode;
  touchMode: TouchMode;
}

export const isMobileDevice = (): boolean =>
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 900);

export const DEFAULT_SETTINGS: GameSettings = {
  renderDistance: isMobileDevice() ? 4 : 5,
  fov: 75,
  mouseSensitivity: 1.0,
  masterVolume: 0.7,
  sfxVolume: 0.85,
  shadowsEnabled: true,
  fogDensity: 0.8,
  showMinimap: true,
  invertY: false,
  dayCycleSpeed: 0.5,
  cameraMode: 'third_back',
  touchMode: 'auto',
};

export interface SavePlayerState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  maxHealth: number;
  gold: number;
  diamonds: number;
  selectedSlot: number;
  hotbar: HotbarSlot[];
  pickaxeLevel: number;
  armorLevel: number;
  activeWeapon?: WeaponType;
  unlockedWeapons?: WeaponType[];
  inCarId: string | null;
}

export interface SavedCar {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: string;
  tier: number;
}

export interface SavedMiner {
  id: string;
  x: number;
  y: number;
  z: number;
  tier: number;
  totalMined: number;
}

export interface SavedDrone {
  id: string;
  tier: number;
}

export interface SaveGameData {
  version: number;
  savedAt: string;
  worldName: string;
  seed: number;
  timeOfDay: number; // 0..1
  player: SavePlayerState;
  cars: SavedCar[];
  miners: SavedMiner[];
  drones: SavedDrone[];
  blockDeltas: Array<[number, number, number, number]>; // [x, y, z, blockId]
  stats: {
    blocksMined: number;
    dragonsSlain: number;
    distanceDriven: number;
  };
}

export type GameScreen = 'title' | 'playing' | 'paused' | 'shop' | 'settings' | 'dead';
