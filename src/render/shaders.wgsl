// WebGPU Shaders for Dinecraft (World Voxels, Entities/Lasers/Particles, Sky Dome)

struct Uniforms {
  viewProj : mat4x4<f32>,
  invViewProj : mat4x4<f32>,
  cameraPos : vec4<f32>, // xyz, time
  sunDir : vec4<f32>,    // xyz, undergroundFactor (0..1)
  skyTop : vec4<f32>,
  skyHorizon : vec4<f32>,
  fogColor : vec4<f32>,  // rgb, fogEnd
};

@group(0) @binding(0) var<uniform> u : Uniforms;
@group(0) @binding(1) var blockSampler : sampler;
@group(0) @binding(2) var blockAtlas : texture_2d<f32>;

// =========================================================
// SKY PASS
// =========================================================
struct SkyOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) ndc : vec2<f32>,
};

@vertex
fn vs_sky(@builtin(vertex_index) vid : u32) -> SkyOut {
  var pts = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  var out : SkyOut;
  out.pos = vec4<f32>(pts[vid], 0.9999, 1.0);
  out.ndc = pts[vid];
  return out;
}

@fragment
fn fs_sky(in : SkyOut) -> @location(0) vec4<f32> {
  let farWorld = u.invViewProj * vec4<f32>(in.ndc, 1.0, 1.0);
  let dir = normalize(farWorld.xyz / farWorld.w - u.cameraPos.xyz);

  let h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  var col = mix(u.skyHorizon.rgb, u.skyTop.rgb, pow(clamp(dir.y, 0.0, 1.0), 0.65));

  // Sun disc
  let sunDot = max(dot(dir, normalize(u.sunDir.xyz)), 0.0);
  if (sunDot > 0.996) {
    col = mix(col, vec3<f32>(1.0, 0.96, 0.78), 0.95);
  } else {
    col += vec3<f32>(1.0, 0.78, 0.42) * pow(sunDot, 28.0) * 0.45 * (1.0 - u.sunDir.w);
  }

  // Underground Lava-world sky tint
  let lavaGlow = vec3<f32>(0.16, 0.04, 0.02);
  col = mix(col, lavaGlow, u.sunDir.w);

  // Subtle pixelated clouds above horizon
  if (dir.y > 0.05 && u.sunDir.w < 0.7) {
    let cloudUV = floor((dir.xz / (dir.y + 0.12)) * 4.0 + vec2<f32>(u.cameraPos.w * 0.05, 0.0));
    let n = fract(sin(dot(cloudUV, vec2<f32>(12.9898, 78.233))) * 43758.5453);
    if (n > 0.76) {
      let fade = smoothstep(0.05, 0.25, dir.y);
      col = mix(col, vec3<f32>(0.96, 0.98, 1.0), 0.35 * fade * (1.0 - u.sunDir.w));
    }
  }

  return vec4<f32>(col, 1.0);
}

// =========================================================
// WORLD VOXEL PASS
// =========================================================
struct WorldIn {
  @location(0) pos : vec3<f32>,
  @location(1) uv : vec2<f32>,
  @location(2) light : f32,
  @location(3) flags : f32,
};

struct WorldOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) uv : vec2<f32>,
  @location(1) light : f32,
  @location(2) flags : f32,
  @location(3) worldPos : vec3<f32>,
};

@vertex
fn vs_world(in : WorldIn) -> WorldOut {
  var out : WorldOut;
  var p = in.pos;
  if (in.flags > 1.5) {
    // Gentle water wave ripple
    p.y += sin(u.cameraPos.w * 2.8 + p.x * 1.1 + p.z * 0.9) * 0.05;
  }
  out.pos = u.viewProj * vec4<f32>(p, 1.0);
  out.uv = in.uv;
  out.light = in.light;
  out.flags = in.flags;
  out.worldPos = p;
  return out;
}

@fragment
fn fs_world(in : WorldOut) -> @location(0) vec4<f32> {
  var uv = in.uv;
  if (in.flags > 0.5 && in.flags < 1.5) {
    // Subtle lava pulse handled in brightness
  }
  let tex = textureSample(blockAtlas, blockSampler, uv);
  if (tex.a < 0.08) {
    discard;
  }

  var rgb = tex.rgb;
  let dayFactor = clamp(u.sunDir.y * 1.4 + 0.45, 0.24, 1.0);
  if (in.flags > 0.5 && in.flags < 1.5) {
    // Emissive Glowstone / Lava
    let pulse = 0.92 + 0.14 * sin(u.cameraPos.w * 3.2 + in.worldPos.x * 0.5 + in.worldPos.z * 0.5);
    rgb = rgb * in.light * pulse;
  } else {
    let caveLightBoost = mix(dayFactor, 0.72, u.sunDir.w);
    rgb = rgb * in.light * caveLightBoost;
    // Warm lava ambient tint when deep underground
    rgb += vec3<f32>(0.12, 0.03, 0.01) * u.sunDir.w;
  }

  let dist = distance(in.worldPos, u.cameraPos.xyz);
  let fogStart = u.fogColor.w * 0.35;
  let fogFactor = clamp((dist - fogStart) / max(1.0, u.fogColor.w - fogStart), 0.0, 1.0);
  rgb = mix(rgb, u.fogColor.rgb, fogFactor * fogFactor);

  return vec4<f32>(rgb, tex.a);
}

// =========================================================
// ENTITIES / CAR / DRONES / DRAGONS / LASERS / PARTICLES
// =========================================================
struct EntityIn {
  @location(0) pos : vec3<f32>,
  @location(1) normal : vec3<f32>,
  @location(2) color : vec4<f32>, // rgb, emissive (0 or 1)
};

struct EntityOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) normal : vec3<f32>,
  @location(1) color : vec4<f32>,
  @location(2) worldPos : vec3<f32>,
};

@vertex
fn vs_entity(in : EntityIn) -> EntityOut {
  var out : EntityOut;
  out.pos = u.viewProj * vec4<f32>(in.pos, 1.0);
  out.normal = in.normal;
  out.color = in.color;
  out.worldPos = in.pos;
  return out;
}

@fragment
fn fs_entity(in : EntityOut) -> @location(0) vec4<f32> {
  var rgb = in.color.rgb;
  if (in.color.a < 0.5) {
    let n = normalize(in.normal);
    let sun = normalize(u.sunDir.xyz);
    let diff = max(dot(n, sun), 0.0) * 0.55 + 0.45;
    let day = clamp(u.sunDir.y * 1.4 + 0.45, 0.3, 1.0);
    rgb = rgb * diff * mix(day, 0.85, u.sunDir.w);
  }
  let dist = distance(in.worldPos, u.cameraPos.xyz);
  let fogStart = u.fogColor.w * 0.4;
  let fogFactor = clamp((dist - fogStart) / max(1.0, u.fogColor.w - fogStart), 0.0, 1.0);
  rgb = mix(rgb, u.fogColor.rgb, fogFactor * fogFactor * 0.85);
  return vec4<f32>(rgb, 1.0);
}
