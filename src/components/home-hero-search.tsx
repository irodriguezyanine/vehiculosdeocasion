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
  const chipLineRef = useRef<HTMLDivElement | null>(null);
  const [openKind, setOpenKind] = useState<SuggestionKind | null>(null);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [spot, setSpot] = useState({ x: 72, y: 28 });
  const showAutocomplete = searchTerm.trim().length > 0 && suggestions.length > 0;
  const highlightedSuggestion =
    activeSuggestion >= 0 && activeSuggestion < suggestions.length ? activeSuggestion : -1;

  const optionChips = useMemo(() => {
    if (openKind === "tipo" && variant !== "sala") {
      return HOME_BODY_CHIPS.map((chip) => ({ key: chip.id, label: chip.label }));
    }
    if (openKind === "anio") return years.map((year) => ({ key: String(year), label: String(year) }));
    if (openKind === "marca") return brands.map((brand) => ({ key: brand, label: brand }));
    if (openKind === "modelo") return models.map((model) => ({ key: model, label: model }));
    return [];
  }, [brands, models, openKind, variant, years]);

  const salaExtraLabels = useMemo(() => {
    if (variant !== "sala") return [];
    const shownOnChips = new Set(["SUV", "Camioneta", "Sedán", "Híbrido / Eléctrico", "2020 - 2024"]);
    return activeFacetLabels.filter((label) => !shownOnChips.has(label));
  }, [activeFacetLabels, variant]);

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
      <div ref={chipLineRef} className="home-hero-chip-line">
        {variant === "hero" ? (
          <p className="home-hero-suggest-label">Sugerencias de búsqueda: ¿Qué buscas?:</p>
        ) : null}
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
            onClick={() => {
              if (variant === "sala" && kind === "tipo") {
                setOpenKind(null);
                chipLineRef.current
                  ?.querySelector<HTMLButtonElement>(".home-hero-quick-chip")
                  ?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
                return;
              }
              setOpenKind((prev) => (prev === kind ? null : kind));
            }}
            aria-expanded={variant === "sala" && kind === "tipo" ? undefined : openKind === kind}
          >
            {label}
          </button>
        ))}
        <span className="home-hero-chip-divider" aria-hidden="true" />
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
        {variant === "sala"
          ? salaExtraLabels.map((label) => (
              <span key={label} className="home-hero-active-chip">
                {label}
              </span>
            ))
          : null}
        {variant === "sala" && activeFacetLabels.length > 0 ? (
          <button type="button" className="home-hero-active-clear" onClick={onClearFacets}>
            Quitar
          </button>
        ) : null}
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
      {variant !== "sala" && activeFacetLabels.length > 0 ? (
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

  if (variant === "sala") {
    return (
      <div ref={shellRef} className="home-hero-sala-shell">
        {searchForm}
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
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/hero-vehicle.webp"
          alt=""
          className="home-hero-car-photo"
          width={1966}
          height={792}
          decoding="async"
          fetchPriority="high"
        />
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
