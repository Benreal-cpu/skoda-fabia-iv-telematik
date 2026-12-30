import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CarBodyTemplate, VehicleDimensionsMm, WheelFinish } from '../types';
import { createGlbCar, type GlbCar } from './carGlb';

export type CameraPreset = 'hero' | 'front' | 'side' | 'rear' | 'top';
export type StudioMood = 'cool' | 'warm' | 'night';

interface CarModel3DProps {
  template: CarBodyTemplate;
  paintColorHex: string;
  paintGradientHex?: string;
  wheelFinish: WheelFinish;
  dimensionsMm?: VehicleDimensionsMm;
  height?: number;
  showStudioControls?: boolean;
}

interface BodyTemplateSpec {
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  wheelRadius: number;
  clearance: number;
  beltRatio: number;
  hoodTipX: number; // normalized [-0.5 .. 0.5]
  windshieldBotX: number;
  windshieldTopX: number;
  roofPeakX: number;
  roofRearX: number;
  tailWindowBotX: number;
  noseHeightRatio: number;
  hoodSlopeRatio: number;
  tailHeightRatio: number;
  cabinNarrowing: number;
  hasRoofRails: boolean;
  hasSpoiler: boolean;
  frontOverhangBias: number; // shifts wheelbase slightly rear/front
}

function getSpec(template: CarBodyTemplate, dims?: VehicleDimensionsMm): BodyTemplateSpec {
  const base: Record<CarBodyTemplate, BodyTemplateSpec> = {
    hatchback: {
      length: 4.14,
      width: 1.8,
      height: 1.46,
      wheelbase: 2.56,
      wheelRadius: 0.335,
      clearance: 0.16,
      beltRatio: 0.62,
      hoodTipX: 0.495,
      windshieldBotX: 0.23,
      windshieldTopX: 0.04,
      roofPeakX: -0.06,
      roofRearX: -0.35,
      tailWindowBotX: -0.455,
      noseHeightRatio: 0.44,
      hoodSlopeRatio: 0.57,
      tailHeightRatio: 0.58,
      cabinNarrowing: 0.2,
      hasRoofRails: false,
      hasSpoiler: true,
      frontOverhangBias: 0.02,
    },
    combi: {
      length: 4.62,
      width: 1.83,
      height: 1.47,
      wheelbase: 2.69,
      wheelRadius: 0.345,
      clearance: 0.16,
      beltRatio: 0.61,
      hoodTipX: 0.495,
      windshieldBotX: 0.235,
      windshieldTopX: 0.065,
      roofPeakX: -0.06,
      roofRearX: -0.405,
      tailWindowBotX: -0.47,
      noseHeightRatio: 0.43,
      hoodSlopeRatio: 0.56,
      tailHeightRatio: 0.59,
      cabinNarrowing: 0.2,
      hasRoofRails: true,
      hasSpoiler: true,
      frontOverhangBias: 0.03,
    },
    sedan: {
      length: 4.62,
      width: 1.83,
      height: 1.43,
      wheelbase: 2.75,
      wheelRadius: 0.345,
      clearance: 0.15,
      beltRatio: 0.62,
      hoodTipX: 0.495,
      windshieldBotX: 0.225,
      windshieldTopX: 0.055,
      roofPeakX: -0.03,
      roofRearX: -0.175,
      tailWindowBotX: -0.35,
      noseHeightRatio: 0.42,
      hoodSlopeRatio: 0.55,
      tailHeightRatio: 0.59,
      cabinNarrowing: 0.22,
      hasRoofRails: false,
      hasSpoiler: true,
      frontOverhangBias: 0.03,
    },
    suv: {
      length: 4.38,
      width: 1.89,
      height: 1.63,
      wheelbase: 2.66,
      wheelRadius: 0.39,
      clearance: 0.23,
      beltRatio: 0.64,
      hoodTipX: 0.495,
      windshieldBotX: 0.23,
      windshieldTopX: 0.055,
      roofPeakX: -0.08,
      roofRearX: -0.37,
      tailWindowBotX: -0.46,
      noseHeightRatio: 0.49,
      hoodSlopeRatio: 0.62,
      tailHeightRatio: 0.62,
      cabinNarrowing: 0.19,
      hasRoofRails: true,
      hasSpoiler: true,
      frontOverhangBias: 0.02,
    },
    coupe: {
      length: 4.56,
      width: 1.89,
      height: 1.32,
      wheelbase: 2.74,
      wheelRadius: 0.355,
      clearance: 0.135,
      beltRatio: 0.64,
      hoodTipX: 0.495,
      windshieldBotX: 0.195,
      windshieldTopX: 0.02,
      roofPeakX: -0.06,
      roofRearX: -0.18,
      tailWindowBotX: -0.39,
      noseHeightRatio: 0.38,
      hoodSlopeRatio: 0.55,
      tailHeightRatio: 0.6,
      cabinNarrowing: 0.24,
      hasRoofRails: false,
      hasSpoiler: true,
      frontOverhangBias: 0.04,
    },
  };

  const s = { ...base[template] };
  if (dims) {
    if (dims.lengthMm && dims.lengthMm >= 3200 && dims.lengthMm <= 5400) {
      s.length = dims.lengthMm / 1000;
    }
    if (dims.widthMm && dims.widthMm >= 1550 && dims.widthMm <= 2120) {
      s.width = dims.widthMm / 1000;
    }
    if (dims.heightMm && dims.heightMm >= 1200 && dims.heightMm <= 2050) {
      s.height = dims.heightMm / 1000;
    }
    if (dims.wheelbaseMm && dims.wheelbaseMm >= 2100 && dims.wheelbaseMm <= 3400) {
      s.wheelbase = Math.min(s.length - 1.15, dims.wheelbaseMm / 1000);
    }
  }
  return s;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Generates a high-contrast showroom softbox environment map so clearcoat &
 * metallic gradient paint get crisp, silky light sweeps across every panel.
 */
function createStudioEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep neutral studio cyclorama with strong dark/light horizon contrast
    const bg = ctx.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0.0, '#0b0e14');
    bg.addColorStop(0.22, '#1d2430');
    bg.addColorStop(0.42, '#2d3748');
    bg.addColorStop(0.49, '#080b10');
    bg.addColorStop(0.56, '#0d1118');
    bg.addColorStop(0.76, '#141922');
    bg.addColorStop(1.0, '#06080b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 512);

    // Primary long overhead softbox lightbar (pure cool-white)
    const drawStrip = (x: number, y: number, w: number, h: number, peak: number) => {
      const sg = ctx.createLinearGradient(x, y, x + w, y);
      sg.addColorStop(0.0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.14, `rgba(241,245,249,${peak * 0.85})`);
      sg.addColorStop(0.5, `rgba(255,255,255,${peak})`);
      sg.addColorStop(0.86, `rgba(241,245,249,${peak * 0.85})`);
      sg.addColorStop(1.0, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, w, h);
    };

    // Twin overhead LED studio ceiling strips (creamy silky sheen without blowing out flat roofs)
    drawStrip(80, 46, 864, 48, 0.72);
    drawStrip(130, 122, 764, 34, 0.60);

    // Side horizon accent ribbons (silky liquid reflection along doors & beltline)
    drawStrip(20, 212, 420, 20, 0.72);
    drawStrip(580, 208, 420, 20, 0.68);

    // Subtle crisp lower bounce rim strip to catch side-skirt creases
    drawStrip(160, 286, 704, 12, 0.28);

    // Overhead central skylight glow
    const dome = ctx.createRadialGradient(512, 92, 16, 512, 92, 270);
    dome.addColorStop(0, 'rgba(248,250,252,0.28)');
    dome.addColorStop(1, 'rgba(248,250,252,0)');
    ctx.fillStyle = dome;
    ctx.fillRect(220, 0, 584, 260);
  }

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(equirect).texture;
  equirect.dispose();
  pmrem.dispose();
  return env;
}

