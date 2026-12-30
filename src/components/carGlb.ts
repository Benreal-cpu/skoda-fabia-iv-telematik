import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CarBodyTemplate, WheelFinish } from '../types';

/**
 * Bundled, fully offline photoreal-PBR car meshes (CC0, ~20k triangles each,
 * base colour + metal/roughness + normal maps). Each file faces +Z, Y is up.
 * Paint colour, two-tone gradient and rim finish are applied live in a shader
 * on top of an automatically derived "paint mask" – no re-download, no rebuild.
 */
export const CAR_GLB_FILES: Record<CarBodyTemplate, string> = {
  hatchback: 'models/car-hatchback.glb',
  combi: 'models/car-combi.glb',
  sedan: 'models/car-sedan.glb',
  suv: 'models/car-suv.glb',
  coupe: 'models/car-coupe.glb',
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
 * Derives a per-texel paint mask from the baked base-colour texture:
 *  R = paint weight, G = encoded (sqrt) linear shading relative to the average paint brightness.
 * The dominant saturated hue of the texture is treated as "the paint".
 */
function buildPaintMask(image: CanvasImageSource & { width: number; height: number }): THREE.CanvasTexture | null {
  const maxSize = 1024;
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
    if (s > 0.28 && mx > 0.2) hist[Math.min(71, Math.floor(hue / 5))] += s * mx;
  }

  let peak = 0;
  let peakVal = 0;
  let total = 0;
  for (let k = 0; k < 72; k++) {
    // smooth over neighbouring bins
    const v = hist[k] * 2 + hist[(k + 71) % 72] + hist[(k + 1) % 72];
    total += hist[k];
    if (v > peakVal) {
      peakVal = v;
      peak = k;
    }
  }
  if (total < n * 0.004) return null;
  const paintHue = peak * 5 + 2.5;

  const weights = new Float32Array(n);
  const lin = new Float32Array(n);
  let wSum = 0;
  let yWeighted = 0;
  for (let i = 0; i < n; i++) {
    const s = sats[i];
    const v = vals[i];
    let dh = Math.abs(hues[i] - paintHue);
    if (dh > 180) dh = 360 - dh;
    // Catch painted body panels including bright metallic sky reflections, while keeping dark tires/glass/grilles out
    const hueOk = Math.max(
      1 - smoothstep(28, 52, dh),
      smoothstep(0.45, 0.72, v) * (1 - smoothstep(0.08, 0.16, s))
    );
    const satOk = smoothstep(0.085, 0.23, s);
    const valOk = smoothstep(0.15, 0.28, v);
    const wgt = satOk * valOk * hueOk;
    weights[i] = wgt;
    const y =
      0.2126 * SRGB_TO_LINEAR[d[i * 4]] +
      0.7152 * SRGB_TO_LINEAR[d[i * 4 + 1]] +
      0.0722 * SRGB_TO_LINEAR[d[i * 4 + 2]];
    lin[i] = y;
    wSum += wgt;
    yWeighted += wgt * y;
  }
  if (wSum < n * 0.004) return null;
  const yRef = Math.max(1e-4, yWeighted / wSum);

  const out = ctx.createImageData(w, h);
  const o = out.data;
  for (let i = 0; i < n; i++) {
    const rawShade = lin[i] / yRef;
    // Soft-compress bright baked highlights so new paint colours remain rich instead of washing out
    const shade = Math.min(2.2, rawShade / (1 + 0.42 * Math.max(0, rawShade - 0.85)));
    o[i * 4] = Math.round(weights[i] * 255);
    o[i * 4 + 1] = Math.round(Math.sqrt(shade / 4) * 255);
    o[i * 4 + 2] = 0;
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
  uRimColor: { value: THREE.Color };
  uRimAmount: { value: number };
  uHasMask: { value: number };
}

const RIM_SETTINGS: Record<WheelFinish, { color: string; amount: number }> = {
  silver: { color: '#ffffff', amount: 0 },
  anthracite: { color: '#3b4049', amount: 0.9 },
  black: { color: '#101216', amount: 0.95 },
};

function injectPaintShader(material: THREE.MeshStandardMaterial, uniforms: PaintUniforms): void {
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
uniform vec3 uRimColor;
uniform float uRimAmount;
uniform float uHasMask;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 np = (vPaintPos - uBoxMin) / max(uBoxMax - uBoxMin, vec3(1e-4));
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float sideAbs = abs(np.x - 0.5) * 2.0;

  // Approximate front & rear wheel volumes (in normalised model coordinates) to block paint bleed on tires/rims
  float wheelBandFront = 1.0 - smoothstep(0.095, 0.145, abs(np.z - 0.775));
  float wheelBandRear = 1.0 - smoothstep(0.095, 0.145, abs(np.z - 0.215));
  float wheelZone = max(wheelBandFront, wheelBandRear) * (1.0 - smoothstep(0.32, 0.44, np.y)) * smoothstep(0.64, 0.78, sideAbs);

  if (uHasMask > 0.5) {
    vec4 pm = texture2D(uPaintMask, vMapUv);
    float mask = pm.r * (1.0 - wheelZone * 0.96);
    float shade = clamp(pm.g * pm.g * 4.0, 0.28, 1.45);
    float gt = smoothstep(0.16, 0.92, np.y * 0.68 + (1.0 - np.z) * 0.32);
    vec3 paintCol = mix(uPaintA, uPaintB, gt) * shade;
    diffuseColor.rgb = mix(diffuseColor.rgb, paintCol, mask);
  }

  // Keep dark tires clean neutral charcoal even if original texture had slight colour bounce
  if (wheelZone > 0.15) {
    float tireMask = wheelZone * (1.0 - smoothstep(0.05, 0.14, lum));
    vec3 neutralTire = vec3(lum * 0.92);
    diffuseColor.rgb = mix(diffuseColor.rgb, neutralTire, tireMask * 0.85);
  }

  if (uRimAmount > 0.001) {
    float mx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
    float mn = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
    float sat = (mx - mn) / max(mx, 1e-4);
    float rim = smoothstep(0.11, 0.28, lum) * (1.0 - smoothstep(0.14, 0.32, sat)) * wheelZone;
    vec3 rimCol = uRimColor * (0.45 + lum * 1.45);
    diffuseColor.rgb = mix(diffuseColor.rgb, rimCol, rim * uRimAmount);
  }
}`
      );
  };
  material.customProgramCacheKey = () => 'telematik-paint-v2';
}

const gltfCache = new Map<string, Promise<THREE.Group>>();
const paintMaskCache = new Map<string, THREE.CanvasTexture | null>();

function loadScene(url: string): Promise<THREE.Group> {
  let p = gltfCache.get(url);
  if (!p) {
    p = loader.loadAsync(url).then((gltf) => gltf.scene);
    // allow retry after a failed load
    p.catch(() => gltfCache.delete(url));
    gltfCache.set(url, p);
  }
  return p;
}

function resolveUrl(relative: string): string {
  const base = (import.meta.env.BASE_URL as string | undefined) ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}${relative}`;
}

