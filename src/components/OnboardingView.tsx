import React, { useMemo, useState } from 'react';
import { RefreshCw, Check } from 'lucide-react';
import type {
  CarBodyTemplate,
  VehicleCatalog,
  VehiclePreset,
  VehicleProfile,
  WheelFinish,
} from '../types';
import {
  BODY_TEMPLATES,
  PAINT_PRESETS,
  refreshVehicleCatalogOnline,
} from '../data/initialData';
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

  const [step, setStep] = useState<1 | 2>(1);
  const [query, setQuery] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<VehiclePreset | null>(
    initialCatalog.vehicles[0] ?? null
  );

  // Editable details (populated by preset OR typed freely)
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
  const [wheelFinish, setWheelFinish] = useState<WheelFinish>('anthracite');

  const filtered = useMemo(() => {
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
  };

  const handleOnlineRefresh = async () => {
    setIsUpdating(true);
    setUpdateMsg(null);
    const res = await refreshVehicleCatalogOnline();
    setCatalog(res.catalog);
    setUpdateMsg(res.message);
    setIsUpdating(false);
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

    onComplete(selectedPreset, {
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
      bodyTemplate,
      paintColorHex: paintHex,
      wheelFinish,
      baselineConsumptionL100: selectedPreset?.baselineConsumptionL100 ?? 5.5,
      oilSpec: selectedPreset?.oilSpec ?? '',
      manualTankLiters: tankNow,
      manualTankSyncOdometerKm: tankNow !== null ? odoVal : null,
    }, tankNow);
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: 'var(--bg)',
        padding: 'calc(20px + env(safe-area-inset-top, 0px)) 20px calc(28px + env(safe-area-inset-bottom, 0px))',
        display: 'flex',
        flexDirection: 'column',
        maxWidth: '580px',
        margin: '0 auto',
        gap: '18px',
      }}
    >
      <div>
        <span className="label">Einrichtung · Schritt {step} von 2</span>
        <h1 style={{ margin: '4px 0 0', fontSize: '1.55rem', fontWeight: 740, letterSpacing: '-0.03em' }}>
          {step === 1 ? 'Welches Auto fährst du?' : '3D-Modell & echte Daten'}
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
          {step === 1
            ? 'Wähle dein Fahrzeug aus der Tabelle oder aktualisiere den Katalog einmalig online.'
            : 'Wähle Karosserieform & Farbe und starte komplett ohne Beispieldaten.'}
        </p>
      </div>

      {step === 1 ? (
        <div className="form-stack">
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              id="onboarding-search"
              className="input"
              type="text"
              placeholder="Suchen (z. B. Fabia IV, Golf, BMW…)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              id="btn-update-catalog-online"
              type="button"
              className="btn"
              onClick={handleOnlineRefresh}
              disabled={isUpdating}
              title="Fahrzeugtabelle einmalig online aktualisieren"
            >
              <RefreshCw size={16} />
            </button>
          </div>

          {updateMsg && (
            <div style={{ fontSize: '0.78rem', color: 'var(--accent-bright)' }}>{updateMsg}</div>
          )}

          <div
            className="card"
            style={{
              padding: '8px 16px',
              maxHeight: '340px',
              overflowY: 'auto',
            }}
          >
            <div className="list-stack">
              {filtered.map((preset) => {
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

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setSelectedPreset(null);
              setStep(2);
            }}
          >
            Mein Auto ist nicht dabei – manuell eingeben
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
            wheelFinish={wheelFinish}
            height={220}
          />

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
            <label>Lackfarbe</label>
            <div className="swatch-row">
              {PAINT_PRESETS.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  className={`swatch-dot ${paintHex.toLowerCase() === sw.hex.toLowerCase() ? 'active' : ''}`}
                  style={{ background: sw.hex }}
                  title={sw.name}
                  aria-label={sw.name}
                  onClick={() => setPaintHex(sw.hex)}
                />
              ))}
              <input
                type="color"
                aria-label="Eigene Farbe wählen"
                value={paintHex}
                onChange={(e) => setPaintHex(e.target.value)}
                style={{
                  width: '32px',
                  height: '32px',
                  padding: 0,
                  border: 'none',
                  borderRadius: '50%',
                  background: 'transparent',
                  cursor: 'pointer',
                }}
              />
            </div>
          </div>

          <div className="field">
            <label>Felgenfarbe</label>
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
              Fertig & losfahren
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
