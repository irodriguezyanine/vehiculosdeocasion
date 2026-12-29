import type { EditorConfig, EditorVehicleDetails, SoldVehicleRecord } from "@/types/editor";

/** Datos del inventario que nunca deben llegar al navegador de un visitante. */
const PRIVATE_KEY_PATTERNS: RegExp[] = [
  /^(npa|rpa|neg|tra|tal|transportista|taller)$/,
  /propietarioanterior/,
  /(^|_)rut(_|$)|rutverificador|verifierrut/,
  /^entregataller/,
  /^valor(minimo|esperado|remate|arendir)$/,
  /^precio(retoma|minimo|apertura|publico|publicacion)/,
  /^(totalremate|suggestedprice|origenstock|mesventa|fechaventa|requestid|montoscuadrados)$/,
  /^(avaluo|liquidacion|cuadratura|ventamanual|ventarevertida|retirotransportista|remate(lote|numero))/,
  /^(cia|ciascope|ciaventa|empresas?|empresaid|razonsocial)$/,
  /^(observacionesadicionales|excluirsyncvendido|articulospersonales)$/,
];

function normalizeKey(key: string): string {
  return key
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
}

export function isPrivateRawKey(key: string): boolean {
  const normalized = normalizeKey(key);
  const lower = key.toLowerCase();
  return PRIVATE_KEY_PATTERNS.some((pattern) => pattern.test(normalized) || pattern.test(lower));
}

export function plainText(value: unknown): string {
  return String(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const INTERNAL_NOTE_MAX_LENGTH = 40;

/** Notas de bodega ("REVISADO JUAN PABLO") guardadas en el campo descripción. Mismo criterio que el sistema interno. */
export function isInternalNote(value: unknown): boolean {
  const text = plainText(value);
  return text.length > 0 && text.length < INTERNAL_NOTE_MAX_LENGTH;
}

const PRIVATE_DETAIL_KEYS = [
  "nombrePropietarioAnterior",
  "rutPropietarioAnterior",
  "rutVerificador",
  "transportista",
  "taller",
  "description",
] as const satisfies ReadonlyArray<keyof EditorVehicleDetails>;

function toPublicDetails(details: EditorVehicleDetails): EditorVehicleDetails {
  const copy = { ...details };
  for (const key of PRIVATE_DETAIL_KEYS) {
    if (key === "description" && !isInternalNote(copy.description)) continue;
    delete copy[key];
  }
  return copy;
}

function toPublicSoldRecord(record: SoldVehicleRecord): SoldVehicleRecord {
  const { vehicleKey, patent, title, soldAt, soldCategory, auctionId, auctionName } = record;
  return { vehicleKey, patent, title, soldAt, soldCategory, auctionId, auctionName };
}

/** Copia del editor para visitantes: sin ventas, propietarios ni notas internas. */
export function toPublicEditorConfig(config: EditorConfig): EditorConfig {
  return {
    ...config,
    publicCopy: true,
    soldVehicleHistory: (config.soldVehicleHistory ?? []).map(toPublicSoldRecord),
    vehicleDetails: Object.fromEntries(
      Object.entries(config.vehicleDetails ?? {}).map(([key, details]) => [key, toPublicDetails(details)]),
    ),
  };
}

/**
 * El editor guarda la configuración completa. Si partió de la copia pública, lo que
 * se le ocultó se repone desde lo guardado para no borrar ventas ni propietarios.
 */
export function restorePrivateConfigFields(incoming: EditorConfig, stored: EditorConfig): EditorConfig {
  const storedSales = new Map((stored.soldVehicleHistory ?? []).map((entry) => [entry.vehicleKey, entry]));
  const { publicCopy, ...config } = incoming;
  const vehicleDetails = { ...config.vehicleDetails };
  if (publicCopy) {
    for (const [key, details] of Object.entries(vehicleDetails)) {
      const previous = stored.vehicleDetails?.[key];
      if (!previous) continue;
      const restored: EditorVehicleDetails = { ...details };
      for (const field of PRIVATE_DETAIL_KEYS) {
        if (restored[field] === undefined && previous[field] !== undefined) restored[field] = previous[field];
      }
      vehicleDetails[key] = restored;
    }
  }
  return {
    ...config,
    vehicleDetails,
    soldVehicleHistory: (config.soldVehicleHistory ?? []).map((entry) => {
      const previous = storedSales.get(entry.vehicleKey);
      // Otra venta del mismo vehículo es un registro nuevo: no hereda el precio anterior.
      return previous && previous.soldAt === entry.soldAt ? { ...previous, ...withoutUndefined(entry) } : entry;
    }),
  };
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}
