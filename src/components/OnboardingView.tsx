import React, { useMemo, useState } from 'react';
import { Check, Globe, RefreshCw, Search } from 'lucide-react';
import type {
  CarBodyTemplate,
  VehicleCatalog,
  VehicleDimensionsMm,
  VehiclePreset,
  VehicleProfile,
  WheelFinish,
} from '../types';
import {
  BODY_TEMPLATES,
  GRADIENT_PRESETS,
  PAINT_PRESETS,
  refreshVehicleCatalogOnline,
} from '../data/initialData';
import {
  decodeVinOnline,
  fetchVehicleDetailsOnline,
  searchVehiclesOnline,
} from '../utils/vehicleApi';
import type { OnlineVehicleHit } from '../utils/vehicleApi';
import { CarModel3D } from './CarModel3D';

interface OnboardingViewProps {
  initialCatalog: VehicleCatalog;
  onComplete: (
    preset: VehiclePreset | null,
    vehiclePatch: Partial<VehicleProfile>,
    initialTankLiters: number | null
  ) => void;
}

export const OnboardingView: React.FC<OnboardingViewProps> = ({
  initialCatalog,
  onComplete,
}) => {
  const [catalog, setCatalog] = useState<VehicleCatalog>(initialCatalog);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  // Live Internet Lookup (Wikipedia DE + NHTSA FIN/VIN)
  const [searchMode, setSearchMode] = useState<'local' | 'online' | 'vin'>('online');
  const [onlineHits, setOnlineHits] = useState<OnlineVehicleHit[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [onlineMsg, setOnlineMsg] = useState<string | null>(null);
  const [vinInput, setVinInput] = useState('');

  const [step, setStep] = useState<1 | 2>(1);
  const [query, setQuery] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<VehiclePreset | null>(
    initialCatalog.vehicles[0] ?? null
  );

  // Editable vehicle specs & gradient 3D config
  const [make, setMake] = useState(selectedPreset?.make ?? 'Škoda');
  const [modelName, setModelName] = useState(selectedPreset?.model ?? 'Fabia IV');
  const [buildYear, setBuildYear] = useState('2023');
  const [engineVariant, setEngineVariant] = useState(
    selectedPreset?.engine ?? '1.0 TSI (81 kW / 110 PS)'
  );
  const [tankSize, setTankSize] = useState(String(selectedPreset?.tankCapacityLiters ?? 50));
  const [odometer, setOdometer] = useState('');
  const [currentTank, setCurrentTank] = useState('');
  const [bodyTemplate, setBodyTemplate] = useState<CarBodyTemplate>(
    selectedPreset?.bodyTemplate ?? 'hatchback'
  );
  const [paintHex, setPaintHex] = useState(selectedPreset?.defaultColorHex ?? '#4b5563');
  const [gradientHex, setGradientHex] = useState(selectedPreset?.gradientColorHex ?? '#0ea5e9');
  const [wheelFinish, setWheelFinish] = useState<WheelFinish>('anthracite');
  const [dimensionsMm, setDimensionsMm] = useState<VehicleDimensionsMm | undefined>(
    selectedPreset?.dimensionsMm
  );
  const [photoUrl, setPhotoUrl] = useState<string | null>(selectedPreset?.photoUrl ?? null);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>('lokal');

  const filteredLocal = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.vehicles;
    return catalog.vehicles.filter((v) =>
      `${v.make} ${v.model} ${v.engine} ${v.generation}`.toLowerCase().includes(q)
    );
  }, [catalog.vehicles, query]);

  const applyPreset = (p: VehiclePreset) => {
    setSelectedPreset(p);
    setMake(p.make);
    setModelName(p.model);
    setEngineVariant(p.engine);
    setTankSize(String(p.tankCapacityLiters));
    setBodyTemplate(p.bodyTemplate);
    setPaintHex(p.defaultColorHex);
    setGradientHex(p.gradientColorHex ?? '#0ea5e9');
    setDimensionsMm(p.dimensionsMm);
    setPhotoUrl(p.photoUrl ?? null);
    setDataSourceLabel(p.source ?? 'lokal');
  };

  const handleOnlineRefresh = async () => {
    setIsUpdating(true);
    setUpdateMsg(null);
    const res = await refreshVehicleCatalogOnline();
    setCatalog(res.catalog);
    setUpdateMsg(res.message);
    setIsUpdating(false);
  };

  const handleOnlineSearch = async () => {
    if (query.trim().length < 2) {
      setOnlineMsg('Bitte mindestens 2 Zeichen eingeben (z. B. „Skoda Fabia IV“ oder „Golf 8“).');
      return;
    }
    setIsSearchingOnline(true);
    setOnlineMsg(null);
    try {
      const hits = await searchVehiclesOnline(query);
      setOnlineHits(hits);
      if (hits.length === 0) {
        setOnlineMsg('Keine Treffer gefunden – probiere die Kurzbezeichnung oder den Offline-Katalog.');
      }
    } catch {
      setOnlineMsg('Offline oder Wikipedia nicht erreichbar – nutze den lokalen Katalog.');
    }
    setIsSearchingOnline(false);
  };

  const handleSelectOnlineHit = async (hit: OnlineVehicleHit) => {
    setIsSearchingOnline(true);
    setOnlineMsg(`Lade Fahrzeugdaten für „${hit.pageTitle}“…`);
    try {
      const detail = await fetchVehicleDetailsOnline(hit.pageTitle);
      applyPreset(detail.preset);
      setOnlineMsg(
        `Gefunden: ${detail.foundFields.join(', ') || 'Basisdaten'}` +
          (detail.missingFields.length > 0 ? ` · Prüfen: ${detail.missingFields.join(', ')}` : '')
      );
      setStep(2);
    } catch {
      setOnlineMsg('Details konnten nicht geladen werden.');
    }
    setIsSearchingOnline(false);
  };

  const handleVinLookup = async () => {
    setIsSearchingOnline(true);
    setOnlineMsg(null);
    const res = await decodeVinOnline(vinInput);
    setOnlineMsg(res.message);
    if (res.ok && res.preset) {
      if (res.preset.make) setMake(res.preset.make);
      if (res.preset.model) setModelName(res.preset.model);
      if (res.preset.engine) setEngineVariant(res.preset.engine);
      if (res.preset.bodyTemplate) setBodyTemplate(res.preset.bodyTemplate);
      if (res.buildYear) setBuildYear(String(res.buildYear));
      setDataSourceLabel('NHTSA');
      setStep(2);
    }
    setIsSearchingOnline(false);
  };

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    const odoVal = Math.max(0, Math.round(parseFloat(odometer) || 0));
    const tankCap = Math.max(15, parseFloat(tankSize) || 50);
    const tankNowParsed = parseFloat(currentTank.replace(',', '.'));
    const tankNow =
      !Number.isNaN(tankNowParsed) && tankNowParsed >= 0
        ? Math.min(tankCap, tankNowParsed)
        : null;

    onComplete(
      selectedPreset,
      {
        presetId: selectedPreset?.id ?? null,
        make: make.trim() || 'Mein Auto',
        modelName: modelName.trim() || 'Fahrzeug',
        generationCode: selectedPreset?.generation ?? '',
        buildYear: parseInt(buildYear, 10) || 2023,
        engineVariant: engineVariant.trim(),
        fuelType: selectedPreset?.fuelType ?? 'Super E10',
        tankCapacityLiters: tankCap,
        reserveLiters: Math.max(4, Math.round(tankCap * 0.14)),
        odometerKm: odoVal,
        vin: vinInput.trim().toUpperCase(),
        bodyTemplate,
        paintColorHex: paintHex,
        paintGradientHex: gradientHex,
        wheelFinish,
        dimensionsMm,
        photoUrl,
        dataSourceLabel,
        baselineConsumptionL100: selectedPreset?.baselineConsumptionL100 ?? 5.5,
        oilSpec: selectedPreset?.oilSpec ?? '',
        manualTankLiters: tankNow,
        manualTankSyncOdometerKm: tankNow !== null ? odoVal : null,
      },
      tankNow
    );
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: 'var(--bg)',
        padding:
          'calc(20px + env(safe-area-inset-top, 0px)) 20px calc(28px + env(safe-area-inset-bottom, 0px))',
        display: 'flex',
        flexDirection: 'column',
        maxWidth: '580px',
        margin: '0 auto',
        gap: '18px',
      }}
    >
      <div>
        <span className="label">Einrichtung · Schritt {step} von 2</span>
        <h1
          style={{
            margin: '4px 0 0',
            fontSize: '1.55rem',
            fontWeight: 740,
            letterSpacing: '-0.03em',
          }}
        >
          {step === 1 ? 'Welches Auto fährst du?' : '3D-Studio & echte Daten'}
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
          {step === 1
            ? 'Hole echte Maße & Daten live aus dem Internet (Wikipedia / FIN) oder wähle offline.'
            : 'Gestalte dein 3D-Fahrzeug mit Farbverlauf und starte komplett ohne Beispieldaten.'}
        </p>
      </div>

      {step === 1 ? (
        <div className="form-stack">
          <div className="segment-bar">
            <button
              type="button"
              className={`segment-item ${searchMode === 'online' ? 'active' : ''}`}
              onClick={() => setSearchMode('online')}
            >
              Internet-Suche
            </button>
            <button
              type="button"
              className={`segment-item ${searchMode === 'local' ? 'active' : ''}`}
              onClick={() => setSearchMode('local')}
            >
              Offline-Tabelle
            </button>
            <button
              type="button"
              className={`segment-item ${searchMode === 'vin' ? 'active' : ''}`}
              onClick={() => setSearchMode('vin')}
            >
              FIN / VIN
            </button>
          </div>

          {searchMode === 'online' && (
            <>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  id="onboarding-online-search"
                  className="input"
                  type="search"
                  placeholder="z. B. Škoda Fabia IV, VW Golf VIII, BMW G20…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleOnlineSearch();
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flexShrink: 0 }}
                  disabled={isSearchingOnline}
                  onClick={() => void handleOnlineSearch()}
                >
                  <Globe size={16} />
                  {isSearchingOnline ? '…' : 'Suchen'}
                </button>
              </div>

              {onlineMsg && (
                <div style={{ fontSize: '0.8rem', color: 'var(--accent-bright)' }}>{onlineMsg}</div>
              )}

              {onlineHits.length > 0 && (
                <div className="card" style={{ padding: '8px 14px' }}>
                  <div className="list-stack">
                    {onlineHits.map((hit) => (
                      <div
                        key={hit.pageTitle}
                        className="list-row list-row-tap"
                        onClick={() => void handleSelectOnlineHit(hit)}
                        role="button"
                        tabIndex={0}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                          {hit.thumbnailUrl && (
                            <img
                              src={hit.thumbnailUrl}
                              alt=""
                              style={{
                                width: '54px',
                                height: '40px',
                                borderRadius: '8px',
                                objectFit: 'cover',
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 660, fontSize: '0.92rem' }}>
                              {hit.pageTitle}
                            </div>
                            <div
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--text-2)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {hit.snippet}
                            </div>
                          </div>
                        </div>
                        <span className="chip chip-ok">Laden</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {searchMode === 'vin' && (
            <div className="card form-stack">
              <div className="field">
                <label htmlFor="onboarding-vin">17-stellige FIN / VIN (NHTSA-Datenbank)</label>
                <input
                  id="onboarding-vin"
                  className="input mono"
                  placeholder="z. B. WVWZZZ…"
                  maxLength={17}
                  value={vinInput}
                  onChange={(e) => setVinInput(e.target.value.toUpperCase())}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isSearchingOnline}
                onClick={() => void handleVinLookup()}
              >
                <Search size={16} />
                {isSearchingOnline ? 'Prüfe…' : 'FIN abrufen'}
              </button>
              {onlineMsg && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-2)' }}>{onlineMsg}</div>
              )}
            </div>
          )}

          {searchMode === 'local' && (
            <>
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  id="onboarding-search"
                  className="input"
                  type="text"
                  placeholder="Im Offline-Katalog suchen…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button
                  id="btn-update-catalog-online"
                  type="button"
                  className="btn"
                  onClick={() => void handleOnlineRefresh()}
                  disabled={isUpdating}
                  title="Offline-Katalog von GitHub aktualisieren"
                >
                  <RefreshCw size={16} className={isUpdating ? 'spin' : undefined} />
                </button>
              </div>

              {updateMsg && (
                <div style={{ fontSize: '0.78rem', color: 'var(--accent-bright)' }}>{updateMsg}</div>
              )}

              <div
                className="card"
                style={{ padding: '8px 16px', maxHeight: '320px', overflowY: 'auto' }}
              >
                <div className="list-stack">
                  {filteredLocal.map((preset) => {
                    const isSelected = selectedPreset?.id === preset.id;
                    return (
                      <div
                        key={preset.id}
                        className="list-row list-row-tap"
                        onClick={() => applyPreset(preset)}
                        role="button"
                        tabIndex={0}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 650, fontSize: '0.92rem' }}>
                            {preset.make} {preset.model}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-2)' }}>
                            {preset.engine} · {preset.tankCapacityLiters} L Tank
                          </div>
                        </div>
                        {isSelected && <Check size={18} color="var(--accent-bright)" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setSelectedPreset(null);
              setStep(2);
            }}
          >
            Überspringen &amp; manuell eingeben
          </button>

          <button
            id="btn-onboarding-next"
            type="button"
            className="btn btn-primary"
            style={{ minHeight: '52px' }}
            onClick={() => setStep(2)}
          >
            Weiter zum 3D-Modell
          </button>
        </div>
      ) : (
        <form className="form-stack" onSubmit={handleFinish}>
          <CarModel3D
            template={bodyTemplate}
            paintColorHex={paintHex}
            paintGradientHex={gradientHex}
            wheelFinish={wheelFinish}
            dimensionsMm={dimensionsMm}
            height={240}
          />

          {dataSourceLabel !== 'lokal' && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="chip chip-ok">Quelle: {dataSourceLabel}</span>
              {dimensionsMm?.lengthMm && (
                <span className="chip tabular">
                  {dimensionsMm.lengthMm} × {dimensionsMm.widthMm ?? '—'} ×{' '}
                  {dimensionsMm.heightMm ?? '—'} mm
                </span>
              )}
            </div>
          )}

          <div className="field">
            <label>3D-Karosserie-Vorlage</label>
            <div className="pill-scroll">
              {BODY_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className={`pill-btn ${bodyTemplate === tpl.id ? 'active' : ''}`}
                  onClick={() => setBodyTemplate(tpl.id)}
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Farbverlauf-Presets</label>
            <div className="pill-scroll">
              {GRADIENT_PRESETS.map((gp) => (
                <button
                  key={gp.name}
                  type="button"
                  className="pill-btn"
                  style={{
                    background: `linear-gradient(135deg, ${gp.primary} 0%, ${gp.secondary} 100%)`,
                    color: '#fff',
                    borderColor:
                      paintHex === gp.primary && gradientHex === gp.secondary
                        ? '#fff'
                        : 'transparent',
                  }}
                  onClick={() => {
                    setPaintHex(gp.primary);
                    setGradientHex(gp.secondary);
                  }}
                >
                  {gp.name}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Lack &amp; Verlauf-Akzent</label>
            <div className="swatch-row">
              {PAINT_PRESETS.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  className={`swatch-dot ${paintHex.toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}`}
                  style={{ background: `linear-gradient(135deg, ${sw.hex} 0%, ${sw.grad} 100%)` }}
                  title={sw.name}
                  aria-label={sw.name}
                  onClick={() => {
                    setPaintHex(sw.hex);
                    setGradientHex(sw.grad);
                  }}
                />
              ))}
              <input
                type="color"
                aria-label="Grundfarbe"
                value={paintHex}
                onChange={(e) => setPaintHex(e.target.value)}
                style={{ width: '28px', height: '28px', padding: 0, border: 'none', borderRadius: '50%', background: 'transparent' }}
              />
              <input
                type="color"
                aria-label="Verlaufsfarbe"
                value={gradientHex}
                onChange={(e) => setGradientHex(e.target.value)}
                style={{ width: '28px', height: '28px', padding: 0, border: 'none', borderRadius: '50%', background: 'transparent' }}
              />
            </div>
          </div>

          <div className="field">
            <label>Felgen</label>
            <div className="pill-scroll">
              {(
                [
                  { id: 'silver', label: 'Silber' },
                  { id: 'anthracite', label: 'Anthrazit' },
                  { id: 'black', label: 'Schwarz' },
                ] as const
              ).map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  className={`pill-btn ${wheelFinish === wf.id ? 'active' : ''}`}
                  onClick={() => setWheelFinish(wf.id)}
                >
                  {wf.label}
                </button>
              ))}
            </div>
          </div>

          <div className="form-2col">
            <div className="field">
              <label htmlFor="ob-make">Marke</label>
              <input
                id="ob-make"
                className="input"
                value={make}
                onChange={(e) => setMake(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="ob-model">Modell</label>
              <input
                id="ob-model"
                className="input"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-2col">
            <div className="field">
              <label htmlFor="ob-year">Baujahr</label>
              <input
                id="ob-year"
                className="input tabular"
                type="number"
                value={buildYear}
                onChange={(e) => setBuildYear(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="ob-tank">Tankgröße (Liter)</label>
              <input
                id="ob-tank"
                className="input tabular"
                type="number"
                step="1"
                value={tankSize}
                onChange={(e) => setTankSize(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-2col">
            <div className="field">
              <label htmlFor="ob-odo">Aktueller km-Stand</label>
              <input
                id="ob-odo"
                className="input tabular"
                type="number"
                placeholder="z. B. 38420"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ob-tanknow">Aktuell im Tank (L, opt.)</label>
              <input
                id="ob-tanknow"
                className="input tabular"
                type="number"
                step="0.5"
                placeholder={`0–${tankSize}`}
                value={currentTank}
                onChange={(e) => setCurrentTank(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
            <button type="button" className="btn" onClick={() => setStep(1)}>
              Zurück
            </button>
            <button
              id="btn-onboarding-finish"
              type="submit"
              className="btn btn-primary"
              style={{ flex: 1, minHeight: '52px' }}
            >
              Fertig &amp; losfahren
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
