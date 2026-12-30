import type { FuelEntry, TripCategory, TripRecord } from '../types';
import { formatDeNumber } from './telemetry';
import { detectTripStops } from './intelligence';

/**
 * Export one or more trips as a standard GPX 1.1 track file (works in any map/GPS tool offline).
 */
export function exportTripsGpx(trips: TripRecord[]): string {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const tracks = trips
    .filter((t) => t.points.length >= 2)
    .map((t) => {
      const startMs = new Date(t.dateIso).getTime();
      const name = `${new Date(t.dateIso).toLocaleDateString('de-DE')} ${t.startLabel} → ${t.endLabel} (${t.category})`;
      const pts = t.points
        .map((p) => {
          const timeIso = new Date(startMs + p.timestampOffsetSec * 1000).toISOString();
          return `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}"><ele>${Math.round(
            p.alt
          )}</ele><time>${timeIso}</time><extensions><speedKmh>${Math.round(
            p.speedKmh
          )}</speedKmh></extensions></trkpt>`;
        })
        .join('\n');
      return `  <trk>\n    <name>${esc(name)}</name>\n    <type>${esc(
        t.category
      )}</type>\n    <trkseg>\n${pts}\n    </trkseg>\n  </trk>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Telematik Offline" xmlns="http://www.topografix.com/GPX/1/1">\n  <metadata><name>Telematik Fahrtenbuch</name><time>${new Date().toISOString()}</time></metadata>\n${tracks}\n</gpx>`;
}

/**
 * Monthly summary aggregated by trip category (Arbeitsweg, Privat, Dienstlich, Urlaub).
 */
export interface MonthlyCategorySummary {
  monthKey: string; // e.g. "2026-12"
  monthLabel: string;
  totalTrips: number;
  totalKm: number;
  totalFuelCostEur: number;
  byCategory: Array<{
    category: TripCategory;
    trips: number;
    km: number;
    durationMin: number;
    fuelCostEur: number;
  }>;
}

export function buildMonthlySummary(trips: TripRecord[], monthKey?: string): MonthlyCategorySummary[] {
  const buckets = new Map<string, TripRecord[]>();
  trips.forEach((t) => {
    const key = t.dateIso.slice(0, 7);
    if (monthKey && key !== monthKey) return;
    const arr = buckets.get(key) ?? [];
    arr.push(t);
    buckets.set(key, arr);
  });

  return [...buckets.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, list]) => {
      const [y, m] = key.split('-').map(Number);
      const monthLabel = new Date(y, (m || 1) - 1, 1).toLocaleDateString('de-DE', {
        month: 'long',
        year: 'numeric',
      });
      const cats: TripCategory[] = ['Arbeitsweg', 'Privat', 'Dienstlich', 'Urlaub'];
      const byCategory = cats
        .map((category) => {
          const ct = list.filter((t) => t.category === category);
          return {
            category,
            trips: ct.length,
            km: Number(ct.reduce((s, t) => s + t.distanceKm, 0).toFixed(1)),
            durationMin: Number(ct.reduce((s, t) => s + t.durationMin, 0).toFixed(0)),
            fuelCostEur: Number(ct.reduce((s, t) => s + t.fuelCostEur, 0).toFixed(2)),
          };
        })
        .filter((c) => c.trips > 0);

      return {
        monthKey: key,
        monthLabel,
        totalTrips: list.length,
        totalKm: Number(list.reduce((s, t) => s + t.distanceKm, 0).toFixed(1)),
        totalFuelCostEur: Number(list.reduce((s, t) => s + t.fuelCostEur, 0).toFixed(2)),
        byCategory,
      };
    });
}

