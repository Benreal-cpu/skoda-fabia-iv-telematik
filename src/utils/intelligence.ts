import type {
  DepartureSlotStat,
  LearnedBrakeZone,
  LearnedCorridor,
  LearnedCurve,
  LearnedMapSnapshot,
  LearnedPlace,
  LearnedTrafficLight,
  PlaceKind,
  PlaceOverride,
  RoutePoint,
  TrafficLightSlotStat,
  TripRecord,
} from '../types';
import { computeBearingDeg, haversineKm } from './telemetry';

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  return haversineKm(lat1, lng1, lat2, lng2) * 1000;
}

function angleDiffDeg(a: number, b: number): number {
  let d = ((b - a + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

export function formatSlotLabel(slotIndex: number): string {
  const safe = ((slotIndex % 48) + 48) % 48;
  const h = Math.floor(safe / 2);
  const m = (safe % 2) * 30;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function dateToSlotIndex(iso: string): number {
  const d = new Date(iso);
  return Math.min(47, Math.max(0, Math.floor((d.getHours() * 60 + d.getMinutes()) / 30)));
}

function circularSlotDistance(a: number, b: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, 48 - d);
}

interface RawStop {
  lat: number;
  lng: number;
  waitSec: number;
  timeOffsetSec: number;
  slotIndex: number;
  tripDateIso: string;
}

interface RawCurve {
  lat: number;
  lng: number;
  angleDeg: number;
  direction: 'Links' | 'Rechts';
  speedKmh: number;
  peakLatG: number;
}

/**
 * Extracts genuine stops along a trip (potential traffic lights / intersections),
 * excluding departure and arrival zones within 150 m of start/end.
 */
export function detectTripStops(trip: TripRecord): RawStop[] {
  const pts = trip.points;
  if (pts.length < 4) return [];
  const start = pts[0];
  const end = pts[pts.length - 1];
  const baseMs = new Date(trip.dateIso).getTime();

  const stops: RawStop[] = [];
  let inStop = false;
  let stopStartIdx = 0;

  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const isStopped = p.speedKmh <= 6.5;
    if (isStopped && !inStop) {
      inStop = true;
      stopStartIdx = i;
    } else if ((!isStopped || i === pts.length - 1) && inStop) {
      inStop = false;
      const stopEndIdx = isStopped ? i : i - 1;
      const sPt = pts[stopStartIdx];
      const ePt = pts[stopEndIdx];
      const waitSec = Math.max(2, ePt.timestampOffsetSec - sPt.timestampOffsetSec);

      const farFromStart = haversineMeters(start.lat, start.lng, sPt.lat, sPt.lng) >= 145;
      const farFromEnd = haversineMeters(end.lat, end.lng, sPt.lat, sPt.lng) >= 145;

      // Require real dwell >= 4s and <= 240s away from start/end parking
      if (farFromStart && farFromEnd && waitSec >= 4 && waitSec <= 240) {
        let sumLat = 0;
        let sumLng = 0;
        const count = stopEndIdx - stopStartIdx + 1;
        for (let k = stopStartIdx; k <= stopEndIdx; k++) {
          sumLat += pts[k].lat;
          sumLng += pts[k].lng;
        }
        const stopIso = new Date(baseMs + sPt.timestampOffsetSec * 1000).toISOString();
        stops.push({
          lat: sumLat / count,
          lng: sumLng / count,
          waitSec,
          timeOffsetSec: sPt.timestampOffsetSec,
          slotIndex: dateToSlotIndex(stopIso),
          tripDateIso: trip.dateIso,
        });
      }
    }
  }
  return stops;
}

/**
 * Extracts significant curves from heading changes + lateral G-forces.
 */
export function detectTripCurves(trip: TripRecord): RawCurve[] {
  const pts = trip.points;
  if (pts.length < 5) return [];

  const curves: RawCurve[] = [];
  let lastCurveOffset = -10;

  for (let i = 2; i < pts.length - 2; i++) {
    const pPrev = pts[i - 2];
    const pCur = pts[i];
    const pNext = pts[i + 2];

    if (pCur.speedKmh < 16) continue;
    if (pCur.timestampOffsetSec - lastCurveOffset < 4) continue;

    const d1 = haversineMeters(pPrev.lat, pPrev.lng, pCur.lat, pCur.lng);
    const d2 = haversineMeters(pCur.lat, pCur.lng, pNext.lat, pNext.lng);
    if (d1 < 8 || d2 < 8) continue;

    const b1 = computeBearingDeg(pPrev.lat, pPrev.lng, pCur.lat, pCur.lng);
    const b2 = computeBearingDeg(pCur.lat, pCur.lng, pNext.lat, pNext.lng);
    const delta = angleDiffDeg(b1, b2);
    const absDelta = Math.abs(delta);
    const absG = Math.max(Math.abs(pPrev.gLat), Math.abs(pCur.gLat), Math.abs(pNext.gLat));

    if (absDelta >= 28 || (absDelta >= 16 && absG >= 0.22)) {
      curves.push({
        lat: pCur.lat,
        lng: pCur.lng,
        angleDeg: Math.min(180, Math.round(absDelta)),
        direction: delta < 0 ? 'Links' : 'Rechts',
        speedKmh: Math.round(pCur.speedKmh),
        peakLatG: Number(absG.toFixed(2)),
      });
      lastCurveOffset = pCur.timestampOffsetSec;
    }
  }
  return curves;
}

interface PlaceClusterAcc {
  latSum: number;
  lngSum: number;
  count: number;
  morningStarts: number;
  morningEnds: number;
  eveningStarts: number;
  eveningEnds: number;
}

function discoverPlaces(
  trips: TripRecord[],
  overrides: PlaceOverride[]
): LearnedPlace[] {
  const clusters: PlaceClusterAcc[] = [];
  const RADIUS_M = 175;

  const pushEndpoint = (
    lat: number,
    lng: number,
    iso: string,
    isStart: boolean,
    isWeekday: boolean
  ) => {
    if (lat === 0 && lng === 0) return;
    const h = new Date(iso).getHours();
    let bestIdx = -1;
    let bestD = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      const cLat = clusters[i].latSum / clusters[i].count;
      const cLng = clusters[i].lngSum / clusters[i].count;
      const d = haversineMeters(cLat, cLng, lat, lng);
      if (d <= RADIUS_M && d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) {
      clusters.push({
        latSum: lat,
        lngSum: lng,
        count: 1,
        morningStarts: 0,
        morningEnds: 0,
        eveningStarts: 0,
        eveningEnds: 0,
      });
      bestIdx = clusters.length - 1;
    } else {
      clusters[bestIdx].latSum += lat;
      clusters[bestIdx].lngSum += lng;
      clusters[bestIdx].count += 1;
    }

    const c = clusters[bestIdx];
    if (isWeekday) {
      if (h >= 5 && h <= 11) {
        if (isStart) c.morningStarts += 1;
        else c.morningEnds += 1;
      } else if (h >= 14 && h <= 21) {
        if (isStart) c.eveningStarts += 1;
        else c.eveningEnds += 1;
      }
    }
  };

  for (const trip of trips) {
    if (trip.points.length < 2) continue;
    const d = new Date(trip.dateIso);
    const wd = d.getDay() >= 1 && d.getDay() <= 5;
    const startPt = trip.points[0];
    const endPt = trip.points[trip.points.length - 1];
    const endIso = new Date(d.getTime() + trip.durationMin * 60000).toISOString();
    pushEndpoint(startPt.lat, startPt.lng, trip.dateIso, true, wd);
    pushEndpoint(endPt.lat, endPt.lng, endIso, false, wd);
  }

  // Score clusters to infer Home vs Work honestly
  const places: LearnedPlace[] = clusters.map((c, idx) => {
    const lat = c.latSum / c.count;
    const lng = c.lngSum / c.count;
    return {
      id: `place-${idx}`,
      lat,
      lng,
      label: `Ort ${idx + 1}`,
      kind: 'other' as PlaceKind,
      confidence: Math.min(1, c.count / 5),
      visits: c.count,
      morningStarts: c.morningStarts,
      morningEnds: c.morningEnds,
      eveningStarts: c.eveningStarts,
      eveningEnds: c.eveningEnds,
    };
  });

  // Apply explicit user overrides first
  for (const p of places) {
    const ov = overrides.find((o) => haversineMeters(o.lat, o.lng, p.lat, p.lng) <= 220);
    if (ov) {
      p.label = ov.label;
      p.kind = ov.kind;
      p.confidence = 1;
    }
  }

  // Auto-label Zuhause & Arbeit if not already overridden and visits >= 2
  const hasHome = places.some((p) => p.kind === 'home');
  if (!hasHome) {
    const candidate = [...places]
      .filter((p) => p.kind === 'other' && p.visits >= 2)
      .sort(
        (a, b) =>
          b.morningStarts + b.eveningEnds - (a.morningStarts + a.eveningEnds) ||
          b.visits - a.visits
      )[0];
    if (candidate && candidate.morningStarts + candidate.eveningEnds >= 1) {
      candidate.kind = 'home';
      candidate.label = 'Zuhause';
    }
  }

  const hasWork = places.some((p) => p.kind === 'work');
  if (!hasWork) {
    const candidate = [...places]
      .filter((p) => p.kind === 'other' && p.visits >= 2)
      .sort(
        (a, b) =>
          b.morningEnds + b.eveningStarts - (a.morningEnds + a.eveningStarts) ||
          b.visits - a.visits
      )[0];
    if (candidate && candidate.morningEnds + candidate.eveningStarts >= 1) {
      candidate.kind = 'work';
      candidate.label = 'Arbeit';
    }
  }

  return places.sort((a, b) => b.visits - a.visits);
}

function matchPlace(
  places: LearnedPlace[],
  lat: number,
  lng: number,
  maxDistM = 200
): LearnedPlace | null {
  let best: LearnedPlace | null = null;
  let bestD = Infinity;
  for (const p of places) {
    const d = haversineMeters(p.lat, p.lng, lat, lng);
    if (d <= maxDistM && d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/**
 * Main on-device learning engine.
 * Discovers places, traffic lights (with red/green time-of-day probabilities!),
 * curves, brake zones, commute corridors, and optimal green-wave departure times.
 */
export function analyzeLearnedMap(
  trips: TripRecord[],
  placeOverrides: PlaceOverride[] = []
): LearnedMapSnapshot {
  const validTrips = trips.filter((t) => t.points.length >= 3);
  const analyzedPointCount = validTrips.reduce((s, t) => s + t.points.length, 0);

  if (validTrips.length === 0) {
    return {
      places: [],
      trafficLights: [],
      curves: [],
      brakeZones: [],
      corridors: [],
      analyzedTripCount: 0,
      analyzedPointCount: 0,
      totalLearnedFeatures: 0,
    };
  }

  const places = discoverPlaces(validTrips, placeOverrides);

  // 1. Collect & cluster traffic light / stop nodes across ALL trips
  interface StopAcc {
    latSum: number;
    lngSum: number;
    waits: number[];
    redBySlot: Map<number, number>;
    greenBySlot: Map<number, number>;
    waitBySlot: Map<number, number[]>;
    lastSeenIso: string;
    totalPasses: number;
    redCount: number;
    greenCount: number;
  }

  const stopClusters: StopAcc[] = [];
  const tripStopsMap = new Map<string, RawStop[]>();

  for (const trip of validTrips) {
    const stops = detectTripStops(trip);
    tripStopsMap.set(trip.id, stops);

    for (const s of stops) {
      let bestIdx = -1;
      let bestD = Infinity;
      for (let i = 0; i < stopClusters.length; i++) {
        const c = stopClusters[i];
        const d = haversineMeters(c.latSum / c.redCount, c.lngSum / c.redCount, s.lat, s.lng);
        if (d <= 52 && d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }

      if (bestIdx === -1) {
        stopClusters.push({
          latSum: s.lat,
          lngSum: s.lng,
          waits: [s.waitSec],
          redBySlot: new Map([[s.slotIndex, 1]]),
          greenBySlot: new Map(),
          waitBySlot: new Map([[s.slotIndex, [s.waitSec]]]),
          lastSeenIso: s.tripDateIso,
          totalPasses: 1,
          redCount: 1,
          greenCount: 0,
        });
      } else {
        const c = stopClusters[bestIdx];
        c.latSum += s.lat;
        c.lngSum += s.lng;
        c.redCount += 1;
        c.totalPasses += 1;
        c.waits.push(s.waitSec);
        c.redBySlot.set(s.slotIndex, (c.redBySlot.get(s.slotIndex) ?? 0) + 1);
        const wList = c.waitBySlot.get(s.slotIndex) ?? [];
        wList.push(s.waitSec);
        c.waitBySlot.set(s.slotIndex, wList);
        if (s.tripDateIso > c.lastSeenIso) c.lastSeenIso = s.tripDateIso;
      }
    }
  }

  // Re-scan ALL trips for GREEN pass-throughs near every discovered stop cluster!
  const trafficLights: LearnedTrafficLight[] = stopClusters.map((c, idx) => {
    const cLat = c.latSum / Math.max(1, c.redCount);
    const cLng = c.lngSum / Math.max(1, c.redCount);

    for (const trip of validTrips) {
      const tStops = tripStopsMap.get(trip.id) ?? [];
      const stoppedHere = tStops.some((ts) => haversineMeters(ts.lat, ts.lng, cLat, cLng) <= 55);
      if (stoppedHere) continue;

      // Did this trip drive right through this node WITHOUT stopping?
      let passPt: RoutePoint | null = null;
      let minDist = Infinity;
      for (const pt of trip.points) {
        const d = haversineMeters(pt.lat, pt.lng, cLat, cLng);
        if (d <= 44 && d < minDist) {
          minDist = d;
          passPt = pt;
        }
      }
      if (passPt && passPt.speedKmh >= 14) {
        const passIso = new Date(
          new Date(trip.dateIso).getTime() + passPt.timestampOffsetSec * 1000
        ).toISOString();
        const slot = dateToSlotIndex(passIso);
        c.greenCount += 1;
        c.totalPasses += 1;
        c.greenBySlot.set(slot, (c.greenBySlot.get(slot) ?? 0) + 1);
      }
    }

    const avgWaitSec = Math.round(
      c.waits.reduce((sum, v) => sum + v, 0) / Math.max(1, c.waits.length)
    );
    const maxWaitSec = Math.round(Math.max(...c.waits));
    const overallGreenPct = Math.round((c.greenCount / Math.max(1, c.totalPasses)) * 100);

    // Build slot statistics with smooth neighbor weighting
    const activeSlots = new Set<number>([...c.redBySlot.keys(), ...c.greenBySlot.keys()]);
    const slotStats: TrafficLightSlotStat[] = Array.from(activeSlots)
      .sort((a, b) => a - b)
      .map((slot) => {
        const red = c.redBySlot.get(slot) ?? 0;
        const green = c.greenBySlot.get(slot) ?? 0;
        const waits = c.waitBySlot.get(slot) ?? [];
        const meanW =
          waits.length > 0 ? Math.round(waits.reduce((s, x) => s + x, 0) / waits.length) : avgWaitSec;
        return {
          slotIndex: slot,
          label: formatSlotLabel(slot),
          redCount: red,
          greenCount: green,
          greenPct: Math.round((green / Math.max(1, red + green)) * 100),
          avgWaitSec: meanW,
        };
      });

    const isLikelyAmpel = avgWaitSec >= 10 || (c.greenCount > 0 && c.redCount >= 1);

    return {
      id: `tl-${idx}`,
      lat: cLat,
      lng: cLng,
      kind: isLikelyAmpel ? 'ampel' : 'stopp',
      redCount: c.redCount,
      greenCount: c.greenCount,
      totalPasses: c.totalPasses,
      avgWaitSec,
      maxWaitSec,
      overallGreenPct,
      slotStats,
      lastSeenIso: c.lastSeenIso,
    };
  });

  // 2. Discover & cluster Curves
  interface CurveAcc {
    latSum: number;
    lngSum: number;
    angles: number[];
    speeds: number[];
    peakG: number;
    leftCount: number;
    rightCount: number;
    count: number;
  }
  const curveClusters: CurveAcc[] = [];

  for (const trip of validTrips) {
    const rawCurves = detectTripCurves(trip);
    for (const rc of rawCurves) {
      let bestIdx = -1;
      let bestD = Infinity;
      for (let i = 0; i < curveClusters.length; i++) {
        const c = curveClusters[i];
        const d = haversineMeters(c.latSum / c.count, c.lngSum / c.count, rc.lat, rc.lng);
        if (d <= 55 && d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) {
        curveClusters.push({
          latSum: rc.lat,
          lngSum: rc.lng,
          angles: [rc.angleDeg],
          speeds: [rc.speedKmh],
          peakG: rc.peakLatG,
          leftCount: rc.direction === 'Links' ? 1 : 0,
          rightCount: rc.direction === 'Rechts' ? 1 : 0,
          count: 1,
        });
      } else {
        const c = curveClusters[bestIdx];
        c.latSum += rc.lat;
        c.lngSum += rc.lng;
        c.angles.push(rc.angleDeg);
        c.speeds.push(rc.speedKmh);
        c.peakG = Math.max(c.peakG, rc.peakLatG);
        if (rc.direction === 'Links') c.leftCount += 1;
        else c.rightCount += 1;
        c.count += 1;
      }
    }
  }

  const curves: LearnedCurve[] = curveClusters.map((c, idx) => {
    const avgAngleDeg = Math.round(c.angles.reduce((s, v) => s + v, 0) / c.count);
    const avgSpeedKmh = Math.round(c.speeds.reduce((s, v) => s + v, 0) / c.count);
    const severity = avgAngleDeg >= 72 || c.peakG >= 0.42
      ? 'scharf'
      : avgAngleDeg >= 44 || c.peakG >= 0.28
        ? 'mittel'
        : 'leicht';
    return {
      id: `curve-${idx}`,
      lat: c.latSum / c.count,
      lng: c.lngSum / c.count,
      direction: c.leftCount >= c.rightCount ? 'Links' : 'Rechts',
      severity,
      avgAngleDeg,
      avgSpeedKmh,
      peakLatG: Number(c.peakG.toFixed(2)),
      occurrences: c.count,
    };
  });

  // 3. Discover & cluster recurring hard Brake Zones
  interface BrakeAcc {
    latSum: number;
    lngSum: number;
    decels: number[];
    speeds: number[];
    count: number;
  }
  const brakeClusters: BrakeAcc[] = [];

  for (const trip of validTrips) {
    for (const ev of trip.events) {
      if (ev.type !== 'harsh_brake') continue;
      let bestIdx = -1;
      let bestD = Infinity;
      for (let i = 0; i < brakeClusters.length; i++) {
        const c = brakeClusters[i];
        const d = haversineMeters(c.latSum / c.count, c.lngSum / c.count, ev.lat, ev.lng);
        if (d <= 55 && d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      if (bestIdx === -1) {
        brakeClusters.push({
          latSum: ev.lat,
          lngSum: ev.lng,
          decels: [Math.abs(ev.gForce)],
          speeds: [ev.speedKmh],
          count: 1,
        });
      } else {
        const c = brakeClusters[bestIdx];
        c.latSum += ev.lat;
        c.lngSum += ev.lng;
        c.decels.push(Math.abs(ev.gForce));
        c.speeds.push(ev.speedKmh);
        c.count += 1;
      }
    }
  }

  const brakeZones: LearnedBrakeZone[] = brakeClusters.map((c, idx) => ({
    id: `brake-${idx}`,
    lat: c.latSum / c.count,
    lng: c.lngSum / c.count,
    occurrences: c.count,
    avgDecelG: Number((c.decels.reduce((s, v) => s + v, 0) / c.count).toFixed(2)),
    avgSpeedKmh: Math.round(c.speeds.reduce((s, v) => s + v, 0) / c.count),
  }));

  // 4. Discover Corridors & Optimal Green-Wave Departure Windows!
  const corrGroups = new Map<
    string,
    { from: LearnedPlace; to: LearnedPlace; trips: TripRecord[] }
  >();

  for (const trip of validTrips) {
    const fromP = matchPlace(places, trip.points[0].lat, trip.points[0].lng, 220);
    const toP = matchPlace(
      places,
      trip.points[trip.points.length - 1].lat,
      trip.points[trip.points.length - 1].lng,
      220
    );
    if (!fromP || !toP || fromP.id === toP.id) continue;
    const key = `${fromP.id}__${toP.id}`;
    const existing = corrGroups.get(key);
    if (existing) existing.trips.push(trip);
    else corrGroups.set(key, { from: fromP, to: toP, trips: [trip] });
  }

  const corridors: LearnedCorridor[] = [];
  for (const [key, grp] of corrGroups.entries()) {
    const { from, to, trips: cTrips } = grp;
    const isCommute =
      (from.kind === 'home' && to.kind === 'work') ||
      (from.kind === 'work' && to.kind === 'home') ||
      cTrips.some((t) => t.category === 'Arbeitsweg');

    // Per-trip light performance along corridor
    const tripMetrics = cTrips.map((t) => {
      const tStops = tripStopsMap.get(t.id) ?? [];
      let lightsPassed = 0;
      let lightsGreen = 0;
      for (const tl of trafficLights) {
        const hitStop = tStops.some((ts) => haversineMeters(ts.lat, ts.lng, tl.lat, tl.lng) <= 55);
        if (hitStop) {
          lightsPassed += 1;
        } else {
          const passed = t.points.some(
            (pt) => haversineMeters(pt.lat, pt.lng, tl.lat, tl.lng) <= 44 && pt.speedKmh >= 14
          );
          if (passed) {
            lightsPassed += 1;
            lightsGreen += 1;
          }
        }
      }
      const greenPct =
        lightsPassed > 0
          ? (lightsGreen / lightsPassed) * 100
          : tStops.length === 0
            ? 100
            : Math.max(0, 100 - tStops.length * 22);
      const d = new Date(t.dateIso);
      return {
        trip: t,
        slot: dateToSlotIndex(t.dateIso),
        isWeekday: d.getDay() >= 1 && d.getDay() <= 5,
        stops: tStops.length,
        greenPct,
      };
    });

    const avgDistanceKm = Number(
      (cTrips.reduce((s, t) => s + t.distanceKm, 0) / cTrips.length).toFixed(2)
    );
    const avgDurationMin = Number(
      (cTrips.reduce((s, t) => s + t.durationMin, 0) / cTrips.length).toFixed(1)
    );
    const avgStops = Number(
      (tripMetrics.reduce((s, m) => s + m.stops, 0) / tripMetrics.length).toFixed(1)
    );
    const avgGreenWavePct = Math.round(
      tripMetrics.reduce((s, m) => s + m.greenPct, 0) / tripMetrics.length
    );

    // Aggregate 30-min Departure Slots (include every slot that has real trips directly or within +-1 slot)
    const activeSlotSet = new Set<number>();
    tripMetrics.forEach((m) => {
      activeSlotSet.add(m.slot);
    });

    const departureSlots: DepartureSlotStat[] = Array.from(activeSlotSet)
      .sort((a, b) => a - b)
      .map((slot) => {
        let weightSum = 0;
        let durSum = 0;
        let stopSum = 0;
        let greenSum = 0;
        let fuelSum = 0;
        let directCount = 0;

        for (const tm of tripMetrics) {
          if (tm.slot === slot) directCount += 1;
          const distSlots = circularSlotDistance(tm.slot, slot);
          if (distSlots > 1) continue;
          // Gentle kernel smoothing with immediate neighbor slot (±30 min)
          const w = distSlots === 0 ? 1.0 : 0.35;
          weightSum += w;
          durSum += tm.trip.durationMin * w;
          stopSum += tm.stops * w;
          greenSum += tm.greenPct * w;
          fuelSum += tm.trip.estimatedLPer100Km * w;
        }

        const avgDur = durSum / weightSum;
        const avgSt = stopSum / weightSum;
        const gwPct = Math.round(greenSum / weightSum);
        const avgCons = fuelSum / weightSum;

        // Composite quality score favoring high green-% and shorter trip duration
        const durNorm = Math.max(0, Math.min(100, 100 - (avgDur - avgDurationMin) * 8));
        const quality = Math.round(gwPct * 0.65 + durNorm * 0.35);

        return {
          slotIndex: slot,
          minuteOfDay: slot * 30,
          label: formatSlotLabel(slot),
          tripCount: directCount,
          weightedSamples: Number(weightSum.toFixed(1)),
          avgDurationMin: Number(avgDur.toFixed(1)),
          avgStops: Number(avgSt.toFixed(1)),
          greenWavePct: gwPct,
          avgConsumptionL100: Number(avgCons.toFixed(1)),
          score: quality,
        };
      });

    const sortedByScore = [...departureSlots].sort((a, b) => b.score - a.score);
    const hasEnoughForRec = cTrips.length >= 2 && departureSlots.length >= 1;
    const confidenceLabel =
      cTrips.length >= 10
        ? 'Hoch'
        : cTrips.length >= 5
          ? 'Mittel'
          : cTrips.length >= 2
            ? 'Niedrig'
            : 'Aufbau';

    const repTrip = [...cTrips].sort((a, b) => b.points.length - a.points.length)[0];

    corridors.push({
      id: key,
      fromPlaceId: from.id,
      toPlaceId: to.id,
      label: `${from.label} → ${to.label}`,
      isCommute,
      tripIds: cTrips.map((t) => t.id),
      tripCount: cTrips.length,
      avgDistanceKm,
      avgDurationMin,
      avgStops,
      avgGreenWavePct,
      weekdayCount: tripMetrics.filter((m) => m.isWeekday).length,
      representativeRoute: repTrip.points,
      departureSlots,
      bestSlot: hasEnoughForRec ? sortedByScore[0] : null,
      worstSlot:
        hasEnoughForRec && sortedByScore.length >= 2
          ? sortedByScore[sortedByScore.length - 1]
          : null,
      confidenceLabel,
    });
  }

  corridors.sort((a, b) => (b.isCommute ? 1 : 0) - (a.isCommute ? 1 : 0) || b.tripCount - a.tripCount);

  return {
    places,
    trafficLights,
    curves,
    brakeZones,
    corridors,
    analyzedTripCount: validTrips.length,
    analyzedPointCount,
    totalLearnedFeatures: trafficLights.length + curves.length + brakeZones.length + places.length,
  };
}

/**
 * Estimates green probability of a specific traffic light at a target 30-min slot
 * using circular neighbor weighting (falls back transparently to overallGreenPct).
 */
export function estimateLightGreenPctAtSlot(
  light: LearnedTrafficLight,
  targetSlot: number
): { greenPct: number; samplesHere: number } {
  let wGreen = 0;
  let wTotal = 0;
  let exactSamples = 0;

  for (const s of light.slotStats) {
    const dist = circularSlotDistance(s.slotIndex, targetSlot);
    if (dist === 0) exactSamples = s.redCount + s.greenCount;
    if (dist <= 2) {
      const w = dist === 0 ? 1.0 : dist === 1 ? 0.45 : 0.18;
      wGreen += s.greenCount * w;
      wTotal += (s.redCount + s.greenCount) * w;
    }
  }

  if (wTotal > 0) {
    return {
      greenPct: Math.round((wGreen / wTotal) * 100),
      samplesHere: exactSamples,
    };
  }
  return {
    greenPct: light.overallGreenPct,
    samplesHere: 0,
  };
}
