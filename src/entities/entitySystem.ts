import { BLOCK_META, BlockId, SavedCar, SavedDrone, SavedMiner, WeaponType } from '../types';
import { SoundEngine } from '../audio/soundEngine';
import { RaycastHit, WorldManager } from '../world/worldManager';

export interface CarEntity extends SavedCar {
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  wheelSpin: number;
  steerAngle: number;
}

export interface MinerEntity extends SavedMiner {
  vx: number;
  vz: number;
  yaw: number;
  swing: number;
  targetBlock: [number, number, number] | null;
  mineCooldown: number;
  beamTarget: [number, number, number] | null;
}

export interface DroneEntity extends SavedDrone {
  x: number;
  y: number;
  z: number;
  yaw: number;
  rotorAngle: number;
  fireCooldown: number;
}

export interface DragonEntity {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  wingPhase: number;
  hp: number;
  maxHp: number;
  orbitAngle: number;
  orbitRadius: number;
  homeX: number;
  homeZ: number;
  attackCooldown: number;
  aggro: boolean;
  hitFlash: number;
  /** Current attack target: 'player' or a bot id */
  targetType: 'player' | 'bot';
  /** Bot id when targetType === 'bot' */
  targetBotId: string | null;
  /** Seconds until dragon re-rolls its target */
  retargetTimer: number;
}

export interface AnimalEntity {
  id: string;
  kind: 'cow' | 'sheep' | 'pig' | 'chicken';
  x: number;
  y: number;
  z: number;
  yaw: number;
  vy: number;
  walkPhase: number;
  moveTimer: number;
  moving: boolean;
}

export interface HostileEntity {
  id: string;
  kind: 'zombie' | 'green_hulk' | 'red_hulk' | 'blue_hulk';
  x: number; y: number; z: number; yaw: number;
  hp: number; maxHp: number; walkPhase: number; attackCooldown: number;
}
interface FishEntity { x: number; y: number; z: number; phase: number; color: [number, number, number]; }

export interface NpcBotEntity {
  id: string;
  name: string;
  roleColor: [number, number, number];
  x: number;
  y: number;
  z: number;
  yaw: number;
  vy: number;
  walkPhase: number;
  patrolCenter: [number, number];
  patrolTimer: number;
  targetPos: [number, number];
  /** When > 0 the bot is fleeing from a dragon attack */
  fleeTimer: number;
  /** Direction away from the attacking dragon */
  fleeYaw: number;
}

interface LaserBeam {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  color: [number, number, number];
  life: number;
}

interface Fireball {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
}

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  r: number; g: number; b: number;
  size: number;
  life: number;
  emissive: number;
}

export interface EntityUpdateResult {
  goldEarned: number;
  diamondsEarned: number;
  blocksMined: number;
  dragonsSlain: number;
  playerDamage: number;
  dragonThreat: boolean;
  nearestDragonDist: number;
}

class MeshBuilder {
  public buf: Float32Array;
  public floatCount = 0;

  constructor(initialFloats = 120000) {
    this.buf = new Float32Array(initialFloats);
  }

  reset(): void {
    this.floatCount = 0;
  }

  private ensure(extraFloats: number): void {
    if (this.floatCount + extraFloats <= this.buf.length) return;
    const next = new Float32Array(Math.max(this.buf.length * 2, this.floatCount + extraFloats));
    next.set(this.buf.subarray(0, this.floatCount));
    this.buf = next;
  }

  private pushVert(
    x: number, y: number, z: number,
    nx: number, ny: number, nz: number,
    r: number, g: number, b: number, emissive: number
  ): void {
    const i = this.floatCount;
    this.buf[i] = x;
    this.buf[i + 1] = y;
    this.buf[i + 2] = z;
    this.buf[i + 3] = nx;
    this.buf[i + 4] = ny;
    this.buf[i + 5] = nz;
    this.buf[i + 6] = r;
    this.buf[i + 7] = g;
    this.buf[i + 8] = b;
    this.buf[i + 9] = emissive;
    this.floatCount += 10;
  }

  addBox(
    cx: number, cy: number, cz: number,
    sx: number, sy: number, sz: number,
    yaw: number,
    r: number, g: number, b: number,
    emissive = 0,
    pitch = 0
  ): void {
    this.ensure(360);
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;

    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);

    const rot = (lx: number, ly: number, lz: number): [number, number, number] => {
      // Pitch around X, then Yaw around Y
      const y1 = ly * cp - lz * sp;
      const z1 = ly * sp + lz * cp;
      const x2 = lx * cyw + z1 * syw;
      const z2 = -lx * syw + z1 * cyw;
      return [cx + x2, cy + y1, cz + z2];
    };

    const rotN = (nx: number, ny: number, nz: number): [number, number, number] => {
      const y1 = ny * cp - nz * sp;
      const z1 = ny * sp + nz * cp;
      return [nx * cyw + z1 * syw, y1, -nx * syw + z1 * cyw];
    };

    const quad = (
      p0: [number, number, number], p1: [number, number, number],
      p2: [number, number, number], p3: [number, number, number],
      n: [number, number, number], shade: number
    ) => {
      const cr = r * shade, cg = g * shade, cb = b * shade;
      this.pushVert(p0[0], p0[1], p0[2], n[0], n[1], n[2], cr, cg, cb, emissive);
      this.pushVert(p1[0], p1[1], p1[2], n[0], n[1], n[2], cr, cg, cb, emissive);
      this.pushVert(p2[0], p2[1], p2[2], n[0], n[1], n[2], cr, cg, cb, emissive);
      this.pushVert(p0[0], p0[1], p0[2], n[0], n[1], n[2], cr, cg, cb, emissive);
      this.pushVert(p2[0], p2[1], p2[2], n[0], n[1], n[2], cr, cg, cb, emissive);
      this.pushVert(p3[0], p3[1], p3[2], n[0], n[1], n[2], cr, cg, cb, emissive);
    };

    const c000 = rot(-hx, -hy, -hz);
    const c100 = rot(hx, -hy, -hz);
    const c110 = rot(hx, hy, -hz);
    const c010 = rot(-hx, hy, -hz);
    const c001 = rot(-hx, -hy, hz);
    const c101 = rot(hx, -hy, hz);
    const c111 = rot(hx, hy, hz);
    const c011 = rot(-hx, hy, hz);

    quad(c010, c011, c111, c110, rotN(0, 1, 0), 1.0);   // +Y
    quad(c001, c000, c100, c101, rotN(0, -1, 0), 0.65); // -Y
    quad(c111, c101, c100, c110, rotN(1, 0, 0), 0.86);  // +X
    quad(c010, c000, c001, c011, rotN(-1, 0, 0), 0.82); // -X
    quad(c011, c001, c101, c111, rotN(0, 0, 1), 0.9);   // +Z
    quad(c110, c100, c000, c010, rotN(0, 0, -1), 0.78); // -Z
  }

  addBeam(
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    thickness: number,
    r: number, g: number, b: number
  ): void {
    const mx = (x0 + x1) * 0.5;
    const my = (y0 + y1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.05) return;
    const yaw = Math.atan2(dx, dz);
    const horiz = Math.hypot(dx, dz);
    const pitch = -Math.atan2(dy, horiz);
    this.addBox(mx, my, mz, thickness, thickness, len, yaw, r, g, b, 1, pitch);
  }

  addOutlineBox(bx: number, by: number, bz: number, progress = 0): void {
    const t = 0.032;
    const min = -0.015;
    const max = 1.015;
    const cR = progress > 0 ? 1.0 : 0.1;
    const cG = progress > 0 ? 1.0 - progress * 0.7 : 0.1;
    const cB = progress > 0 ? 0.2 : 0.1;
    const em = progress > 0 ? 1 : 0;
    const cx = bx + 0.5;
    const cy = by + 0.5;
    const cz = bz + 0.5;
    // 12 edges
    const edges: Array<[number, number, number, number, number, number]> = [
      [bx + 0.5, by + min, bz + min, 1.03, t, t],
      [bx + 0.5, by + min, bz + max, 1.03, t, t],
      [bx + 0.5, by + max, bz + min, 1.03, t, t],
      [bx + 0.5, by + max, bz + max, 1.03, t, t],
      [bx + min, by + 0.5, bz + min, t, 1.03, t],
      [bx + max, by + 0.5, bz + min, t, 1.03, t],
      [bx + min, by + 0.5, bz + max, t, 1.03, t],
      [bx + max, by + 0.5, bz + max, t, 1.03, t],
      [bx + min, by + min, bz + 0.5, t, t, 1.03],
      [bx + max, by + min, bz + 0.5, t, t, 1.03],
      [bx + min, by + max, bz + 0.5, t, t, 1.03],
      [bx + max, by + max, bz + 0.5, t, t, 1.03],
    ];
    for (const [ex, ey, ez, sx, sy, sz] of edges) {
      this.addBox(ex, ey, ez, sx, sy, sz, 0, cR, cG, cB, em);
    }
    if (progress > 0.05) {
      this.addBox(cx, cy, cz, 1.01 * progress, 1.01 * progress, 1.01 * progress, 0, 1, 0.4, 0.1, 1);
    }
  }
}

export interface PlayerRenderState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  walkPhase: number;
  isMoving: boolean;
  actionSwing: number; // 0..1 when mining/punching
  heldBlock: BlockId | null;
  pickaxeLevel: number;
  armorLevel: number;
  inCarId: string | null;
  cameraMode: 'third_back' | 'first' | 'third_front';
  activeWeapon: WeaponType;
}