function pdfAscii(input: string): string {
  return input
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae')
    .replace(/Ö/g, 'Oe')
    .replace(/Ü/g, 'Ue')
    .replace(/ß/g, 'ss')
    .replace(/€|EUR/g, 'EUR')
    .replace(/Ø/g, 'Avg ')
    .replace(/→/g, '->')
    .replace(/·/g, '-')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Generates a real, standards-compliant single/multi-page offline PDF logbook
 * using built-in Helvetica fonts (zero external libraries, works 100% offline).
 */
export function buildLogbookPdfBytes(
  vehicleName: string,
  trips: TripRecord[],
  monthLabel: string
): Uint8Array {
  const lines: string[] = [
    `Telematik Fahrtenbuch - ${monthLabel}`,
    `Fahrzeug: ${vehicleName}`,
    `Erstellt: ${new Date().toLocaleString('de-DE')}`,
    '------------------------------------------------------------------------',
  ];

  const summaries = buildMonthlySummary(trips);
  if (summaries.length > 0) {
    lines.push('Monatsuebersicht nach Kategorie:');
    summaries.forEach((s) => {
      lines.push(
        `  ${s.monthLabel}: ${s.totalTrips} Fahrten | ${formatDeNumber(s.totalKm, 1)} km | ${formatDeNumber(
          s.totalFuelCostEur,
          2
        )} EUR`
      );
      s.byCategory.forEach((c) => {
        lines.push(
          `    - ${c.category}: ${c.trips} Fahrten, ${formatDeNumber(c.km, 1)} km, ${c.durationMin} Min, ${formatDeNumber(
            c.fuelCostEur,
            2
          )} EUR`
        );
      });
    });
    lines.push('------------------------------------------------------------------------');
  }

  lines.push('Datum         Kat.         Distanz   Dauer   Avg    Score  Strecke');
  trips.slice(0, 260).forEach((t) => {
    const dt = new Date(t.dateIso).toLocaleDateString('de-DE');
    const cat = t.category.slice(0, 10).padEnd(11, ' ');
    const km = `${formatDeNumber(t.distanceKm, 1)}km`.padStart(7, ' ');
    const dur = `${Math.round(t.durationMin)}m`.padStart(6, ' ');
    const spd = `${Math.round(t.avgSpeedKmh)}kmh`.padStart(6, ' ');
    const sc = (t.score.overall !== null ? String(t.score.overall) : '-').padStart(5, ' ');
    const route = `${t.startLabel} -> ${t.endLabel}`.slice(0, 24);
    lines.push(`${dt}  ${cat} ${km}  ${dur}  ${spd}  ${sc}  ${route}`);
  });

  // Paginate lines (48 lines per A4 page)
  const perPage = 48;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += perPage) {
    pages.push(lines.slice(i, i + perPage));
  }
  if (pages.length === 0) pages.push(['Keine Fahrten vorhanden.']);

  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(''); // placeholder 1
  const pagesId = addObj(''); // placeholder 2
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>');
  const pageIds: number[] = [];

  pages.forEach((pageLines, idx) => {
    const ops = ['BT', '/F1 8.6 Tf', '40 800 Td', '14 TL'];
    pageLines.forEach((ln, li) => {
      if (li === 0) ops.push(`(${pdfAscii(ln)}) Tj`);
      else ops.push(`T* (${pdfAscii(ln)}) Tj`);
    });
    ops.push(`T* (Seite ${idx + 1} / ${pages.length}) Tj`, 'ET');
    const stream = ops.join('\n');
    const contentId = addObj(
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  objects.forEach((body, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

/**
 * Compares two trips side-by-side (duration, stops, wait time, speed profile by distance %).
 */
export interface TripComparison {
  tripA: TripRecord;
  tripB: TripRecord;
  durationDiffMin: number; // A - B (negative => A is faster)
  stopsA: number;
  stopsB: number;
  waitSecA: number;
  waitSecB: number;
  seriesA: number[]; // 20 sampled speeds along normalized distance
  seriesB: number[];
}

function sampleSpeedsByProgress(trip: TripRecord, buckets = 20): number[] {
  const pts = trip.points;
  if (pts.length === 0) return Array(buckets).fill(0);
  const out: number[] = [];
  for (let i = 0; i < buckets; i++) {
    const idx = Math.min(pts.length - 1, Math.round((i / (buckets - 1)) * (pts.length - 1)));
    out.push(Math.round(pts[idx].speedKmh));
  }
  return out;
}

export function compareTrips(tripA: TripRecord, tripB: TripRecord): TripComparison {
  const stopsAList = detectTripStops(tripA);
  const stopsBList = detectTripStops(tripB);
  const waitSecA = Math.round(stopsAList.reduce((s, x) => s + x.waitSec, 0));
  const waitSecB = Math.round(stopsBList.reduce((s, x) => s + x.waitSec, 0));
  return {
    tripA,
    tripB,
    durationDiffMin: Number((tripA.durationMin - tripB.durationMin).toFixed(1)),
    stopsA: stopsAList.length,
    stopsB: stopsBList.length,
    waitSecA,
    waitSecB,
    seriesA: sampleSpeedsByProgress(tripA),
    seriesB: sampleSpeedsByProgress(tripB),
  };
}

/**
 * Analyzes user's own fuel receipts by weekday & time-of-day window (honest real entries only).
 */
export interface FuelPriceTimingInsights {
  byWeekday: Array<{ label: string; avgPrice: number; count: number }>;
  byTimeWindow: Array<{ label: string; avgPrice: number; count: number }>;
  cheapestWeekday: { label: string; avgPrice: number } | null;
  cheapestWindow: { label: string; avgPrice: number } | null;
}

export function computeFuelPriceTiming(entries: FuelEntry[]): FuelPriceTimingInsights {
  const dayNames = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const dayBuckets: number[][] = Array.from({ length: 7 }, () => []);
  const winDefs = [
    { label: '00–06', check: (h: number) => h < 6 },
    { label: '06–10', check: (h: number) => h >= 6 && h < 10 },
    { label: '10–14', check: (h: number) => h >= 10 && h < 14 },
    { label: '14–18', check: (h: number) => h >= 14 && h < 18 },
    { label: '18–21', check: (h: number) => h >= 18 && h < 21 },
    { label: '21–24', check: (h: number) => h >= 21 },
  ];
  const winBuckets: number[][] = winDefs.map(() => []);

  entries.forEach((e) => {
    const d = new Date(e.dateIso);
    if (Number.isNaN(d.getTime())) return;
    dayBuckets[d.getDay()].push(e.pricePerLiterEur);
    const h = d.getHours();
    const wi = winDefs.findIndex((w) => w.check(h));
    if (wi >= 0) winBuckets[wi].push(e.pricePerLiterEur);
  });

  const mean = (arr: number[]) =>
    Number((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(3));

  const byWeekday = dayBuckets
    .map((arr, idx) => ({
      label: dayNames[idx],
      avgPrice: arr.length ? mean(arr) : 0,
      count: arr.length,
    }))
    .filter((x) => x.count > 0);

  const byTimeWindow = winBuckets
    .map((arr, idx) => ({
      label: winDefs[idx].label,
      avgPrice: arr.length ? mean(arr) : 0,
      count: arr.length,
    }))
    .filter((x) => x.count > 0);

  const cheapestWeekday =
    byWeekday.length > 0
      ? [...byWeekday].sort((a, b) => a.avgPrice - b.avgPrice)[0]
      : null;
  const cheapestWindow =
    byTimeWindow.length > 0
      ? [...byTimeWindow].sort((a, b) => a.avgPrice - b.avgPrice)[0]
      : null;

  return { byWeekday, byTimeWindow, cheapestWeekday, cheapestWindow };
}

/**
 * Compares summer vs winter (vs all-season) tires using real tagged trips.
 */
export interface TireSeasonStat {
  season: 'Sommer' | 'Winter' | 'Ganzjahr';
  tripCount: number;
  totalKm: number;
  avgL100: number | null;
  avgScore: number | null;
  maxCornerG: number;
  maxBrakeG: number;
}

export function computeTireSeasonStats(trips: TripRecord[]): TireSeasonStat[] {
  const seasons: Array<'Sommer' | 'Winter' | 'Ganzjahr'> = ['Sommer', 'Winter', 'Ganzjahr'];
  return seasons
    .map((season) => {
      const list = trips.filter((t) => t.tireSeason === season);
      if (list.length === 0) return null;
      const scored = list.filter((t) => t.score.isValidForScore && t.score.overall !== null);
      const km = list.reduce((s, t) => s + t.distanceKm, 0);
      const fuel = list.reduce((s, t) => s + t.fuelUsedLiters, 0);
      return {
        season,
        tripCount: list.length,
        totalKm: Number(km.toFixed(1)),
        avgL100: km > 0.5 ? Number(((fuel / km) * 100).toFixed(2)) : null,
        avgScore:
          scored.length > 0
            ? Math.round(scored.reduce((s, t) => s + (t.score.overall ?? 0), 0) / scored.length)
            : null,
        maxCornerG: Number(Math.max(...list.map((t) => t.maxCornerG)).toFixed(2)),
        maxBrakeG: Number(Math.max(...list.map((t) => t.maxBrakeG)).toFixed(2)),
      };
    })
    .filter((x): x is TireSeasonStat => x !== null);
}
