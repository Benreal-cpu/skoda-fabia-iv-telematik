import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CarBodyTemplate, WheelFinish } from '../types';

interface CarModel3DProps {
  template: CarBodyTemplate;
  paintColorHex: string;
  wheelFinish: WheelFinish;
  height?: number;
}

interface BodyDimensions {
  length: number;
  width: number;
  wheelbase: number;
  wheelRadius: number;
  groundClearance: number;
  profile: Array<[number, number]>;
  glassProfile: Array<[number, number]>;
  hasRoofRails: boolean;
  hasSpoiler: boolean;
}

function getBodySpec(template: CarBodyTemplate): BodyDimensions {
  switch (template) {
    case 'combi':
      return {
        length: 4.58,
        width: 1.82,
        wheelbase: 2.68,
        wheelRadius: 0.34,
        groundClearance: 0.16,
        profile: [
          [-2.24, 0.2],
          [-2.18, 0.88],
          [-1.95, 1.38],
          [-0.4, 1.44],
          [0.32, 1.39],
          [1.06, 0.92],
          [2.16, 0.72],
          [2.29, 0.44],
          [2.22, 0.2],
        ],
        glassProfile: [
          [-1.9, 0.92],
          [-1.78, 1.31],
          [-0.36, 1.36],
          [0.3, 1.32],
          [0.95, 0.91],
        ],
        hasRoofRails: true,
        hasSpoiler: true,
      };
    case 'sedan':
      return {
        length: 4.55,
        width: 1.82,
        wheelbase: 2.72,
        wheelRadius: 0.34,
        groundClearance: 0.15,
        profile: [
          [-2.22, 0.2],
          [-2.18, 0.82],
          [-1.56, 0.91],
          [-0.98, 1.36],
          [-0.1, 1.41],
          [0.45, 1.35],
          [1.12, 0.9],
          [2.16, 0.7],
          [2.28, 0.44],
          [2.22, 0.2],
        ],
        glassProfile: [
          [-1.44, 0.9],
          [-0.92, 1.29],
          [-0.1, 1.34],
          [0.42, 1.28],
          [0.98, 0.89],
        ],
        hasRoofRails: false,
        hasSpoiler: false,
      };
    case 'suv':
      return {
        length: 4.28,
        width: 1.88,
        wheelbase: 2.64,
        wheelRadius: 0.39,
        groundClearance: 0.22,
        profile: [
          [-2.08, 0.27],
          [-2.04, 1.0],
          [-1.68, 1.56],
          [-0.2, 1.62],
          [0.48, 1.56],
          [1.08, 1.07],
          [2.05, 0.93],
          [2.16, 0.56],
          [2.08, 0.27],
        ],
        glassProfile: [
          [-1.62, 1.06],
          [-1.48, 1.49],
          [-0.2, 1.54],
          [0.44, 1.48],
          [0.96, 1.05],
        ],
        hasRoofRails: true,
        hasSpoiler: true,
      };
    case 'coupe':
      return {
        length: 4.5,
        width: 1.86,
        wheelbase: 2.74,
        wheelRadius: 0.35,
        groundClearance: 0.14,
        profile: [
          [-2.2, 0.19],
          [-2.12, 0.78],
          [-1.36, 0.96],
          [-0.42, 1.3],
          [0.36, 1.27],
          [1.14, 0.85],
          [2.18, 0.63],
          [2.28, 0.38],
          [2.18, 0.19],
        ],
        glassProfile: [
          [-1.24, 0.91],
          [-0.42, 1.23],
          [0.34, 1.2],
          [1.0, 0.85],
        ],
        hasRoofRails: false,
        hasSpoiler: true,
      };
    case 'hatchback':
    default:
      // Škoda Fabia IV (PJ) crisp compact 5-door proportions
      return {
        length: 4.12,
        width: 1.79,
        wheelbase: 2.56,
        wheelRadius: 0.33,
        groundClearance: 0.16,
        profile: [
          [-2.02, 0.2],
          [-1.96, 0.87],
          [-1.62, 1.39],
          [-0.3, 1.45],
          [0.36, 1.39],
          [1.02, 0.92],
          [1.96, 0.74],
          [2.08, 0.44],
          [2.0, 0.2],
        ],
        glassProfile: [
          [-1.56, 0.93],
          [-1.4, 1.33],
          [-0.3, 1.38],
          [0.34, 1.33],
          [0.9, 0.91],
        ],
        hasRoofRails: false,
        hasSpoiler: true,
      };
  }
}

