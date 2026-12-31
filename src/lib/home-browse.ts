import type { CatalogItem } from "@/types/catalog";

export type HomeBodyStyle = "suv" | "camioneta" | "sedan";

export type HomeBrowseFacets = {
  body: HomeBodyStyle | null;
  fuelHybrid: boolean;
  yearFrom: number | null;
  yearTo: number | null;
  brand: string | null;
  model: string | null;
};

export const EMPTY_HOME_BROWSE_FACETS: HomeBrowseFacets = {
  body: null,
  fuelHybrid: false,
  yearFrom: null,
  yearTo: null,
  brand: null,
  model: null,
};

export const HOME_BODY_CHIPS: Array<{ id: HomeBodyStyle; label: string }> = [
  { id: "suv", label: "SUV" },
  { id: "camioneta", label: "Camioneta" },
  { id: "sedan", label: "Sedán" },
];

function normalizeBrowseText(value?: string | null): string {
  return (value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

export function hasHomeBrowseFacets(facets: HomeBrowseFacets): boolean {
  return Boolean(
    facets.body ||
      facets.fuelHybrid ||
      facets.yearFrom != null ||
      facets.yearTo != null ||
      facets.brand ||
      facets.model,
  );
}

export function getVehicleBrand(item: CatalogItem): string {
  const raw = item.raw;
  return String(raw.marca ?? raw.brand ?? "").trim();
}

export function getVehicleModel(item: CatalogItem): string {
  const raw = item.raw;
  return String(raw.modelo ?? raw.model ?? "").trim();
}

export function getVehicleYear(item: CatalogItem): number | null {
  const raw = item.raw;
  for (const value of [raw.ano, raw.anio, raw.year]) {
    const year = Number(String(value ?? "").replace(/[^\d]/g, "").slice(0, 4));
    if (year >= 1980 && year <= 2100) return year;
  }
  const fromTitle = String(item.title ?? "").match(/\b(19|20)\d{2}\b/);
  if (!fromTitle) return null;
  const year = Number(fromTitle[0]);
  return year >= 1980 && year <= 2100 ? year : null;
}

function vehicleSample(item: CatalogItem): string {
  const raw = item.raw;
  return normalizeBrowseText(
    [
      item.title,
      item.subtitle,
      raw.categoria,
      raw.tipo_vehiculo,
      raw.tipo,
      raw.carroceria,
      raw.body,
      raw.modelo,
      raw.model,
      raw.version,
      raw.combustible,
      raw.tipo_combustible,
      raw.fuel,
      raw.fuel_type,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

export function isHybridOrElectric(item: CatalogItem): boolean {
  return /(hibrid|hybrid|electri|\bev\b|phev|enchuf)/.test(vehicleSample(item));
}

export function inferBodyStyle(item: CatalogItem): HomeBodyStyle | "otro" {
  const sample = vehicleSample(item);
  if (/\b(suv|crossover|todo terreno|todoterreno|jeep)\b/.test(sample)) return "suv";
  if (/\b(camioneta|pickup|pick up|pick-up|doble cabina)\b/.test(sample)) return "camioneta";
  if (/\b(sedan|berlina)\b/.test(sample)) return "sedan";
  return "otro";
}

export function matchesHomeBrowseFacets(item: CatalogItem, facets: HomeBrowseFacets): boolean {
  if (facets.body && inferBodyStyle(item) !== facets.body) return false;
  if (facets.fuelHybrid && !isHybridOrElectric(item)) return false;
  if (facets.yearFrom != null || facets.yearTo != null) {
    const year = getVehicleYear(item);
    if (year == null) return false;
    if (facets.yearFrom != null && year < facets.yearFrom) return false;
    if (facets.yearTo != null && year > facets.yearTo) return false;
  }
  if (facets.brand) {
    const brand = normalizeBrowseText(getVehicleBrand(item) || item.title);
    if (!brand.includes(normalizeBrowseText(facets.brand))) return false;
  }
  if (facets.model) {
    const model = normalizeBrowseText(getVehicleModel(item) || item.title);
    if (!model.includes(normalizeBrowseText(facets.model))) return false;
  }
  return true;
}

export function collectBrowseOptions(items: CatalogItem[], brandFilter?: string | null) {
  const brands = new Map<string, number>();
  const models = new Map<string, number>();
  const years = new Set<number>();
  const brandQuery = normalizeBrowseText(brandFilter);
  for (const item of items) {
    const brand = getVehicleBrand(item);
    if (brand) brands.set(brand, (brands.get(brand) ?? 0) + 1);
    const model = getVehicleModel(item);
    const brandText = normalizeBrowseText(brand || item.title);
    if (model && (!brandQuery || brandText.includes(brandQuery))) {
      models.set(model, (models.get(model) ?? 0) + 1);
    }
    const year = getVehicleYear(item);
    if (year) years.add(year);
  }
  const sortByCount = (map: Map<string, number>) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))
      .map(([name]) => name);
  return {
    brands: sortByCount(brands).slice(0, 12),
    models: sortByCount(models).slice(0, 16),
    years: [...years].sort((a, b) => b - a).slice(0, 12),
  };
}

export function suggestHomeSearch(items: CatalogItem[], query: string, limit = 6): string[] {
  const q = normalizeBrowseText(query);
  if (q.length < 1) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const candidates = [
      getVehicleBrand(item),
      getVehicleModel(item),
      [getVehicleBrand(item), getVehicleModel(item)].filter(Boolean).join(" "),
      item.title,
    ];
    for (const candidate of candidates) {
      const label = candidate.trim();
      if (!label) continue;
      const key = normalizeBrowseText(label);
      if (seen.has(key) || !key.includes(q)) continue;
      seen.add(key);
      out.push(label);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export function describeHomeBrowseFacets(facets: HomeBrowseFacets): string[] {
  const labels: string[] = [];
  if (facets.body === "suv") labels.push("SUV");
  if (facets.body === "camioneta") labels.push("Camioneta");
  if (facets.body === "sedan") labels.push("Sedán");
  if (facets.fuelHybrid) labels.push("Híbrido / Eléctrico");
  if (facets.yearFrom != null && facets.yearTo != null) {
    labels.push(`${facets.yearFrom} - ${facets.yearTo}`);
  } else if (facets.yearFrom != null) {
    labels.push(`Desde ${facets.yearFrom}`);
  } else if (facets.yearTo != null) {
    labels.push(`Hasta ${facets.yearTo}`);
  }
  if (facets.brand) labels.push(facets.brand);
  if (facets.model) labels.push(facets.model);
  return labels;
}
