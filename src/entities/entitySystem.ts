import { BLOCK_META, BlockId, SavedCar, SavedDrone, SavedMiner } from '../types';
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

    // Spawn Sky Dragons over the mountains and open valley
    this.dragons = [];
    const dragonHomes: Array<[number, number, number]> = [
      [18, 66, -34],
      [64, 70, 8],
      [-32, 68, 42],
      [35, 72, 65],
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
        orbitRadius: 24 + i * 5,
        homeX: hx,
        homeZ: hz,
        attackCooldown: 3.0 + i,
        aggro: false,
        hitFlash: 0,
      });
    });

    // Spawn ambient voxel animals across meadows & riverbanks
    this.animals = [];
    const kinds: Array<AnimalEntity['kind']> = ['cow', 'sheep', 'pig', 'chicken'];
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const rad = 14 + (i % 5) * 14;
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

    // Spawn Friendly Bot Characters around Spawn, Road Bridge, and Cave Entrance
    const botDefs: Array<{ name: string; color: [number, number, number]; pos: [number, number] }> = [
      { name: 'Road Guide Ava', color: [0.2, 0.72, 0.95], pos: [6, this.world.getRoadCenterZ(6)] },
      { name: 'Bridge Guard Kai', color: [0.95, 0.62, 0.15], pos: [28, this.world.getRoadCenterZ(28)] },
      { name: 'Cave Scout Rex', color: [0.65, 0.32, 0.92], pos: [49, 25] },
      { name: 'Trader Leo', color: [0.25, 0.85, 0.42], pos: [-8, this.world.getRoadCenterZ(-8)] },
      { name: 'Miner Bot Zero', color: [0.95, 0.85, 0.2], pos: [14, this.world.getRoadCenterZ(14) - 4] },
      { name: 'Lava Explorer Nia', color: [0.95, 0.35, 0.25], pos: [84, 62] },
    ];
    this.bots = botDefs.map((b, i) => {
      const by = i === 5 ? 9.5 : this.world.getSurfaceHeight(b.pos[0], b.pos[1]) + 1;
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

    // 4. Update Dragons (fly in sky, swoop & attack player!)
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

      const playerOnSurface = playerY > 25;
      dr.aggro = isPlaying && playerOnSurface && distToPlayer < 52;

      if (dr.aggro) {
        res.dragonThreat = true;
        // Swoop & circle around player
        dr.orbitAngle += dt * 0.65;
        const tx = playerX + Math.cos(dr.orbitAngle) * 18;
        const tz = playerZ + Math.sin(dr.orbitAngle) * 18;
        const ty = Math.max(playerY + 9, this.world.getSurfaceHeight(tx, tz) + 12);

        const vx = tx - dr.x;
        const vy = ty - dr.y;
        const vz = tz - dr.z;
        const len = Math.hypot(vx, vy, vz) || 1;
        const speed = 13.5;
        dr.x += (vx / len) * speed * dt;
        dr.y += (vy / len) * speed * dt;
        dr.z += (vz / len) * speed * dt;
        dr.yaw = Math.atan2(playerX - dr.x, playerZ - dr.z);

        if (dr.attackCooldown <= 0 && distToPlayer < 42) {
          dr.attackCooldown = 2.6 + Math.random() * 1.4;
          const fx = playerX - dr.x;
          const fy = playerY + 1.0 - dr.y;
          const fz = playerZ - dr.z;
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
          homeX: hx, homeZ: hz, attackCooldown: 4, aggro: false, hitFlash: 0,
        });
      }
    }

    // 5. Update Dragon Fireballs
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
      if (dPlayer < 1.8) {
        res.playerDamage += 14;
        this.sound.playExplosion();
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

    // 7. Update Friendly NPC Bots
    for (const bot of this.bots) {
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

  buildRenderMesh(
    targetHit: RaycastHit | null,
    miningProgress: number,
    activeCarId: string | null,
    firstPersonDriving: boolean
  ): { data: Float32Array; vertexCount: number } {
    const m = this.mesh;
    m.reset();

    // Target block highlight
    if (targetHit) {
      m.addOutlineBox(targetHit.x, targetHit.y, targetHit.z, miningProgress);
    }

    // Cars
    for (const car of this.cars) {
      if (car.id === activeCarId && firstPersonDriving) {
        // Still render hood in front if 1st person, or skip body to prevent camera clipping
      }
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

    // Friendly NPC Bots
    for (const bot of this.bots) {
      const [r, g, b] = bot.roleColor;
      const swing = Math.sin(bot.walkPhase) * 0.22;
      // Legs
      m.addBox(bot.x - 0.14, bot.y + 0.36, bot.z, 0.22, 0.72, 0.24, bot.yaw, 0.22, 0.26, 0.42, 0, swing);
      m.addBox(bot.x + 0.14, bot.y + 0.36, bot.z, 0.22, 0.72, 0.24, bot.yaw, 0.22, 0.26, 0.42, 0, -swing);
      // Torso
      m.addBox(bot.x, bot.y + 1.05, bot.z, 0.54, 0.7, 0.3, bot.yaw, r, g, b);
      // Head
      m.addBox(bot.x, bot.y + 1.65, bot.z, 0.48, 0.48, 0.48, bot.yaw, 0.9, 0.72, 0.58);
      // Friendly floating beacon gem above NPC bot
      m.addBox(bot.x, bot.y + 2.25, bot.z, 0.22, 0.22, 0.22, bot.yaw + swing, r, g, b, 1);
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