/**
 * Generates a soft ambient occlusion contact shadow texture on a square canvas
 * so the radial gradient reaches zero alpha well before the edges.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(1, 0.55);
    const g = ctx.createRadialGradient(0, 0, 12, 0, 0, 118);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Evaluates beltline (lower glass edge) and roof height at normalized u ∈ [-0.5, 0.5].
 * +u is FRONT (+X), -u is REAR (-X).
 */
function evalDeckAndRoof(u: number, s: BodyTemplateSpec): {
  bottomY: number;
  beltY: number;
  roofY: number;
  halfW: number;
  roofHalfW: number;
  isGlassZone: number;
} {
  const H = s.height;
  const baseClear = s.clearance;

  // Nose & tail bottom lift for bumper approach/departure angles
  const frontLift = smoothstep(0.32, 0.5, u) * 0.08;
  const rearLift = smoothstep(-0.34, -0.5, u) * 0.095;
  const bottomY = baseClear + frontLift + rearLift;

  // Plan-view graceful taper (nose narrows nicely, rear slightly narrower, wide haunches over axles)
  const noseTaper = 1 - Math.pow(smoothstep(0.28, 0.5, u), 1.85) * 0.27;
  const tailTaper = 1 - Math.pow(smoothstep(-0.28, -0.5, u), 1.85) * 0.19;
  const frontAxleU = (s.wheelbase * 0.5) / s.length + s.frontOverhangBias;
  const rearAxleU = -(s.wheelbase * 0.5) / s.length + s.frontOverhangBias;
  const fenderFlareF = Math.exp(-Math.pow((u - frontAxleU) / 0.11, 2)) * 0.036;
  const fenderFlareR = Math.exp(-Math.pow((u - rearAxleU) / 0.11, 2)) * 0.044;
  const halfW = (s.width * 0.5) * noseTaper * tailTaper + fenderFlareF + fenderFlareR;

  // Shoulder/beltline height rises slightly from front fender to rear quarter
  const beltBase = H * s.beltRatio;
  let beltY = beltBase;
  if (u > s.windshieldBotX) {
    const tHood = (u - s.windshieldBotX) / (s.hoodTipX - s.windshieldBotX);
    beltY = THREE.MathUtils.lerp(H * s.hoodSlopeRatio, H * s.noseHeightRatio, Math.pow(clamp(tHood, 0, 1), 1.45));
    if (u > 0.44) {
      beltY -= smoothstep(0.44, 0.5, u) * H * 0.14;
    }
  } else if (u < s.tailWindowBotX) {
    const tTail = (s.tailWindowBotX - u) / (0.5 + s.tailWindowBotX);
    beltY = THREE.MathUtils.lerp(H * s.tailHeightRatio, H * 0.41, Math.pow(clamp(tTail, 0, 1), 1.5));
  } else {
    // Sleek dynamic upward wedge beltline from A-pillar to C-pillar
    const wedge = smoothstep(s.windshieldBotX, s.tailWindowBotX, u);
    beltY = THREE.MathUtils.lerp(H * s.hoodSlopeRatio, H * s.tailHeightRatio, wedge);
  }

  // Upper roofline / hood profile (smooth Catmull-like curve across stations)
  let roofY = beltY;
  let isGlassZone = 0;

  if (u >= s.windshieldBotX) {
    // Sculpted hood curving down to rounded front bumper
    roofY = beltY + smoothstep(0.47, 0.25, u) * 0.055;
  } else if (u >= s.windshieldTopX) {
    // Raked windshield
    const tw = smoothstep(s.windshieldBotX, s.windshieldTopX, u);
    roofY = THREE.MathUtils.lerp(H * s.hoodSlopeRatio, H * 0.965, tw);
    isGlassZone = 1;
  } else if (u >= s.roofRearX) {
    // Arched roof crown
    const tr = (u - s.roofRearX) / (s.windshieldTopX - s.roofRearX);
    const arch = Math.sin(clamp(tr, 0, 1) * Math.PI) * 0.045;
    roofY = H * 0.955 + arch;
    isGlassZone = 1;
  } else if (u >= s.tailWindowBotX) {
    // Raked rear hatch / coupe / sedan backlight
    const tb = smoothstep(s.roofRearX, s.tailWindowBotX, u);
    roofY = THREE.MathUtils.lerp(H * 0.95, H * s.tailHeightRatio + 0.04, tb);
    isGlassZone = 1;
  } else {
    // Rear deck / trunk lip tapering gracefully down to bumper
    roofY = beltY + smoothstep(-0.495, s.tailWindowBotX, u) * 0.04;
  }

  const roofHalfW = halfW - s.cabinNarrowing * (0.45 + 0.55 * isGlassZone);
  return { bottomY, beltY, roofY, halfW, roofHalfW, isGlassZone };
}

/**
 * Builds the continuous sculpted metallic lower body + hood + fenders + bumpers
 * as a vertex-colored lofted BufferGeometry with smooth wheel arch cutouts and
 * gorgeous two-tone gradient paint!
 */
