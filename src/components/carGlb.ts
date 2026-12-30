import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CarBodyTemplate, WheelFinish } from '../types';

/**
 * Bundled, fully offline PBR car meshes (CC0, ~20k triangles each,
 * base colour + metal/roughness + normal maps). Each file faces +Z, Y is up.
 * Paint colour, two-tone gradient, wet clearcoat, glass gloss and rim finish
 * are applied live in a custom PBR shader on top of a smoothed paint mask.
 */
export const CAR_GLB_FILES: Record<CarBodyTemplate, string> = {
  hatchback: 'models/car-hatchback.glb',
  combi: 'models/car-combi.glb',
  sedan: 'models/car-sedan.glb',
  suv: 'models/car-suv.glb',
  coupe: 'models/car-coupe.glb',
};

interface WheelProfile {
  frontZ: number;
  rearZ: number;
  radiusY: number;
  aspectZY: number;
}

/**
 * Exact normalised wheel circles measured from each bundled GLB mesh so
 * paint recolouring never smudges fenders or bleeds onto tires/rims.
 */
const WHEEL_PROFILES: Record<CarBodyTemplate, WheelProfile> = {
  hatchback: { frontZ: 0.786, rearZ: 0.162, radiusY: 0.222, aspectZY: 2.56 },
  combi: { frontZ: 0.798, rearZ: 0.200, radiusY: 0.252, aspectZY: 3.42 },
  sedan: { frontZ: 0.810, rearZ: 0.210, radiusY: 0.232, aspectZY: 2.97 },
  suv: { frontZ: 0.797, rearZ: 0.187, radiusY: 0.228, aspectZY: 2.51 },
  coupe: { frontZ: 0.793, rearZ: 0.198, radiusY: 0.255, aspectZY: 3.43 },
};

export interface GlbTargetSize {
  length: number;
  width: number;
  height: number;
}

export interface GlbCar {
  group: THREE.Group;
  setPaint: (primaryHex: string, secondaryHex: string) => void;
  setWheelFinish: (finish: WheelFinish) => void;
  dispose: () => void;
}

const loader = new GLTFLoader();

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const SRGB_TO_LINEAR = (() => {
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    lut[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  return lut;
})();

/**
 * Separable 3-tap box blur for smoothing float buffers in-place via scratch array.
 * Eliminates jagged mask fringes & JPEG blotches along panel seams.
 */
function blurFloat(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    let count = 0;
    for (let x = 0; x <= radius && x < w; x++) {
      sum += src[row + x];
      count++;
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / count;
      const add = x + radius + 1;
      const rem = x - radius;
      if (add < w) {
        sum += src[row + add];
        count++;
      }
      if (rem >= 0) {
        sum -= src[row + rem];
        count--;
      }
    }
  }
  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y <= radius && y < h; y++) {
      sum += tmp[y * w + x];
      count++;
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / count;
      const add = y + radius + 1;
      const rem = y - radius;
      if (add < h) {
        sum += tmp[add * w + x];
        count++;
      }
      if (rem >= 0) {
        sum -= tmp[rem * w + x];
        count--;
      }
    }
  }
  return dst;
}

/**
 * Derives a smooth per-texel paint mask & panel-crease AO map from the base texture:
 *  R = smoothed paint weight (0 = trim/glass/lights/tires, 1 = painted body panel)
 *  G = tight, normalised crease/AO shading factor so panels look like silky liquid
 *      metallic paint lit by the real Three.js studio softboxes (no chalky baked blotches)
 *  B = clearcoat mask (paint + glass + lights = glossy, rubber tires = matte)
 */