function getBlockPreviewColor(blockId: BlockId): [number, number, number] {
  switch (blockId) {
    case BlockId.GRASS: return [0.32, 0.68, 0.24];
    case BlockId.DIRT: return [0.49, 0.34, 0.21];
    case BlockId.STONE: return [0.5, 0.52, 0.55];
    case BlockId.COBBLESTONE: return [0.44, 0.45, 0.48];
    case BlockId.SAND: return [0.85, 0.78, 0.54];
    case BlockId.WOOD: return [0.42, 0.28, 0.16];
    case BlockId.PLANKS: return [0.7, 0.54, 0.32];
    case BlockId.ROAD: return [0.18, 0.19, 0.22];
    case BlockId.GLOWSTONE: return [1.0, 0.85, 0.38];
    case BlockId.OBSIDIAN: return [0.18, 0.11, 0.28];
    case BlockId.GOLD_ORE: return [0.95, 0.78, 0.18];
    case BlockId.DIAMOND_ORE: return [0.2, 0.88, 0.94];
    case BlockId.BRICK: return [0.54, 0.54, 0.56];
    case BlockId.GLASS: return [0.68, 0.88, 0.96];
    default: return [0.65, 0.65, 0.68];
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16) || 0xe53935;
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

export class EntitySystem {
  public cars: CarEntity[] = [];
  public miners: MinerEntity[] = [];
  public drones: DroneEntity[] = [];
  public dragons: DragonEntity[] = [];
  public animals: AnimalEntity[] = [];
  public bots: NpcBotEntity[] = [];
  public hostiles: HostileEntity[] = [];
  private fish: FishEntity[] = [];

  private lasers: LaserBeam[] = [];
  private fireballs: Fireball[] = [];
  private particles: Particle[] = [];
  private dragonRespawnTimer = 0;
  private mesh = new MeshBuilder();

  constructor(private world: WorldManager, private sound: SoundEngine) {}

  initWorldEntities(
    savedCars?: SavedCar[],
    savedMiners?: SavedMiner[],
    savedDrones?: SavedDrone[]
  ): void {
    this.cars = (savedCars || []).map((c) => ({
      ...c,
      vx: 0, vy: 0, vz: 0, speed: 0, wheelSpin: 0, steerAngle: 0,
    }));

    this.miners = (savedMiners || []).map((m) => ({
      ...m,
      vx: 0, vz: 0, yaw: 0, swing: 0, targetBlock: null, mineCooldown: 0.5, beamTarget: null,
    }));

    this.drones = (savedDrones || []).map((d, idx) => ({
      ...d,
      x: 2 + idx * 2, y: 48, z: 2, yaw: 0, rotorAngle: idx * 1.2, fireCooldown: 0.4,
    }));

    this.lasers = [];
    this.fireballs = [];
    this.particles = [];
    this.hostiles = [];
    this.fish = Array.from({ length: 18 }, (_, i) => {
      const z = 30 + (i % 6) * 4;
      return { x: this.world.getRiverCenterX(z) + ((i % 3) - 1) * 2, y: 38.45, z, phase: i * .7, color: i % 2 ? [0.95, 0.55, 0.12] : [0.2, 0.75, 0.92] };
    });
    const hostileDefs: Array<[HostileEntity['kind'], number, number]> = [
      ['zombie', 20, -12], ['zombie', -22, 20], ['zombie', 36, 18],
      ['green_hulk', 44, -16], ['red_hulk', -34, -22], ['blue_hulk', 20, 38],
    ];
    hostileDefs.forEach(([kind, x, z], index) => {
      const giant = kind !== 'zombie';
      this.hostiles.push({ id: `hostile_${index}`, kind, x, y: this.world.getSurfaceHeight(x, z) + 1, z, yaw: 0, hp: giant ? 180 : 55, maxHp: giant ? 180 : 55, walkPhase: index, attackCooldown: 1.5 });
    });

    // Spawn Sky Dragons over the mountains, river, and open valley
    this.dragons = [];
    const dragonHomes: Array<[number, number, number]> = [
      [24, 65, -26],
      [64, 69, 8],
      [-34, 67, 38],
      [35, 71, 65],
      [-26, 66, -34],
    ];
    dragonHomes.forEach(([hx, hy, hz], i) => {
      this.dragons.push({
        id: `dragon_${i}`,
        x: hx,
        y: hy,
        z: hz,
        yaw: i * 1.5,
        pitch: 0,
        wingPhase: i * 1.7,
        hp: 100,
        maxHp: 100,
        orbitAngle: i * 1.5,
        orbitRadius: 22 + i * 4,
        homeX: hx,
        homeZ: hz,
        attackCooldown: 8.0 + i * 1.5,
        aggro: false,
        hitFlash: 0,
        targetType: 'player',
        targetBotId: null,
        retargetTimer: 5.0 + i * 1.6,
      });
    });

    // Spawn lively herds of voxel animals across meadows, village outskirts & riverbanks
    this.animals = [];
    const kinds: Array<AnimalEntity['kind']> = ['cow', 'sheep', 'pig', 'chicken'];
    for (let i = 0; i < 44; i++) {
      const ang = (i / 44) * Math.PI * 2 + (i % 3) * 0.15;
      const rad = 12 + (i % 7) * 9;
      const ax = Math.cos(ang) * rad;
      const az = Math.sin(ang) * rad;
      const ay = this.world.getSurfaceHeight(ax, az) + 1;
      this.animals.push({
        id: `animal_${i}`,
        kind: kinds[i % kinds.length],
        x: ax,
        y: Math.max(ay, 40),
        z: az,
        yaw: Math.random() * Math.PI * 2,
        vy: 0,
        walkPhase: Math.random() * 6,
        moveTimer: 1 + Math.random() * 3,
        moving: true,
      });
    }

    // Spawn Friendly Minecraft-style NPC Bots across Village, Shop, Road, Bridge, Cave & Lava-World
    const botDefs: Array<{ name: string; color: [number, number, number]; pos: [number, number]; isLava?: boolean }> = [
      { name: 'Shopkeeper Alex', color: [0.95, 0.78, 0.15], pos: [-8, 2] },
      { name: 'Road Guide Ava', color: [0.2, 0.72, 0.95], pos: [3, this.world.getRoadCenterZ(3) - 2] },
      { name: 'Village Builder Sam', color: [0.88, 0.42, 0.22], pos: [8, 4] },
      { name: 'Quarry Miner Steve', color: [0.25, 0.85, 0.42], pos: [-5, -7] },
      { name: 'Watchtower Guard Eli', color: [0.55, 0.62, 0.75], pos: [16, 12] },
      { name: 'Bridge Guard Kai', color: [0.95, 0.62, 0.15], pos: [28, this.world.getRoadCenterZ(28)] },
      { name: 'River Fisher Maya', color: [0.18, 0.78, 0.82], pos: [21, -8] },
      { name: 'Cave Scout Rex', color: [0.65, 0.32, 0.92], pos: [49, 25] },
      { name: 'Trader Leo', color: [0.25, 0.85, 0.42], pos: [-11, 12] },
      { name: 'Miner Bot Zero', color: [0.95, 0.85, 0.2], pos: [13, 20] },
      { name: 'Mountain Ranger Zoe', color: [0.32, 0.68, 0.32], pos: [-24, -18] },
      { name: 'Lava Explorer Nia', color: [0.95, 0.35, 0.25], pos: [84, 62], isLava: true },
    ];
    this.bots = botDefs.map((b, i) => {
      const by = b.isLava ? 9.5 : this.world.getSurfaceHeight(b.pos[0], b.pos[1]) + 1;
      return {
        id: `bot_${i}`,
        name: b.name,
        roleColor: b.color,
        x: b.pos[0],
        y: by,
        z: b.pos[1],
        yaw: 0,
        vy: 0,
        walkPhase: 0,
        patrolCenter: b.pos,
        patrolTimer: 1 + i,
        targetPos: [b.pos[0] + 3, b.pos[1]],
        fleeTimer: 0,
        fleeYaw: 0,
      };
    });
  }

  spawnCar(x: number, y: number, z: number, color = '#e53935', tier = 1): CarEntity {
    const car: CarEntity = {
      id: `car_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x, y, z, yaw: 0, color, tier,
      vx: 0, vy: 0, vz: 0, speed: 0, wheelSpin: 0, steerAngle: 0,
    };
    this.cars.push(car);
    return car;
  }

  spawnMiner(x: number, y: number, z: number, tier = 1): MinerEntity {
    const miner: MinerEntity = {
      id: `miner_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x, y, z, tier, totalMined: 0,
      vx: 0, vz: 0, yaw: 0, swing: 0, targetBlock: null, mineCooldown: 0.4, beamTarget: null,
    };
    this.miners.push(miner);
    return miner;
  }

  spawnDrone(px: number, py: number, pz: number, tier = 1): DroneEntity {
    const drone: DroneEntity = {
      id: `drone_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tier,
      x: px + 1.5, y: py + 2.2, z: pz + 1.5, yaw: 0, rotorAngle: 0, fireCooldown: 0.3,
    };
    this.drones.push(drone);
    return drone;
  }

  spawnBlockParticles(x: number, y: number, z: number, blockId: BlockId, count = 10): void {
    const colors: Partial<Record<BlockId, [number, number, number]>> = {
      [BlockId.GRASS]: [0.35, 0.72, 0.25],
      [BlockId.DIRT]: [0.5, 0.35, 0.22],
      [BlockId.STONE]: [0.52, 0.54, 0.56],
      [BlockId.GOLD_ORE]: [0.98, 0.82, 0.16],
      [BlockId.DIAMOND_ORE]: [0.22, 0.92, 0.96],
      [BlockId.WOOD]: [0.42, 0.28, 0.15],
      [BlockId.LEAVES]: [0.22, 0.56, 0.18],
      [BlockId.OBSIDIAN]: [0.22, 0.12, 0.34],
      [BlockId.GLOWSTONE]: [1.0, 0.84, 0.35],
    };
    const [r, g, b] = colors[blockId] || [0.65, 0.65, 0.68];
    const em = blockId === BlockId.GLOWSTONE ? 1 : 0;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + 0.5 + (Math.random() - 0.5) * 0.6,
        y: y + 0.5 + (Math.random() - 0.5) * 0.6,
        z: z + 0.5 + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 1.5 + Math.random() * 3.5,
        vz: (Math.random() - 0.5) * 4.5,
        r, g, b,
        size: 0.14 + Math.random() * 0.1,
        life: 0.45 + Math.random() * 0.35,
        emissive: em,
      });
    }
  }

  findNearestCar(px: number, py: number, pz: number, maxDist = 5.0): CarEntity | null {
    let best: CarEntity | null = null;
    let bestD = maxDist * maxDist;
    for (const c of this.cars) {
      const d = (c.x - px) ** 2 + (c.y - py) ** 2 + (c.z - pz) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  damageHostile(eye: [number, number, number], dir: [number, number, number], range: number, damage: number): boolean {
    let hit: HostileEntity | null = null;
    let best = range;
    for (const enemy of this.hostiles) {
      const vx = enemy.x - eye[0], vy = enemy.y + 1 - eye[1], vz = enemy.z - eye[2];
      const distance = Math.hypot(vx, vy, vz);
      if (distance > best) continue;
      const dot = (vx * dir[0] + vy * dir[1] + vz * dir[2]) / Math.max(distance, 0.01);
      if (dot > 0.94) { hit = enemy; best = distance; }
    }
    if (!hit) return false;
    hit.hp -= damage;
    for (let i = 0; i < 7; i++) this.particles.push({ x: hit.x, y: hit.y + 1, z: hit.z, vx: (Math.random() - .5) * 4, vy: Math.random() * 3, vz: (Math.random() - .5) * 4, r: 0.2, g: 0.95, b: 0.25, size: .16, life: .35, emissive: 1 });
    return true;
  }

  update(
    dt: number,
    time: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    activeCarId: string | null,
    driveInput: { throttle: number; steer: number; brake: boolean },
    isPlaying: boolean
  ): EntityUpdateResult {
    const res: EntityUpdateResult = {
      goldEarned: 0,
      diamondsEarned: 0,
      blocksMined: 0,
      dragonsSlain: 0,
      playerDamage: 0,
      dragonThreat: false,
      nearestDragonDist: 999,
    };

    for (const fish of this.fish) {
      fish.phase += dt * 1.7;
      fish.z += Math.sin(fish.phase) * dt * 0.8;
      fish.x = this.world.getRiverCenterX(fish.z) + Math.sin(fish.phase * 0.7) * 2.4;
    }

    // Hostile mobs: zombies shuffle while color-coded giants lumber toward the player.
    for (let i = this.hostiles.length - 1; i >= 0; i--) {
      const enemy = this.hostiles[i];
      if (enemy.hp <= 0) {
        res.goldEarned += enemy.kind === 'zombie' ? 10 : 38;
        res.diamondsEarned += enemy.kind === 'zombie' ? 0 : 1;
        this.hostiles.splice(i, 1);
        continue;
      }
      const dx = playerX - enemy.x, dz = playerZ - enemy.z;
      const distance = Math.hypot(dx, dz);
      enemy.walkPhase += dt * (enemy.kind === 'zombie' ? 5 : 3.4);
      enemy.attackCooldown -= dt;
      if (isPlaying && distance < 34 && distance > 2.3) {
        enemy.yaw = Math.atan2(dx, dz);
        const speed = enemy.kind === 'zombie' ? 2.15 : 2.7;
        enemy.x += (dx / distance) * speed * dt;
        enemy.z += (dz / distance) * speed * dt;
        enemy.y = this.findEntitySupportY(enemy.x, enemy.y + 1.5, enemy.z, 2) ?? enemy.y;
      } else if (isPlaying && distance <= 2.3 && enemy.attackCooldown <= 0) {
        res.playerDamage += enemy.kind === 'zombie' ? 6 : 14;
        enemy.attackCooldown = enemy.kind === 'zombie' ? 1.2 : 1.8;
      }
    }

    // 1. Update Cars
    for (const car of this.cars) {
      const isDriven = isPlaying && car.id === activeCarId;
      const roadZ = this.world.getRoadCenterZ(car.x);
      const onRoad = Math.abs(car.z - roadZ) <= 3.2;
      const maxSpeed = (onRoad ? 24 : 15) * (1 + (car.tier - 1) * 0.25);
      const accel = (onRoad ? 28 : 18) * (1 + (car.tier - 1) * 0.2);

      if (isDriven) {
        if (driveInput.brake) {
          car.speed *= Math.max(0, 1 - 6.5 * dt);
        } else if (driveInput.throttle !== 0) {
          car.speed += driveInput.throttle * accel * dt;
        } else {
          car.speed *= Math.max(0, 1 - 2.4 * dt);
        }
        car.speed = Math.max(-maxSpeed * 0.45, Math.min(maxSpeed, car.speed));

        const steerStrength = Math.min(1, Math.abs(car.speed) / 4.0) * (car.speed >= 0 ? 1 : -1);
        car.steerAngle = driveInput.steer * 0.45;
        car.yaw += driveInput.steer * 2.2 * steerStrength * dt;
      } else {
        car.speed *= Math.max(0, 1 - 4.0 * dt);
        car.steerAngle = 0;
      }

      const dx = Math.sin(car.yaw) * car.speed * dt;
      const dz = Math.cos(car.yaw) * car.speed * dt;
      const nx = car.x + dx;
      const nz = car.z + dz;

      // Ground & auto step-up for smooth road/terrain driving
      const probeY = this.findEntitySupportY(nx, car.y, nz, 1.5);
      if (probeY !== null && probeY <= car.y + 1.35) {
        car.x = nx;
        car.z = nz;
        if (probeY > car.y) {
          car.y = Math.min(probeY, car.y + 12 * dt + 0.3);
        }
      } else {
        car.speed *= -0.25;
      }

      // Gravity
      const groundNow = this.findEntitySupportY(car.x, car.y + 0.5, car.z, 1.5) ?? this.world.getSurfaceHeight(car.x, car.z) + 1;
      if (car.y > groundNow + 0.02) {
        car.vy -= 24 * dt;
        car.y += car.vy * dt;
        if (car.y <= groundNow) {
          car.y = groundNow;
          car.vy = 0;
        }
      } else {
        car.y = groundNow;
        car.vy = 0;
      }

      car.wheelSpin += car.speed * dt * 2.4;

      if (isDriven && Math.abs(car.speed) > 7 && Math.random() < 0.35) {
        this.particles.push({
          x: car.x - Math.sin(car.yaw) * 1.4,
          y: car.y + 0.28,
          z: car.z - Math.cos(car.yaw) * 1.4,
          vx: (Math.random() - 0.5) * 0.8,
          vy: 0.7 + Math.random() * 0.6,
          vz: (Math.random() - 0.5) * 0.8,
          r: 0.65, g: 0.65, b: 0.68, size: 0.18, life: 0.45, emissive: 0,
        });
      }
    }

    // 2. Update Miner Bots
    for (const miner of this.miners) {
      miner.mineCooldown -= dt;
      miner.swing += dt * 7;
      miner.beamTarget = null;

      // Stay reasonably near player if player moved far
      const distToPlayer = Math.hypot(playerX - miner.x, playerZ - miner.z);
      if (distToPlayer > 36) {
        const ang = Math.atan2(playerX - miner.x, playerZ - miner.z);
        miner.yaw = ang;
        miner.x += Math.sin(ang) * 7.5 * dt;
        miner.z += Math.cos(ang) * 7.5 * dt;
        miner.y = this.findEntitySupportY(miner.x, miner.y + 1.5, miner.z, 2) ?? playerY;
        miner.targetBlock = null;
        continue;
      }

      if (!miner.targetBlock) {
        // Scan for ores first, then stone/basalt
        let bestPos: [number, number, number] | null = null;
        let bestScore = -9999;
        const bx0 = Math.floor(miner.x);
        const by0 = Math.floor(miner.y);
        const bz0 = Math.floor(miner.z);
        for (let ox = -7; ox <= 7; ox += 1) {
          for (let oz = -7; oz <= 7; oz += 1) {
            for (let oy = -2; oy <= 2; oy += 1) {
              const tx = bx0 + ox;
              const ty = by0 + oy;
              const tz = bz0 + oz;
              if (ty <= 2) continue;
              const b = this.world.getBlock(tx, ty, tz);
              if (
                b === BlockId.DIAMOND_ORE ||
                b === BlockId.GOLD_ORE ||
                b === BlockId.STONE ||
                b === BlockId.BASALT ||
                b === BlockId.COBBLESTONE
              ) {
                const prio = b === BlockId.DIAMOND_ORE ? 100 : (b === BlockId.GOLD_ORE ? 60 : 8);
                const d = Math.hypot(ox, oy, oz);
                const score = prio - d * 2.2;
                if (score > bestScore) {
                  bestScore = score;
                  bestPos = [tx, ty, tz];
                }
              }
            }
          }
        }
        miner.targetBlock = bestPos;
      }

      if (miner.targetBlock) {
        const [tx, ty, tz] = miner.targetBlock;
        const dx = tx + 0.5 - miner.x;
        const dz = tz + 0.5 - miner.z;
        const dist = Math.hypot(dx, dz);
        miner.yaw = Math.atan2(dx, dz);

        if (dist > 2.6) {
          const speed = 3.8 + miner.tier * 0.6;
          miner.x += (dx / dist) * speed * dt;
          miner.z += (dz / dist) * speed * dt;
          const sy = this.findEntitySupportY(miner.x, miner.y + 1.5, miner.z, 2);
          if (sy !== null) miner.y = sy;
        } else {
          miner.beamTarget = [tx + 0.5, ty + 0.5, tz + 0.5];
          if (miner.mineCooldown <= 0) {
            const b = this.world.getBlock(tx, ty, tz);
            if (b !== BlockId.AIR && b !== BlockId.BEDROCK && !BLOCK_META[b].liquid) {
              this.world.setBlock(tx, ty, tz, BlockId.AIR);
              this.spawnBlockParticles(tx, ty, tz, b, 8);
              const meta = BLOCK_META[b];
              res.goldEarned += meta.goldReward + (b === BlockId.STONE ? 1 : 0);
              res.diamondsEarned += meta.diamondReward;
              res.blocksMined++;
              miner.totalMined++;
              if (meta.diamondReward > 0 || meta.goldReward >= 15) {
                this.sound.playCoin();
              }
            }
            miner.targetBlock = null;
            miner.mineCooldown = Math.max(0.45, 1.35 - miner.tier * 0.25);
          }
        }
      }
    }

    // 3. Update Guardian Drones (orbit player + shoot lasers at Dragons!)
    this.drones.forEach((drone, idx) => {
      drone.rotorAngle += dt * 22;
      drone.fireCooldown -= dt;

      const orbitAng = time * 1.4 + idx * ((Math.PI * 2) / Math.max(1, this.drones.length));
      const targetX = playerX + Math.cos(orbitAng) * 2.6;
      const targetY = playerY + 2.3 + Math.sin(time * 2.5 + idx) * 0.25;
      const targetZ = playerZ + Math.sin(orbitAng) * 2.6;

      drone.x += (targetX - drone.x) * Math.min(1, dt * 6);
      drone.y += (targetY - drone.y) * Math.min(1, dt * 6);
      drone.z += (targetZ - drone.z) * Math.min(1, dt * 6);

      // Find nearest Dragon within 55 blocks
      let targetDragon: DragonEntity | null = null;
      let bestDist = 55;
      for (const dr of this.dragons) {
        const d = Math.hypot(dr.x - drone.x, dr.y - drone.y, dr.z - drone.z);
        if (d < bestDist) {
          bestDist = d;
          targetDragon = dr;
        }
      }

      if (targetDragon) {
        drone.yaw = Math.atan2(targetDragon.x - drone.x, targetDragon.z - drone.z);
        if (drone.fireCooldown <= 0) {
          drone.fireCooldown = Math.max(0.28, 0.72 - drone.tier * 0.12);
          const dmg = 16 + drone.tier * 8;
          targetDragon.hp -= dmg;
          targetDragon.hitFlash = 0.16;

          const laserColor: [number, number, number] = drone.tier >= 2 ? [1.0, 0.2, 0.95] : [0.05, 0.95, 1.0];
          this.lasers.push({
            x0: drone.x, y0: drone.y, z0: drone.z,
            x1: targetDragon.x, y1: targetDragon.y, z1: targetDragon.z,
            color: laserColor,
            life: 0.18,
          });
          for (let p = 0; p < 6; p++) {
            this.particles.push({
              x: targetDragon.x, y: targetDragon.y, z: targetDragon.z,
              vx: (Math.random() - 0.5) * 6,
              vy: (Math.random() - 0.5) * 6,
              vz: (Math.random() - 0.5) * 6,
              r: laserColor[0], g: laserColor[1], b: laserColor[2],
              size: 0.22, life: 0.35, emissive: 1,
            });
          }
          this.sound.playLaser();
        }
      } else {
        drone.yaw = orbitAng + Math.PI * 0.5;
      }
    });

    // 4. Update Dragons (fly in sky, swoop & attack player or bots!)
    for (let i = this.dragons.length - 1; i >= 0; i--) {
      const dr = this.dragons[i];
      if (dr.hp <= 0) {
        res.dragonsSlain++;
        res.goldEarned += 75;
        res.diamondsEarned += 5;
        this.sound.playExplosion();
        this.sound.playCoin();
        for (let p = 0; p < 28; p++) {
          this.particles.push({
            x: dr.x, y: dr.y, z: dr.z,
            vx: (Math.random() - 0.5) * 14,
            vy: (Math.random() - 0.5) * 14,
            vz: (Math.random() - 0.5) * 14,
            r: 0.95, g: 0.2 + Math.random() * 0.6, b: 0.9,
            size: 0.4, life: 0.9, emissive: 1,
          });
        }
        this.dragons.splice(i, 1);
        continue;
      }

      dr.wingPhase += dt * 5.2;
      dr.hitFlash = Math.max(0, dr.hitFlash - dt);
      dr.attackCooldown -= dt;

      const distToPlayer = Math.hypot(playerX - dr.x, playerY - dr.y, playerZ - dr.z);
      if (distToPlayer < res.nearestDragonDist) res.nearestDragonDist = distToPlayer;

      // Dragons take short, unpredictable hunting passes rather than permanently
      // locking onto the player. A pass can target any valid nearby character.
      dr.retargetTimer -= dt;
      if (dr.retargetTimer <= 0) {
        dr.retargetTimer = 7.0 + Math.random() * 8.0;
        const candidates: Array<{ type: 'player' | 'bot'; id: string | null }> = [];
        if (isPlaying && playerY > 25 && distToPlayer < 60) {
          candidates.push({ type: 'player', id: null });
        }
        const nearbyBots = this.bots.filter(b =>
          b.y > 25 && Math.hypot(b.x - dr.x, b.z - dr.z) < 55
        );
        for (const bot of nearbyBots) candidates.push({ type: 'bot', id: bot.id });
        const chosen = candidates.length > 0 && Math.random() < 0.48
          ? candidates[Math.floor(Math.random() * candidates.length)]
          : null;
        dr.aggro = chosen !== null;
        dr.targetType = chosen?.type || 'player';
        dr.targetBotId = chosen?.id || null;
      }

      // Resolve the actual target position
      let targetTX = playerX;
      let targetTY = playerY;
      let targetTZ = playerZ;
      let targetValid = dr.aggro && isPlaying;

      if (dr.targetType === 'bot' && dr.targetBotId) {
        const tBot = this.bots.find(b => b.id === dr.targetBotId);
        if (tBot && tBot.y > 25 && Math.hypot(tBot.x - dr.x, tBot.z - dr.z) < 60) {
          targetTX = tBot.x;
          targetTY = tBot.y;
          targetTZ = tBot.z;
          targetValid = isPlaying && dr.aggro;
        } else {
          // Bot too far or in lava world — fallback to player
          dr.targetType = 'player';
          dr.targetBotId = null;
          dr.aggro = false;
          targetValid = false;
        }
      }

      if (targetValid) {
        res.dragonThreat = true;
        // Swoop & circle around target
        dr.orbitAngle += dt * 0.65;
        const tx = targetTX + Math.cos(dr.orbitAngle) * 18;
        const tz = targetTZ + Math.sin(dr.orbitAngle) * 18;
        const ty = Math.max(targetTY + 9, this.world.getSurfaceHeight(tx, tz) + 12);

        const vx = tx - dr.x;
        const vy = ty - dr.y;
        const vz = tz - dr.z;
        const len = Math.hypot(vx, vy, vz) || 1;
        const speed = 13.5;
        dr.x += (vx / len) * speed * dt;
        dr.y += (vy / len) * speed * dt;
        dr.z += (vz / len) * speed * dt;
        dr.yaw = Math.atan2(targetTX - dr.x, targetTZ - dr.z);

        const distToTarget = Math.hypot(targetTX - dr.x, targetTY - dr.y, targetTZ - dr.z);
        if (dr.attackCooldown <= 0 && distToTarget < 36 && Math.random() < 0.65) {
          dr.attackCooldown = 8.0 + Math.random() * 7.0;
          const fx = targetTX - dr.x;
          const fy = targetTY + 1.0 - dr.y;
          const fz = targetTZ - dr.z;
          const fl = Math.hypot(fx, fy, fz) || 1;
          this.fireballs.push({
            x: dr.x, y: dr.y - 0.5, z: dr.z,
            vx: (fx / fl) * 20,
            vy: (fy / fl) * 20,
            vz: (fz / fl) * 20,
            life: 3.0,
          });
          this.sound.playDragonRoar();
          this.sound.playFireball();
        }
      } else {
        // Patrol sky majestically
        dr.orbitAngle += dt * 0.35;
        const tx = dr.homeX + Math.cos(dr.orbitAngle) * dr.orbitRadius;
        const tz = dr.homeZ + Math.sin(dr.orbitAngle) * dr.orbitRadius;
        const ty = 64 + Math.sin(time * 0.9 + dr.orbitAngle) * 6;
        const dx = tx - dr.x;
        const dy = ty - dr.y;
        const dz = tz - dr.z;
        dr.x += dx * dt * 1.4;
        dr.y += dy * dt * 1.4;
        dr.z += dz * dt * 1.4;
        dr.yaw = Math.atan2(dx, dz);
      }
    }

    // Respawn dragons so the sky always stays alive
    if (this.dragons.length < 4) {
      this.dragonRespawnTimer += dt;
      if (this.dragonRespawnTimer > 12) {
        this.dragonRespawnTimer = 0;
        const ang = Math.random() * Math.PI * 2;
        const hx = playerX + Math.cos(ang) * 58;
        const hz = playerZ + Math.sin(ang) * 58;
        this.dragons.push({
          id: `dragon_${Date.now()}`,
          x: hx, y: 74, z: hz, yaw: ang + Math.PI, pitch: 0, wingPhase: 0,
          hp: 100, maxHp: 100, orbitAngle: ang, orbitRadius: 24,
          homeX: hx, homeZ: hz, attackCooldown: 8, aggro: false, hitFlash: 0,
          targetType: 'player', targetBotId: null, retargetTimer: 5 + Math.random() * 5,
        });
      }
    }

    // 5. Update Dragon Fireballs (hit player AND bots!)
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const fb = this.fireballs[i];
      fb.life -= dt;
      fb.x += fb.vx * dt;
      fb.y += fb.vy * dt;
      fb.z += fb.vz * dt;

      if (Math.random() < 0.6) {
        this.particles.push({
          x: fb.x, y: fb.y, z: fb.z,
          vx: (Math.random() - 0.5) * 1.5, vy: 0.6, vz: (Math.random() - 0.5) * 1.5,
          r: 1.0, g: 0.45, b: 0.1, size: 0.22, life: 0.28, emissive: 1,
        });
      }

      const dPlayer = Math.hypot(fb.x - playerX, fb.y - (playerY + 1.0), fb.z - playerZ);
      const hitBlock = this.world.isSolidAt(fb.x, fb.y, fb.z);

      // Check fireball hit on player
      if (dPlayer < 1.8) {
        res.playerDamage += 14;
        this.sound.playExplosion();
        this.fireballs.splice(i, 1);
        continue;
      }

      // Check fireball hit on NPC bots — make them flinch and flee
      let hitBot = false;
      for (const bot of this.bots) {
        const dBot = Math.hypot(fb.x - bot.x, fb.y - (bot.y + 1.0), fb.z - bot.z);
        if (dBot < 2.0) {
          hitBot = true;
          this.sound.playExplosion();
          // Spawn hit particles on the bot
          for (let p = 0; p < 8; p++) {
            this.particles.push({
              x: bot.x, y: bot.y + 1.0, z: bot.z,
              vx: (Math.random() - 0.5) * 5,
              vy: 1.5 + Math.random() * 3,
              vz: (Math.random() - 0.5) * 5,
              r: 1.0, g: 0.5, b: 0.15, size: 0.2, life: 0.4, emissive: 1,
            });
          }
          // Bot flinches: spike walk phase and start fleeing away from fireball
          bot.walkPhase += 4.0;
          bot.fleeTimer = 2.5 + Math.random() * 1.5;
          bot.fleeYaw = Math.atan2(bot.x - fb.x, bot.z - fb.z);
          break;
        }
      }
      if (hitBot) {
        this.fireballs.splice(i, 1);
        continue;
      }

      if (hitBlock || fb.life <= 0) {
        if (hitBlock && dPlayer < 3.5) {
          res.playerDamage += 7;
        }
        this.fireballs.splice(i, 1);
      }
    }

    // 6. Update Animals
    for (const a of this.animals) {
      a.moveTimer -= dt;
      if (a.moveTimer <= 0) {
        a.moveTimer = 1.5 + Math.random() * 3.5;
        a.moving = Math.random() > 0.35;
        a.yaw += (Math.random() - 0.5) * 2.2;
      }
      if (a.moving) {
        a.walkPhase += dt * 7;
        const spd = a.kind === 'chicken' ? 2.2 : 1.7;
        const nx = a.x + Math.sin(a.yaw) * spd * dt;
        const nz = a.z + Math.cos(a.yaw) * spd * dt;
        const sy = this.findEntitySupportY(nx, a.y + 1.2, nz, 1.5);
        if (sy !== null && sy <= a.y + 1.2 && !this.world.isLiquidAt(nx, sy - 0.5, nz)) {
          a.x = nx;
          a.z = nz;
          a.y = sy;
        } else {
          a.yaw += Math.PI * 0.75;
        }
      }
    }

    // 7. Update Friendly NPC Bots (patrol, face player, flee from dragons)
    for (const bot of this.bots) {
      // --- Dragon awareness: flee if any dragon is targeting this bot ---
      let dragonTargeting = false;
      for (const dr of this.dragons) {
        if (dr.targetType === 'bot' && dr.targetBotId === bot.id && dr.aggro) {
          dragonTargeting = true;
          // Flee away from the dragon
          bot.fleeYaw = Math.atan2(bot.x - dr.x, bot.z - dr.z);
          bot.fleeTimer = Math.max(bot.fleeTimer, 1.5);
          break;
        }
      }

      // Active flee behavior
      if (bot.fleeTimer > 0) {
        bot.fleeTimer -= dt;
        bot.yaw = bot.fleeYaw;
        bot.walkPhase += dt * 12; // Run animation (faster)
        const fleeSpeed = 5.0;
        const nx = bot.x + Math.sin(bot.fleeYaw) * fleeSpeed * dt;
        const nz = bot.z + Math.cos(bot.fleeYaw) * fleeSpeed * dt;
        const sy = this.findEntitySupportY(nx, bot.y + 1.3, nz, 1.8);
        if (sy !== null && sy <= bot.y + 1.2) {
          bot.x = nx;
          bot.z = nz;
          bot.y = sy;
        } else {
          // Can't flee that way — turn around
          bot.fleeYaw += Math.PI * 0.6;
        }
        continue; // Skip normal patrol while fleeing
      }

      const distPlayer = Math.hypot(playerX - bot.x, playerZ - bot.z);
      if (distPlayer < 5.5) {
        // Turn and face player warmly
        bot.yaw = Math.atan2(playerX - bot.x, playerZ - bot.z);
      } else {
        bot.patrolTimer -= dt;
        if (bot.patrolTimer <= 0) {
          bot.patrolTimer = 3 + Math.random() * 4;
          bot.targetPos = [
            bot.patrolCenter[0] + (Math.random() - 0.5) * 10,
            bot.patrolCenter[1] + (Math.random() - 0.5) * 10,
          ];
        }
        const dx = bot.targetPos[0] - bot.x;
        const dz = bot.targetPos[1] - bot.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.6) {
          bot.yaw = Math.atan2(dx, dz);
          bot.walkPhase += dt * 6;
          const nx = bot.x + (dx / d) * 2.2 * dt;
          const nz = bot.z + (dz / d) * 2.2 * dt;
          const sy = this.findEntitySupportY(nx, bot.y + 1.3, nz, 1.8);
          if (sy !== null && sy <= bot.y + 1.2) {
            bot.x = nx;
            bot.z = nz;
            bot.y = sy;
          }
        }
      }
    }

    // 8. Ambient Lava Embers when player is in Underground Lava-world
    if (playerY < 22 && Math.random() < 0.45) {
      this.particles.push({
        x: playerX + (Math.random() - 0.5) * 18,
        y: 5.5 + Math.random() * 4,
        z: playerZ + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 0.8,
        vy: 1.5 + Math.random() * 1.8,
        vz: (Math.random() - 0.5) * 0.8,
        r: 1.0, g: 0.48 + Math.random() * 0.35, b: 0.08,
        size: 0.14, life: 1.6, emissive: 1,
      });
    }

    // 9. Update Lasers & Particles
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      this.lasers[i].life -= dt;
      if (this.lasers[i].life <= 0) this.lasers.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.emissive === 0) p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    return res;
  }

  private findEntitySupportY(wx: number, startY: number, wz: number, searchDown = 3): number | null {
    const top = Math.min(94, Math.floor(startY));
    const bot = Math.max(1, top - Math.ceil(searchDown) - 2);
    for (let y = top; y >= bot; y--) {
      if (this.world.isSolidAt(wx, y, wz) && !this.world.isSolidAt(wx, y + 1, wz)) {
        return y + 1;
      }
    }
    return null;
  }

  private addMinecraftCharacter(
    m: MeshBuilder,
    x: number,
    y: number,
    z: number,
    yaw: number,
    headPitch: number,
    walkPhase: number,
    isMoving: boolean,
    actionSwing: number,
    shirtColor: [number, number, number],
    pantsColor: [number, number, number],
    hairColor: [number, number, number],
    skinColor: [number, number, number],
    eyeColor: [number, number, number],
    armorLevel = 1,
    heldBlock: BlockId | null = null,
    pickaxeLevel = 1,
    sitting = false,
    weapon: WeaponType = 'pickaxe'
  ): void {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const toW = (lx: number, ly: number, lz: number): [number, number, number] => [
      x + lx * cos + lz * sin,
      y + ly,
      z - lx * sin + lz * cos,
    ];

    const legSwing = sitting ? -1.15 : (isMoving ? Math.sin(walkPhase) * 0.65 : 0);
    const leftArmSwing = sitting ? -0.65 : (isMoving ? -Math.sin(walkPhase) * 0.6 : 0);
    const rightArmBase = sitting ? -0.65 : (isMoving ? Math.sin(walkPhase) * 0.6 : 0);
    const rightArmSwing = rightArmBase - Math.sin(actionSwing * Math.PI) * 1.15;

    // 1. Legs (pivot at hip y = 0.72)
    for (const side of [-1, 1]) {
      const lx = side * 0.13;
      const swing = side === -1 ? legSwing : -legSwing;
      const hipY = sitting ? 0.56 : 0.72;
      const legLen = 0.72;
      const cx = lx;
      const cy = hipY - Math.cos(swing) * (legLen * 0.5);
      const cz = Math.sin(swing) * (legLen * 0.5);
      const lp = toW(cx, cy, cz);
      m.addBox(lp[0], lp[1], lp[2], 0.23, legLen, 0.24, yaw, pantsColor[0], pantsColor[1], pantsColor[2], 0, swing);

      // Boots at lower leg
      const bx = lx;
      const by = hipY - Math.cos(swing) * (legLen * 0.85);
      const bz = Math.sin(swing) * (legLen * 0.85);
      const bp = toW(bx, by, bz);
      m.addBox(bp[0], bp[1], bp[2], 0.245, 0.16, 0.255, yaw, 0.18, 0.16, 0.15, 0, swing);
    }

    // 2. Torso (center y = 1.08, height 0.72, width 0.5, depth 0.26)
    const torsoY = sitting ? 0.92 : 1.08;
    const tp = toW(0, torsoY, 0);
    m.addBox(tp[0], tp[1], tp[2], 0.5, 0.72, 0.26, yaw, shirtColor[0], shirtColor[1], shirtColor[2]);

    // Small layered details make the blocky silhouette read as a dressed character.
    const belt = toW(0, torsoY - 0.27, 0);
    m.addBox(belt[0], belt[1], belt[2], 0.515, 0.075, 0.275, yaw, 0.12, 0.1, 0.09);
    const collar = toW(0, torsoY + 0.29, 0.145);
    m.addBox(collar[0], collar[1], collar[2], 0.34, 0.08, 0.035, yaw, 0.9, 0.9, 0.92);

    // Armor Chestplate Overlay if upgraded
    if (armorLevel > 1) {
      const ac: [number, number, number] = armorLevel >= 3 ? [0.22, 0.14, 0.36] : [0.18, 0.82, 0.9];
      m.addBox(tp[0], tp[1] + 0.04, tp[2], 0.54, 0.56, 0.3, yaw, ac[0], ac[1], ac[2]);
    }

    // 3. Arms (pivot at shoulder y = 1.38)
    const shoulderY = torsoY + 0.30;
    for (const side of [-1, 1]) {
      const lx = side * 0.37;
      const swing = side === -1 ? leftArmSwing : rightArmSwing;
      const armLen = 0.68;
      // Upper sleeve
      const sx = lx;
      const sy = shoulderY - Math.cos(swing) * 0.16;
      const sz = Math.sin(swing) * 0.16;
      const sp = toW(sx, sy, sz);
      m.addBox(sp[0], sp[1], sp[2], 0.22, 0.30, 0.22, yaw, shirtColor[0], shirtColor[1], shirtColor[2], 0, swing);

      // Lower forearm (skin)
      const fx = lx;
      const fy = shoulderY - Math.cos(swing) * (armLen * 0.68);
      const fz = Math.sin(swing) * (armLen * 0.68);
      const fp = toW(fx, fy, fz);
      m.addBox(fp[0], fp[1], fp[2], 0.21, 0.38, 0.21, yaw, skinColor[0], skinColor[1], skinColor[2], 0, swing);

      // Cuffs visually connect the sleeves and forearms.
      const cuff = toW(lx, shoulderY - Math.cos(swing) * 0.33, Math.sin(swing) * 0.33);
      m.addBox(cuff[0], cuff[1], cuff[2], 0.225, 0.07, 0.225, yaw, shirtColor[0] * 0.7, shirtColor[1] * 0.7, shirtColor[2] * 0.7, 0, swing);

      // Held item in Right Hand (side === 1)
      if (side === 1 && !sitting) {
        const hx = lx;
        const hy = shoulderY - Math.cos(swing) * 0.66;
        const hz = Math.sin(swing) * 0.66 + 0.22;
        const hp = toW(hx, hy, hz);
        if (heldBlock !== null && weapon === 'pickaxe') {
          const [br, bg, bb] = getBlockPreviewColor(heldBlock);
          const em = heldBlock === BlockId.GLOWSTONE ? 1 : 0;
          m.addBox(hp[0], hp[1], hp[2], 0.24, 0.24, 0.24, yaw, br, bg, bb, em, swing * 0.5);
        } else if (weapon === 'axe') {
          // A chunky double-sided axe: wood handle plus a bright steel head.
          m.addBox(hp[0], hp[1] + 0.04, hp[2], 0.07, 0.54, 0.07, yaw, 0.42, 0.23, 0.1, 0, swing + 0.55);
          const axeHead = toW(hx, hy + 0.22, hz + 0.13);
          m.addBox(axeHead[0], axeHead[1], axeHead[2], 0.42, 0.18, 0.1, yaw, 0.62, 0.72, 0.8, 0, swing + 0.55);
        } else if (weapon === 'slingshot') {
          m.addBox(hp[0], hp[1], hp[2], 0.055, 0.5, 0.055, yaw, 0.36, 0.18, 0.08, 0, swing);
          const fork = toW(hx + 0.16, hy + 0.18, hz + 0.1);
          m.addBox(fork[0], fork[1], fork[2], 0.34, 0.055, 0.055, yaw, 0.36, 0.18, 0.08, 0, swing);
        } else if (weapon === 'machine_gun' || weapon === 'shotgun' || weapon === 'mp5' || weapon === 'ak47') {
          // Voxel machine gun with a dark receiver, glowing sight, and twin barrels.
          const body = toW(hx, hy + 0.1, hz + 0.14);
          const gunColor: [number, number, number] = weapon === 'ak47' ? [0.38, 0.2, 0.08] : weapon === 'shotgun' ? [0.28, 0.16, 0.08] : weapon === 'mp5' ? [0.1, 0.22, 0.26] : [0.12, 0.16, 0.22];
          m.addBox(body[0], body[1], body[2], weapon === 'shotgun' ? 0.23 : 0.2, 0.18, weapon === 'shotgun' ? 0.78 : 0.58, yaw, gunColor[0], gunColor[1], gunColor[2], 0, swing * 0.25);
          const sight = toW(hx, hy + 0.22, hz + 0.2);
          m.addBox(sight[0], sight[1], sight[2], 0.08, 0.06, 0.15, yaw, 0.15, 0.9, 1.0, 1);
          for (const bx of [-0.055, 0.055]) {
            const barrel = toW(hx + bx, hy + 0.1, hz + 0.48);
            m.addBox(barrel[0], barrel[1], barrel[2], 0.045, 0.045, 0.42, yaw, 0.26, 0.3, 0.34, 0, swing * 0.25);
          }
        } else {
          // Voxel Pickaxe in hand
          const headCol: [number, number, number] = pickaxeLevel >= 2 ? [0.18, 0.9, 0.96] : [0.68, 0.72, 0.78];
          m.addBox(hp[0], hp[1] + 0.08, hp[2], 0.06, 0.42, 0.06, yaw, 0.52, 0.34, 0.18, 0, swing + 0.6);
          const tip = toW(hx, hy + 0.22, hz + 0.12);
          m.addBox(tip[0], tip[1], tip[2], 0.08, 0.1, 0.34, yaw, headCol[0], headCol[1], headCol[2], 0, swing + 0.6);
        }
      }
    }

    // 4. Head (center y = torsoY + 0.61, 0.48 x 0.48 x 0.48)
    const headY = torsoY + 0.61;
    const hp = toW(0, headY, 0);
    const hpitch = sitting ? 0 : Math.max(-0.5, Math.min(0.5, -headPitch * 0.6));
    m.addBox(hp[0], hp[1], hp[2], 0.48, 0.48, 0.48, yaw, skinColor[0], skinColor[1], skinColor[2], 0, hpitch);

    // Hair cap (top + back)
    const hairTop = toW(0, headY + 0.20, -0.02);
    m.addBox(hairTop[0], hairTop[1], hairTop[2], 0.5, 0.12, 0.5, yaw, hairColor[0], hairColor[1], hairColor[2], 0, hpitch);
    const hairBack = toW(0, headY + 0.04, -0.22);
    m.addBox(hairBack[0], hairBack[1], hairBack[2], 0.49, 0.36, 0.08, yaw, hairColor[0], hairColor[1], hairColor[2], 0, hpitch);
    for (const hx of [-0.12, 0, 0.12]) {
      const fringe = toW(hx, headY + 0.14, 0.235);
      m.addBox(fringe[0], fringe[1], fringe[2], 0.105, 0.17, 0.025, yaw, hairColor[0], hairColor[1], hairColor[2], 0, hpitch);
    }

    // Eyes (white sclera + iris) & Mouth on +Z face
    for (const ex of [-0.11, 0.11]) {
      const ew = toW(ex, headY + 0.02, 0.245);
      m.addBox(ew[0], ew[1], ew[2], 0.09, 0.06, 0.02, yaw, 0.96, 0.96, 0.98);
      const ep = toW(ex * 0.9, headY + 0.02, 0.252);
      m.addBox(ep[0], ep[1], ep[2], 0.05, 0.06, 0.02, yaw, eyeColor[0], eyeColor[1], eyeColor[2]);
      const pupil = toW(ex * 0.9, headY + 0.02, 0.264);
      m.addBox(pupil[0], pupil[1], pupil[2], 0.022, 0.042, 0.012, yaw, 0.03, 0.04, 0.06);
    }
    const mouth = toW(0, headY - 0.11, 0.245);
    m.addBox(mouth[0], mouth[1], mouth[2], 0.14, 0.04, 0.02, yaw, 0.48, 0.28, 0.2);
  }

  private addFirstPersonArm(
    m: MeshBuilder,
    camPos: [number, number, number],
    player: PlayerRenderState
  ): void {
    // Position classic Minecraft blocky arm in front-right of camera view
    const yaw = player.yaw;
    const pitch = player.pitch;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch), sinP = Math.sin(pitch);

    const bobX = player.isMoving ? Math.cos(player.walkPhase) * 0.025 : 0;
    const bobY = player.isMoving ? Math.abs(Math.sin(player.walkPhase)) * 0.025 : 0;
    const swing = Math.sin(player.actionSwing * Math.PI) * 0.55;

    // Forward, Right, Up basis vectors
    const fwd: [number, number, number] = [sinY * cosP, sinP, cosY * cosP];
    const right: [number, number, number] = [-cosY, 0, sinY];
    const up: [number, number, number] = [-sinY * sinP, cosP, -cosY * sinP];

    const place = (f: number, r: number, u: number): [number, number, number] => [
      camPos[0] + fwd[0] * f + right[0] * r + up[0] * u,
      camPos[1] + fwd[1] * f + right[1] * r + up[1] * u,
      camPos[2] + fwd[2] * f + right[2] * r + up[2] * u,
    ];

    const armP = place(0.55 + swing * 0.12, 0.38 + bobX, -0.32 - bobY - swing * 0.18);
    m.addBox(armP[0], armP[1], armP[2], 0.16, 0.16, 0.45, yaw, 0.88, 0.70, 0.56, 0, -pitch + 0.35 + swing);

    if (player.heldBlock !== null && player.activeWeapon === 'pickaxe') {
      const itemP = place(0.66 + swing * 0.15, 0.34 + bobX, -0.22 - bobY - swing * 0.18);
      const [br, bg, bb] = getBlockPreviewColor(player.heldBlock);
      const em = player.heldBlock === BlockId.GLOWSTONE ? 1 : 0;
      m.addBox(itemP[0], itemP[1], itemP[2], 0.2, 0.2, 0.2, yaw + 0.4, br, bg, bb, em, -pitch + swing);
    }
    if (player.activeWeapon === 'axe') {
      const handle = place(0.67, 0.34 + bobX, -0.2 - bobY);
      m.addBox(handle[0], handle[1], handle[2], 0.065, 0.48, 0.065, yaw, 0.42, 0.23, 0.1, 0, -pitch + 0.8 + swing);
      const head = place(0.72, 0.34 + bobX, -0.02 - bobY);
      m.addBox(head[0], head[1], head[2], 0.4, 0.16, 0.1, yaw, 0.64, 0.74, 0.82, 0, -pitch + 0.8 + swing);
    } else if (player.activeWeapon === 'machine_gun' || player.activeWeapon === 'shotgun' || player.activeWeapon === 'mp5' || player.activeWeapon === 'ak47') {
      const gun = place(0.75 + swing * 0.12, 0.35 + bobX, -0.22 - bobY);
      const gunColor: [number, number, number] = player.activeWeapon === 'ak47' ? [0.38, 0.2, 0.08] : player.activeWeapon === 'shotgun' ? [0.28, 0.16, 0.08] : player.activeWeapon === 'mp5' ? [0.1, 0.22, 0.26] : [0.1, 0.14, 0.2];
      m.addBox(gun[0], gun[1], gun[2], player.activeWeapon === 'shotgun' ? 0.23 : 0.2, 0.16, player.activeWeapon === 'shotgun' ? 0.9 : 0.7, yaw, gunColor[0], gunColor[1], gunColor[2], 0, -pitch + swing * 0.2);
      const sight = place(0.88, 0.35 + bobX, -0.11 - bobY);
      m.addBox(sight[0], sight[1], sight[2], 0.06, 0.06, 0.16, yaw, 0.12, 0.9, 1, 1, -pitch);
    }
  }

  buildRenderMesh(
    targetHit: RaycastHit | null,
    miningProgress: number,
    playerState: PlayerRenderState | null,
    camPos: [number, number, number]
  ): { data: Float32Array; vertexCount: number } {
    const m = this.mesh;
    m.reset();

    // Target block highlight
    if (targetHit) {
      m.addOutlineBox(targetHit.x, targetHit.y, targetHit.z, miningProgress);
    }

    // Main Player Minecraft Character (visible in 3rd-person or inside Car, or 1st-person arm!)
    if (playerState) {
      if (playerState.inCarId) {
        this.addMinecraftCharacter(
          m,
          playerState.x,
          playerState.y - 0.18,
          playerState.z,
          playerState.yaw,
          playerState.pitch,
          0,
          false,
          0,
          [0.08, 0.68, 0.74], // Classic Steve cyan shirt
          [0.2, 0.24, 0.58],  // Indigo pants
          [0.24, 0.14, 0.08], // Brown hair
          [0.88, 0.70, 0.56], // Skin
          [0.16, 0.28, 0.65], // Blue eyes
          playerState.armorLevel,
          null,
          playerState.pickaxeLevel,
          true,
          playerState.activeWeapon
        );
      } else if (playerState.cameraMode === 'first') {
        this.addFirstPersonArm(m, camPos, playerState);
      } else {
        this.addMinecraftCharacter(
          m,
          playerState.x,
          playerState.y,
          playerState.z,
          playerState.yaw,
          playerState.pitch,
          playerState.walkPhase,
          playerState.isMoving,
          playerState.actionSwing,
          [0.08, 0.68, 0.74], // Classic Steve cyan shirt
          [0.2, 0.24, 0.58],  // Indigo pants
          [0.24, 0.14, 0.08], // Brown hair
          [0.88, 0.70, 0.56], // Skin
          [0.16, 0.28, 0.65], // Blue eyes
          playerState.armorLevel,
          playerState.heldBlock,
          playerState.pickaxeLevel,
          false,
          playerState.activeWeapon
        );
      }
    }

    // Cars
    for (const car of this.cars) {
      const [cr, cg, cb] = hexToRgb(car.color);
      const yaw = car.yaw;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const toW = (lx: number, ly: number, lz: number): [number, number, number] => [
        car.x + lx * cos + lz * sin,
        car.y + ly,
        car.z - lx * sin + lz * cos,
      ];

      // Chassis & Roof
      const bodyP = toW(0, 0.55, 0);
      m.addBox(bodyP[0], bodyP[1], bodyP[2], 1.75, 0.6, 3.3, yaw, cr, cg, cb);
      const cabP = toW(0, 1.08, -0.2);
      m.addBox(cabP[0], cabP[1], cabP[2], 1.5, 0.55, 1.7, yaw, cr * 0.9, cg * 0.9, cb * 0.9);
      const glassP = toW(0, 1.08, 0.62);
      m.addBox(glassP[0], glassP[1], glassP[2], 1.38, 0.42, 0.14, yaw, 0.55, 0.85, 0.98);
      // Headlights & Taillights
      for (const sx of [-0.58, 0.58]) {
        const hl = toW(sx, 0.58, 1.66);
        m.addBox(hl[0], hl[1], hl[2], 0.28, 0.18, 0.08, yaw, 1.0, 0.96, 0.65, 1);
        const tl = toW(sx, 0.58, -1.66);
        m.addBox(tl[0], tl[1], tl[2], 0.28, 0.18, 0.08, yaw, 1.0, 0.15, 0.12, 1);
      }
      // 4 Wheels
      for (const [wx, wz] of [[-0.9, 1.05], [0.9, 1.05], [-0.9, -1.05], [0.9, -1.05]]) {
        const wp = toW(wx, 0.34, wz);
        m.addBox(wp[0], wp[1], wp[2], 0.28, 0.68, 0.68, yaw, 0.14, 0.14, 0.16, 0, car.wheelSpin);
      }
    }

    // Miner Bots
    for (const miner of this.miners) {
      const cos = Math.cos(miner.yaw), sin = Math.sin(miner.yaw);
      m.addBox(miner.x, miner.y + 0.55, miner.z, 0.65, 0.7, 0.45, miner.yaw, 0.95, 0.7, 0.1);
      m.addBox(miner.x, miner.y + 1.15, miner.z, 0.55, 0.5, 0.5, miner.yaw, 0.2, 0.78, 0.95);
      // Visor
      m.addBox(miner.x + sin * 0.26, miner.y + 1.18, miner.z + cos * 0.26, 0.42, 0.14, 0.06, miner.yaw, 0.05, 0.95, 1.0, 1);
      // Pickaxe arm
      const armPitch = miner.beamTarget ? Math.sin(miner.swing) * 0.8 : 0.2;
      m.addBox(
        miner.x + cos * 0.45 + sin * 0.3,
        miner.y + 0.72,
        miner.z - sin * 0.45 + cos * 0.3,
        0.16, 0.16, 0.75, miner.yaw, 0.3, 0.9, 0.95, 0, armPitch
      );
      if (miner.beamTarget) {
        m.addBeam(miner.x, miner.y + 0.9, miner.z, miner.beamTarget[0], miner.beamTarget[1], miner.beamTarget[2], 0.08, 1.0, 0.82, 0.25);
      }
    }

    // Guardian Drones
    for (const d of this.drones) {
      const bodyColor: [number, number, number] = d.tier >= 2 ? [0.22, 0.18, 0.36] : [0.24, 0.3, 0.36];
      m.addBox(d.x, d.y, d.z, 0.65, 0.28, 0.65, d.yaw, bodyColor[0], bodyColor[1], bodyColor[2]);
      m.addBox(d.x, d.y - 0.14, d.z, 0.24, 0.16, 0.24, d.yaw, 0.1, 0.95, 1.0, 1);
      // 4 Spinning rotors
      for (const [rx, rz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
        m.addBox(d.x + rx, d.y + 0.18, d.z + rz, 0.48, 0.05, 0.1, d.rotorAngle, 0.65, 0.9, 0.98);
      }
    }

    // Sky Dragons (articulated voxel body, neck, head, flapping wings, tail)
    for (const dr of this.dragons) {
      const flash = dr.hitFlash > 0 ? 1 : 0;
      const br = flash ? 1.0 : 0.16;
      const bg = flash ? 0.35 : 0.1;
      const bb = flash ? 0.9 : 0.24;
      const cos = Math.cos(dr.yaw), sin = Math.sin(dr.yaw);
      const toD = (lx: number, ly: number, lz: number): [number, number, number] => [
        dr.x + lx * cos + lz * sin,
        dr.y + ly,
        dr.z - lx * sin + lz * cos,
      ];

      // Torso
      m.addBox(dr.x, dr.y, dr.z, 1.8, 1.4, 4.2, dr.yaw, br, bg, bb);
      // Glowing spine crystals
      for (let s = -1.2; s <= 1.2; s += 0.8) {
        const sp = toD(0, 0.95, s);
        m.addBox(sp[0], sp[1], sp[2], 0.3, 0.45, 0.4, dr.yaw, 0.95, 0.25, 0.95, 1);
      }
      // Neck & Head
      const neck = toD(0, 0.5, 2.7);
      m.addBox(neck[0], neck[1], neck[2], 0.9, 0.85, 1.6, dr.yaw, br, bg, bb);
      const head = toD(0, 0.75, 4.0);
      m.addBox(head[0], head[1], head[2], 1.25, 1.05, 1.4, dr.yaw, br * 1.1, bg * 1.1, bb * 1.1);
      for (const ex of [-0.4, 0.4]) {
        const eye = toD(ex, 0.9, 4.72);
        m.addBox(eye[0], eye[1], eye[2], 0.24, 0.2, 0.1, dr.yaw, 1.0, 0.25, 0.9, 1);
      }
      // Tail
      const tail1 = toD(0, 0.1, -2.9);
      m.addBox(tail1[0], tail1[1], tail1[2], 0.7, 0.65, 2.2, dr.yaw, br, bg, bb);
      const tail2 = toD(0, 0.2, -4.6);
      m.addBox(tail2[0], tail2[1], tail2[2], 0.4, 0.4, 1.6, dr.yaw, 0.9, 0.2, 0.85, 1);

      // Flapping Wings
      const flap = Math.sin(dr.wingPhase) * 1.5;
      for (const side of [-1, 1]) {
        const innerW = toD(side * 2.4, 0.4 + flap * 0.35, 0.3);
        m.addBox(innerW[0], innerW[1], innerW[2], 3.2, 0.18, 2.1, dr.yaw, 0.24, 0.14, 0.32);
        const outerW = toD(side * 5.2, 0.6 + flap * 0.9, 0.0);
        m.addBox(outerW[0], outerW[1], outerW[2], 2.8, 0.14, 1.6, dr.yaw, 0.34, 0.18, 0.45);
      }
    }

    // Animals
    // Hostile zombies and giant variants use a strong voxel silhouette for readable combat.
    for (const enemy of this.hostiles) {
      const giant = enemy.kind !== 'zombie';
      const scale = giant ? 1.75 : 1;
      const col: [number, number, number] = enemy.kind === 'red_hulk' ? [0.88, 0.12, 0.12] : enemy.kind === 'blue_hulk' ? [0.12, 0.34, 0.92] : [0.18, 0.72, 0.2];
      const swing = Math.sin(enemy.walkPhase) * 0.45;
      m.addBox(enemy.x, enemy.y + 1.05 * scale, enemy.z, 0.62 * scale, 0.9 * scale, 0.34 * scale, enemy.yaw, col[0], col[1], col[2]);
      m.addBox(enemy.x, enemy.y + 1.78 * scale, enemy.z, 0.56 * scale, 0.55 * scale, 0.54 * scale, enemy.yaw, 0.36, 0.7, 0.32);
      for (const side of [-1, 1]) {
        m.addBox(enemy.x + side * 0.2 * scale, enemy.y + 0.38 * scale, enemy.z, 0.21 * scale, 0.7 * scale, 0.22 * scale, enemy.yaw, 0.16, 0.25, 0.42, 0, side * swing);
        m.addBox(enemy.x + side * 0.48 * scale, enemy.y + 1.15 * scale, enemy.z, 0.22 * scale, 0.72 * scale, 0.22 * scale, enemy.yaw, col[0], col[1], col[2], 0, -side * swing);
      }
      m.addBox(enemy.x, enemy.y + 1.86 * scale, enemy.z + 0.28 * scale, 0.36 * scale, 0.11 * scale, 0.04 * scale, enemy.yaw, 1, 0.2, 0.15, 1);
    }

    for (const a of this.animals) {
      const legSwing = a.moving ? Math.sin(a.walkPhase) * 0.14 : 0;
      if (a.kind === 'cow') {
        m.addBox(a.x, a.y + 0.65, a.z, 0.72, 0.62, 1.15, a.yaw, 0.42, 0.28, 0.18);
        m.addBox(a.x + Math.sin(a.yaw) * 0.65, a.y + 0.85, a.z + Math.cos(a.yaw) * 0.65, 0.48, 0.46, 0.46, a.yaw, 0.88, 0.86, 0.84);
        m.addBox(a.x - 0.22, a.y + 0.22 + legSwing, a.z, 0.18, 0.44, 0.18, a.yaw, 0.35, 0.24, 0.16);
        m.addBox(a.x + 0.22, a.y + 0.22 - legSwing, a.z, 0.18, 0.44, 0.18, a.yaw, 0.35, 0.24, 0.16);
      } else if (a.kind === 'sheep') {
        m.addBox(a.x, a.y + 0.62, a.z, 0.76, 0.64, 1.0, a.yaw, 0.94, 0.93, 0.9);
        m.addBox(a.x + Math.sin(a.yaw) * 0.6, a.y + 0.78, a.z + Math.cos(a.yaw) * 0.6, 0.42, 0.4, 0.44, a.yaw, 0.85, 0.75, 0.68);
        m.addBox(a.x, a.y + 0.2, a.z, 0.46, 0.4, 0.6, a.yaw, 0.72, 0.62, 0.56);
      } else if (a.kind === 'pig') {
        m.addBox(a.x, a.y + 0.48, a.z, 0.62, 0.5, 0.95, a.yaw, 0.96, 0.62, 0.68);
        m.addBox(a.x + Math.sin(a.yaw) * 0.55, a.y + 0.6, a.z + Math.cos(a.yaw) * 0.55, 0.44, 0.42, 0.44, a.yaw, 0.98, 0.68, 0.74);
        m.addBox(a.x, a.y + 0.16, a.z, 0.42, 0.32, 0.6, a.yaw, 0.88, 0.52, 0.58);
      } else {
        m.addBox(a.x, a.y + 0.32, a.z, 0.38, 0.34, 0.48, a.yaw, 0.98, 0.98, 0.96);
        m.addBox(a.x + Math.sin(a.yaw) * 0.28, a.y + 0.55, a.z + Math.cos(a.yaw) * 0.28, 0.24, 0.26, 0.24, a.yaw, 0.98, 0.98, 0.96);
        m.addBox(a.x + Math.sin(a.yaw) * 0.42, a.y + 0.52, a.z + Math.cos(a.yaw) * 0.42, 0.14, 0.1, 0.14, a.yaw, 0.96, 0.62, 0.12);
      }
    }

    // Schools of bright fish travel the river surface near the boat landmark.
    for (const fish of this.fish) {
      const yaw = Math.cos(fish.phase) >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      m.addBox(fish.x, fish.y, fish.z, 0.22, 0.13, 0.5, yaw, fish.color[0], fish.color[1], fish.color[2]);
      m.addBox(fish.x, fish.y, fish.z - 0.3, 0.42, 0.12, 0.08, yaw, fish.color[0] * .8, fish.color[1] * .8, fish.color[2] * .8);
    }

    // Friendly NPC Bots (Full Minecraft-style characters)
    for (let bi = 0; bi < this.bots.length; bi++) {
      const bot = this.bots[bi];
      const [r, g, b] = bot.roleColor;
      const hairColors: Array<[number, number, number]> = [
        [0.45, 0.24, 0.1],
        [0.14, 0.12, 0.14],
        [0.72, 0.54, 0.22],
        [0.28, 0.16, 0.08],
      ];
      this.addMinecraftCharacter(
        m,
        bot.x,
        bot.y,
        bot.z,
        bot.yaw,
        0,
        bot.walkPhase,
        true,
        0,
        [r, g, b],
        [0.2, 0.22, 0.34],
        hairColors[bi % hairColors.length],
        [0.9, 0.72, 0.58],
        [0.14, 0.38, 0.22],
        1,
        bi % 2 === 0 ? BlockId.GOLD_ORE : null,
        1,
        false
      );
      // Role packs make each villager read as a working world character, not a prop.
      const packColor: [number, number, number] = bi % 3 === 0 ? [0.56, 0.3, 0.1] : bi % 3 === 1 ? [0.18, 0.26, 0.38] : [0.26, 0.38, 0.18];
      const backX = bot.x - Math.sin(bot.yaw) * 0.2;
      const backZ = bot.z - Math.cos(bot.yaw) * 0.2;
      m.addBox(backX, bot.y + 1.12, backZ, 0.38, 0.46, 0.13, bot.yaw, packColor[0], packColor[1], packColor[2]);
      m.addBox(backX, bot.y + 1.12, backZ, 0.16, 0.16, 0.145, bot.yaw, 0.96, 0.72, 0.16, 1);

      // Friendly floating beacon gem above NPC bot
      m.addBox(bot.x, bot.y + 2.32, bot.z, 0.22, 0.22, 0.22, bot.yaw + bot.walkPhase * 0.4, r, g, b, 1);
    }

    // Laser Beams
    for (const l of this.lasers) {
      m.addBeam(l.x0, l.y0, l.z0, l.x1, l.y1, l.z1, 0.16, l.color[0], l.color[1], l.color[2]);
    }

    // Dragon Fireballs
    for (const fb of this.fireballs) {
      m.addBox(fb.x, fb.y, fb.z, 0.55, 0.55, 0.55, 0, 1.0, 0.45, 0.08, 1);
    }

    // Particles
    for (const p of this.particles) {
      m.addBox(p.x, p.y, p.z, p.size, p.size, p.size, 0, p.r, p.g, p.b, p.emissive);
    }

    return {
      data: m.buf,
      vertexCount: m.floatCount / 10,
    };
  }
}