function buildSculptedBodyMesh(
  s: BodyTemplateSpec,
  primaryHex: string,
  gradientHex: string
): THREE.Mesh {
  const c1 = new THREE.Color(primaryHex);
  const c2 = new THREE.Color(gradientHex);
  const cDark = c1.clone().multiplyScalar(0.45);
  const cTmp = new THREE.Color();

  const frontAxleX = s.wheelbase * 0.5 + s.frontOverhangBias * s.length;
  const rearAxleX = -s.wheelbase * 0.5 + s.frontOverhangBias * s.length;
  const archR = s.wheelRadius + 0.055;

  const xCount = 60;
  const ringCount = 34; // half-profile mirrored + smooth roof/hood center

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= xCount; i++) {
    // Cosine spacing bunches stations near nose & tail for silky bumper rounding!
    const t = i / xCount;
    const uCos = -0.5 * Math.cos(t * Math.PI); // -0.5 (rear) .. +0.5 (front)
    const x = uCos * s.length;

    const endRound = Math.sin(clamp(t, 0.0001, 0.9999) * Math.PI);
    const capScale = Math.pow(endRound, 0.22);

    const { bottomY, beltY, halfW } = evalDeckAndRoof(uCos, s);

    // Wheel arch lift so body curves crisply ABOVE the tires instead of intersecting them
    const dFront = Math.abs(x - frontAxleX);
    const dRear = Math.abs(x - rearAxleX);
    const liftF = dFront < archR ? Math.sqrt(Math.max(0, archR * archR - dFront * dFront)) * 0.88 : 0;
    const liftR = dRear < archR ? Math.sqrt(Math.max(0, archR * archR - dRear * dRear)) * 0.88 : 0;
    const archLift = Math.max(liftF, liftR);

    // Side body crown & crease coordinates
    const deckY = uCos > s.windshieldBotX
      ? evalDeckAndRoof(uCos, s).roofY
      : uCos < s.tailWindowBotX
        ? evalDeckAndRoof(uCos, s).roofY
        : beltY + 0.015;

    const effBottom = Math.min(beltY - 0.14, bottomY + archLift * 0.12);
    const sideBottom = Math.min(beltY - 0.04, bottomY + archLift);
    const effHalfW = halfW * capScale;

    // Power dome sculpting on hood
    const hoodZone = smoothstep(s.windshieldBotX, s.windshieldBotX + 0.06, uCos) * (1 - smoothstep(0.45, 0.5, uCos));
    const rearDeckZone = smoothstep(s.tailWindowBotX - 0.01, s.tailWindowBotX - 0.06, uCos) * (1 - smoothstep(-0.46, -0.5, uCos));

    for (let j = 0; j < ringCount; j++) {
      // theta goes from 0 (center bottom) -> PI/2 (right flank) -> PI (center top) -> 3PI/2 (left flank) -> 2PI
      const theta = (j / ringCount) * Math.PI * 2;
      const sinT = Math.sin(theta); // +right, -left
      const sideSign = sinT >= 0 ? 1 : -1;
      const absSide = Math.abs(sinT);
      const cosT = -Math.cos(theta); // -1 bottom, 0 flank, +1 top

      let z = 0;
      let y = 0;

      if (cosT < -0.55) {
        // Underbody pan
        const bFrac = clamp((cosT + 1) / 0.45, 0, 1);
        z = sideSign * effHalfW * (0.86 * bFrac);
        y = effBottom;
      } else if (cosT < 0.55) {
        // Sculpted side flank with subtle lower rocker pinch + crisp shoulder crease!
        const sFrac = (cosT + 0.55) / 1.1; // 0 = bottom rocker, 1 = beltline shoulder
        const bulge = Math.sin(sFrac * Math.PI) * 0.062;
        const crease = Math.exp(-Math.pow((sFrac - 0.72) / 0.09, 2)) * 0.026;
        const tumble = sFrac > 0.65 ? (sFrac - 0.65) * 0.14 : 0;
        const wellRecess = archLift > 0.04 ? Math.max(0, 1 - sFrac * 1.45) * 0.12 : 0;
        z = sideSign * effHalfW * (0.9 + bulge + crease - tumble - wellRecess);
        y = THREE.MathUtils.lerp(sideBottom, beltY, sFrac);
      } else {
        // Hood / deck / inner floor top
        const tFrac = clamp((1 - cosT) / 0.45, 0, 1); // 0 = centerline, 1 = shoulder edge
        const edgeW = effHalfW * (0.86 - 0.02 * (hoodZone + rearDeckZone));
        z = sideSign * edgeW * Math.pow(tFrac, 0.92);
        const dome = (1 - tFrac * tFrac) * 0.048 * (0.5 + 0.5 * hoodZone);
        const ridge = Math.exp(-Math.pow((tFrac - 0.52) / 0.11, 2)) * 0.02 * hoodZone;
        const innerDip =
          uCos < s.windshieldBotX && uCos > s.tailWindowBotX
            ? -(1 - smoothstep(0.68, 0.92, tFrac)) * 0.055
            : 0;
        y = THREE.MathUtils.lerp(deckY + dome + ridge + innerDip, beltY, Math.pow(tFrac, 2.2));
      }

      // Close tips smoothly
      if (i === 0 || i === xCount) {
        z = 0;
        y = THREE.MathUtils.lerp(bottomY + 0.12, beltY - 0.04, 0.5);
      }

      positions.push(x, y, z);

      // Silky Multi-Stop Gradient Paint:
      // Lower sills deeper -> mid-flanks primary color -> upper shoulder/hood sweeps diagonally into gradientHex!
      const hNorm = clamp((y - s.clearance) / (s.height * 0.72), 0, 1);
      const lNorm = clamp(uCos + 0.5, 0, 1);
      const diagGrad = clamp(hNorm * 0.68 + (1 - lNorm) * 0.42 - 0.08, 0, 1);

      if (cosT < -0.5) {
        cTmp.copy(cDark).multiplyScalar(0.55);
      } else if (hNorm < 0.22) {
        cTmp.lerpColors(cDark, c1, hNorm / 0.22);
      } else {
        cTmp.lerpColors(c1, c2, smoothstep(0.22, 0.95, diagGrad));
      }

      // Subtle glossy highlight boost along shoulder crease
      if (cosT > 0.12 && cosT < 0.5 && absSide > 0.7) {
        cTmp.offsetHSL(0, 0.04, 0.045);
      }
      colors.push(cTmp.r, cTmp.g, cTmp.b);
    }
  }

  for (let i = 0; i < xCount; i++) {
    for (let j = 0; j < ringCount; j++) {
      const nextJ = (j + 1) % ringCount;
      const a = i * ringCount + j;
      const b = (i + 1) * ringCount + j;
      const c = (i + 1) * ringCount + nextJ;
      const d = i * ringCount + nextJ;
      indices.push(a, b, c);
      indices.push(a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.68,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    iridescence: 0.28,
    iridescenceIOR: 1.38,
    envMapIntensity: 1.5,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds the sleek curved greenhouse (tumblehome tinted glass shell + painted roof panel + pillars).
 */
function buildGreenhouseAndRoof(
  s: BodyTemplateSpec,
  paintHex: string,
  gradientHex: string
): THREE.Group {
  const g = new THREE.Group();
  const c1 = new THREE.Color(paintHex);
  const c2 = new THREE.Color(gradientHex);

  const uStart = s.tailWindowBotX + 0.005;
  const uEnd = s.windshieldBotX - 0.005;
  const xCount = 32;
  const ringCount = 26;

  // 1. Glossy tinted curved glass greenhouse shell
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  for (let i = 0; i <= xCount; i++) {
    const t = i / xCount;
    const u = THREE.MathUtils.lerp(uStart, uEnd, t);
    const x = u * s.length;
    const bodyT = clamp(Math.acos(clamp(-2 * u, -1, 1)) / Math.PI, 0.001, 0.999);
    const capScale = Math.pow(Math.sin(bodyT * Math.PI), 0.22);
    const { beltY, roofY, halfW, roofHalfW } = evalDeckAndRoof(u, s);
    const botY = beltY - 0.02;
    const topY = Math.max(botY + 0.05, roofY - 0.02);
    const botW = halfW * capScale * 0.855;
    const topW = Math.max(0.42, roofHalfW * capScale * 0.94);

    for (let j = 0; j < ringCount; j++) {
      const frac = j / (ringCount - 1); // 0 = left base, 0.5 = roof center, 1 = right base
      const sym = (frac - 0.5) * 2; // -1 .. +1
      const absSym = Math.abs(sym);
      const sideSign = sym >= 0 ? 1 : -1;

      const archSide = smoothstep(0.32, 0.98, absSym);
      const z = sideSign * (absSym < 0.45 ? topW * (absSym / 0.45) : THREE.MathUtils.lerp(topW, botW, smoothstep(0.45, 1, absSym)));
      const y = THREE.MathUtils.lerp(topY + (1 - absSym * absSym) * 0.028, botY, Math.pow(archSide, 1.35));

      pos.push(x, y, z);

      // Rich sky-to-obsidian tinted automotive glass gradient
      const gTint = clamp((y - botY) / Math.max(0.2, s.height - botY), 0, 1);
      const gc = new THREE.Color('#0a1019').lerp(new THREE.Color('#324663'), gTint * 0.85);
      col.push(gc.r, gc.g, gc.b);
    }
  }

  for (let i = 0; i < xCount; i++) {
    for (let j = 0; j < ringCount - 1; j++) {
      const a = i * ringCount + j;
      const b = (i + 1) * ringCount + j;
      const c = (i + 1) * ringCount + j + 1;
      const d = i * ringCount + j + 1;
      idx.push(a, c, b);
      idx.push(a, d, c);
    }
  }

  const glassGeo = new THREE.BufferGeometry();
  glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  glassGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  glassGeo.setIndex(idx);
  glassGeo.computeVertexNormals();

  const glassMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.3,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    envMapIntensity: 2.0,
  });
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  g.add(glassMesh);

  // 2. Sculpted metallic gradient roof cap sitting atop the cabin
  const roofPos: number[] = [];
  const roofCol: number[] = [];
  const roofIdx: number[] = [];
  const rxCount = 18;
  const rzCount = 16;

  for (let i = 0; i <= rxCount; i++) {
    const t = i / rxCount;
    const u = THREE.MathUtils.lerp(s.roofRearX + 0.004, s.windshieldTopX - 0.004, t);
    const x = u * s.length;
    const bodyT = clamp(Math.acos(clamp(-2 * u, -1, 1)) / Math.PI, 0.001, 0.999);
    const capScale = Math.pow(Math.sin(bodyT * Math.PI), 0.22);
    const { roofY, roofHalfW } = evalDeckAndRoof(u, s);
    const w = roofHalfW * capScale * 0.93;
    for (let j = 0; j < rzCount; j++) {
      const zFrac = (j / (rzCount - 1)) * 2 - 1;
      const z = zFrac * w;
      const crown = (1 - zFrac * zFrac) * 0.036;
      roofPos.push(x, roofY + 0.002 + crown, z);
      const rc = c1.clone().lerp(c2, clamp(0.35 + (1 - t) * 0.55, 0, 1));
      roofCol.push(rc.r, rc.g, rc.b);
    }
  }
  for (let i = 0; i < rxCount; i++) {
    for (let j = 0; j < rzCount - 1; j++) {
      const a = i * rzCount + j;
      const b = (i + 1) * rzCount + j;
      const c = (i + 1) * rzCount + j + 1;
      const d = i * rzCount + j + 1;
      roofIdx.push(a, c, b);
      roofIdx.push(a, d, c);
    }
  }

  const roofGeo = new THREE.BufferGeometry();
  roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
  roofGeo.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3));
  roofGeo.setIndex(roofIdx);
  roofGeo.computeVertexNormals();

  const roofMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    metalness: 0.72,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    side: THREE.DoubleSide,
    envMapIntensity: 1.55,
  });
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.castShadow = true;
  g.add(roofMesh);

  // 3. Flush gloss-black A/B/C pillars & satin belt trim tucked smoothly along glass curve
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x0f1218,
    metalness: 0.35,
    roughness: 0.25,
  });
  const capAt = (uVal: number) =>
    Math.pow(Math.sin(clamp(Math.acos(clamp(-2 * uVal, -1, 1)) / Math.PI, 0.001, 0.999) * Math.PI), 0.22);

  [-1, 1].forEach((side) => {
    const bpU = -0.02;
    const { beltY, roofY, halfW, roofHalfW } = evalDeckAndRoof(bpU, s);
    const bCap = capAt(bpU);
    const p1 = new THREE.Vector3(bpU * s.length, beltY + 0.01, side * halfW * bCap * 0.85);
    const p2 = new THREE.Vector3((bpU + 0.02) * s.length, roofY - 0.022, side * roofHalfW * bCap * 0.925);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(p1, p2), 4, 0.019, 8, false), pillarMat));

    // Curved gloss-black A-pillar hugging windshield rake
    const aPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const uu = THREE.MathUtils.lerp(s.windshieldBotX - 0.015, s.windshieldTopX + 0.005, k / 6);
      const ev = evalDeckAndRoof(uu, s);
      const cc = capAt(uu);
      const yPos = THREE.MathUtils.lerp(ev.beltY + 0.008, ev.roofY - 0.012, k / 6);
      const zPos = THREE.MathUtils.lerp(ev.halfW * cc * 0.82, ev.roofHalfW * cc * 0.91, k / 6);
      aPts.push(new THREE.Vector3(uu * s.length, yPos, side * zPos));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(aPts), 10, 0.022, 8, false), pillarMat));

    // Curved C-pillar hugging rear window slope smoothly
    const cPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const uu = THREE.MathUtils.lerp(s.roofRearX + 0.01, s.tailWindowBotX + 0.02, k / 6);
      const ev = evalDeckAndRoof(uu, s);
      const cc = capAt(uu);
      const yPos = THREE.MathUtils.lerp(ev.roofY - 0.012, ev.beltY + 0.014, k / 6);
      const zPos = THREE.MathUtils.lerp(ev.roofHalfW * cc * 0.9, ev.halfW * cc * 0.835, k / 6);
      cPts.push(new THREE.Vector3(uu * s.length, yPos, side * zPos));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cPts), 10, 0.026, 8, false), pillarMat));

    // Lower chrome/satin window sill trim line
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const uu = THREE.MathUtils.lerp(s.tailWindowBotX + 0.03, s.windshieldBotX - 0.02, k / 12);
      const ev = evalDeckAndRoof(uu, s);
      pts.push(new THREE.Vector3(uu * s.length, ev.beltY + 0.008, side * ev.halfW * capAt(uu) * 0.86));
    }
    const trimCurve = new THREE.CatmullRomCurve3(pts);
    g.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(trimCurve, 20, 0.011, 6, false),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.22 })
      )
    );
  });

  // 4. Subtle dark interior silhouette (tucked safely inside tinted glass)
  const intMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.9 });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, s.width * 0.52), intMat);
  dash.position.set(0.09 * s.length, s.height * s.beltRatio - 0.02, 0);
  g.add(dash);

  [-0.25, 0.25].forEach((sz) => {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.26, 0.3), intMat);
    seat.position.set(-0.04 * s.length, s.height * s.beltRatio + 0.03, sz);
    seat.rotation.z = 0.22;
    g.add(seat);
  });

  return g;
}