function buildPaintMask(
  image: CanvasImageSource & { width: number; height: number }
): THREE.CanvasTexture | null {
  const maxSize = 512;
  const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
  const w = Math.max(2, Math.round(image.width * scale));
  const h = Math.max(2, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(image, 0, 0, w, h);
  const src = ctx.getImageData(0, 0, w, h);
  const d = src.data;
  const n = w * h;

  const hues = new Float32Array(n);
  const sats = new Float32Array(n);
  const vals = new Float32Array(n);
  const lin = new Float32Array(n);
  const hist = new Float32Array(72);

  for (let i = 0; i < n; i++) {
    const r = d[i * 4] / 255;
    const g = d[i * 4 + 1] / 255;
    const b = d[i * 4 + 2] / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const dl = mx - mn;
    let hue = 0;
    if (dl > 1e-5) {
      if (mx === r) hue = ((g - b) / dl) % 6;
      else if (mx === g) hue = (b - r) / dl + 2;
      else hue = (r - g) / dl + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
    }
    const s = mx <= 1e-5 ? 0 : dl / mx;
    hues[i] = hue;
    sats[i] = s;
    vals[i] = mx;
    lin[i] =
      0.2126 * SRGB_TO_LINEAR[d[i * 4]] +
      0.7152 * SRGB_TO_LINEAR[d[i * 4 + 1]] +
      0.0722 * SRGB_TO_LINEAR[d[i * 4 + 2]];
    if (s > 0.28 && mx > 0.22) hist[Math.min(71, Math.floor(hue / 5))] += s * mx;
  }

  let peak = 0;
  let peakVal = 0;
  let total = 0;
  for (let k = 0; k < 72; k++) {
    const v = hist[k] * 2 + hist[(k + 71) % 72] + hist[(k + 1) % 72];
    total += hist[k];
    if (v > peakVal) {
      peakVal = v;
      peak = k;
    }
  }
  if (total < n * 0.004) return null;
  const paintHue = peak * 5 + 2.5;

  const rawWeights = new Float32Array(n);
  let wSum = 0;
  let yWeighted = 0;
  for (let i = 0; i < n; i++) {
    const s = sats[i];
    const v = vals[i];
    let dh = Math.abs(hues[i] - paintHue);
    if (dh > 180) dh = 360 - dh;

    // Catch painted panels including bright metallic sky reflections,
    // while keeping dark plastic cladding, rubber, grilles & glass excluded.
    const hueMatch = 1 - smoothstep(26, 48, dh);
    const brightSkyReflect = smoothstep(0.46, 0.72, v) * (1 - smoothstep(0.06, 0.16, s));
    const satOk = smoothstep(0.11, 0.28, s);
    const valOk = smoothstep(0.16, 0.30, v);
    const wgt = Math.max(satOk * valOk * hueMatch, brightSkyReflect * 0.92 * hueMatch + brightSkyReflect * 0.45 * (1 - smoothstep(0.42, 0.56, v)));

    rawWeights[i] = Math.min(1, wgt);
    wSum += rawWeights[i];
    yWeighted += rawWeights[i] * lin[i];
  }
  if (wSum < n * 0.004) return null;
  const yRef = Math.max(1e-4, yWeighted / wSum);

  // Smooth the paint mask to remove jagged UV/JPEG edges
  const weights = blurFloat(rawWeights, w, h, 1);

  // Separate broad baked lighting blotches (low-freq) from crisp door/panel shut lines (high-freq)
  const lowLin = blurFloat(lin, w, h, 5);

  const out = ctx.createImageData(w, h);
  const o = out.data;
  for (let i = 0; i < n; i++) {
    const broadRatio = Math.min(1.4, Math.max(0.55, lowLin[i] / yRef));
    // Keep only subtle gentle contour from broad lighting (never blotchy!)
    const broadShade = 0.88 + 0.12 * ((broadRatio - 0.55) / 0.85);
    // Preserve sharp dark creases (door gaps, trunk seams, handle recesses)
    const detail = Math.min(1.12, Math.max(0.42, lin[i] / Math.max(1e-4, lowLin[i])));
    const crease = detail < 0.95 ? 0.55 + 0.45 * detail : Math.min(1.06, 0.96 + 0.1 * detail);
    const shade = Math.min(1.12, Math.max(0.45, broadShade * crease));

    // Clearcoat channel: high on painted panels & bright/dark glass; low on matte rough areas
    const coat = Math.min(1, Math.max(weights[i], vals[i] < 0.18 ? 0.45 : 0.25));

    o[i * 4] = Math.round(weights[i] * 255);
    o[i * 4 + 1] = Math.round(Math.min(1, shade / 1.25) * 255);
    o[i * 4 + 2] = Math.round(coat * 255);
    o[i * 4 + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

interface PaintUniforms {
  uPaintMask: { value: THREE.Texture | null };
  uPaintA: { value: THREE.Color };
  uPaintB: { value: THREE.Color };
  uBoxMin: { value: THREE.Vector3 };
  uBoxMax: { value: THREE.Vector3 };
  uWheelFrontZ: { value: number };
  uWheelRearZ: { value: number };
  uWheelRadiusY: { value: number };
  uAspectZY: { value: number };
  uRimColor: { value: THREE.Color };
  uRimAmount: { value: number };
  uRimRoughness: { value: number };
  uRimMetalness: { value: number };
  uRimShadeBase: { value: number };
  uRimShadeGain: { value: number };
  uHasMask: { value: number };
}

const RIM_SETTINGS: Record<
  WheelFinish,
  { color: string; amount: number; roughness: number; metalness: number; shadeBase: number; shadeGain: number }
> = {
  silver: { color: '#e2e8f0', amount: 0.48, roughness: 0.16, metalness: 0.90, shadeBase: 0.50, shadeGain: 1.32 },
  anthracite: { color: '#2b303a', amount: 0.94, roughness: 0.24, metalness: 0.60, shadeBase: 0.36, shadeGain: 0.95 },
  black: { color: '#08090c', amount: 0.97, roughness: 0.26, metalness: 0.34, shadeBase: 0.28, shadeGain: 0.62 },
};

function injectPaintShader(material: THREE.MeshPhysicalMaterial, uniforms: PaintUniforms): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaintPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaintPos = position;');

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vPaintPos;
uniform sampler2D uPaintMask;
uniform vec3 uPaintA;
uniform vec3 uPaintB;
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform float uWheelFrontZ;
uniform float uWheelRearZ;
uniform float uWheelRadiusY;
uniform float uAspectZY;
uniform vec3 uRimColor;
uniform float uRimAmount;
uniform float uRimRoughness;
uniform float uRimMetalness;
uniform float uRimShadeBase;
uniform float uRimShadeGain;
uniform float uHasMask;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float tPaintMask = 0.0;
float tTireMask = 0.0;
float tRimMask = 0.0;
float tGlassMask = 0.0;
float tLightMask = 0.0;
{
  vec3 np = (vPaintPos - uBoxMin) / max(uBoxMax - uBoxMin, vec3(1e-4));
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float mxC = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
  float mnC = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
  float satC = (mxC - mnC) / max(mxC, 1e-4);
  float sideAbs = abs(np.x - 0.5) * 2.0;

  // True circular wheel masks in (z, y) side view — hugs only the actual tires & rims
  vec2 wf = vec2((np.z - uWheelFrontZ) * uAspectZY, np.y - uWheelRadiusY);
  vec2 wr = vec2((np.z - uWheelRearZ) * uAspectZY, np.y - uWheelRadiusY);
  float wDist = min(length(wf), length(wr)) / max(uWheelRadiusY, 0.05);
  float inWheel = (1.0 - smoothstep(0.92, 1.07, wDist)) * smoothstep(0.60, 0.72, sideAbs);
  float inRim = (1.0 - smoothstep(0.68, 0.80, wDist)) * smoothstep(0.62, 0.74, sideAbs);

  // Exclude rear taillights & front headlight glass explicitly from body paint recolouring
  float isRedLens = smoothstep(0.05, 0.16, diffuseColor.r - max(diffuseColor.g, diffuseColor.b)) * (1.0 - smoothstep(0.30, 0.44, np.z));
  float isFrontGlass = smoothstep(0.80, 0.92, np.z) * smoothstep(0.42, 0.68, lum) * (1.0 - smoothstep(0.10, 0.24, satC));
  tLightMask = clamp(max(isRedLens, isFrontGlass), 0.0, 1.0);

  if (uHasMask > 0.5) {
    vec4 pm = texture2D(uPaintMask, vMapUv);
    float rawMask = pm.r * (1.0 - inWheel * 0.98) * (1.0 - tLightMask * 0.95);
    // Keep roof & upper doors sleek without letting tinted paint smudge onto dark side windows
    float darkWindow = smoothstep(0.48, 0.58, np.y) * (1.0 - smoothstep(0.09, 0.19, lum)) * (1.0 - smoothstep(0.12, 0.24, satC));
    tPaintMask = clamp(rawMask * (1.0 - darkWindow * 0.95), 0.0, 1.0);

    // Tight normalised crease/AO shading so paint is liquid-smooth with crisp door lines
    float aoShade = clamp(pm.g * 1.25, 0.48, 1.10);
    // Elegant two-tone showroom gradient: rich primary low/rear → bright accent high/front
    float gt = smoothstep(0.14, 0.90, np.y * 0.72 + (1.0 - np.z) * 0.28);
    vec3 paintCol = mix(uPaintA, uPaintB, gt) * aoShade;
    diffuseColor.rgb = mix(diffuseColor.rgb, paintCol, tPaintMask);
  }

  // Deepen & clarify smoked laminated cabin glass
  tGlassMask = smoothstep(0.46, 0.56, np.y) * (1.0 - tPaintMask) * (1.0 - smoothstep(0.10, 0.22, satC)) * (1.0 - smoothstep(0.16, 0.34, lum));
  vec3 tintedGlass = mix(diffuseColor.rgb, vec3(0.018, 0.025, 0.036), 0.74);
  diffuseColor.rgb = mix(diffuseColor.rgb, tintedGlass, tGlassMask);

  // Give taillights a vibrant crisp ruby LED finish instead of muddy brown
  if (isRedLens > 0.08) {
    vec3 ruby = vec3(max(diffuseColor.r * 1.85, 0.36), diffuseColor.g * 0.38, diffuseColor.b * 0.38);
    diffuseColor.rgb = mix(diffuseColor.rgb, ruby, isRedLens * 0.90);
  }

  // Keep tires deep velvety neutral charcoal (blocks any baked blue/green bounce)
  tTireMask = inWheel * (1.0 - smoothstep(0.07, 0.15, lum));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.026 + lum * 0.30), tTireMask * 0.90);

  // Alloy rims — clean metallic finish inside exact circular spoke radius
  tRimMask = inRim * smoothstep(0.04, 0.14, lum) * (1.0 - smoothstep(0.28, 0.50, satC));
  vec3 rimCol = uRimColor * (uRimShadeBase + lum * uRimShadeGain);
  diffuseColor.rgb = mix(diffuseColor.rgb, rimCol, tRimMask * uRimAmount);
}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.22, tPaintMask);
roughnessFactor = mix(roughnessFactor, 0.05, tGlassMask);
roughnessFactor = mix(roughnessFactor, 0.07, tLightMask);
roughnessFactor = mix(roughnessFactor, 0.85, tTireMask);
roughnessFactor = mix(roughnessFactor, uRimRoughness, tRimMask);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.44, tPaintMask);
metalnessFactor = mix(metalnessFactor, 0.16, tGlassMask);
metalnessFactor = mix(metalnessFactor, 0.0, tTireMask);
metalnessFactor = mix(metalnessFactor, uRimMetalness, tRimMask);`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat *= (1.0 - tTireMask * 0.96) * (1.0 - tRimMask * 0.85);
#endif`
      );
  };
  material.customProgramCacheKey = () => 'telematik-paint-v5';
}

