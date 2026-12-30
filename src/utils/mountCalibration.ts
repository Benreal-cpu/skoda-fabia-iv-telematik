/**
 * Automatic 3D smartphone mount calibration.
 * Computes an orthonormal basis (up, forward, right) in phone sensor coordinates
 * from the resting gravity vector plus forward acceleration samples when the
 * vehicle accelerates straight ahead. Works in portrait, landscape, or tilted vents.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface MountBasis {
  up: Vec3;
  forward: Vec3;
  right: Vec3;
  isForwardCalibrated: boolean;
  tiltAngleDeg: number;
  calibratedSamples: number;
}

function len(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v: Vec3): Vec3 {
  const l = len(v);
  if (l < 1e-6) return { x: 0, y: 0, z: 1 };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function createDefaultBasis(): MountBasis {
  return {
    up: { x: 0, y: 0, z: 1 },
    forward: { x: 0, y: 1, z: 0 },
    right: { x: 1, y: 0, z: 0 },
    isForwardCalibrated: false,
    tiltAngleDeg: 0,
    calibratedSamples: 0,
  };
}

/**
 * Updates the gravity-aligned up vector and guesses an initial screen-aligned
 * forward vector until real forward acceleration locks in the true heading axis.
 */
export function buildBasisFromGravity(gravity: Vec3, forwardHint?: Vec3 | null): MountBasis {
  const up = normalize(gravity);
  const tiltAngleDeg = Math.round(Math.acos(Math.max(-1, Math.min(1, Math.abs(up.z)))) * (180 / Math.PI));

  // Choose default screen plane hint perpendicular to gravity (portrait or landscape mount)
  const fallback =
    forwardHint && len(forwardHint) > 0.1
      ? forwardHint
      : Math.abs(up.y) > 0.65
        ? { x: 0, y: 0, z: -1 } // Upright portrait mount: back of phone faces forward
        : { x: 0, y: 1, z: 0 }; // Flat mount: top edge faces forward

  const proj = sub(fallback, {
    x: up.x * dot(fallback, up),
    y: up.y * dot(fallback, up),
    z: up.z * dot(fallback, up),
  });
  const forward = len(proj) > 0.08 ? normalize(proj) : normalize(cross({ x: 1, y: 0, z: 0 }, up));
  const right = normalize(cross(forward, up));

  return {
    up,
    forward,
    right,
    isForwardCalibrated: Boolean(forwardHint),
    tiltAngleDeg,
    calibratedSamples: forwardHint ? 1 : 0,
  };
}

/**
 * Refines the mount forward axis using a linear acceleration sample measured during
 * straight-line acceleration (positive GPS speed delta, minimal heading change).
 * Note: during forward vehicle acceleration, accelerometer feels an inertial reaction
 * pointing backward (-forward), so we negate it.
 */
export function refineForwardAxis(
  prev: MountBasis,
  linearAcc: Vec3,
  isStraightAccel: boolean,
  isForwardSpeedGrowing: boolean
): MountBasis {
  if (!isStraightAccel || !isForwardSpeedGrowing) return prev;
  // Project onto horizontal plane perpendicular to up
  const dUp = dot(linearAcc, prev.up);
  const horiz = sub(linearAcc, { x: prev.up.x * dUp, y: prev.up.y * dUp, z: prev.up.z * dUp });
  const hLen = len(horiz);
  // Require meaningful acceleration (~0.08 g to 0.7 g) to reject noise & bumps
  if (hLen < 0.75 || hLen > 7.2) return prev;

  // Vehicle accelerates along -horiz (inertial mass lags backward on accelerometer)
  const candFwd = normalize({ x: -horiz.x, y: -horiz.y, z: -horiz.z });
  const weight = prev.isForwardCalibrated ? Math.max(0.08, 1 / (prev.calibratedSamples + 4)) : 1.0;

  // Ensure consistent sign once calibrated
  const sign = prev.isForwardCalibrated && dot(candFwd, prev.forward) < 0 ? -1 : 1;
  const blended = normalize({
    x: prev.forward.x * (1 - weight) + candFwd.x * sign * weight,
    y: prev.forward.y * (1 - weight) + candFwd.y * sign * weight,
    z: prev.forward.z * (1 - weight) + candFwd.z * sign * weight,
  });

  // Re-orthogonalize against up vector
  const projUp = dot(blended, prev.up);
  const forward = normalize(
    sub(blended, { x: prev.up.x * projUp, y: prev.up.y * projUp, z: prev.up.z * projUp })
  );
  const right = normalize(cross(forward, prev.up));

  return {
    up: prev.up,
    forward,
    right,
    isForwardCalibrated: true,
    tiltAngleDeg: prev.tiltAngleDeg,
    calibratedSamples: prev.calibratedSamples + 1,
  };
}

/**
 * Projects a raw linear acceleration vector (m/s²) into vehicle G-forces.
 * Returns gLong (+ accelerating, - braking) and gLat (+ right turn force, - left turn force).
 */
export function projectToVehicleG(linearAcc: Vec3, basis: MountBasis): { gLong: number; gLat: number } {
  const gLong = -dot(linearAcc, basis.forward) / 9.81;
  const gLat = dot(linearAcc, basis.right) / 9.81;
  return { gLong, gLat };
}