/**
 * Builds sculpted curved tires (LatheGeometry with smooth rounded sidewalls),
 * machined 10-spoke turbine alloy rims, brake rotors & colored calipers.
 */
function buildWheel(
  radius: number,
  width: number,
  wheelFinish: WheelFinish,
  caliperColorHex: string
): THREE.Group {
  const g = new THREE.Group();

  // Real curved tire profile via LatheGeometry
  const rimR = radius * 0.67;
  const hw = width * 0.5;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(rimR - 0.01, -hw + 0.01),
    new THREE.Vector2(radius * 0.84, -hw - 0.008),
    new THREE.Vector2(radius * 0.96, -hw + 0.005),
    new THREE.Vector2(radius, -hw + 0.032),
    new THREE.Vector2(radius, hw - 0.032),
    new THREE.Vector2(radius * 0.96, hw - 0.005),
    new THREE.Vector2(radius * 0.84, hw + 0.008),
    new THREE.Vector2(rimR - 0.01, hw - 0.01),
    new THREE.Vector2(rimR - 0.02, -hw + 0.01),
  ];
  const tireGeo = new THREE.LatheGeometry(profile, 36);
  tireGeo.rotateX(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111317,
    roughness: 0.86,
    metalness: 0.06,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  g.add(tire);

  // Dark inner alloy barrel (recessed behind spokes so rotor/caliper show!)
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    metalness: 0.55,
    roughness: 0.4,
  });
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR, rimR, width - 0.09, 32).rotateX(Math.PI / 2),
    barrelMat
  );
  barrel.position.z = -0.02;
  g.add(barrel);

  // Ventilated brake disc
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.03, 28).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.24 })
  );
  disc.position.z = 0.048;
  g.add(disc);

  // Sporty colored brake caliper
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.088, 0.145, 0.055),
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(caliperColorHex),
      metalness: 0.45,
      roughness: 0.24,
      clearcoat: 0.9,
    })
  );
  caliper.position.set(rimR * 0.52, 0.06, 0.062);
  g.add(caliper);

  // Two-tone machined alloy rim material
  const rimCol =
    wheelFinish === 'silver' ? 0xeef3f8 : wheelFinish === 'black' ? 0x262b35 : 0x768293;
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: rimCol,
    metalness: wheelFinish === 'black' ? 0.65 : 0.88,
    roughness: wheelFinish === 'black' ? 0.24 : 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  // Outer machined lip ring
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR - 0.008, 0.017, 10, 36), rimMat);
  lip.position.z = hw - 0.01;
  g.add(lip);

  // Center hub cap + lug circle
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.068, 0.048, 20).rotateX(Math.PI / 2),
    rimMat
  );
  hub.position.z = hw - 0.018;
  g.add(hub);

  const badge = new THREE.Mesh(
    new THREE.CircleGeometry(0.032, 18),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.3 })
  );
  badge.position.z = hw + 0.008;
  g.add(badge);

  // 10 crisp Y/turbine spokes angled subtly for modern sport alloy look
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const twist = i % 2 === 0 ? 0.16 : -0.16;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.022, rimR * 0.96, 0.026), rimMat);
    const midR = rimR * 0.48;
    spoke.position.set(
      Math.cos(angle + twist) * midR,
      Math.sin(angle + twist) * midR,
      hw - 0.006
    );
    spoke.rotation.z = angle + Math.PI / 2 + twist * 0.55;
    g.add(spoke);
  }

  return g;
}

