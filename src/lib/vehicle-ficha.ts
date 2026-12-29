import { isInternalNote, plainText } from "@/lib/public-data";
import { getPublicVehicleSubtitle } from "@/lib/public-patent-policy";
import { visiblePublicationTags } from "@/lib/publication-tags";
import type { CatalogItem } from "@/types/catalog";
import type { EditorVehicleDetails } from "@/types/editor";

export type FichaTone = "ok" | "warn" | "danger" | "sky" | "neutral";

export type FichaIconName =
  | "air"
  | "airbag"
  | "alarm"
  | "body"
  | "calendar"
  | "check"
  | "color"
  | "document"
  | "engine"
  | "fuel"
  | "gauge"
  | "gear"
  | "key"
  | "light"
  | "move"
  | "radio"
  | "shield"
  | "sun"
  | "ticket"
  | "tool"
  | "traction"
  | "user"
  | "wheel";

export type FichaSpec = {
  id: string;
  icon: FichaIconName;
  label: string;
  value: string;
  /** Valor numérico para animar el contador (kilometraje). */
  count?: number;
  swatch?: string;
};

export type FichaStatus = { id: string; icon: FichaIconName; label: string; value: string; tone: FichaTone };

export type FichaDocument = {
  id: string;
  label: string;
  value: string;
  detail: string;
  tone: FichaTone;
  /** Vigencia restante sobre un año, 0 a 100. */
  progress: number;
};

export type VehicleFichaModel = {
  title: string;
  version: string | null;
  bodyType: string | null;
  subtitle: string | null;
  /** Marcado como siniestrado en el sistema interno. */
  isSalvaged: boolean;
  chips: string[];
  specs: FichaSpec[];
  status: FichaStatus[];
  documents: FichaDocument[];
  fines: FichaStatus | null;
  equipment: { id: string; icon: FichaIconName; label: string }[];
  description: string | null;
  location: string | null;
  sheet: { label: string; value: string }[];
};

type Raw = Record<string, unknown>;

const EMPTY_VALUES = new Set([
  "",
  "0",
  "-",
  "--",
  "other",
  "otro",
  "null",
  "undefined",
  "n/a",
  "na",
  "s/n",
  "s/i",
  "sin dato",
  "sin datos",
  "no informado",
  "no informada",
  "[object object]",
]);

const NESTED_SOURCES = ["aws_campos", "autored_campos", "glo3d_campos", "glo3d"] as const;

function clean(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const text = String(value).replace(/\s+/g, " ").trim();
  return EMPTY_VALUES.has(text.toLowerCase()) ? "" : text;
}

function asRecord(value: unknown): Raw {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {};
}

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Primer valor útil: la fila (con los cambios del editor ya aplicados) y luego sus fuentes anidadas. */
function pick(raw: Raw, keys: string[]): string {
  for (const source of [raw, ...NESTED_SOURCES.map((name) => asRecord(raw[name]))]) {
    for (const key of keys) {
      const value = clean(source[key]);
      if (value) return value;
    }
  }
  return "";
}

/** MAYÚSCULAS del inventario a texto legible, sin tocar siglas ni códigos (4X4, SUV). */
export function readable(value: string): string {
  if (value !== value.toUpperCase()) return value;
  return value
    .split(" ")
    .map((word) => {
      if (/\d/.test(word) || word.length <= 3) return word;
      return word.charAt(0) + word.slice(1).toLowerCase();
    })
    .join(" ");
}

const COLOR_SWATCHES: Array<[string, string]> = [
  ["blanco", "#f4f6f7"],
  ["negro", "#1c1f22"],
  ["plat", "#c5ccd0"],
  ["gris", "#9aa2a7"],
  ["rojo", "#c0392b"],
  ["azul", "#2c5aa0"],
  ["celeste", "#7db7e0"],
  ["verde", "#2f7d4a"],
  ["amarillo", "#e0b400"],
  ["naranj", "#d06a1a"],
  ["cafe", "#6b4428"],
  ["marron", "#6b4428"],
  ["beige", "#d8c7a4"],
  ["dorado", "#c6a15b"],
  ["burdeo", "#7a2430"],
];

function colorSwatch(color: string): string | undefined {
  const key = fold(color);
  return COLOR_SWATCHES.find(([name]) => key.includes(name))?.[1];
}