function buildCarGroup(
  template: CarBodyTemplate,
  paintColorHex: string,
  wheelFinish: WheelFinish
): THREE.Group {
  const spec = getBodySpec(template);
  const group = new THREE.Group();

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintColorHex),
    metalness: 0.52,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    metalness: 0.15,
    roughness: 0.55,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b121c,
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x141518,
    roughness: 0.88,
    metalness: 0.05,
  });

  const rimColor =
    wheelFinish === 'silver' ? 0xd8dee6 : wheelFinish === 'black' ? 0x191b20 : 0x525b68;
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    metalness: wheelFinish === 'black' ? 0.5 : 0.85,
    roughness: wheelFinish === 'black' ? 0.28 : 0.22,
  });

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xdff4ff,
    emissiveIntensity: 2.2,
    roughness: 0.1,
  });

  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 1.6,
    roughness: 0.15,
  });

  // Main extruded metallic body shell (beveled for soft OEM reflections)
  const bodyShape = new THREE.Shape();
  spec.profile.forEach(([x, y], idx) => {
    if (idx === 0) bodyShape.moveTo(x, y);
    else bodyShape.lineTo(x, y);
  });
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: spec.width - 0.24,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.06,
    bevelSegments: 5,
    curveSegments: 16,
  });
  bodyGeo.translate(0, 0, -(spec.width - 0.24) / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);

  // Subtle tinted glass greenhouse band (slightly narrower/wider cleanly inset)
  const glassShape = new THREE.Shape();
  spec.glassProfile.forEach(([x, y], idx) => {
    if (idx === 0) glassShape.moveTo(x, y);
    else glassShape.lineTo(x, y);
  });
  glassShape.closePath();

  const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: spec.width - 0.16,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.02,
    bevelSegments: 3,
  });
  glassGeo.translate(0, 0, -(spec.width - 0.16) / 2);
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  group.add(glassMesh);

  // Lower dark side skirts & bumpers
  const skirtGeo = new THREE.BoxGeometry(spec.length - 0.36, 0.12, spec.width - 0.02);
  const skirt = new THREE.Mesh(skirtGeo, trimMat);
  skirt.position.set(0, spec.groundClearance + 0.08, 0);
  group.add(skirt);

  // Front grille (Škoda hexagonal style)
  const frontX = spec.profile[spec.profile.length - 2][0];
  const grilleGeo = new THREE.BoxGeometry(0.08, 0.21, 0.78);
  const grille = new THREE.Mesh(grilleGeo, trimMat);
  grille.position.set(frontX + 0.01, 0.56, 0);
  group.add(grille);

  const grilleChrome = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.024, 0.8),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.2 })
  );
  grilleChrome.position.set(frontX + 0.015, 0.665, 0);
  group.add(grilleChrome);

  // Sharp angular LED DRL headlights
  const hlGeo = new THREE.BoxGeometry(0.24, 0.085, 0.36);
  [-1, 1].forEach((side) => {
    const hl = new THREE.Mesh(hlGeo, drlMat);
    hl.position.set(frontX - 0.08, 0.69, side * (spec.width / 2 - 0.29));
    hl.rotation.y = side * -0.22;
    group.add(hl);
  });

  // Crisp red rear taillights
  const rearX = spec.profile[0][0];
  const tlGeo = new THREE.BoxGeometry(0.14, 0.11, 0.42);
  [-1, 1].forEach((side) => {
    const tl = new THREE.Mesh(tlGeo, tailMat);
    tl.position.set(rearX + 0.02, 0.78, side * (spec.width / 2 - 0.3));
    group.add(tl);
  });

  // Side mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.16, 0.09, 0.22);
  [-1, 1].forEach((side) => {
    const mirror = new THREE.Mesh(mirrorGeo, paintMat);
    mirror.position.set(0.68, 0.98, side * (spec.width / 2 + 0.08));
    group.add(mirror);
  });

  // Optional roof rails
  if (spec.hasRoofRails) {
    const railGeo = new THREE.BoxGeometry(1.75, 0.045, 0.05);
    const railY = Math.max(...spec.profile.map((p) => p[1])) + 0.07;
    [-1, 1].forEach((side) => {
      const rail = new THREE.Mesh(railGeo, rimMat);
      rail.position.set(-0.68, railY, side * (spec.width / 2 - 0.26));
      group.add(rail);
    });
  }

  // Optional sporty roof spoiler
  if (spec.hasSpoiler) {
    const peakY = Math.max(...spec.profile.map((p) => p[1]));
    const spGeo = new THREE.BoxGeometry(0.26, 0.05, spec.width - 0.34);
    const spoiler = new THREE.Mesh(spGeo, trimMat);
    spoiler.position.set(rearX + 0.28, peakY + 0.01, 0);
    group.add(spoiler);
  }

  // Shark-fin roof antenna
  const finGeo = new THREE.ConeGeometry(0.045, 0.12, 4);
  const fin = new THREE.Mesh(finGeo, trimMat);
  fin.position.set(-1.05, Math.max(...spec.profile.map((p) => p[1])) + 0.08, 0);
  group.add(fin);

  // Dark wheel arch recesses + 4 sculpted wheels with 5-double-spoke alloy rims
  const halfWb = spec.wheelbase / 2;
  const wheelZ = spec.width / 2 - 0.03;
  const wheelY = spec.wheelRadius;
  const tireWidth = 0.23;

  const archGeo = new THREE.CylinderGeometry(
    spec.wheelRadius + 0.06,
    spec.wheelRadius + 0.06,
    0.26,
    24
  );
  archGeo.rotateX(Math.PI / 2);

  const tireGeo = new THREE.CylinderGeometry(
    spec.wheelRadius,
    spec.wheelRadius,
    tireWidth,
    32
  );
  tireGeo.rotateX(Math.PI / 2);

  const rimDrumGeo = new THREE.CylinderGeometry(
    spec.wheelRadius * 0.67,
    spec.wheelRadius * 0.67,
    tireWidth + 0.01,
    24
  );
  rimDrumGeo.rotateX(Math.PI / 2);

  const discGeo = new THREE.CylinderGeometry(
    spec.wheelRadius * 0.48,
    spec.wheelRadius * 0.48,
    tireWidth - 0.08,
    20
  );
  discGeo.rotateX(Math.PI / 2);

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x3f4752,
    metalness: 0.7,
    roughness: 0.45,
  });

  const positions: Array<[number, number]> = [
    [halfWb, -wheelZ],
    [halfWb, wheelZ],
    [-halfWb, -wheelZ],
    [-halfWb, wheelZ],
  ];

  positions.forEach(([wx, wz]) => {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, wheelY, wz);

    const sideSign = wz > 0 ? 1 : -1;

    // Wheel arch backing
    const arch = new THREE.Mesh(archGeo, trimMat);
    arch.position.set(0, 0.03, sideSign * -0.08);
    wheelGroup.add(arch);

    // Rubber tire
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    wheelGroup.add(tire);

    // Inner brake disc
    const disc = new THREE.Mesh(discGeo, brakeMat);
    wheelGroup.add(disc);

    // Outer alloy rim face ring
    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(spec.wheelRadius * 0.65, 0.025, 10, 28),
      rimMat
    );
    rimRing.position.z = sideSign * (tireWidth / 2 - 0.005);
    wheelGroup.add(rimRing);

    // Alloy center hub
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.065, 0.05, 16).rotateX(Math.PI / 2),
      rimMat
    );
    hub.position.z = sideSign * (tireWidth / 2 - 0.01);
    wheelGroup.add(hub);

    // 5 crisp sporty alloy spokes
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.042, spec.wheelRadius * 1.24, 0.028),
        rimMat
      );
      spoke.position.z = sideSign * (tireWidth / 2 - 0.01);
      spoke.rotation.z = (s * Math.PI * 2) / 5;
      wheelGroup.add(spoke);
    }

    // Add outer rim lip cylinder slightly recessed
    const rimCap = new THREE.Mesh(rimDrumGeo, trimMat);
    rimCap.scale.set(0.92, 0.92, 0.72);
    wheelGroup.add(rimCap);

    group.add(wheelGroup);
  });

  // Shift whole car slightly so bottom of tires sits firmly on y = 0 studio floor
  return group;
}