function buildCarGroup(
  template: CarBodyTemplate,
  paintColorHex: string,
  paintGradientHex: string,
  wheelFinish: WheelFinish,
  dimensionsMm?: VehicleDimensionsMm
): THREE.Group {
  const s = getSpec(template, dimensionsMm);
  const group = new THREE.Group();

  // 1. Sculpted Gradient Metallic Body Shell
  const body = buildSculptedBodyMesh(s, paintColorHex, paintGradientHex);
  group.add(body);

  // 2. Curved Tinted Glass Greenhouse & Metallic Roof
  const greenhouse = buildGreenhouseAndRoof(s, paintColorHex, paintGradientHex);
  group.add(greenhouse);

  // Materials for fascia & precision trim
  const glossBlack = new THREE.MeshPhysicalMaterial({
    color: 0x0f1218,
    metalness: 0.25,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const brushedMetal = new THREE.MeshStandardMaterial({
    color: 0xd1dae6,
    metalness: 0.92,
    roughness: 0.22,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdff6ff,
    emissiveIntensity: 2.6,
    roughness: 0.06,
  });
  const tailGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff2f45,
    emissive: 0xe11d48,
    emissiveIntensity: 2.2,
    roughness: 0.08,
  });
  const paintAccent = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintColorHex),
    metalness: 0.72,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const frontX = s.length * 0.495;
  const rearX = -s.length * 0.495;

  // 3. Sculpted Contoured Front Grille, Chrome Slats & Wrap-Around Matrix LED Headlights
  const grilleY = s.clearance + 0.3;
  const grilleW = s.width * 0.36;
  const grilleBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.165, grilleW),
    glossBlack
  );
  grilleBack.position.set(frontX - 0.045, grilleY, 0);
  group.add(grilleBack);

  // Subtle vertical chrome slats recessed cleanly in grille
  const slatCount = 7;
  for (let i = 0; i < slatCount; i++) {
    const z = ((i / (slatCount - 1)) - 0.5) * (grilleW - 0.07);
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.145, 0.011), brushedMetal);
    slat.position.set(frontX - 0.008, grilleY, z);
    group.add(slat);
  }
  // Curved upper chrome grille brow
  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(frontX - 0.055, grilleY + 0.09, -grilleW * 0.54),
    new THREE.Vector3(frontX - 0.002, grilleY + 0.095, 0),
    new THREE.Vector3(frontX - 0.055, grilleY + 0.09, grilleW * 0.54),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(browCurve, 16, 0.014, 8, false), brushedMetal));

  // Contoured lower front aero lip curving along the bumper
  const lipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(frontX - 0.22, s.clearance + 0.06, -s.width * 0.34),
    new THREE.Vector3(frontX - 0.06, s.clearance + 0.055, -s.width * 0.2),
    new THREE.Vector3(frontX - 0.025, s.clearance + 0.052, 0),
    new THREE.Vector3(frontX - 0.06, s.clearance + 0.055, s.width * 0.2),
    new THREE.Vector3(frontX - 0.22, s.clearance + 0.06, s.width * 0.34),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(lipCurve, 22, 0.026, 8, false), glossBlack));

  // Wrap-around curved LED Matrix headlights flush along sculpted nose corners
  [-1, 1].forEach((side) => {
    const hlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(frontX - 0.035, grilleY + 0.125, side * (grilleW * 0.54)),
      new THREE.Vector3(frontX - 0.12, grilleY + 0.145, side * (s.width * 0.295)),
      new THREE.Vector3(frontX - 0.27, grilleY + 0.165, side * (s.width * 0.375)),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(hlCurve, 14, 0.028, 8, false), glossBlack));

    // Bright sweeping cyan-white DRL light blade
    const drlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(frontX - 0.018, grilleY + 0.115, side * (grilleW * 0.54)),
      new THREE.Vector3(frontX - 0.105, grilleY + 0.135, side * (s.width * 0.305)),
      new THREE.Vector3(frontX - 0.255, grilleY + 0.155, side * (s.width * 0.382)),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(drlCurve, 16, 0.014, 8, false), drlMat));

    // Dual crisp LED projector eyes inside headlight housing
    const proj1 = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), drlMat);
    proj1.position.set(frontX - 0.072, grilleY + 0.138, side * (s.width * 0.265));
    group.add(proj1);
    const proj2 = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), drlMat);
    proj2.position.set(frontX - 0.152, grilleY + 0.15, side * (s.width * 0.328));
    group.add(proj2);
  });

  // 4. Rear Full-Width Crystal LED Taillight Signature, Diffuser & Dual Chrome Exhausts
  const tlY = s.height * s.tailHeightRatio - 0.08;
  const tailBarCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(rearX + 0.22, tlY + 0.02, -s.width * 0.41),
    new THREE.Vector3(rearX + 0.06, tlY, -s.width * 0.27),
    new THREE.Vector3(rearX + 0.025, tlY - 0.01, 0),
    new THREE.Vector3(rearX + 0.06, tlY, s.width * 0.27),
    new THREE.Vector3(rearX + 0.22, tlY + 0.02, s.width * 0.41),
  ]);
  // Smoked housing behind lightbar
  group.add(new THREE.Mesh(new THREE.TubeGeometry(tailBarCurve, 26, 0.04, 8, false), glossBlack));
  // Glowing red LED crystal ribbon
  const tailGlowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(rearX + 0.2, tlY + 0.02, -s.width * 0.412),
    new THREE.Vector3(rearX + 0.046, tlY, -s.width * 0.27),
    new THREE.Vector3(rearX + 0.012, tlY - 0.01, 0),
    new THREE.Vector3(rearX + 0.046, tlY, s.width * 0.27),
    new THREE.Vector3(rearX + 0.2, tlY + 0.02, s.width * 0.412),
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(tailGlowCurve, 28, 0.016, 8, false), tailGlowMat));

  // Rear gloss-black sport diffuser + vertical aero fins + dual chrome exhaust tips
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, s.width * 0.66), glossBlack);
  diffuser.position.set(rearX + 0.09, s.clearance + 0.13, 0);
  group.add(diffuser);
  [-0.28, -0.1, 0.1, 0.28].forEach((fz) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.018), glossBlack);
    fin.position.set(rearX + 0.03, s.clearance + 0.12, fz);
    group.add(fin);
  });
  [-0.4, 0.4].forEach((ez) => {
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.11, 20).rotateZ(Math.PI / 2),
      brushedMetal
    );
    tip.position.set(rearX + 0.03, s.clearance + 0.13, ez);
    group.add(tip);
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.12, 16).rotateZ(Math.PI / 2),
      glossBlack
    );
    hole.position.set(rearX + 0.028, s.clearance + 0.13, ez);
    group.add(hole);
  });

  // 5. Aerodynamic Side Mirrors (with blinker strip) & Flush Door Handles
  const mirrorX = (s.windshieldBotX - 0.05) * s.length;
  const mirrorY = evalDeckAndRoof(s.windshieldBotX - 0.05, s).beltY + 0.04;
  [-1, 1].forEach((side) => {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.09), glossBlack);
    stalk.position.set(mirrorX, mirrorY - 0.02, side * (s.width * 0.45));
    group.add(stalk);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), paintAccent);
    cap.scale.set(1.35, 0.68, 1.05);
    cap.position.set(mirrorX - 0.02, mirrorY + 0.015, side * (s.width * 0.51));
    group.add(cap);

    const blinker = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.015), drlMat);
    blinker.position.set(mirrorX + 0.04, mirrorY + 0.015, side * (s.width * 0.545));
    group.add(blinker);

    // Subtle front & rear flush door handles
    [0.03, -0.17].forEach((hu) => {
      const hEv = evalDeckAndRoof(hu, s);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.025), glossBlack);
      handle.position.set(hu * s.length, hEv.beltY - 0.085, side * (hEv.halfW * 0.94));
      group.add(handle);
    });
  });

  // 6. Roof Details: Shark-fin antenna, optional rails & contoured rear spoiler
  const sharkFin = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.105, 5), glossBlack);
  sharkFin.scale.set(1.6, 1, 0.55);
  sharkFin.position.set((s.roofRearX + 0.07) * s.length, s.height + 0.015, 0);
  sharkFin.rotation.z = 0.25;
  group.add(sharkFin);

  if (s.hasRoofRails) {
    const rPtsStart = evalDeckAndRoof(s.roofRearX + 0.04, s);
    const rPtsEnd = evalDeckAndRoof(s.windshieldTopX - 0.03, s);
    [-1, 1].forEach((side) => {
      const railCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3((s.roofRearX + 0.04) * s.length, rPtsStart.roofY + 0.04, side * rPtsStart.roofHalfW * 0.72),
        new THREE.Vector3(((s.roofRearX + s.windshieldTopX) / 2) * s.length, s.height + 0.04, side * rPtsStart.roofHalfW * 0.72),
        new THREE.Vector3((s.windshieldTopX - 0.03) * s.length, rPtsEnd.roofY + 0.04, side * rPtsEnd.roofHalfW * 0.72),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, 18, 0.018, 8, false), brushedMetal));
    });
  }

  if (s.hasSpoiler) {
    const spU = template === 'sedan' || template === 'coupe' ? s.tailWindowBotX - 0.035 : s.roofRearX - 0.01;
    const spEv = evalDeckAndRoof(spU, s);
    const spY = template === 'sedan' || template === 'coupe' ? spEv.beltY + 0.04 : spEv.roofY + 0.005;
    const spW = template === 'sedan' || template === 'coupe' ? spEv.halfW * 1.48 : spEv.roofHalfW * 1.78;
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.036, spW), glossBlack);
    spoiler.position.set(spU * s.length, spY, 0);
    spoiler.rotation.z = -0.14;
    group.add(spoiler);
  }

  // 7. Dark Wheel-Well Backing Liners + 4 Sculpted Wheels
  const frontAxleX = s.wheelbase * 0.5 + s.frontOverhangBias * s.length;
  const rearAxleX = -s.wheelbase * 0.5 + s.frontOverhangBias * s.length;
  const wheelZ = s.width * 0.5 - 0.085;
  const tireWidth = 0.235;
  const wellMat = new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.96 });

  const positions: Array<[number, number]> = [
    [frontAxleX, wheelZ],
    [frontAxleX, -wheelZ],
    [rearAxleX, wheelZ],
    [rearAxleX, -wheelZ],
  ];

  positions.forEach(([wx, wz]) => {
    const sideSign = wz >= 0 ? 1 : -1;
    const well = new THREE.Mesh(
      new THREE.CylinderGeometry(s.wheelRadius - 0.015, s.wheelRadius - 0.015, 0.2, 24).rotateX(Math.PI / 2),
      wellMat
    );
    well.position.set(wx, s.wheelRadius, sideSign * (Math.abs(wz) - 0.14));
    group.add(well);

    const w = buildWheel(s.wheelRadius, tireWidth, wheelFinish, paintGradientHex);
    w.position.set(wx, s.wheelRadius, wz);
    if (sideSign < 0) w.rotation.y = Math.PI;
    group.add(w);
  });

  // Soft grounded AO contact shadow directly beneath the car
  const shadowTex = createContactShadowTexture();
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(s.length * 1.18, s.width * 1.38),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.008;
  group.add(shadowPlane);

  return group;
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m && 'map' in m && m.map) m.map.dispose();
        m?.dispose();
      });
    }
  });
}