function resolveTransmission(stated: string, name: string): string {
  const key = fold(stated);
  if (/cvt/.test(key)) return "Automática CVT";
  if (/^(at|aut)/.test(key)) return "Automática";
  if (/^(mt|mec|man)/.test(key)) return "Mecánica";
  if (stated) return readable(stated);
  if (/\bCVT\b/i.test(name)) return "Automática CVT";
  if (/\b(AUT|AT|\d?DCT|AUTOM[AÁ]TIC[AO])\b/i.test(name)) return "Automática";
  if (/\b(MT|TM|MEC|MEC[AÁ]NIC[AO])\b/i.test(name)) return "Mecánica";
  return "";
}

function resolveTraction(override: string, name: string, stated: string): string {
  for (const source of [override, name, stated]) {
    if (/\b(4x4|4wd|awd)\b/i.test(source)) return "4x4";
    if (/\b(4x2|2wd|fwd|rwd)\b/i.test(source)) return "4x2";
  }
  return readable(override || stated);
}

function resolveFuel(stated: string, name: string): string {
  const key = fold(stated);
  if (/gnc|dual/.test(key)) return "Gasolina y GNC";
  if (/hibrid|hybrid/.test(key)) return "Híbrido";
  if (/diesel|petroleo/.test(key)) return "Diésel";
  if (/gasolin|bencin/.test(key)) return "Gasolina";
  if (/electric/.test(key)) return "Eléctrico";
  if (stated) return readable(stated);
  if (/\b(HEV|PHEV|HYBRID)\b/i.test(name)) return "Híbrido";
  if (/\b(CRDI|HDI|BLUEHDI|TDI|CRT|DIESEL)\b/i.test(name)) return "Diésel";
  return "";
}

function parseAmount(value: string): number {
  const amount = Number(value.replace(/[^\d]/g, ""));
  return Number.isFinite(amount) ? amount : 0;
}

