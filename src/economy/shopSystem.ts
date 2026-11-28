import { BlockId } from '../types';

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  category: 'vehicles' | 'bots' | 'upgrades' | 'blocks';
  goldCost: number;
  diamondCost: number;
  iconKind: 'car' | 'miner' | 'drone' | 'pickaxe' | 'armor' | 'heal' | 'block';
  blockId?: BlockId;
  carColor?: string;
  tier?: number;
}

// A fair two-way exchange keeps early mining useful without making Diamonds rare forever.
export const GOLD_PER_DIAMOND = 8;

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'car_red',
    name: 'Voxel Sports Car',
    description: 'Drive on the highway & bridges! Press [F] near car to drive.',
    category: 'vehicles',
    goldCost: 45,
    diamondCost: 0,
    iconKind: 'car',
    carColor: '#e53935',
    tier: 1,
  },
  {
    id: 'car_cyber',
    name: 'Turbo Neon Buggy (T2)',
    description: 'High-speed offroad & road racer (+25% top speed & acceleration).',
    category: 'vehicles',
    goldCost: 0,
    diamondCost: 8,
    iconKind: 'car',
    carColor: '#00bcd4',
    tier: 2,
  },
  {
    id: 'miner_t1',
    name: 'Auto-Miner Bot',
    description: 'Autonomous voxel miner that harvests nearby ores & stone for Gold/Diamonds.',
    category: 'bots',
    goldCost: 32,
    diamondCost: 0,
    iconKind: 'miner',
    tier: 1,
  },
  {
    id: 'miner_t2',
    name: 'Turbo Ore Miner (T2)',
    description: '2x faster mining laser bot that prioritizes Gold & Diamond veins.',
    category: 'bots',
    goldCost: 0,
    diamondCost: 6,
    iconKind: 'miner',
    tier: 2,
  },
  {
    id: 'drone_t1',
    name: 'Guardian Laser Drone',
    description: 'Orbits you & shoots cyan lasers at attacking Dragons to protect you!',
    category: 'bots',
    goldCost: 40,
    diamondCost: 0,
    iconKind: 'drone',
    tier: 1,
  },
  {
    id: 'drone_t2',
    name: 'Plasma Interceptor Drone (T2)',
    description: 'Rapid-fire magenta laser drone with high anti-Dragon damage.',
    category: 'bots',
    goldCost: 0,
    diamondCost: 9,
    iconKind: 'drone',
    tier: 2,
  },
  {
    id: 'pickaxe_up',
    name: 'Upgrade Pickaxe',
    description: 'Mine Stone, Gold, Diamond & Obsidian significantly faster.',
    category: 'upgrades',
    goldCost: 40,
    diamondCost: 2,
    iconKind: 'pickaxe',
  },
  {
    id: 'armor_up',
    name: 'Upgrade Exo-Armor',
    description: '+20 Max Health and stronger resistance vs Dragon Fireballs & Lava.',
    category: 'upgrades',
    goldCost: 35,
    diamondCost: 3,
    iconKind: 'armor',
  },
  {
    id: 'heal_full',
    name: 'Golden Apple Medkit',
    description: 'Instantly restores your Health to full.',
    category: 'upgrades',
    goldCost: 20,
    diamondCost: 0,
    iconKind: 'heal',
  },
  {
    id: 'bundle_glowstone',
    name: 'Glowstone x16',
    description: 'Bright glowing blocks ideal for lighting caves & bases.',
    category: 'blocks',
    goldCost: 25,
    diamondCost: 0,
    iconKind: 'block',
    blockId: BlockId.GLOWSTONE,
  },
  {
    id: 'bundle_obsidian',
    name: 'Obsidian x16',
    description: 'Blast-resistant volcanic blocks from the Lava-world.',
    category: 'blocks',
    goldCost: 0,
    diamondCost: 4,
    iconKind: 'block',
    blockId: BlockId.OBSIDIAN,
  },
  {
    id: 'bundle_road',
    name: 'Asphalt Road x32',
    description: 'Build your own custom highways & racing tracks.',
    category: 'blocks',
    goldCost: 20,
    diamondCost: 0,
    iconKind: 'block',
    blockId: BlockId.ROAD,
  },
];