const gltfCache = new Map<string, Promise<THREE.Group>>();
const paintMaskCache = new Map<string, THREE.CanvasTexture | null>();

function loadScene(url: string): Promise<THREE.Group> {
  let p = gltfCache.get(url);
  if (!p) {
    p = loader.loadAsync(url).then((gltf) => gltf.scene);
    p.catch(() => gltfCache.delete(url));
    gltfCache.set(url, p);
  }
  return p;
}

function resolveUrl(relative: string): string {
  const base = (import.meta.env.BASE_URL as string | undefined) ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}${relative}`;
}

/**
 * Generates a square 512×512 soft ambient-occlusion contact shadow texture
 * (underbody core shadow + 4 exact wheel contact ovals). Because the radial
 * falloffs reach alpha 0 well inside the canvas borders, there are NEVER any
 * clipped rectangular edges under the car.
 */
function createFittedContactShadow(wheel: WheelProfile): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;

    // Wide soft ambient occlusion pool under the chassis
    g.save();
    g.translate(cx, cy);
    g.scale(1.0, 0.44);
    const bodyGrad = g.createRadialGradient(0, 0, 18, 0, 0, 215);
    bodyGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.80)');
    bodyGrad.addColorStop(0.42, 'rgba(0, 0, 0, 0.46)');
    bodyGrad.addColorStop(0.76, 'rgba(0, 0, 0, 0.14)');
    bodyGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
    g.fillStyle = bodyGrad;
    g.beginPath();
    g.arc(0, 0, 215, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // 4 crisp dark tire contact patches (car length runs along +X of plane)
    const carSpanPx = size * 0.68;
    const halfW = size * 0.145;
    const wxF = cx + (wheel.frontZ - 0.5) * carSpanPx;
    const wxR = cx + (wheel.rearZ - 0.5) * carSpanPx;
    for (const wx of [wxF, wxR]) {
      for (const wy of [cy - halfW, cy + halfW]) {
        g.save();
        g.translate(wx, wy);
        g.scale(1.0, 0.62);
        const tg = g.createRadialGradient(0, 0, 2, 0, 0, 38);
        tg.addColorStop(0.0, 'rgba(0, 0, 0, 0.86)');
        tg.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
        tg.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
        g.fillStyle = tg;
        g.beginPath();
        g.arc(0, 0, 38, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export async function createGlbCar(
  template: CarBodyTemplate,
  target: GlbTargetSize
): Promise<GlbCar> {
  const url = resolveUrl(CAR_GLB_FILES[template]);
  const source = await loadScene(url);
  const model = source.clone(true);
  const wheel = WHEEL_PROFILES[template];

  const ownedMaterials: THREE.MeshPhysicalMaterial[] = [];

  const uniforms: PaintUniforms = {
    uPaintMask: { value: null },
    uPaintA: { value: new THREE.Color('#888888') },
    uPaintB: { value: new THREE.Color('#888888') },
    uBoxMin: { value: new THREE.Vector3() },
    uBoxMax: { value: new THREE.Vector3(1, 1, 1) },
    uWheelFrontZ: { value: wheel.frontZ },
    uWheelRearZ: { value: wheel.rearZ },
    uWheelRadiusY: { value: wheel.radiusY },
    uAspectZY: { value: wheel.aspectZY },
    uRimColor: { value: new THREE.Color('#e2e8f0') },
    uRimAmount: { value: 0.48 },
    uRimRoughness: { value: 0.16 },
    uRimMetalness: { value: 0.90 },
    uRimShadeBase: { value: 0.50 },
    uRimShadeGain: { value: 1.32 },
    uHasMask: { value: 0 },
  };

  const box = new THREE.Box3().setFromObject(model);
  const localBox = new THREE.Box3();
  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) localBox.union(obj.geometry.boundingBox);
    }
  });
  uniforms.uBoxMin.value.copy(localBox.min);
  uniforms.uBoxMax.value.copy(localBox.max);

  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const next = mats.map((m) => {
      const srcMat = m as THREE.MeshStandardMaterial;
      let maskTexture: THREE.CanvasTexture | null = null;
      if (srcMat.map) {
        srcMat.map.anisotropy = 8;
        if (paintMaskCache.has(url)) {
          maskTexture = paintMaskCache.get(url) ?? null;
        } else {
          const image = srcMat.map.image as
            | (CanvasImageSource & { width: number; height: number })
            | undefined;
          maskTexture = image ? buildPaintMask(image) : null;
          paintMaskCache.set(url, maskTexture);
        }
        if (maskTexture) {
          uniforms.uPaintMask.value = maskTexture;
          uniforms.uHasMask.value = 1;
        }
      }

      const phys = new THREE.MeshPhysicalMaterial({
        color: srcMat.color.clone(),
        map: srcMat.map,
        normalMap: srcMat.normalMap,
        normalScale: srcMat.normalScale.clone().multiplyScalar(0.85),
        roughnessMap: srcMat.roughnessMap,
        metalnessMap: srcMat.metalnessMap,
        roughness: srcMat.roughness,
        metalness: srcMat.metalness,
        aoMap: srcMat.aoMap,
        aoMapIntensity: srcMat.aoMapIntensity,
        emissive: srcMat.emissive.clone(),
        emissiveMap: srcMat.emissiveMap,
        emissiveIntensity: srcMat.emissiveIntensity,
        clearcoat: maskTexture ? 0.95 : 0.42,
        clearcoatRoughness: 0.095,
        clearcoatMap: maskTexture,
        envMapIntensity: 1.32,
      });

      if (phys.map) {
        injectPaintShader(phys, uniforms);
      }
      ownedMaterials.push(phys);
      return phys;
    });
    obj.material = Array.isArray(obj.material) ? next : next[0];
  });

  // Normalise: centre on the floor, face +X, fit to requested dimensions (50 % towards exact)
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  model.position.set(-centre.x, -box.min.y, -centre.z);

  const uniform = target.length / size.z;
  const soft = (exact: number) => uniform * Math.pow(exact / uniform, 0.5);
  const sx = soft(target.width / size.x); // model X = width
  const sy = soft(target.height / size.y);
  const sz = uniform;

  const inner = new THREE.Group();
  inner.add(model);
  inner.scale.set(sx, sy, sz);
  inner.rotation.y = Math.PI / 2; // +Z (model front) → +X (scene front)

  const group = new THREE.Group();
  group.add(inner);

  const shadowTex = createFittedContactShadow(wheel);
  const shadowSize = target.length * 1.46;
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(shadowSize, shadowSize),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  shadowPlane.renderOrder = 2;
  group.add(shadowPlane);

  return {
    group,
    setPaint: (primaryHex, secondaryHex) => {
      uniforms.uPaintA.value.set(primaryHex);
      uniforms.uPaintB.value.set(secondaryHex);
    },
    setWheelFinish: (finish) => {
      const s = RIM_SETTINGS[finish];
      uniforms.uRimColor.value.set(s.color);
      uniforms.uRimAmount.value = s.amount;
      uniforms.uRimRoughness.value = s.roughness;
      uniforms.uRimMetalness.value = s.metalness;
      uniforms.uRimShadeBase.value = s.shadeBase;
      uniforms.uRimShadeGain.value = s.shadeGain;
    },
    dispose: () => {
      ownedMaterials.forEach((m) => m.dispose());
      shadowTex.dispose();
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
    },
  };
}
