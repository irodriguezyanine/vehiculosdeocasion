"use client";

import {
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from "react";
import { CatalogHeroBackgroundVideo } from "@/components/catalog-hero-background-video";
import {
  HOME_BODY_CHIPS,
  type HomeBodyStyle,
  type HomeBrowseFacets,
} from "@/lib/home-browse";

type SuggestionKind = "tipo" | "anio" | "marca" | "modelo";

type HomeHeroSearchProps = {
  variant: "hero" | "sala";
  shellRef?: Ref<HTMLDivElement>;
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  resultCount: number;
  totalCount: number;
  showFiltersButton: boolean;
  filtersOpen: boolean;
  onToggleFilters: () => void;
  advancedOpen: boolean;
  onToggleAdvanced: () => void;
  facets: HomeBrowseFacets;
  onFacetsChange: (next: HomeBrowseFacets) => void;
  brands: string[];
  models: string[];
  years: number[];
  suggestions: string[];
  onPickSuggestion: (value: string) => void;
  onQuickChip: (next: HomeBrowseFacets) => void;
  filtersPanel: ReactNode;
  activeFacetLabels: string[];
  onClearFacets: () => void;
};

function HeroCarArt() {
  return (
    <svg viewBox="0 0 720 300" className="home-hero-car-svg" aria-hidden="true">
      <defs>
        <linearGradient id="homeHeroCarBody" x1="40" y1="70" x2="680" y2="230" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7aa2ff" />
          <stop offset="42%" stopColor="#2f63e6" />
          <stop offset="100%" stopColor="#10265f" />
        </linearGradient>
        <linearGradient id="homeHeroCarGlass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8fbff" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#7aa2ff" stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id="homeHeroCarShine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <filter id="homeHeroCarGlow" x="-30%" y="-40%" width="160%" height="180%">
          <feGaussianBlur stdDeviation="7" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <ellipse cx="360" cy="262" rx="250" ry="14" fill="rgba(4, 12, 36, 0.42)" />
      <path
        d="M78 196c8-36 42-62 96-74 34-36 92-66 164-68h118c70 4 122 30 156 68 40 6 78 24 94 52 8 16 2 32-16 38H98c-18-4-26-8-20-16z"
        fill="url(#homeHeroCarBody)"
      />
      <path d="M176 128c36-38 90-58 156-60h86c54 4 98 26 128 60H176z" fill="url(#homeHeroCarGlass)" />
      <path d="M318 72c8 0 18 2 26 8v48h-46c2-22 8-40 20-56z" fill="rgba(255,255,255,0.16)" />
      <path d="M108 178h92c12 0 18 8 14 20H104c-8-8-6-18 4-20z" fill="#fff4bf" filter="url(#homeHeroCarGlow)" />
      <path d="M604 170h62c12 4 16 14 8 24h-74c-2-10 0-20 4-24z" fill="#ffe14a" filter="url(#homeHeroCarGlow)" />
      <path d="M140 154c86-16 280-20 470-6" stroke="url(#homeHeroCarShine)" strokeWidth="8" />
      <circle cx="214" cy="214" r="42" fill="#0b1224" />
      <circle cx="214" cy="214" r="24" fill="#1e293b" />
      <circle cx="214" cy="214" r="10" fill="#cbd5e1" />
      <circle cx="512" cy="214" r="42" fill="#0b1224" />
      <circle cx="512" cy="214" r="24" fill="#1e293b" />
      <circle cx="512" cy="214" r="10" fill="#cbd5e1" />
    </svg>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path d="M13.5 13.5L17 17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="8.75" cy="8.75" r="5.75" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="M3.5 5.5h13l-4.6 5.2v4.1l-3.8 1.7v-5.8L3.5 5.5z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="M4 6h12M4 10h12M4 14h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="6" r="1.5" fill="currentColor" />
      <circle cx="12.5" cy="10" r="1.5" fill="currentColor" />
      <circle cx="7" cy="14" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function HomeHeroSearch({
  variant,
  shellRef,
  searchTerm,
  onSearchTermChange,
  onSubmit,
  onClear,
  resultCount,
  totalCount,
  showFiltersButton,
  filtersOpen,
  onToggleFilters,
  advancedOpen,
  onToggleAdvanced,
  facets,
  onFacetsChange,
  brands,
  models,
  years,
  suggestions,
  onPickSuggestion,
  onQuickChip,
  filtersPanel,
  activeFacetLabels,
  onClearFacets,
}: HomeHeroSearchProps) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [openKind, setOpenKind] = useState<SuggestionKind | null>(null);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [spot, setSpot] = useState({ x: 72, y: 28 });
  const showAutocomplete = searchTerm.trim().length > 0 && suggestions.length > 0;
  const highlightedSuggestion =
    activeSuggestion >= 0 && activeSuggestion < suggestions.length ? activeSuggestion : -1;

  const optionChips = useMemo(() => {
    if (openKind === "tipo") return HOME_BODY_CHIPS.map((chip) => ({ key: chip.id, label: chip.label }));
    if (openKind === "anio") return years.map((year) => ({ key: String(year), label: String(year) }));
    if (openKind === "marca") return brands.map((brand) => ({ key: brand, label: brand }));
    if (openKind === "modelo") return models.map((model) => ({ key: model, label: model }));
    return [];
  }, [brands, models, openKind, years]);

  const applyKindOption = (key: string) => {
    if (openKind === "tipo") {
      onQuickChip({ ...facets, body: facets.body === key ? null : (key as HomeBodyStyle) });
      return;
    }
    if (openKind === "anio") {
      const year = Number(key);
      const same = facets.yearFrom === year && facets.yearTo === year;
      onQuickChip({ ...facets, yearFrom: same ? null : year, yearTo: same ? null : year });
      return;
    }
    if (openKind === "marca") {
      onQuickChip({ ...facets, brand: facets.brand === key ? null : key, model: facets.brand === key ? facets.model : null });
      return;
    }
    if (openKind === "modelo") {
      onQuickChip({ ...facets, model: facets.model === key ? null : key });
    }
  };

  const handleSubmit = (event?: FormEvent) => {
    event?.preventDefault();
    if (highlightedSuggestion >= 0 && suggestions[highlightedSuggestion]) {
      onPickSuggestion(suggestions[highlightedSuggestion]);
      return;
    }
    onSubmit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!showAutocomplete) {
      if (event.key === "Escape") onClear();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveSuggestion((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveSuggestion((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === "Escape") {
      setActiveSuggestion(-1);
    }
  };

  const handlePointerMove = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    setSpot({ x, y });
  };

  const searchForm = (
    <form className="home-hero-search-form" onSubmit={handleSubmit}>
      <div className="home-hero-search-field">
        <SearchIcon className="home-hero-search-icon" />
        <input
          ref={inputRef}
          value={searchTerm}
          onChange={(event) => {
            setActiveSuggestion(-1);
            onSearchTermChange(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Buscar marca, modelo, tipo, año..."
          className="home-hero-search-input"
          aria-label="Buscar marca, modelo, tipo, año"
          role="combobox"
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={showAutocomplete}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
        />
        {searchTerm ? (
          <button type="button" className="home-hero-search-clear" onClick={onClear} aria-label="Limpiar búsqueda">
            ×
          </button>
        ) : null}
        <button type="submit" className="home-hero-search-submit">
          <SearchIcon className="h-4 w-4" />
          Buscar
        </button>
        {showAutocomplete ? (
          <ul id={listId} className="home-hero-autocomplete" role="listbox">
            {suggestions.map((suggestion, index) => (
              <li key={suggestion}>
                <button
                  type="button"
                  role="option"
                  aria-selected={index === highlightedSuggestion}
                  className={`home-hero-autocomplete-item ${index === highlightedSuggestion ? "is-active" : ""}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onPickSuggestion(suggestion)}
                >
                  {suggestion}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {showFiltersButton ? (
        <button
          type="button"
          className={`home-hero-side-btn ${filtersOpen ? "is-open" : ""}`}
          onClick={onToggleFilters}
          aria-expanded={filtersOpen}
          aria-label="Filtros"
          title="Filtros"
        >
          <FilterIcon />
          <span>Filtros</span>
        </button>
      ) : null}
      <button
        type="button"
        className={`home-hero-side-btn ${advancedOpen ? "is-open" : ""}`}
        onClick={onToggleAdvanced}
        aria-expanded={advancedOpen}
        aria-label="Búsqueda avanzada"
        title="Búsqueda avanzada"
      >
        <SlidersIcon />
        <span>Búsqueda avanzada</span>
      </button>
    </form>
  );

  const advancedPanel = advancedOpen ? (
    <div className="home-hero-advanced">
      <label>
        Marca
        <select
          value={facets.brand ?? ""}
          onChange={(event) => onFacetsChange({ ...facets, brand: event.target.value || null, model: null })}
        >
          <option value="">Todas</option>
          {brands.map((brand) => (
            <option key={brand} value={brand}>
              {brand}
            </option>
          ))}
        </select>
      </label>
      <label>
        Modelo
        <select
          value={facets.model ?? ""}
          onChange={(event) => onFacetsChange({ ...facets, model: event.target.value || null })}
        >
          <option value="">Todos</option>
          {models.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>
      </label>
      <label>
        Año desde
        <select
          value={facets.yearFrom ?? ""}
          onChange={(event) =>
            onFacetsChange({ ...facets, yearFrom: event.target.value ? Number(event.target.value) : null })
          }
        >
          <option value="">Cualquiera</option>
          {years.map((year) => (
            <option key={`from-${year}`} value={year}>
              {year}
            </option>
          ))}
        </select>
      </label>
      <label>
        Año hasta
        <select
          value={facets.yearTo ?? ""}
          onChange={(event) =>
            onFacetsChange({ ...facets, yearTo: event.target.value ? Number(event.target.value) : null })
          }
        >
          <option value="">Cualquiera</option>
          {years.map((year) => (
            <option key={`to-${year}`} value={year}>
              {year}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="home-hero-advanced-apply" onClick={onSubmit}>
        Aplicar
      </button>
    </div>
  ) : null;

  const chipsBlock = (
    <div className="home-hero-chips">
      <div className="home-hero-suggest-row">
        <p className="home-hero-suggest-label">Sugerencias de búsqueda: ¿Qué buscas?:</p>
        {(
          [
            ["tipo", "Tipo"],
            ["anio", "Año"],
            ["marca", "Marca"],
            ["modelo", "Modelo"],
          ] as Array<[SuggestionKind, string]>
        ).map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            className={`home-hero-suggest-chip ${openKind === kind ? "is-open" : ""}`}
            onClick={() => setOpenKind((prev) => (prev === kind ? null : kind))}
            aria-expanded={openKind === kind}
          >
            {label}
          </button>
        ))}
      </div>
      {optionChips.length > 0 ? (
        <div className="home-hero-option-row">
          {optionChips.map((option) => (
            <button key={option.key} type="button" className="home-hero-option-chip" onClick={() => applyKindOption(option.key)}>
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="home-hero-quick-row">
        {HOME_BODY_CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`home-hero-quick-chip ${facets.body === chip.id ? "is-active" : ""}`}
            onClick={() => onQuickChip({ ...facets, body: facets.body === chip.id ? null : chip.id })}
          >
            {chip.label}
          </button>
        ))}
        <button
          type="button"
          className={`home-hero-quick-chip ${facets.fuelHybrid ? "is-active" : ""}`}
          onClick={() => onQuickChip({ ...facets, fuelHybrid: !facets.fuelHybrid })}
        >
          Híbrido / Eléctrico
        </button>
        <button
          type="button"
          className={`home-hero-quick-chip ${facets.yearFrom === 2020 && facets.yearTo === 2024 ? "is-active" : ""}`}
          onClick={() =>
            onQuickChip(
              facets.yearFrom === 2020 && facets.yearTo === 2024
                ? { ...facets, yearFrom: null, yearTo: null }
                : { ...facets, yearFrom: 2020, yearTo: 2024 },
            )
          }
        >
          2020 - 2024
        </button>
      </div>
      {activeFacetLabels.length > 0 ? (
        <div className="home-hero-active-row">
          {activeFacetLabels.map((label) => (
            <span key={label} className="home-hero-active-chip">
              {label}
            </span>
          ))}
          <button type="button" className="home-hero-active-clear" onClick={onClearFacets}>
            Quitar
          </button>
        </div>
      ) : null}
    </div>
  );

  const countLabel =
    searchTerm.trim() || activeFacetLabels.length > 0
      ? `${resultCount} de ${totalCount}`
      : `${totalCount}`;

  if (variant === "sala") {
    return (
      <div ref={shellRef} className="home-hero-sala-shell">
        {searchForm}
        <div className="home-hero-sala-meta">
          <span>{countLabel}</span>
        </div>
        {filtersOpen ? filtersPanel : null}
        {advancedPanel}
        {chipsBlock}
      </div>
    );
  }

  return (
    <div
      ref={shellRef}
      className="home-hero-panel"
      onMouseMove={handlePointerMove}
      style={{ ["--spot-x" as string]: `${spot.x}%`, ["--spot-y" as string]: `${spot.y}%` }}
    >
      <CatalogHeroBackgroundVideo />
      <div className="home-hero-spotlight" aria-hidden="true" />
      <div className="home-hero-shimmer" aria-hidden="true" />
      <div className="home-hero-copy">
        <h1 className="home-hero-title">
          <span>¿Qué vehículo estás</span>
          <span>
            buscando hoy?
            <span className="home-hero-spark" aria-hidden="true">
              ✦
            </span>
          </span>
        </h1>
      </div>
      <div className="home-hero-car" aria-hidden="true">
        <HeroCarArt />
      </div>
      <div className="home-hero-glass">
        {searchForm}
        {searchTerm.trim() || activeFacetLabels.length > 0 ? (
          <p className="home-hero-live-count" aria-live="polite">
            {resultCount} vehículos
          </p>
        ) : null}
        {filtersOpen ? filtersPanel : null}
        {advancedPanel}
        {chipsBlock}
      </div>
    </div>
  );
}