export const CarModel3D: React.FC<CarModel3DProps> = ({
  template,
  paintColorHex,
  paintGradientHex,
  wheelFinish,
  dimensionsMm,
  height = 255,
  showStudioControls = true,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const carGroupRef = useRef<THREE.Group | null>(null);
  const glbCarRef = useRef<GlbCar | null>(null);
  const floorRingMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const statusRef = useRef<'loading' | 'ready' | 'fallback'>('loading');
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const lightsRef = useRef<{
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    renderer: THREE.WebGLRenderer;
  } | null>(null);

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('hero');
  const [studioMood, setStudioMood] = useState<StudioMood>('cool');

  const effectiveGradient = paintGradientHex || '#38bdf8';
  const paintRef = useRef({
    color: paintColorHex,
    gradient: effectiveGradient,
    wheel: wheelFinish,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 340;
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(29, width / height, 0.1, 60);
    camera.position.set(4.78, 1.38, 4.88);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const envMap = createStudioEnvMap(renderer);
    scene.environment = envMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 4-Point Automotive Showroom Lighting Rig
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x0b0f17, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(4.8, 7.6, 4.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.left = -3.6;
    keyLight.shadow.camera.right = 3.6;
    keyLight.shadow.camera.top = 3.6;
    keyLight.shadow.camera.bottom = -3.6;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.radius = 4;
    scene.add(keyLight);

    // Low cool-neutral front fill to reveal grilles, intakes, splitters & spoke detail
    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.72);
    fillLight.position.set(5.2, 1.35, 5.4);
    scene.add(fillLight);

    // Crisp rim backlight to carve out the roofline & shoulder line
    const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.45);
    rimLight.position.set(-5.8, 3.8, -5.2);
    scene.add(rimLight);

    lightsRef.current = { hemi, key: keyLight, fill: fillLight, rim: rimLight, renderer };

    // Seamless Radial-Fade Studio Turntable Floor (no receiveShadow glitches on alpha)
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512;
    floorCanvas.height = 512;
    const fCtx = floorCanvas.getContext('2d');
    if (fCtx) {
      const fg = fCtx.createRadialGradient(256, 256, 16, 256, 256, 250);
      fg.addColorStop(0.0, 'rgba(42, 50, 64, 0.92)');
      fg.addColorStop(0.38, 'rgba(24, 29, 39, 0.80)');
      fg.addColorStop(0.72, 'rgba(13, 17, 24, 0.36)');
      fg.addColorStop(1.0, 'rgba(10, 13, 18, 0)');
      fCtx.fillStyle = fg;
      fCtx.fillRect(0, 0, 512, 512);
    }
    const floorTex = new THREE.CanvasTexture(floorCanvas);
    floorTex.colorSpace = THREE.SRGBColorSpace;

    const floorGeo = new THREE.CircleGeometry(5.0, 72);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      transparent: true,
      metalness: 0.45,
      roughness: 0.38,
      depthWrite: false,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = false;
    floor.renderOrder = 0;
    scene.add(floor);

    // Dedicated ShadowMaterial plane for silky cast shadows without hard floor borders
    const shadowCatchGeo = new THREE.PlaneGeometry(7.4, 7.4);
    const shadowCatchMat = new THREE.ShadowMaterial({
      opacity: 0.30,
      color: 0x03050a,
      depthWrite: false,
    });
    const shadowCatcher = new THREE.Mesh(shadowCatchGeo, shadowCatchMat);
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.y = 0.002;
    shadowCatcher.receiveShadow = true;
    shadowCatcher.renderOrder = 1;
    scene.add(shadowCatcher);

    // Twin precision showroom turntable rings (outer accent + subtle inner hairline)
    const floorRingGeo = new THREE.RingGeometry(2.74, 2.775, 112);
    const floorRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(paintRef.current.gradient),
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    floorRingMatRef.current = floorRingMat;
    const floorRing = new THREE.Mesh(floorRingGeo, floorRingMat);
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.004;
    floorRing.renderOrder = 1;
    scene.add(floorRing);

    const innerRingGeo = new THREE.RingGeometry(2.58, 2.592, 112);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.004;
    innerRing.renderOrder = 1;
    scene.add(innerRing);

    const controls = new OrbitControls(camera, renderer.domElement);
    controlsRef.current = controls;
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 3.8;
    controls.maxDistance = 8.6;
    controls.minPolarAngle = 0.14;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.target.set(0, 0.54, 0);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.65;
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
      targetCamPosRef.current = null;
    });

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (targetCamPosRef.current) {
        camera.position.lerp(targetCamPosRef.current, 0.11);
        if (camera.position.distanceTo(targetCamPosRef.current) < 0.04) {
          camera.position.copy(targetCamPosRef.current);
          targetCamPosRef.current = null;
        }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 340;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      lightsRef.current = null;
      envMap.dispose();
      floorTex.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      shadowCatchGeo.dispose();
      shadowCatchMat.dispose();
      floorRingGeo.dispose();
      floorRingMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      floorRingMatRef.current = null;
      if (carGroupRef.current) {
        scene.remove(carGroupRef.current);
        if (glbCarRef.current) {
          glbCarRef.current.dispose();
          glbCarRef.current = null;
        } else {
          disposeObject(carGroupRef.current);
        }
        carGroupRef.current = null;
      }
      sceneRef.current = null;
      renderer.dispose();
    };
  // Re-create renderer only on mount/height change; car mesh swaps cleanly below
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height]);

  const dimsKey = JSON.stringify(dimensionsMm ?? null);

  // Load the bundled PBR GLB for the body template (procedural model = offline singlefile fallback).
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return undefined;
    let cancelled = false;
    statusRef.current = 'loading';

    const disposeCurrent = () => {
      if (carGroupRef.current) {
        scene.remove(carGroupRef.current);
        if (glbCarRef.current) {
          glbCarRef.current.dispose();
          glbCarRef.current = null;
        } else {
          disposeObject(carGroupRef.current);
        }
        carGroupRef.current = null;
      }
    };
    disposeCurrent();

    const spec = getSpec(template, dimensionsMm);
    createGlbCar(template, { length: spec.length, width: spec.width, height: spec.height })
      .then((car) => {
        if (cancelled) {
          car.dispose();
          return;
        }
        const p = paintRef.current;
        car.setPaint(p.color, p.gradient);
        car.setWheelFinish(p.wheel);
        glbCarRef.current = car;
        carGroupRef.current = car.group;
        scene.add(car.group);
        statusRef.current = 'ready';
      })
      .catch(() => {
        if (cancelled) return;
        const p = paintRef.current;
        const fallback = buildCarGroup(template, p.color, p.gradient, p.wheel, dimensionsMm);
        carGroupRef.current = fallback;
        scene.add(fallback);
        statusRef.current = 'fallback';
      });

    return () => {
      cancelled = true;
      disposeCurrent();
    };
  // dimsKey stands in for the dimensionsMm object identity
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template, dimsKey, height]);

  // Live paint / gradient / rim updates (instant shader uniforms for GLB; rebuild for fallback).
  useEffect(() => {
    paintRef.current = {
      color: paintColorHex,
      gradient: effectiveGradient,
      wheel: wheelFinish,
    };
    if (floorRingMatRef.current) {
      floorRingMatRef.current.color.set(effectiveGradient);
    }
    if (glbCarRef.current) {
      glbCarRef.current.setPaint(paintColorHex, effectiveGradient);
      glbCarRef.current.setWheelFinish(wheelFinish);
      return;
    }
    const scene = sceneRef.current;
    if (scene && statusRef.current === 'fallback' && carGroupRef.current) {
      scene.remove(carGroupRef.current);
      disposeObject(carGroupRef.current);
      const next = buildCarGroup(template, paintColorHex, effectiveGradient, wheelFinish, dimensionsMm);
      carGroupRef.current = next;
      scene.add(next);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paintColorHex, effectiveGradient, wheelFinish]);

  // Apply studio lighting mood instantaneously
  useEffect(() => {
    const l = lightsRef.current;
    if (!l) return;
    if (studioMood === 'warm') {
      l.hemi.color.set(0xfff7ed);
      l.hemi.groundColor.set(0x1f1610);
      l.hemi.intensity = 0.72;
      l.key.color.set(0xffedd5);
      l.key.intensity = 2.1;
      l.fill.color.set(0xfde68a);
      l.fill.intensity = 0.62;
      l.rim.color.set(0xfdba74);
      l.rim.intensity = 1.45;
      l.renderer.toneMappingExposure = 1.18;
    } else if (studioMood === 'night') {
      l.hemi.color.set(0x94a3b8);
      l.hemi.groundColor.set(0x020307);
      l.hemi.intensity = 0.36;
      l.key.color.set(0xe0f2fe);
      l.key.intensity = 1.45;
      l.fill.color.set(0x38bdf8);
      l.fill.intensity = 0.48;
      l.rim.color.set(0x60a5fa);
      l.rim.intensity = 1.85;
      l.renderer.toneMappingExposure = 1.02;
    } else {
      l.hemi.color.set(0xf8fafc);
      l.hemi.groundColor.set(0x0b0f17);
      l.hemi.intensity = 0.72;
      l.key.color.set(0xffffff);
      l.key.intensity = 2.0;
      l.fill.color.set(0xe2e8f0);
      l.fill.intensity = 0.72;
      l.rim.color.set(0xdbeafe);
      l.rim.intensity = 1.45;
      l.renderer.toneMappingExposure = 1.18;
    }
  }, [studioMood, height]);

  const selectPreset = (preset: CameraPreset) => {
    setCameraPreset(preset);
    if (controlsRef.current) {
      controlsRef.current.autoRotate = preset === 'hero';
    }
    const map: Record<CameraPreset, THREE.Vector3> = {
      hero: new THREE.Vector3(4.78, 1.38, 4.88),
      front: new THREE.Vector3(6.2, 1.18, 0.08),
      side: new THREE.Vector3(0.05, 1.24, 6.2),
      rear: new THREE.Vector3(-6.2, 1.28, -0.1),
      top: new THREE.Vector3(0.4, 7.6, 1.6),
    };
    targetCamPosRef.current = map[preset];
  };

  const backdropStyle =
    studioMood === 'warm'
      ? `radial-gradient(ellipse at 50% 34%, #f59e0b22 0%, #201a16 52%, #0d0b0a 100%)`
      : studioMood === 'night'
        ? `radial-gradient(ellipse at 50% 38%, #0ea5e918 0%, #0b0e14 52%, #030407 100%)`
        : `radial-gradient(ellipse at 50% 34%, ${effectiveGradient}26 0%, #1c222e 48%, #0f1218 100%)`;

  return (
    <div style={{ width: '100%' }}>
      <div style={{ position: 'relative', width: '100%', height: `${height}px` }}>
        <div
          ref={containerRef}
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '20px',
            background: backdropStyle,
            overflow: 'hidden',
            touchAction: 'none',
            cursor: 'grab',
          }}
          aria-label="Interaktives 3D-Fahrzeugmodell"
        />
        <div
          style={{
            position: 'absolute',
            bottom: '10px',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: '0.67rem',
            fontWeight: 600,
            color: 'rgba(243, 244, 246, 0.68)',
            pointerEvents: 'none',
            background: 'rgba(10, 12, 17, 0.56)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(255,255,255,0.08)',
            padding: '3px 11px',
            borderRadius: '999px',
            whiteSpace: 'nowrap',
          }}
        >
          360° Studio-Ansicht · ziehen zum Drehen
        </div>
      </div>

      {showStudioControls && (
        <div className="car3d-toolbar" aria-label="Kamera- & Licht-Optionen">
          <div style={{ display: 'flex', gap: '4px' }}>
            {(
              [
                { id: 'front', label: 'Front' },
                { id: 'side', label: 'Seite' },
                { id: 'rear', label: 'Heck' },
                { id: 'top', label: 'Oben' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                className={`car3d-chip ${cameraPreset === p.id ? 'active' : ''}`}
                onClick={() => selectPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '4px' }}>
            {(
              [
                { id: 'cool', label: 'Kühl' },
                { id: 'warm', label: 'Warm' },
                { id: 'night', label: 'Nacht' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`car3d-chip ${studioMood === m.id ? 'active' : ''}`}
                onClick={() => setStudioMood(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
