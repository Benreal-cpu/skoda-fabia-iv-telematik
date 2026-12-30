import type {
  CarBodyTemplate,
  FuelGrade,
  VehicleDimensionsMm,
  VehiclePreset,
} from '../types';

export interface OnlineVehicleHit {
  pageTitle: string;
  snippet: string;
  thumbnailUrl: string | null;
  source: 'wikipedia' | 'nhtsa';
}

export interface OnlineVehicleDetail {
  preset: VehiclePreset;
  summary: string;
  foundFields: string[];
  missingFields: string[];
  engineChoices: string[];
  thumbnailUrl: string | null;
  sourceUrl: string;
}

const KNOWN_MAKES = [
  'Škoda',
  'Skoda',
  'Volkswagen',
  'VW',
  'Audi',
  'BMW',
  'Mercedes-Benz',
  'Mercedes',
  'SEAT',
  'Cupra',
  'Opel',
  'Ford',
  'Hyundai',
  'Kia',
  'Toyota',
  'Honda',
  'Mazda',
  'Nissan',
  'Renault',
  'Peugeot',
  'Citroën',
  'Fiat',
  'Dacia',
  'Volvo',
  'Porsche',
  'Tesla',
  'Mini',
  'Suzuki',
  'Subaru',
  'Mitsubishi',
  'Alfa Romeo',
  'Jeep',
  'Land Rover',
  'Lexus',
  'Polestar',
];

function stripWikiMarkup(raw: string): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref[^/>]*\/>/gi, '')
    .replace(/<br\s*\/?>/gi, ' · ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/'{2,}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFirstMm(raw: string | undefined, min: number, max: number): number | undefined {
  if (!raw) return undefined;
  const cleaned = stripWikiMarkup(raw).replace(/\./g, '').replace(/,/g, '.');
  const nums = cleaned.match(/\d{4}/g);
  if (!nums) return undefined;
  for (const n of nums) {
    const val = parseInt(n, 10);
    if (val >= min && val <= max) return val;
  }
  return undefined;
}

function inferBodyTemplate(text: string): CarBodyTemplate {
  const lower = text.toLowerCase();
  if (/suv|crossover|geländewagen|tiguan|t-roc|kamiq|karoq|kodiaq|q3|q5|x1|x3|x5|gla|glb|glc|tucson|kona/.test(lower)) {
    return 'suv';
  }
  if (/kombi|variant|avant|touring|turnier|sportback|estate|t-modell|shooting brake/.test(lower)) {
    return 'combi';
  }
  if (/coup[eé]|cabrio|roadster|sportwagen|911|tt|z4|gt\b|mustang|cayman/.test(lower)) {
    return 'coupe';
  }
  if (/limousine|stufenheck|sedan|a4|a6|a8|3er|5er|c-klasse|e-klasse|passat|model 3|model s|octavia/.test(lower)) {
    if (/hatch|kleinwagen|schrägheck|compact|polo|fabia|golf|ibiza|corsa|fiesta|clio|yaris|i20|a-klasse|a3|a1/.test(lower)) {
      return 'hatchback';
    }
    return 'sedan';
  }
  return 'hatchback';
}

function inferFuelType(text: string): FuelGrade {
  const lower = text.toLowerCase();
  if (/elektromotor|batterieelektrisch|bev|elektrofahrzeug/.test(lower) && !/ottomotor|dieselmotor/.test(lower)) {
    return 'Elektro';
  }
  if (/diesel|tdi|cdi|dci|hdi/.test(lower) && !/ottomotor|benzin|tsi|mpi/.test(lower)) {
    return 'Diesel';
  }
  return 'Super E10';
}

function inferMakeAndModel(title: string): { make: string; model: string } {
  const cleanTitle = title.replace(/\s*\([^)]*\)\s*/g, '').trim();
  for (const mk of KNOWN_MAKES) {
    if (cleanTitle.toLowerCase().startsWith(mk.toLowerCase() + ' ')) {
      const normalizedMake =
        mk === 'VW' ? 'Volkswagen' : mk === 'Skoda' ? 'Škoda' : mk === 'Mercedes' ? 'Mercedes-Benz' : mk;
      return {
        make: normalizedMake,
        model: cleanTitle.slice(mk.length).trim(),
      };
    }
  }
  const parts = cleanTitle.split(/\s+/);
  return {
    make: parts[0] || cleanTitle,
    model: parts.slice(1).join(' ') || cleanTitle,
  };
}

