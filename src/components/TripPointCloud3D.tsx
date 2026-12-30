import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { RoutePoint, TelemetryEvent } from '../types';
import { haversineKm } from '../utils/telemetry';

export type PointCloudColorMode = 'speed' | 'gforce' | 'elevation';

interface TripPointCloud3DProps {
  points: RoutePoint[];
  events?: TelemetryEvent[];
  height?: number;
  title?: string;
}

function createGlowParticleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0.0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(255,255,255,0.86)');
    g.addColorStop(0.62, 'rgba(255,255,255,0.22)');
    g.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function lerpColors(stops: THREE.Color[], t: number, out: THREE.Color): void {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.floor(scaled);
  const next = Math.min(stops.length - 1, idx + 1);
  out.lerpColors(stops[idx], stops[next], scaled - idx);
}

export const TripPointCloud3D: React.FC<TripPointCloud3DProps> = ({
  points,
  events = [],
  height = 290,
}) => {
  const [colorMode, setColorMode] = useState<PointCloudColorMode>('speed');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || points.length < 2) return undefined;

    const width = container.clientWidth || 340;
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
    camera.position.set(1.6, 5.1, 8.9);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Project lat/lng/alt into local metric coordinates centered at centroid
    const avgLat = points.reduce((s, p) => s + p.lat, 0) / points.length;
    const avgLng = points.reduce((s, p) => s + p.lng, 0) / points.length;
    const minAlt = Math.min(...points.map((p) => p.alt));
    const maxAlt = Math.max(...points.map((p) => p.alt));
    const maxSpeed = Math.max(20, ...points.map((p) => p.speedKmh));

    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.cos((avgLat * Math.PI) / 180);

    const metric = points.map((p) => ({
      x: (p.lng - avgLng) * mPerDegLng,
      z: -(p.lat - avgLat) * mPerDegLat,
      alt: p.alt - minAlt,
      speed: p.speedKmh,
      g: Math.hypot(p.gLong, p.gLat),
      gLong: p.gLong,
      gLat: p.gLat,
      lat: p.lat,
      lng: p.lng,
    }));

    const spanX = Math.max(20, ...metric.map((m) => Math.abs(m.x)));
    const spanZ = Math.max(20, ...metric.map((m) => Math.abs(m.z)));
    const maxHoriz = Math.max(spanX, spanZ);
    const scale = 3.4 / maxHoriz;
    const altSpan = Math.max(6, maxAlt - minAlt);

    const toScene = (m: (typeof metric)[number]) => {
      // Lift Y by elevation + subtle speed/energy ridge so even flat roads form a rich 3D sculpture
      const elevY = (m.alt / altSpan) * 1.15;
      const energyY = colorMode === 'gforce'
        ? Math.min(1.8, m.g * 2.8)
        : (m.speed / maxSpeed) * 0.52;
      return new THREE.Vector3(m.x * scale, 0.25 + elevY * 0.72 + energyY * 0.65, m.z * scale);
    };

    const stopsSpeed = [
      new THREE.Color('#38bdf8'), // slow/stopped
      new THREE.Color('#10b981'), // smooth eco
      new THREE.Color('#f59e0b'), // brisk
      new THREE.Color('#f43f5e'), // fast
    ];
    const stopsG = [
      new THREE.Color('#22d3ee'), // calm
      new THREE.Color('#34d399'), // gentle
      new THREE.Color('#fbbf24'), // medium
      new THREE.Color('#ef4444'), // hard
    ];
    const stopsElev = [
      new THREE.Color('#6366f1'), // valley
      new THREE.Color('#06b6d4'), // mid
      new THREE.Color('#34d399'), // upper
      new THREE.Color('#bef264'), // peak
    ];

    const palette =
      colorMode === 'gforce' ? stopsG : colorMode === 'elevation' ? stopsElev : stopsSpeed;

    const getColorVal = (m: (typeof metric)[number]) => {
      if (colorMode === 'gforce') return Math.min(1, m.g / 0.55);
      if (colorMode === 'elevation') return Math.min(1, m.alt / Math.max(1, maxAlt - minAlt));
      return Math.min(1, m.speed / maxSpeed);
    };

    // Subtle glowing radial base grid
    const gridHelper = new THREE.GridHelper(9.2, 18, 0x334155, 0x1e293b);
    gridHelper.position.y = 0;
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((gm) => {
      gm.transparent = true;
      gm.opacity = 0.42;
    });
    scene.add(gridHelper);

    // Deterministic seeded PRNG so point cloud never jitters on re-render
    let seed = points.length * 1337 + Math.round(maxSpeed * 13);
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const cloudPos: number[] = [];
    const cloudCol: number[] = [];
    const shadowPos: number[] = [];
    const shadowCol: number[] = [];
    const spinePts: THREE.Vector3[] = [];
    const tmpCol = new THREE.Color();

    // Generate dense volumetric 3D point cloud along the recorded path
    const subSteps = Math.max(6, Math.min(34, Math.floor(2200 / Math.max(1, metric.length - 1))));

    for (let i = 0; i < metric.length - 1; i++) {
      const a = metric[i];
      const b = metric[i + 1];
      const va = toScene(a);
      const vb = toScene(b);
      if (i === 0) spinePts.push(va);
      spinePts.push(vb);

      for (let s = 0; s < subSteps; s++) {
        const f = s / subSteps;
        const px = THREE.MathUtils.lerp(va.x, vb.x, f);
        const py = THREE.MathUtils.lerp(va.y, vb.y, f);
        const pz = THREE.MathUtils.lerp(va.z, vb.z, f);
        const val = THREE.MathUtils.lerp(getColorVal(a), getColorVal(b), f);
        const gForce = THREE.MathUtils.lerp(a.g, b.g, f);
        const spread = 0.055 + gForce * 0.34;

        lerpColors(palette, val, tmpCol);

        // Dense luminous core particle
        cloudPos.push(
          px + (rand() - 0.5) * spread * 0.55,
          py + (rand() - 0.5) * spread * 0.48,
          pz + (rand() - 0.5) * spread * 0.55
        );
        cloudCol.push(tmpCol.r, tmpCol.g, tmpCol.b);

        // Ambient halo volumetric cloud dot (wider on high G / cornering)
        if (s % 2 === 0) {
          const hSpread = spread * 1.9;
          cloudPos.push(
            px + (rand() - 0.5) * hSpread,
            Math.max(0.06, py + (rand() - 0.45) * hSpread * 0.72),
            pz + (rand() - 0.5) * hSpread
          );
          cloudCol.push(tmpCol.r * 0.85, tmpCol.g * 0.85, tmpCol.b * 0.92);
        }

        // Ground shadow projection trace on y = 0.02
        if (s % 3 === 0) {
          shadowPos.push(px, 0.02, pz);
          shadowCol.push(tmpCol.r * 0.25, tmpCol.g * 0.25, tmpCol.b * 0.28);
        }
      }
    }

    const glowTex = createGlowParticleTexture();

    // Main volumetric glowing point cloud
    const cloudGeo = new THREE.BufferGeometry();
    cloudGeo.setAttribute('position', new THREE.Float32BufferAttribute(cloudPos, 3));
    cloudGeo.setAttribute('color', new THREE.Float32BufferAttribute(cloudCol, 3));
    const cloudMat = new THREE.PointsMaterial({
      size: 0.145,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    scene.add(new THREE.Points(cloudGeo, cloudMat));

    // Faint floor projection point trail
    const shadowGeo = new THREE.BufferGeometry();
    shadowGeo.setAttribute('position', new THREE.Float32BufferAttribute(shadowPos, 3));
    shadowGeo.setAttribute('color', new THREE.Float32BufferAttribute(shadowCol, 3));
    const shadowMat = new THREE.PointsMaterial({
      size: 0.09,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    scene.add(new THREE.Points(shadowGeo, shadowMat));

    // Smooth translucent luminous spine ribbon connecting exact trajectory
    if (spinePts.length >= 2) {
      const spineCurve = new THREE.CatmullRomCurve3(spinePts);
      const spineGeo = new THREE.TubeGeometry(spineCurve, Math.min(240, spinePts.length * 3), 0.014, 6, false);
      const spineMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.28,
      });
      scene.add(new THREE.Mesh(spineGeo, spineMat));
    }

    // Drop vertical glowing beacons for Start, End, Stops (Ampeln) & Harsh Events
    const addBeacon = (pt: THREE.Vector3, colorHex: number, radius = 0.09) => {
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.01, 0.01, pt.y, 6),
        new THREE.MeshBasicMaterial({
          color: colorHex,
          transparent: true,
          opacity: 0.48,
        })
      );
      stem.position.set(pt.x, pt.y / 2, pt.z);
      scene.add(stem);

      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 14, 12),
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      orb.position.copy(pt);
      scene.add(orb);
    };

    if (spinePts.length > 0) {
      addBeacon(spinePts[0], 0x38bdf8, 0.11); // Start
      addBeacon(spinePts[spinePts.length - 1], 0x34d399, 0.12); // Finish
    }

    // Detect brief stop points (potential traffic lights) to highlight as red/amber beacons
    const stopsShown: THREE.Vector3[] = [];
    for (let i = 1; i < metric.length - 1; i++) {
      if (metric[i].speed <= 5 && metric[i - 1].speed > 5) {
        const prevM = metric[i];
        const nearExisting = stopsShown.some(
          (sv) => Math.hypot(sv.x - prevM.x * scale, sv.z - prevM.z * scale) < 0.35
        );
        if (!nearExisting && haversineKm(metric[0].lat, metric[0].lng, prevM.lat, prevM.lng) > 0.12) {
          const p3 = toScene(prevM);
          stopsShown.push(p3);
          addBeacon(p3, 0xef4444, 0.075);
        }
      }
    }

    // Telemetry events (sharp corners / harsh brakes)
    events.slice(0, 12).forEach((ev) => {
      const ex = (ev.lng - avgLng) * mPerDegLng * scale;
      const ez = -(ev.lat - avgLat) * mPerDegLat * scale;
      const ey = ev.type === 'harsh_brake' ? 0.95 : 0.72;
      addBeacon(
        new THREE.Vector3(ex, ey, ez),
        ev.type === 'harsh_brake' ? 0xf97316 : 0xa855f7,
        0.068
      );
    });

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 2.6;
    controls.maxDistance = 14;
    controls.target.set(0, 0.5, 0);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.85;
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
    });

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 340;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      glowTex.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      renderer.dispose();
    };
  }, [colorMode, events, height, points]);

  if (points.length < 2) {
    return (
      <div
        style={{
          height: `${height}px`,
          display: 'grid',
          placeItems: 'center',
          background: '#0a0d12',
          borderRadius: '18px',
          color: 'var(--text-3)',
          fontSize: '0.84rem',
        }}
      >
        Nicht genügend GPS-Punkte für eine 3D-Punktwolke.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ position: 'relative', width: '100%', height: `${height}px` }}>
        <div
          ref={containerRef}
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '18px',
            background:
              'radial-gradient(ellipse at 50% 42%, #182234 0%, #0d1118 58%, #07090d 100%)',
            border: '1px solid rgba(255,255,255,0.08)',
            overflow: 'hidden',
            touchAction: 'none',
            cursor: 'grab',
          }}
          aria-label="3D-Telemetrie-Punktwolke"
        />

        <div
          style={{
            position: 'absolute',
            top: '10px',
            left: '10px',
            display: 'flex',
            gap: '6px',
            pointerEvents: 'none',
            flexWrap: 'wrap',
          }}
        >
          <span className="chip" style={{ background: 'rgba(10,12,17,0.68)', fontSize: '0.68rem' }}>
            <span style={{ color: '#38bdf8' }}>●</span> Start
          </span>
          <span className="chip" style={{ background: 'rgba(10,12,17,0.68)', fontSize: '0.68rem' }}>
            <span style={{ color: '#34d399' }}>●</span> Ziel
          </span>
          <span className="chip" style={{ background: 'rgba(10,12,17,0.68)', fontSize: '0.68rem' }}>
            <span style={{ color: '#ef4444' }}>●</span> Stopp
          </span>
        </div>

        <div
          style={{
            position: 'absolute',
            bottom: '10px',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: '0.66rem',
            fontWeight: 600,
            color: 'rgba(243,244,246,0.65)',
            background: 'rgba(10,12,17,0.58)',
            padding: '3px 10px',
            borderRadius: '999px',
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
          }}
        >
          3D-Punktwolke · ziehen & zoomen
        </div>
      </div>

      <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
        {(
          [
            { id: 'speed', label: 'Tempo' },
            { id: 'gforce', label: 'G-Kraft' },
            { id: 'elevation', label: 'Höhe' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            className={`pill-btn ${colorMode === m.id ? 'active' : ''}`}
            onClick={() => setColorMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
};