/** 2300 cc -> "2.3 L". Valores ya en litros se respetan. */
function formatEngine(value: string): string {
  if (/^\d([.,]\d)?$/.test(value)) return `${value.replace(",", ".")} L`;
  const cc = parseAmount(value);
  if (cc < 600 || cc > 9000) return readable(value);
  return `${(Math.round(cc / 100) / 10).toFixed(1)} L`;
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function utcDate(year: number, month: number, day: number): Date | null {
  const fullYear = year < 100 ? 2000 + year : year;
  if (fullYear < 2000 || fullYear > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(Date.UTC(fullYear, month - 1, day));
}

/** Acepta 31/03/2027, 31-03-27, 2027-03-31, "AGO 27" y 08/2027 (mes completo: vence el último día). */
export function parseDueDate(value: string): Date | null {
  const text = fold(value);
  const iso = text.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return utcDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const day = text.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/);
  if (day) return utcDate(Number(day[3]), Number(day[2]), Number(day[1]));
  const named = text.match(/\b(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?\s*(?:de\s+)?(\d{4}|\d{2})\b/);
  const numeric = text.match(/\b(\d{1,2})[/-](\d{4})\b/);
  const month = named ? MONTHS.indexOf(named[1]) + 1 : numeric ? Number(numeric[1]) : 0;
  const year = Number(named?.[2] ?? numeric?.[2] ?? 0);
  if (!month || !year || month > 12) return null;
  const fullYear = year < 100 ? 2000 + year : year;
  return utcDate(fullYear, month, new Date(Date.UTC(fullYear, month, 0)).getUTCDate());
}

const DAY_MS = 86_400_000;
const DUE_SOON_DAYS = 45;

function todayInChile(now: Date): Date {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" })
    .format(now)
    .split("-")
    .map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function buildDocument(id: string, label: string, value: string, now: Date): FichaDocument | null {
  const due = value ? parseDueDate(value) : null;
  if (!due) return null;
  const days = Math.round((due.getTime() - todayInChile(now).getTime()) / DAY_MS);
  const date = `${due.getUTCDate()} ${MONTHS[due.getUTCMonth()]} ${due.getUTCFullYear()}`;
  if (days < 0) return { id, label, value: "Vencido", detail: date, tone: "danger", progress: 100 };
  return {
    id,
    label,
    value: days === 0 ? "Vence hoy" : days === 1 ? "Queda 1 día" : `Quedan ${days} días`,
    detail: date,
    tone: days <= DUE_SOON_DAYS ? "warn" : "ok",
    progress: Math.max(4, Math.min(100, Math.round((days / 365) * 100))),
  };
}

const DOCUMENT_LINE = {
  permiso: /^\s*permiso\b.*\d/i,
  revision: /^\s*revisi[oó]n\b.*\d/i,
  seguro: /^\s*(seguro|soap)\b.*\d/i,
};

/** Algunas descripciones son solo vencimientos ("PERMISO 31-03-27"): van a Documentación, no al texto. */
function splitDescription(value: string): { text: string; due: Record<keyof typeof DOCUMENT_LINE, string> } {
  const due = { permiso: "", revision: "", seguro: "" };
  if (/<[a-z]/i.test(value)) return { text: value, due };
  const rest = value.split(/\r?\n/).filter((line) => {
    for (const key of Object.keys(DOCUMENT_LINE) as Array<keyof typeof DOCUMENT_LINE>) {
      if (!DOCUMENT_LINE[key].test(line) || !parseDueDate(line)) continue;
      due[key] = line;
      return false;
    }
    return true;
  });
  return { text: rest.join("\n").trim(), due };
}

/** La guía de compra copiada en la descripción no habla del vehículo; la ficha ya trae la suya. */
function isPurchaseGuide(value: string): boolean {
  return /quieres (comprar este veh[ií]culo|ofertar y aprovechar)/i.test(plainText(value));
}

const isYes = (value: string) => /^(si|true|1|con)\b/.test(fold(value));
const isNo = (value: string) => /^(no|false|sin)\b/.test(fold(value));

function buildStatus(raw: Raw, override?: EditorVehicleDetails): FichaStatus[] {
  const list: FichaStatus[] = [];
  const acta = asRecord(asRecord(raw.aws_campos).acta_v2);

  // Un "NO" suelto del inventario suele ser el valor por defecto: solo cuenta si lo puso el editor.
  const test = (fromEditor: string | undefined, keys: string[], verb: RegExp): boolean | null => {
    const edited = clean(fromEditor);
    const value = edited || pick(raw, keys);
    if (!value) return null;
    if (isNo(value)) return edited || verb.test(fold(value)) ? false : null;
    return isYes(value) || verb.test(fold(value)) ? true : null;
  };

  const starts =
    test(override?.pruebaMotor, ["prueba_motor", "pdm", "PDM"], /arranca/) ??
    (clean(acta.tablero) === "arranca" ? true : null);
  if (starts !== null) {
    list.push({
      id: "motor",
      icon: "engine",
      label: "Motor",
      value: starts ? "Arranca" : "No arranca",
      tone: starts ? "ok" : "danger",
    });
  }

  const moves = test(override?.pruebaDesplazamiento, ["prueba_desplazamiento", "pdd", "PDD"], /desplaza/);
  if (moves !== null) {
    list.push({
      id: "desplazamiento",
      icon: "move",
      label: "Desplazamiento",
      value: moves ? "Se desplaza" : "No se desplaza",
      tone: moves ? "ok" : "danger",
    });
  }

  const airbags = fold(clean(override?.estadoAirbags) || pick(raw, ["estado_airbags", "eda", "EDA"]));
  if (/activad/.test(airbags)) {
    const intact = isNo(airbags);
    list.push({
      id: "airbags",
      icon: "airbag",
      label: "Airbags",
      value: intact ? "Sin activar" : "Activados",
      tone: intact ? "ok" : "danger",
    });
  }

  const editedKeys = clean(override?.llaves);
  const keyCount = Number(pick(raw, ["inventario_llaves_cantidad"])) || 0;
  if (editedKeys && isNo(editedKeys)) {
    list.push({ id: "llaves", icon: "key", label: "Llaves", value: "Sin llaves", tone: "warn" });
  } else if (editedKeys || keyCount > 0 || isYes(pick(raw, ["lla", "LLA"]))) {
    const count = Number(editedKeys) || keyCount;
    list.push({
      id: "llaves",
      icon: "key",
      label: "Llaves",
      value: count > 1 ? `${count} llaves` : "Con llaves",
      tone: "ok",
    });
  }

  const air = clean(override?.aireAcondicionado);
  if (air) {
    list.push({
      id: "aire",
      icon: "air",
      label: "Aire acondicionado",
      value: isNo(air) ? "No" : "Sí",
      tone: isNo(air) ? "neutral" : "ok",
    });
  }

  const owner = clean(override?.unicoPropietario);
  if (owner) {
    list.push({
      id: "propietario",
      icon: "user",
      label: "Único propietario",
      value: isNo(owner) ? "No" : "Sí",
      tone: isNo(owner) ? "neutral" : "ok",
    });
  }
  return list;
}

function buildFines(raw: Raw, override?: EditorVehicleDetails): FichaStatus | null {
  const value = clean(override?.multas) || pick(raw, ["multas", "mul", "TIENE_MULTAS"]);
  if (!value) return null;
  const none = isNo(value);
  const amount = parseAmount(value);
  return {
    id: "multas",
    icon: "ticket",
    label: "Multas",
    value: none ? "Sin multas" : amount > 1000 ? `$${amount.toLocaleString("es-CL")}` : "Con multas",
    tone: none ? "ok" : "warn",
  };
}

const EQUIPMENT: Array<{ id: string; icon: FichaIconName; label: string; keys: string[] }> = [
  { id: "aire", icon: "air", label: "Aire acondicionado", keys: ["Aire_Acon"] },
  { id: "calefaccion", icon: "sun", label: "Calefacción", keys: ["Calefaccion"] },
  { id: "radio", icon: "radio", label: "Radio", keys: ["Radio"] },
  { id: "alarma", icon: "alarm", label: "Alarma", keys: ["Alarma"] },
  { id: "sunroof", icon: "sun", label: "Sunroof", keys: ["Sunroof"] },
  { id: "neblineros", icon: "light", label: "Neblineros", keys: ["Neblinero_Der", "Neblinero_Izq"] },
  { id: "repuesto", icon: "wheel", label: "Rueda de repuesto", keys: ["Rueda_de_Repuesto", "Neumático_de_Repuesto"] },
  { id: "gata", icon: "tool", label: "Gata", keys: ["Gata", "Gata_de_Repuesto"] },
  { id: "herramientas", icon: "tool", label: "Herramientas", keys: ["Herramientas"] },
  { id: "kit", icon: "shield", label: "Kit de seguridad", keys: ["Kit_Seg"] },
  { id: "llave", icon: "key", label: "Llave de repuesto", keys: ["Llave_Repuesto"] },
  { id: "padron", icon: "document", label: "Padrón", keys: ["Padron"] },
];

const CHECKLIST_GOOD_SCORE = 4;

/** Solo notas de inspección (4 o 5). Los `true` vienen de marcar toda la lista de una vez y no prueban nada. */
function buildEquipment(raw: Raw): VehicleFichaModel["equipment"] {
  const checklist = asRecord(asRecord(raw.aws_campos).inventario_checklist);
  return EQUIPMENT.filter(({ keys }) =>
    keys.some((key) => typeof checklist[key] !== "boolean" && Number(checklist[key]) >= CHECKLIST_GOOD_SCORE),
  ).map(({ id, icon, label }) => ({ id, icon, label }));
}

function uniqueByFold(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = fold(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Arma la ficha pública. Lo que no se sabe no se muestra: nunca se inventa ni se asume un "no". */
export function buildVehicleFicha(
  item: CatalogItem,
  override?: EditorVehicleDetails,
  now: Date = new Date(),
): VehicleFichaModel {
  const raw = item.raw as Raw;
  const brand = pick(raw, ["marca", "brand", "make"]);
  const model = pick(raw, ["modelo", "model"]);
  const version = pick(raw, ["version", "ver", "VER", "trim"]);
  const year = pick(raw, ["ano", "anio", "year"]);
  const bodyType = readable(pick(raw, ["tipo_de_vehiculo", "tipo_vehiculo", "TIPO_DE_VEHICULO"])).replace(
    /^automovil$/i,
    "Automóvil",
  );
  const name = [item.title, model, version].join(" ");

  const mileage = parseAmount(pick(raw, ["kilometraje", "km", "mileage"]).replace(/[.,]0+$/, ""));
  const color = readable(pick(raw, ["color", "exterior_color"]));
  const engine = pick(raw, ["cilindrada", "CILINDRADA", "cylinder_capacity", "engine_cylinder"]);
  const transmission = resolveTransmission(
    clean(override?.transmision) || pick(raw, ["transmision", "TRANSMISION", "transmission"]),
    name,
  );
  const fuel = resolveFuel(
    clean(override?.combustible) || pick(raw, ["combustible", "fuel_type", "engine_fuel_type"]),
    name,
  );
  const traction = resolveTraction(clean(override?.traccion), name, pick(raw, ["traccion", "drive_type"]));
  const rim = parseAmount(clean(override?.aro) || pick(raw, ["aro", "ARO"]));

  const specs: FichaSpec[] = [];
  if (year) specs.push({ id: "ano", icon: "calendar", label: "Año", value: year });
  if (mileage > 0) {
    specs.push({
      id: "km",
      icon: "gauge",
      label: "Kilometraje",
      value: `${mileage.toLocaleString("es-CL")} km`,
      count: mileage,
    });
  }
  if (transmission) specs.push({ id: "transmision", icon: "gear", label: "Transmisión", value: transmission });
  if (fuel) specs.push({ id: "combustible", icon: "fuel", label: "Combustible", value: fuel });
  if (engine) specs.push({ id: "motor", icon: "engine", label: "Motor", value: formatEngine(engine) });
  if (traction) specs.push({ id: "traccion", icon: "traction", label: "Tracción", value: traction });
  if (color) specs.push({ id: "color", icon: "color", label: "Color", value: color, swatch: colorSwatch(color) });
  if (bodyType) specs.push({ id: "tipo", icon: "body", label: "Carrocería", value: bodyType });
  if (rim >= 12 && rim <= 24) specs.push({ id: "aro", icon: "wheel", label: "Aro", value: `${rim}"` });

  const rawDescription =
    [override?.description, override?.extendedDescription, raw.descripcion_ampliada, raw.descripcion]
      .map((value) => String(value ?? "").trim())
      .find((value) => value && !isPurchaseGuide(value) && !isInternalNote(value)) ?? "";
  const { text, due } = splitDescription(rawDescription);
  const description = text && !isInternalNote(text) ? text : null;

  const documents = [
    buildDocument(
      "permiso",
      "Permiso de circulación",
      pick(raw, ["vencimiento_permiso_circulacion", "vpc"]) || due.permiso,
      now,
    ),
    buildDocument(
      "revision",
      "Revisión técnica",
      pick(raw, ["vencimiento_revision_tecnica", "vrt"]) || due.revision,
      now,
    ),
    buildDocument(
      "seguro",
      "Seguro obligatorio",
      pick(raw, ["vencimiento_seguro_obligatorio", "vso"]) || due.seguro,
      now,
    ),
  ].filter((entry): entry is FichaDocument => entry !== null);

  const titleWords = new Set(fold(item.title).split(/\s+/));
  const versionInTitle = fold(version).split(/\s+/).every((word) => titleWords.has(word));
  const subtitle = getPublicVehicleSubtitle(item, false) ?? null;
  const isSalvaged = raw.es_siniestrado === true;
  const chips = uniqueByFold([
    ...(override?.chips ?? []),
    ...visiblePublicationTags(override?.tags ?? []),
    clean(override?.vehicleCondition),
  ])
    // El siniestro lo decide solo la marca del inventario, no una etiqueta escrita a mano.
    .filter((chip) => !/^(no )?siniestrad[oa]$/.test(fold(chip)))
    .map(readable);

  const sheet = [
    { label: "Marca", value: readable(brand) },
    { label: "Modelo", value: model },
    { label: "Versión", value: version },
    { label: "Año", value: year },
    { label: "Carrocería", value: bodyType },
    { label: "Color", value: color },
    { label: "Siniestrado", value: isSalvaged ? "Sí" : "" },
    { label: "Kilometraje", value: mileage > 0 ? `${mileage.toLocaleString("es-CL")} km` : "" },
    { label: "Cilindrada", value: parseAmount(engine) >= 600 ? `${parseAmount(engine).toLocaleString("es-CL")} cc` : engine },
    { label: "Transmisión", value: transmission },
    { label: "Combustible", value: fuel },
    { label: "Tracción", value: traction },
    { label: "VIN", value: pick(raw, ["vin", "n_de_vin", "NRO_VIN", "extracted_vin"]) },
    { label: "N° de motor", value: pick(raw, ["n_de_motor", "ndm", "NRO_MOTOR"]) },
  ].filter((entry) => entry.value);

  return {
    title: item.title,
    version: versionInTitle ? null : version || null,
    bodyType: bodyType || null,
    subtitle: subtitle && fold(subtitle) !== fold(item.title) ? subtitle : null,
    isSalvaged,
    chips,
    specs,
    status: buildStatus(raw, override),
    documents,
    fines: buildFines(raw, override),
    equipment: buildEquipment(raw),
    description,
    location: clean(override?.location) || null,
    sheet,
  };
}