export async function createGlbCar(
  template: CarBodyTemplate,
  target: GlbTargetSize
): Promise<GlbCar> {
  const url = resolveUrl(CAR_GLB_FILES[template]);
  const source = await loadScene(url);
  const model = source.clone(true);

  // clone materials so each instance owns its uniform bindings without mutating cached textures/geometries
  const ownedMaterials: THREE.MeshPhysicalMaterial[] = [];

  const uniforms: PaintUniforms = {
    uPaintMask: { value: null },
    uPaintA: { value: new THREE.Color('#888888') },
    uPaintB: { value: new THREE.Color('#888888') },
    uBoxMin: { value: new THREE.Vector3() },
    uBoxMax: { value: new THREE.Vector3(1, 1, 1) },
    uRimColor: { value: new THREE.Color('#ffffff') },
    uRimAmount: { value: 0 },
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
        normalScale: srcMat.normalScale.clone(),
        roughnessMap: srcMat.roughnessMap,
        metalnessMap: srcMat.metalnessMap,
        roughness: srcMat.roughness,
        metalness: srcMat.metalness,
        aoMap: srcMat.aoMap,
        aoMapIntensity: srcMat.aoMapIntensity,
        emissive: srcMat.emissive.clone(),
        emissiveMap: srcMat.emissiveMap,
        emissiveIntensity: srcMat.emissiveIntensity,
        clearcoat: maskTexture ? 0.92 : 0.35,
        clearcoatRoughness: 0.11,
        clearcoatMap: maskTexture,
        envMapIntensity: 1.25,
      });

      if (phys.map) {
        injectPaintShader(phys, uniforms);
      }
      ownedMaterials.push(phys);
      return phys;
    });
    obj.material = Array.isArray(obj.material) ? next : next[0];
  });

  // normalise: centre on the floor, face +X, fit to requested dimensions (50 % towards exact)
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

  const shadowTex = new THREE.CanvasTexture(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const g = c.getContext('2d');
      if (g) {
        const grad = g.createRadialGradient(128, 64, 10, 128, 64, 124);
        grad.addColorStop(0, 'rgba(0,0,0,0.82)');
        grad.addColorStop(0.55, 'rgba(0,0,0,0.42)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 256, 128);
      }
      return c;
    })()
  );
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(target.length * 1.22, target.width * 1.42),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.01;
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
    },
    dispose: () => {
      ownedMaterials.forEach((m) => m.dispose());
      shadowTex.dispose();
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
    },
  };
}