function defaultGradientForHex(hex: string): string {
  const map: Record<string, string> = {
    '#4b5563': '#0ea5e9',
    '#14171d': '#10b981',
    '#e5e7eb': '#94a3b8',
    '#1d4ed8': '#06b6d4',
    '#b91c1c': '#f59e0b',
    '#15803d': '#06b6d4',
    '#94a3b8': '#38bdf8',
    '#ea580c': '#f43f5e',
  };
  return map[hex.toLowerCase()] ?? '#38bdf8';
}

function extractEnginesFromWikitext(wikitext: string): string[] {
  const choices = new Set<string>();
  const matches = wikitext.match(
    /\b([1-6][.,]\d\s*(?:TSI|MPI|TDI|TFSI|eTSI|dCi|TCe|Hybrid|GTE|GTI|RS|V6|V8|e-HYBRID|d|i)(?:\s*(?:EVO|DSG|MHEV|Mild-Hybrid))?)/gi
  );
  if (matches) {
    for (const m of matches) {
      const norm = m.replace(',', '.').replace(/\s+/g, ' ').trim();
      if (norm.length >= 4 && norm.length <= 24) choices.add(norm);
      if (choices.size >= 8) break;
    }
  }
  return Array.from(choices);
}

/**
 * Live search on German Wikipedia (CORS-enabled with origin=*, zero API key).
 * Returns real European automotive models matching the user's query.
 */