export const CarModel3D: React.FC<CarModel3DProps> = ({
  template,
  paintColorHex,
  wheelFinish,
  height = 250,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const carGroupRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 340;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 60);
    camera.position.set(4.5, 2.05, 4.9);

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
    renderer.toneMappingExposure = 1.22;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Clean Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.3);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x34d399, 0.45);
    fillLight.position.set(2, 1.5, -6);
    scene.add(fillLight);

    // Subtle matte studio turntable floor receiving real shadow
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(4.4, 48),
      new THREE.MeshStandardMaterial({
        color: 0x161a21,
        metalness: 0.25,
        roughness: 0.78,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(2.92, 2.96, 64),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.08,
        side: THREE.DoubleSide,
      })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.004;
    scene.add(floorRing);

    // Build initial car model
    const car = buildCarGroup(template, paintColorHex, wheelFinish);
    carGroupRef.current = car;
    scene.add(car);

    // Smooth touch-friendly OrbitControls (360° finger drag + pinch zoom)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 3.9;
    controls.maxDistance = 8.4;
    controls.minPolarAngle = 0.42;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.target.set(0, 0.65, 0);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.65;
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
      renderer.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });
    };
  // Re-create renderer only on mount/height change; swap car mesh smoothly in effect below
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height]);

  // Dynamically swap template / paint color / wheel finish cleanly without recreating WebGL context
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (carGroupRef.current) {
      scene.remove(carGroupRef.current);
      carGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    }

    const nextCar = buildCarGroup(template, paintColorHex, wheelFinish);
    carGroupRef.current = nextCar;
    scene.add(nextCar);
  }, [template, paintColorHex, wheelFinish]);

  return (
    <div style={{ position: 'relative', width: '100%', height: `${height}px` }}>
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '100%',
          borderRadius: '18px',
          background:
            'radial-gradient(ellipse at 50% 42%, #232833 0%, #14171d 68%, #0f1116 100%)',
          overflow: 'hidden',
          touchAction: 'none',
          cursor: 'grab',
        }}
        aria-label="Drehbares 3D-Fahrzeugmodell"
      />
      <div
        style={{
          position: 'absolute',
          bottom: '10px',
          left: '50%',
          transform: 'translateX(-50%)',
          fontSize: '0.68rem',
          fontWeight: 600,
          color: 'rgba(243, 244, 246, 0.58)',
          pointerEvents: 'none',
          background: 'rgba(0,0,0,0.36)',
          padding: '3px 10px',
          borderRadius: '999px',
          whiteSpace: 'nowrap',
        }}
      >
        360° mit dem Finger drehen
      </div>
    </div>
  );
};