export async function searchVehiclesOnline(query: string): Promise<OnlineVehicleHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrsearch: `${q} Pkw OR Auto OR Automobil OR Fahrzeug`,
    gsrlimit: '8',
    prop: 'pageimages|extracts',
    exintro: '1',
    explaintext: '1',
    exsentences: '1',
    piprop: 'thumbnail',
    pithumbsize: '280',
    format: 'json',
    origin: '*',
  });

  const res = await fetch(`https://de.wikipedia.org/w/api.php?${params.toString()}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          index?: number;
          title: string;
          extract?: string;
          thumbnail?: { source: string };
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {}).sort(
    (a, b) => (a.index ?? 99) - (b.index ?? 99)
  );

  return pages
    .filter((p) => !/liste der|formel 1|motoren|werk\b|unternehmen/i.test(p.title))
    .slice(0, 6)
    .map((p) => ({
      pageTitle: p.title,
      snippet: (p.extract ?? '').slice(0, 120),
      thumbnailUrl: p.thumbnail?.source ?? null,
      source: 'wikipedia' as const,
    }));
}

/**
 * Fetches detailed vehicle specs (dimensions, engines, class, fuel, tank hints, photo)
 * from German Wikipedia directly in the browser/WebView.
 */
export async function fetchVehicleDetailsOnline(title: string): Promise<OnlineVehicleDetail> {
  const params = new URLSearchParams({
    action: 'query',
    prop: 'extracts|pageimages|revisions',
    rvprop: 'content',
    rvslots: 'main',
    explaintext: '1',
    exintro: '1',
    piprop: 'thumbnail',
    pithumbsize: '640',
    titles: title,
    format: 'json',
    origin: '*',
  });

  const res = await fetch(`https://de.wikipedia.org/w/api.php?${params.toString()}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          title: string;
          extract?: string;
          thumbnail?: { source: string };
          revisions?: Array<{ slots?: { main?: { '*': string } } }>;
        }
      >;
    };
  };

  const page = Object.values(data.query?.pages ?? {})[0];
  if (!page || !page.title) {
    throw new Error('Modellseite nicht gefunden.');
  }

  const wikitext = page.revisions?.[0]?.slots?.main?.['*'] ?? '';
  const fieldMap: Record<string, string> = {};
  for (const line of wikitext.split('\n')) {
    const m = line.match(/^\|\s*([A-Za-zÄÖÜäöüß_-]+)\s*=\s*(.+)$/);
    if (m) {
      fieldMap[m[1].toLowerCase()] = m[2].trim();
    }
  }

  const lengthMm = parseFirstMm(fieldMap['länge'], 2800, 5600);
  const widthMm = parseFirstMm(
    fieldMap['breite']?.replace(/mit\s*(?:außen)?spiegel[^;,]*/gi, ''),
    1450,
    2150
  );
  const heightMm = parseFirstMm(fieldMap['höhe'], 1150, 2200);
  const wheelbaseMm = parseFirstMm(fieldMap['radstand'], 2000, 3600);

  const dimensionsMm: VehicleDimensionsMm = {
    ...(lengthMm ? { lengthMm } : {}),
    ...(widthMm ? { widthMm } : {}),
    ...(heightMm ? { heightMm } : {}),
    ...(wheelbaseMm ? { wheelbaseMm } : {}),
  };

  // Tank volume extraction (only accept realistic automotive values)
  let tankCapacityLiters = 50;
  let tankFound = false;
  const tankMatches = [
    ...wikitext.matchAll(/(\d{2,3})\s*(?:Liter|l)\s*(?:groß\w*|fassend\w*)?\s*(?:Kraftstofftank|Tank|Serientank)/gi),
    ...wikitext.matchAll(/(?:Tank(?:inhalt|volumen|größe)?|Kraftstofftank)[^\n]{0,45}?(\d{2,3})\s*(?:Liter|l\b)/gi),
  ];
  for (const tm of tankMatches) {
    const val = parseInt(tm[1], 10);
    if (val >= 28 && val <= 110) {
      tankCapacityLiters = val;
      tankFound = true;
      break;
    }
  }

  // Fuel consumption hint (WLTP/NEFZ)
  let consumption = 5.6;
  let consumptionFound = false;
  const consMatch = wikitext.match(/([3-9][.,]\d|1[0-4][.,]\d)\s*(?:l|Liter)\s*(?:\/\s*100\s*km|auf\s*100)/i);
  if (consMatch) {
    const parsed = parseFloat(consMatch[1].replace(',', '.'));
    if (parsed >= 2.8 && parsed <= 18) {
      consumption = Number(parsed.toFixed(1));
      consumptionFound = true;
    }
  }

  // Production years
  const prodRaw = stripWikiMarkup(fieldMap['produktionszeitraum'] ?? fieldMap['bauzeit'] ?? '');
  const yearMatches = prodRaw.match(/\b(19\d\d|20\d\d)\b/g);
  const years = yearMatches ? `${yearMatches[0]}${yearMatches[1] ? `–${yearMatches[1]}` : '–heute'}` : 'aktuell';

  const enginesRaw = stripWikiMarkup(fieldMap['motoren'] ?? '');
  const engineChoices = extractEnginesFromWikitext(wikitext);
  const primaryEngine = engineChoices[0] ?? (enginesRaw ? enginesRaw.slice(0, 48) : 'Verbrenner');

  const bodyContext = `${page.title} ${fieldMap['klasse'] ?? ''} ${fieldMap['karosserieversionen'] ?? ''} ${page.extract ?? ''}`;
  const bodyTemplate = inferBodyTemplate(bodyContext);
  const fuelType = inferFuelType(`${enginesRaw} ${page.extract ?? ''}`);
  const { make, model } = inferMakeAndModel(page.title);

  const foundFields: string[] = [];
  const missingFields: string[] = [];
  if (lengthMm || widthMm || heightMm) foundFields.push('Maße (mm)');
  else missingFields.push('Maße');
  if (enginesRaw || engineChoices.length > 0) foundFields.push('Motoren');
  if (tankFound) foundFields.push(`Tank (${tankCapacityLiters} L)`);
  else missingFields.push('Tankgröße (bitte prüfen)');
  if (consumptionFound) foundFields.push(`Verbrauch (~${consumption} L/100)`);
  if (page.thumbnail?.source) foundFields.push('Foto');

  const baseColor =
    bodyTemplate === 'coupe'
      ? '#b91c1c'
      : bodyTemplate === 'suv'
        ? '#15803d'
        : bodyTemplate === 'combi'
          ? '#1d4ed8'
          : '#4b5563';

  const preset: VehiclePreset = {
    id: `wiki-${page.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    make,
    model,
    generation: '',
    years,
    engine: primaryEngine,
    fuelType,
    tankCapacityLiters,
    reserveLiters: Math.max(4, Math.round(tankCapacityLiters * 0.14)),
    baselineConsumptionL100: consumption,
    oilSpec: '',
    tireDimension: '205/55 R16',
    targetFrontBarNormal: 2.3,
    targetRearBarNormal: 2.1,
    targetFrontBarLoaded: 2.5,
    targetRearBarLoaded: 2.8,
    oilIntervalKm: 30000,
    oilIntervalMonths: 24,
    bodyTemplate,
    defaultColorHex: baseColor,
    gradientColorHex: defaultGradientForHex(baseColor),
    dimensionsMm: Object.keys(dimensionsMm).length > 0 ? dimensionsMm : undefined,
    photoUrl: page.thumbnail?.source ?? null,
    source: 'wikipedia',
  };

  return {
    preset,
    summary: (page.extract ?? '').slice(0, 220),
    foundFields,
    missingFields,
    engineChoices,
    thumbnailUrl: page.thumbnail?.source ?? null,
    sourceUrl: `https://de.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
  };
}

/**
 * Decodes a 17-character VIN/FIN using the free, CORS-enabled NHTSA vPIC API.
 */
export async function decodeVinOnline(vin: string): Promise<{
  ok: boolean;
  message: string;
  preset?: Partial<VehiclePreset>;
  buildYear?: number;
}> {
  const cleanVin = vin.trim().toUpperCase();
  if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(cleanVin)) {
    return {
      ok: false,
      message: 'Bitte eine gültige 17-stellige FIN/VIN eingeben.',
    };
  }

  try {
    const res = await fetch(
      `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(cleanVin)}?format=json`
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      Results?: Array<Record<string, string>>;
    };
    const r = data.Results?.[0];
    if (!r || (!r.Make && !r.Model && !r.ModelYear)) {
      return {
        ok: false,
        message: 'FIN nicht in der US/NHTSA-Datenbank gefunden – versuche die Modellsuche.',
      };
    }

    const disp = r.DisplacementL ? `${Number(r.DisplacementL).toFixed(1)} L` : '';
    const hp = r.EngineHP ? `${Math.round(Number(r.EngineHP))} PS` : '';
    const fuelRaw = r.FuelTypePrimary ?? '';
    const fuelType: FuelGrade = /electric/i.test(fuelRaw)
      ? 'Elektro'
      : /diesel/i.test(fuelRaw)
        ? 'Diesel'
        : 'Super E10';

    const make = r.Make
      ? r.Make.charAt(0).toUpperCase() + r.Make.slice(1).toLowerCase()
      : '';
    const model = r.Model ?? '';
    const bodyTemplate = inferBodyTemplate(`${r.BodyClass ?? ''} ${model}`);

    return {
      ok: true,
      message: `FIN erkannt: ${[make, model, r.ModelYear].filter(Boolean).join(' ')}`,
      buildYear: parseInt(r.ModelYear, 10) || undefined,
      preset: {
        make: make || undefined,
        model: model || undefined,
        engine: [disp, hp].filter(Boolean).join(' · ') || undefined,
        fuelType,
        bodyTemplate,
        source: 'nhtsa',
      },
    };
  } catch {
    return {
      ok: false,
      message: 'Offline oder API nicht erreichbar.',
    };
  }
}
