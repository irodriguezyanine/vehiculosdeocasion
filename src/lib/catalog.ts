import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import type { CatalogFeed, CatalogItem, CatalogSource } from "@/types/catalog";
import { isInternalNote, isPrivateRawKey } from "@/lib/public-data";
import { toPublicCatalogId } from "@/lib/public-patent-policy";
import { extractGlo3dTechnicalRawFromRecord } from "@/lib/glo3d-custom-specs";

const DEFAULT_TABLE = process.env.CATALOG_SUPABASE_TABLE ?? "inventario";
const PUBLIC_SUPABASE_SELECT = [
  "id",
  "created_at",
  "patente",
  "marca",
  "modelo",
  "ano",
  "version",
  "descripcion",
  "categoria",
  "kilometraje",
  "estado_retiro",
  "linea_negocio",
  "imagenes",
  "foto_portada",
  "glo3d_id",
  "valor_minimo",
  "valor_esperado",
  "precio_minimo_remate",
  "precio_apertura_remate",
  "num_siniestro",
  "es_siniestrado",
].join(",");
const configuredSelect = process.env.CATALOG_SUPABASE_SELECT?.trim();
const DEFAULT_SELECT =
  configuredSelect && configuredSelect !== "*" ? configuredSelect : PUBLIC_SUPABASE_SELECT;
const DEFAULT_LIMIT = Number(process.env.CATALOG_LIMIT ?? "60");
const DEFAULT_ORDER_BY = process.env.CATALOG_SUPABASE_ORDER_BY ?? "created_at";
const AUTORED_API_URL = process.env.CATALOG_SOURCE_AUTORED_API_URL;
const AUTORED_MAX_LOOKUPS = Number(process.env.CATALOG_AUTORED_MAX_LOOKUPS ?? "0");
const AUTORED_CONFIGURED =
  Boolean(process.env.AUTORED_EMAIL && process.env.AUTORED_PASSWORD) ||
  Boolean(process.env.VITE_AUTORED_EMAIL && process.env.VITE_AUTORED_PASSWORD) ||
  Boolean(AUTORED_API_URL) ||
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL);
const GLO3D_INVENTORY_POST_URL =
  "https://us-central1-glo3d-c338b.cloudfunctions.net/outbound/api/v1/inventory";
const GLO3D_MAX_PAGES = Number(process.env.GLO3D_MAX_PAGES ?? "40");
const GLO3D_EXHAUSTIVE_MAX_PAGES = Number(process.env.GLO3D_EXHAUSTIVE_MAX_PAGES ?? "150");
const GLO3D_TARGETED_LOOKUP_THRESHOLD = Number(process.env.GLO3D_TARGETED_LOOKUP_THRESHOLD ?? "50");
const GLO3D_IFRAME_NOVA_BASE = "https://glo3d.net/iframeNova";
const GLO3D_IFRAME_PARAMS =
  "gallery=true&featurevideos=true&condition=false&interior=false&footerGallery=false&zoom=false&navigationarrows=false&spinicon=basic&font=Roboto&topbarblinking=false&fullscreen=false&load=false&autorotate=false&themetextcolor=black";

function getStringFromKeys(
  row: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
    if (typeof value === "number") {
      return String(value);
    }
  }
  return undefined;
}

function tryParseJsonArray(value: string): unknown[] | undefined {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function normalizeImageList(value: unknown): string[] {
  if (!value) return [];

  if (Array.isArray(value)) {
    return value
      .flatMap((entry) => {
        if (typeof entry === "string") return [entry.trim()];
        if (typeof entry === "object" && entry !== null) {
          const obj = entry as Record<string, unknown>;
          const maybeUrl =
            getStringFromKeys(obj, ["url", "src", "href", "imagen", "image"]) ??
            "";
          return maybeUrl ? [maybeUrl] : [];
        }
        return [];
      })
      .filter(Boolean);
  }

  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return [];

    const parsedArray = tryParseJsonArray(raw);
    if (parsedArray) {
      return normalizeImageList(parsedArray);
    }

    return raw
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .filter((part) => part.startsWith("http"));
  }

  return [];
}

function normalizeStock(value?: string): string {
  return (value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/-/g, "");
}

function extractPatentFromText(value?: string): string | undefined {
  if (!value) return undefined;
  const match = value.toUpperCase().replace(/\s+/g, "").match(/\b([A-Z]{4}[0-9]{2})\b/);
  return match?.[1];
}

function normalizeRow(row: Record<string, unknown>): CatalogItem | null {
  const rawId = getStringFromKeys(row, ["id", "uuid", "vehicle_id", "inventario_id"]);
  const patentHint = getStringFromKeys(row, ["patente", "PPU", "ppu", "plate", "stock_number"]);
  const id = toPublicCatalogId(rawId, patentHint) || crypto.randomUUID();

  const title =
    getStringFromKeys(row, [
      "titulo",
      "nombre",
      "nombre_vehiculo",
      "vehiculo",
      "marca_modelo",
      "modelo",
      "patente",
    ]) ?? `Vehículo ${id.slice(0, 8)}`;

  const subtitle = getStringFromKeys(row, [
    "patente",
    "anio",
    "categoria",
    "tipo_vehiculo",
    "descripcion",
  ]);

  const lot = getStringFromKeys(row, [
    "lote",
    "numero_lote",
    "lot",
    "numero_remate",
  ]);

  const status = getStringFromKeys(row, ["estado_remate", "estado", "status"]);
  const location = getStringFromKeys(row, [
    "sucursal",
    "ciudad",
    "direccion",
    "ubicacion",
  ]);
  const auctionDate = getStringFromKeys(row, [
    "fecha_remate",
    "fecha_publicacion",
    "auction_date",
  ]);

  const imageCandidates = [
    row.fotos_urls,
    row.fotos,
    row.galeria,
    row.galeria_fotos,
    row.images,
    row.imagenes,
    row.photos,
    row.photo_urls,
  ];

  const images = imageCandidates.flatMap((candidate) =>
    normalizeImageList(candidate),
  );

  const thumbnail =
    getStringFromKeys(row, ["thumbnail", "imagen_principal", "foto_portada"]) ??
    images[0];

  const view3dRaw = getStringFromKeys(row, [
    "url_3d",
    "link_3d",
    "visor_3d_url",
    "glo3d_url",
    "iframe_3d",
    "view3d",
    "iframe",
    "iframe_with_params",
    "src",
    "src_with_params",
  ]);
  const parsed3d = extractEmbedUrl(view3dRaw);
  const parsed3dId = extractGlo3dId(parsed3d);
  const view3dUrl = parsed3dId
    ? buildGlo3dIframeNovaUrl(parsed3dId)
    : parsed3d
      ? normalizeGlo3dUrl(parsed3d)
      : undefined;

  const estadoRetiro = getStringFromKeys(row, ["estado_retiro"]);
  const enBodega = estadoRetiro
    ? estadoRetiro.startsWith("en_bodega")
    : undefined;

  return {
    id,
    title,
    subtitle,
    lot,
    status,
    location,
    auctionDate,
    images,
    thumbnail,
    view3dUrl,
    enBodega,
    raw: row,
  };
}

function extractRowsFromPayload(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === "object" && entry !== null,
    );
  }

  if (typeof payload === "object" && payload !== null) {
    const container = payload as Record<string, unknown>;
    const nestedArray =
      (Array.isArray(container.items) && container.items) ||
      (Array.isArray(container.data) && container.data) ||
      (Array.isArray(container.results) && container.results);

    if (nestedArray) {
      return nestedArray.filter(
        (entry): entry is Record<string, unknown> =>
          typeof entry === "object" && entry !== null,
      );
    }
  }

  return [];
}

async function fetchFromTasacionesApi(): Promise<CatalogItem[] | null> {
  const apiBase = process.env.CATALOG_SOURCE_API_URL;
  if (!apiBase) return null;

  const token = process.env.CATALOG_SOURCE_API_TOKEN;
  const endpoint =
    apiBase.includes("/api/")
      ? new URL(apiBase)
      : new URL("/api/inventario-publico", apiBase);

  endpoint.searchParams.set(
    "limit",
    process.env.CATALOG_SOURCE_API_LIMIT ?? "200",
  );
  endpoint.searchParams.set(
    "incluir_historicos",
    process.env.CATALOG_SOURCE_API_INCLUIR_HISTORICOS ?? "false",
  );
  endpoint.searchParams.set("linea_negocio", "vehiculos_de_ocasion");
  // Fotos ya guardadas. Sin esto, limit > 50 apaga los medios y la ficha espera AWS/Glo3D.
  endpoint.searchParams.set("incluir_medios", "true");
  endpoint.searchParams.set("fetch_glo3d", "true");
  endpoint.searchParams.set("persistir_medios", "true");

  const response = await fetch(endpoint.toString(), {
    method: "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "x-api-key": token } : {}),
    },
    next: { revalidate: 120 },
  });

  if (!response.ok) {
    throw new Error(
      `CATALOG_SOURCE_API_URL respondió ${response.status}`,
    );
  }

  const payload = (await response.json()) as unknown;
  const rows = extractRowsFromPayload(payload);
  return rows.map(normalizeRow).filter((item): item is CatalogItem => !!item);
}

async function fetchFromSupabase(): Promise<CatalogItem[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseKey = serviceRoleKey ?? supabaseAnonKey;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      "Faltan variables de Supabase (URL y/o key)",
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  let query = supabase
    .from(DEFAULT_TABLE)
    .select(DEFAULT_SELECT)
    .eq("linea_negocio", "vehiculos_de_ocasion")
    .neq("estado_retiro", "vendido_fuera_bodega")
    .limit(Math.max(DEFAULT_LIMIT, 200));

  if (DEFAULT_ORDER_BY) {
    query = query.order(DEFAULT_ORDER_BY, { ascending: false });
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }

  const rawRows = (data ?? []) as unknown[];
  const rows = rawRows.filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === "object" && entry !== null && !Array.isArray(entry),
  );
  return rows.map(normalizeRow).filter((item): item is CatalogItem => !!item);
}

type AwsVehicle = {
  id?: string;
  patente?: string;
  marca?: string;
  modelo?: string;
  ano?: string;
  version?: string;
  descripcion?: string;
  imagenes?: string[];
  aws_campos?: Record<string, unknown>;
};

function flattenObject(obj: unknown, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (obj == null || typeof obj !== "object" || Array.isArray(obj)) return out;

  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const flatKey = prefix ? `${prefix}_${k}` : k;
    if (v != null && typeof v === "object" && !Array.isArray(v)) {
      Object.assign(out, flattenObject(v, flatKey));
    } else if (v != null && v !== "") {
      out[flatKey] = v;
    }
  }

  return out;
}

function pickString(item: Record<string, unknown>, aliases: string[]): string | undefined {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(item)) {
    map.set(k.toLowerCase(), v);
  }
  for (const alias of aliases) {
    const value = map.get(alias.toLowerCase());
    const str = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
    if (str) return str;
  }
  return undefined;
}

function pickScalarString(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return undefined;
}

function normalizeCustomSpecKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function extractCustomSpecFieldMap(raw: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const visited = new Set<unknown>();

  const visit = (node: unknown): void => {
    if (node == null || typeof node !== "object") return;
    if (visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const entry of node) {
        if (entry && typeof entry === "object" && !Array.isArray(entry)) {
          const record = entry as Record<string, unknown>;
          const keyRaw =
            pickScalarString(record.abbreviation) ??
            pickScalarString(record.abbrev) ??
            pickScalarString(record.short_name) ??
            pickScalarString(record.key) ??
            pickScalarString(record.code) ??
            pickScalarString(record.name) ??
            pickScalarString(record.label) ??
            pickScalarString(record.title) ??
            pickScalarString(record.item);
          const valueRaw =
            pickScalarString(record.value) ??
            pickScalarString(record.field_value) ??
            pickScalarString(record.val) ??
            pickScalarString(record.content) ??
            pickScalarString(record.text) ??
            pickScalarString(record.display_value) ??
            (record.value && typeof record.value === "object"
              ? pickScalarString((record.value as Record<string, unknown>).value)
              : undefined);

          if (keyRaw && valueRaw) {
            const normalizedKey = normalizeCustomSpecKey(keyRaw);
            const literalKey = keyRaw.trim().toLowerCase();
            if (normalizedKey && !(normalizedKey in result)) result[normalizedKey] = valueRaw;
            if (literalKey && !(literalKey in result)) result[literalKey] = valueRaw;
          }
        }
        visit(entry);
      }
      return;
    }

    for (const value of Object.values(node as Record<string, unknown>)) {
      visit(value);
    }
  };

  visit(raw);
  return result;
}

function mapAwsItem(item: Record<string, unknown>): AwsVehicle {
  const flat = flattenObject(item);
  const merged = { ...item, ...flat };
  const patente =
    pickString(merged, ["PPU", "ppu", "fields_PPU", "fields_ppu", "patente", "plate", "stock_number"]) ??
    extractPatentFromText(
      Object.values(merged)
        .map((v) => (typeof v === "string" ? v : ""))
        .join(" "),
    );

  const imageCandidates = [
    pickString(merged, ["thumb", "thumbnail_url", "image", "image_url", "foto"]),
    pickString(merged, ["src_with_params", "src"]),
  ].filter(Boolean) as string[];

  return {
    id: toPublicCatalogId(
      pickString(merged, ["id", "product_id", "uuid"]),
      patente,
    ) || undefined,
    patente,
    marca: pickString(merged, ["brand", "brand_name", "make", "marca", "original_brand_name"]),
    modelo: pickString(merged, ["model", "modelo", "showName", "original_model_name"]),
    ano: pickString(merged, ["ano", "anio", "year", "fields_year"]),
    version: pickString(merged, ["version", "ver", "trim", "fields_ver"]),
    descripcion: pickString(merged, ["descripcion", "description", "showName", "tipo_de_vehiculo"]),
    imagenes: [...new Set(imageCandidates)],
    aws_campos: flat,
  };
}

function normalizeAwsVehicle(vehicle: AwsVehicle): CatalogItem {
  const id = vehicle.id ?? crypto.randomUUID();
  const patent = normalizeStock(vehicle.patente);
  const title = [vehicle.marca, vehicle.modelo].filter(Boolean).join(" ").trim() || patent || `Vehículo ${id.slice(0, 8)}`;
  const subtitle = [patent, vehicle.ano].filter(Boolean).join(" · ");
  const awsFields = vehicle.aws_campos ?? {};
  const view3dRaw = pickString(awsFields, [
    "iframe_with_params",
    "iframe",
    "src_with_params",
    "src",
    "url_3d",
    "glo3d_url",
  ]);
  const parsed3d = extractEmbedUrl(view3dRaw);
  const parsed3dId = extractGlo3dId(parsed3d);
  const view3dUrl = parsed3dId
    ? buildGlo3dIframeNovaUrl(parsed3dId)
    : parsed3d
      ? normalizeGlo3dUrl(parsed3d)
      : undefined;

  return {
    id,
    title,
    subtitle: subtitle || undefined,
    images: (vehicle.imagenes ?? []).filter((url) => url.startsWith("http")),
    thumbnail: vehicle.imagenes?.[0],
    view3dUrl,
    raw: {
      ...awsFields,
      patente: patent || vehicle.patente,
      descripcion: vehicle.descripcion,
      source: "aws",
    },
  };
}

async function fetchFromAwsInventory(): Promise<CatalogItem[]> {
  const region = process.env.AWS_REGION ?? "us-east-1";
  const tableName = process.env.AWS_DYNAMODB_TABLE ?? "Products";
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const sessionToken = process.env.AWS_SESSION_TOKEN;

  if (!accessKeyId || !secretAccessKey) return [];

  const { DynamoDBClient } = await import("@aws-sdk/client-dynamodb");
  const { DynamoDBDocumentClient, ScanCommand } = await import("@aws-sdk/lib-dynamodb");
  const client = new DynamoDBClient({
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
      ...(sessionToken ? { sessionToken } : {}),
    },
  });
  const docClient = DynamoDBDocumentClient.from(client);

  const rows: Record<string, unknown>[] = [];
  let lastEvaluatedKey: Record<string, unknown> | undefined = undefined;
  let safety = 0;

  do {
    const result = await docClient.send(
      new ScanCommand({
        TableName: tableName,
        ExclusiveStartKey: lastEvaluatedKey,
        Limit: 1000,
      }),
    );
    rows.push(...((result.Items ?? []) as Record<string, unknown>[]));
    lastEvaluatedKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
    safety += 1;
  } while (lastEvaluatedKey && safety < 20);

  return rows.map(mapAwsItem).map(normalizeAwsVehicle);
}

function extractEmbedUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  if (raw.startsWith("http")) return raw.replace(/\$.*$/, "");
  const match = raw.match(/src=["']([^"']+)["']/);
  return match?.[1];
}

function extractGlo3dId(value?: string): string | undefined {
  if (!value) return undefined;
  const s = value.trim();
  if (!s) return undefined;

  const idQuery = s.match(/[?&]id=([^&\s]+)/);
  if (idQuery?.[1]) return idQuery[1];

  const iframePath = s.match(/glo3d\.net\/(?:iframe|iframeNova)\/([^/?\s]+)/);
  if (iframePath?.[1]) return iframePath[1];

  const relativeIframePath = s.match(/(?:^|\/)(?:iframe|iframeNova)\/([^/?\s]+)/);
  if (relativeIframePath?.[1]) return relativeIframePath[1];

  const genericPath = s.match(/glo3d\.net\/([^/?\s]+)(?:\?|$)/);
  if (genericPath?.[1] && !genericPath[1].includes("embed")) return genericPath[1];

  return undefined;
}

function buildGlo3dIframeNovaUrl(id: string): string {
  return `${GLO3D_IFRAME_NOVA_BASE}/${id}?&${GLO3D_IFRAME_PARAMS}`;
}

function resolveGlo3dStockFromItem(item: Record<string, unknown>): string | undefined {
  const stocks = resolveAllGlo3dStocksFromItem(item);
  return stocks[0];
}

function resolveAllGlo3dStocksFromItem(item: Record<string, unknown>): string[] {
  const flat = flattenObject(item);
  const customSpecs = extractCustomSpecFieldMap(item);
  const merged = { ...flat, ...customSpecs, ...item };
  const stocks = new Set<string>();

  for (const key of [
    "stock_number",
    "stockNumber",
    "stock",
    "sku",
    "PPU",
    "ppu",
    "patente",
    "plate",
    "license_plate",
    "licensePlate",
    "fields_ppu",
    "fields_PPU",
  ]) {
    const value = normalizeStock(
      getStringFromKeys(merged, [key]) ?? pickString(merged, [key.toLowerCase(), key]),
    );
    if (value) stocks.add(value);
  }

  for (const value of Object.values(merged)) {
    if (typeof value !== "string") continue;
    const token = extractPatentFromText(value);
    if (token) stocks.add(normalizeStock(token));
  }

  return Array.from(stocks);
}

function resolveGlo3dView3dUrl(item: Record<string, unknown>, embed?: string): string | undefined {
  const fromEmbedId = extractGlo3dId(embed);
  if (fromEmbedId) return buildGlo3dIframeNovaUrl(fromEmbedId);

  const flat = flattenObject(item);
  const merged = { ...flat, ...item };
  for (const key of [
    "src_with_params",
    "iframe_with_params",
    "iframe_nova",
    "iframeNova",
    "src",
    "iframe",
    "url_3d",
    "glo3d_url",
    "nova_url",
    "embed_url",
    "share_url",
    "public_url",
    "permalink",
    "share_link",
    "public_link",
    "viewer_url",
    "viewerUrl",
    "video_tour",
    "videoTour",
    "video_tour_url",
  ]) {
    const rawValue = getStringFromKeys(merged, [key]);
    if (!rawValue) continue;
    const url = extractEmbedUrl(rawValue) ?? (rawValue.startsWith("http") ? rawValue : undefined);
    if (!url) continue;
    const id = extractGlo3dId(url);
    if (id) return buildGlo3dIframeNovaUrl(id);
    if (/(?:iframe|iframeNova)\//i.test(url)) return normalizeGlo3dUrl(url);
  }

  const modelId = pickString(merged, [
    "short_id",
    "shortId",
    "model_id",
    "modelId",
    "glo_id",
    "gloId",
    "permalink_id",
    "vehicle_model_id",
    "inventory_id",
  ]);
  if (modelId && /^[A-Za-z0-9_-]{4,64}$/.test(modelId) && !/^[A-Z]{4}\d{2}$/.test(modelId)) {
    return buildGlo3dIframeNovaUrl(modelId);
  }

  return undefined;
}

function normalizeGlo3dUrl(value: string): string {
  if (value.startsWith("//")) return `https:${value}`;
  if (value.startsWith("/")) return `https://glo3d.net${value}`;
  return value;
}

type Glo3dInventoryEntry = {
  view3dUrl?: string;
  technicalFields: Record<string, unknown>;
  raw: Record<string, unknown>;
};

function normalizeGlo3dTechnicalFields(
  glo3dRaw: Record<string, unknown>,
): Record<string, unknown> {
  const dictionaryRaw = extractGlo3dTechnicalRawFromRecord(glo3dRaw);
  const flat = flattenObject(glo3dRaw);
  const customSpecFields = extractCustomSpecFieldMap(glo3dRaw);
  const merged = { ...glo3dRaw, ...flat, ...customSpecFields };
  const result: Record<string, unknown> = { ...dictionaryRaw };

  const patenteVerifier = pickString(merged, [
    "patente_verifier",
    "patente_dv",
    "ppu_dv",
    "dv",
    "verificador",
  ]);
  const marca = pickString(merged, ["marca", "brand", "make", "original_brand_name"]);
  const tipo = pickString(merged, ["tipo", "type", "condition_type", "tipo_unidad"]);
  const modelo = pickString(merged, [
    "modelo",
    "model",
    "original_model_name",
    "showName",
    "model2",
  ]);
  const version = pickString(merged, ["version", "ver", "trim"]);
  const color = pickString(merged, ["color", "color_exterior", "color_vehiculo", "exterior_color"]);
  const combustible = pickString(merged, ["combustible", "tipo_combustible", "fuel", "fuel_type"]);
  const llaves = pickString(merged, ["llaves", "keys", "has_keys", "tiene_llaves", "lla"]);
  const transmision = pickString(merged, [
    "transmision",
    "transmisión",
    "caja",
    "tipo_caja",
    "transmission",
    "gearbox",
  ]);
  const traccion = pickString(merged, [
    "traccion",
    "tracción",
    "tipo_traccion",
    "drivetrain",
    "traction",
    "drive_type",
  ]);
  const aireAcondicionado = pickString(merged, [
    "aire_acondicionado",
    "ac",
    "air_conditioning",
    "has_ac",
  ]);
  const unicoPropietario = pickString(merged, [
    "unico_propietario",
    "único_propietario",
    "single_owner",
    "one_owner",
  ]);
  const condicionado = pickString(merged, [
    "condicionado",
    "conditioned",
    "acondicionado",
  ]);
  const ano = pickString(merged, ["ano", "anio", "year", "fields_year"]);
  const patente = pickString(merged, ["patente", "PPU", "ppu", "plate", "stock_number"]);
  const nombrePropietarioAnterior = pickString(merged, [
    "nombre_propietario_anterior",
    "previous_owner_name",
    "owner_previous_name",
    "npa",
  ]);
  const rutPropietarioAnterior = pickString(merged, [
    "rut_propietario_anterior",
    "previous_owner_rut",
    "owner_previous_rut",
    "rpa",
  ]);
  const rutVerificador = pickString(merged, [
    "rut_verificador",
    "verifier_rut",
    "rut_verifier",
    "rut_verificador_dv",
  ]);
  const cilindrada = pickString(merged, ["cilindrada", "cc", "motor_cc", "engine_cc"]);
  const nMotor = pickString(merged, ["n_de_motor", "numero_motor", "motor_number", "ndm"]);
  const nSerie = pickString(merged, ["n_de_serie", "numero_serie", "serial_number", "nds"]);
  const nVin = pickString(merged, ["n_de_vin", "vin", "numero_chasis", "nro_chasis"]);
  const nChasis = pickString(merged, ["n_de_chasis", "numero_chasis", "nro_chasis"]);
  const nSiniestro = pickString(merged, [
    "n_de_siniestro",
    "numero_siniestro",
    "numero_de_siniestro",
    "n_siniestro",
    "n_s",
    "ns",
    "n°s",
  ]);
  const ubicacionFisica = pickString(merged, ["ubicacion_fisica", "ubicacion", "ubi", "location"]);
  const transportista = pickString(merged, ["transportista", "tra"]);
  const taller = pickString(merged, ["taller", "tal"]);
  const multas = pickString(merged, ["multas", "mul"]);
  const tag = pickString(merged, ["tag"]);
  const vencRevisionTecnica = pickString(merged, [
    "vencimiento_revision_tecnica",
    "revision_tecnica_vencimiento",
    "vrt",
  ]);
  const vencPermisoCirculacion = pickString(merged, [
    "vencimiento_permiso_circulacion",
    "permiso_circulacion_vencimiento",
    "vpc",
  ]);
  const vencSeguroObligatorio = pickString(merged, [
    "vencimiento_seguro_obligatorio",
    "seguro_obligatorio_vencimiento",
    "vso",
  ]);
  const pruebaMotor = pickString(merged, ["prueba_motor", "prueba_motor_arranca", "pdm"]);
  const pruebaDesplazamiento = pickString(merged, [
    "prueba_desplazamiento",
    "prueba_desplazamiento_mueve",
    "pdd",
  ]);
  const estadoAirbags = pickString(merged, ["estado_airbags", "airbags_estado", "eda"]);
  const tipoVehiculo = pickString(merged, [
    "tipo_de_vehiculo",
    "tipo_vehiculo",
    "vehicle_type",
    "vehicle_type_name",
  ]);

  if (patente) {
    result.patente = patente;
    result.ppu = patente;
  }
  if (patenteVerifier) result.patente_verifier = patenteVerifier;
  if (marca) result.marca = marca;
  if (tipo) result.tipo = tipo;
  if (modelo) result.modelo = modelo;
  if (version) {
    result.version = version;
    result.ver = version;
    result.trim = version;
  }
  if (color) result.color = color;
  if (combustible) result.combustible = combustible;
  if (llaves) result.llaves = llaves;
  if (transmision) {
    result.transmision = transmision;
    result.caja = transmision;
  }
  if (traccion) result.traccion = traccion;
  if (aireAcondicionado) result.aire_acondicionado = aireAcondicionado;
  if (unicoPropietario) result.unico_propietario = unicoPropietario;
  if (condicionado) result.condicionado = condicionado;
  if (ano) {
    result.ano = ano;
    result.anio = ano;
    result.year = ano;
  }
  if (nombrePropietarioAnterior) result.nombre_propietario_anterior = nombrePropietarioAnterior;
  if (rutPropietarioAnterior) result.rut_propietario_anterior = rutPropietarioAnterior;
  if (rutVerificador) result.rut_verificador = rutVerificador;
  if (nMotor) {
    result.n_de_motor = nMotor;
    result.ndm = nMotor;
  }
  if (nSerie) {
    result.n_de_serie = nSerie;
    result.nds = nSerie;
  }
  if (nVin) result.n_de_vin = nVin;
  if (nChasis) result.n_de_chasis = nChasis;
  if (nSiniestro) {
    result.n_de_siniestro = nSiniestro;
    result.n_s = nSiniestro;
    result.ns = nSiniestro;
  }
  if (ubicacionFisica) {
    result.ubicacion_fisica = ubicacionFisica;
    result.ubi = ubicacionFisica;
  }
  if (transportista) {
    result.transportista = transportista;
    result.tra = transportista;
  }
  if (taller) {
    result.taller = taller;
    result.tal = taller;
  }
  if (multas) {
    result.multas = multas;
    result.mul = multas;
  }
  if (tag) result.tag = tag;
  if (vencRevisionTecnica) {
    result.vencimiento_revision_tecnica = vencRevisionTecnica;
    result.vrt = vencRevisionTecnica;
  }
  if (vencPermisoCirculacion) {
    result.vencimiento_permiso_circulacion = vencPermisoCirculacion;
    result.vpc = vencPermisoCirculacion;
  }
  if (vencSeguroObligatorio) {
    result.vencimiento_seguro_obligatorio = vencSeguroObligatorio;
    result.vso = vencSeguroObligatorio;
  }
  if (pruebaMotor) {
    result.prueba_motor = pruebaMotor;
    result.pdm = pruebaMotor;
  }
  if (pruebaDesplazamiento) {
    result.prueba_desplazamiento = pruebaDesplazamiento;
    result.pdd = pruebaDesplazamiento;
  }
  if (estadoAirbags) {
    result.estado_airbags = estadoAirbags;
    result.eda = estadoAirbags;
  }
  if (cilindrada) {
    result.cilindrada = cilindrada;
    result.cc = cilindrada;
  }
  if (tipoVehiculo) {
    result.tipo_de_vehiculo = tipoVehiculo;
    result.tipo_vehiculo = tipoVehiculo;
  }

  const mileage = pickString(merged, ["mileage", "kilometraje", "km", "odometer"]);
  const doors = pickString(merged, ["doors", "puertas"]);
  const seating = pickString(merged, ["seating", "asientos", "plazas"]);
  const engine = pickString(merged, ["engine", "motor", "engin_description"]);
  const interiorColor = pickString(merged, ["interior_color", "color_interior"]);
  const certificate = pickString(merged, ["certificate", "certificado"]);
  const fuelEconomy = pickString(merged, ["fuel_economy", "consumo_combustible"]);
  const msrp = pickString(merged, ["msrp"]);
  const stockNumber = pickString(merged, ["stock_number", "stock"]);
  const downPayment = pickString(merged, ["down_payment", "pie"]);
  const carfaxUrl = pickString(merged, ["carfax_url"]);
  const priceSecond = pickString(merged, ["price_second"]);
  const dun = pickString(merged, ["DUN", "unico_propietario", "single_owner"]);

  if (mileage) {
    result.mileage = mileage;
    result.kilometraje = mileage;
    result.km = mileage;
  }
  if (doors) {
    result.doors = doors;
    result.puertas = doors;
  }
  if (seating) {
    result.seating = seating;
    result.asientos = seating;
  }
  if (engine) {
    result.engine = engine;
    result.motor = engine;
  }
  if (interiorColor) {
    result.interior_color = interiorColor;
    result.color_interior = interiorColor;
  }
  if (certificate) result.certificate = certificate;
  if (fuelEconomy) result.fuel_economy = fuelEconomy;
  if (msrp) result.msrp = msrp;
  if (stockNumber) result.stock_number = stockNumber;
  if (downPayment) result.down_payment = downPayment;
  if (carfaxUrl) result.carfax_url = carfaxUrl;
  if (priceSecond) result.price_second = priceSecond;
  if (dun) {
    result.DUN = dun;
    result.unico_propietario = dun;
  }

  for (const [key, value] of Object.entries(customSpecFields)) {
    if (!isMeaningfulValue(value)) continue;
    const normalizedKey = normalizeCustomSpecKey(key);
    if (normalizedKey && !(normalizedKey in result)) result[normalizedKey] = value;
    const literalKey = key.trim();
    if (literalKey && !(literalKey in result)) result[literalKey] = value;
  }

  return result;
}

export const PLACEHOLDER_CATALOG_THUMBNAIL = "/placeholder-car.svg";

export function isPlaceholderCatalogThumbnail(value?: string | null): boolean {
  const trimmed = value?.trim();
  return !trimmed || trimmed === PLACEHOLDER_CATALOG_THUMBNAIL || trimmed.endsWith(PLACEHOLDER_CATALOG_THUMBNAIL);
}

function isLikelyCatalogImageUrl(url: string): boolean {
  const normalized = url.toLowerCase();
  if (normalized.includes("glo3d.net/iframe") || normalized.includes("<iframe")) return false;
  if (/\.(jpg|jpeg|png|webp|gif|bmp|avif)(\?|$)/i.test(normalized)) return true;
  return /cdn\.|cloudfront|amazonaws|supabase|cloudinary|glo3d|thumb|image|photo|media|foto/.test(
    normalized,
  );
}

export function resolveGlo3dThumbnailFromRecord(raw: Record<string, unknown>): string | undefined {
  const flat = flattenObject(raw);
  const customSpecs = extractCustomSpecFieldMap(raw);
  const merged = { ...flat, ...customSpecs, ...raw };

  const fromFields = normalizeImageList(
    getStringFromKeys(merged, [
      "thumb_url",
      "thumbnail",
      "thumb",
      "image",
      "main_image",
      "cover",
      "preview",
      "preview_url",
      "preview_image",
      "poster",
      "poster_url",
      "thumb_frame",
      "thumbFrame",
      "first_frame",
      "photo",
      "main_photo",
      "image_url",
      "thumbnail_url",
      "thumb_src",
    ]) ??
      pickString(merged, [
        "thumb_url",
        "thumbnail",
        "thumb",
        "image_url",
        "preview",
        "poster",
        "main_image",
      ]),
  );
  for (const candidate of fromFields) {
    if (isLikelyCatalogImageUrl(candidate)) return candidate.replace(/\$.*$/, "");
  }

  for (const key of ["src", "src_with_params", "thumb_src"]) {
    const rawValue = getStringFromKeys(merged, [key]);
    if (!rawValue) continue;
    const url = extractEmbedUrl(rawValue) ?? (rawValue.startsWith("http") ? rawValue : undefined);
    if (!url || !isLikelyCatalogImageUrl(url)) continue;
    return url.replace(/\$.*$/, "");
  }

  return undefined;
}

export function resolveCatalogItemThumbnail(item: CatalogItem): string | undefined {
  const raw = item.raw as Record<string, unknown>;
  const glo3dRaw = (raw.glo3d as Record<string, unknown> | undefined) ?? {};
  const candidates = [
    item.thumbnail,
    ...item.images,
    resolveGlo3dThumbnailFromRecord(raw),
    resolveGlo3dThumbnailFromRecord(glo3dRaw),
    getStringFromKeys(raw, ["thumbnail", "thumb", "imagen_principal", "foto_portada"]),
  ];
  const usable: string[] = [];
  for (const candidate of candidates) {
    if (typeof candidate !== "string" || isPlaceholderCatalogThumbnail(candidate)) continue;
    const normalized = candidate.startsWith("//")
      ? `https:${candidate}`
      : candidate.startsWith("/")
        ? undefined
        : candidate;
    if (!normalized?.startsWith("http")) continue;
    if (!isLikelyCatalogImageUrl(normalized)) continue;
    const clean = normalized.replace(/\$.*$/, "");
    if (!usable.includes(clean)) usable.push(clean);
  }
  const estable = usable.find(
    (url) =>
      !url.toLowerCase().includes("blob.core.windows.net") &&
      !url.toLowerCase().includes("vehiculoschocadosimages"),
  );
  return estable ?? usable[0];
}

function buildGlo3dInventoryEntryFromRawItem(item: Record<string, unknown>): Glo3dInventoryEntry {
  const technicalFields = normalizeGlo3dTechnicalFields(item);
  const embed =
    extractEmbedUrl(item.src_with_params) ??
    extractEmbedUrl(item.src) ??
    extractEmbedUrl(item.iframe_with_params) ??
    extractEmbedUrl(item.iframe) ??
    extractEmbedUrl(item.iframe_nova) ??
    extractEmbedUrl(item.iframeNova);

  const view3dUrl = resolveGlo3dView3dUrl(item, embed);
  if (view3dUrl) {
    return {
      view3dUrl,
      technicalFields: {
        ...technicalFields,
        foto3d: view3dUrl,
      },
      raw: item,
    };
  }

  return {
    technicalFields,
    raw: item,
  };
}

function registerGlo3dInventoryMatches(
  item: Record<string, unknown>,
  pending: Set<string>,
  resolved: Map<string, Glo3dInventoryEntry>,
): void {
  const entry = buildGlo3dInventoryEntryFromRawItem(item);
  const hasUsefulData = Boolean(entry.view3dUrl) || Object.keys(entry.technicalFields).length > 0;
  if (!hasUsefulData) return;

  for (const stock of resolveAllGlo3dStocksFromItem(item)) {
    if (!pending.has(stock)) continue;
    resolved.set(stock, entry);
    pending.delete(stock);
  }
}

async function fetchGlo3dInventoryPayload(
  authHeader: string,
  body: Record<string, unknown>,
): Promise<{ data: Array<Record<string, unknown>>; remaining: number; rateLimited: boolean } | null> {
  const response = await fetch(GLO3D_INVENTORY_POST_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: authHeader,
    },
    body: JSON.stringify(body),
    next: { revalidate: 600 },
  });
  if (response.status === 429) {
    return { data: [], remaining: 0, rateLimited: true };
  }
  if (!response.ok) return null;

  const payload = (await response.json()) as {
    data?: Array<Record<string, unknown>>;
    remaining?: number;
  };

  return {
    data: payload.data ?? [],
    remaining: payload.remaining ?? 0,
    rateLimited: false,
  };
}

async function fetchGlo3dEntryByDirectSearch(
  stock: string,
  authHeader: string,
): Promise<Glo3dInventoryEntry | undefined> {
  const searchBodies: Array<Record<string, unknown>> = [
    { pageSize: 20, stock_number: stock },
    { pageSize: 20, search: stock },
  ];

  for (const body of searchBodies) {
    const payload = await fetchGlo3dInventoryPayload(authHeader, body);
    if (!payload || payload.rateLimited) return undefined;
    if (payload.data.length === 0) continue;

    for (const item of payload.data) {
      const stocks = resolveAllGlo3dStocksFromItem(item);
      if (stocks.includes(stock) || payload.data.length === 1) {
        return buildGlo3dInventoryEntryFromRawItem(item);
      }
    }
  }

  return undefined;
}

export type Glo3dLookupOptions = {
  exhaustive?: boolean;
  /** Una página, sin las 8 búsquedas por patente. */
  quick?: boolean;
  /** Solo busca las patentes pedidas, sin recorrer el inventario completo. */
  targetedOnly?: boolean;
};

async function fetchGlo3dByStocks(
  stocks: string[],
  options: Glo3dLookupOptions = {},
): Promise<Map<string, Glo3dInventoryEntry>> {
  const username = process.env.GLO3D_API_USERNAME ?? process.env.VITE_GLO3D_API_USERNAME;
  const password = process.env.GLO3D_API_PASSWORD ?? process.env.VITE_GLO3D_API_PASSWORD;
  if (!username || !password || stocks.length === 0) return new Map();

  const pending = new Set(stocks.map(normalizeStock).filter(Boolean));
  const resolved = new Map<string, Glo3dInventoryEntry>();
  const authHeader = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
  const targetedLookup =
    !options.quick && (options.exhaustive || stocks.length <= GLO3D_TARGETED_LOOKUP_THRESHOLD);
  const maxPages = options.targetedOnly
    ? 0
    : options.quick
      ? 1
      : targetedLookup
        ? GLO3D_EXHAUSTIVE_MAX_PAGES
        : GLO3D_MAX_PAGES;

  let page = 0;
  while (page < maxPages && pending.size > 0) {
    const payload = await fetchGlo3dInventoryPayload(
      authHeader,
      page === 0 ? { pageSize: 200 } : { page, pageSize: 200 },
    );
    if (!payload || payload.rateLimited) break;

    for (const item of payload.data) {
      registerGlo3dInventoryMatches(item, pending, resolved);
    }

    if (payload.remaining <= 0 || payload.data.length === 0) break;
    page += 1;
  }

  if (pending.size > 0 && (options.targetedOnly || (targetedLookup && !options.quick))) {
    for (const stock of [...pending]) {
      const entry = await fetchGlo3dEntryByDirectSearch(stock, authHeader);
      if (!entry) continue;
      resolved.set(stock, entry);
      pending.delete(stock);
    }
  }

  return resolved;
}

export type Glo3dInventoryLookup = Glo3dInventoryEntry;

export function isGlo3dConfigured(): boolean {
  return Boolean(
    (process.env.GLO3D_API_USERNAME && process.env.GLO3D_API_PASSWORD) ||
      (process.env.VITE_GLO3D_API_USERNAME && process.env.VITE_GLO3D_API_PASSWORD),
  );
}

export async function lookupGlo3dByStocks(
  stocks: string[],
  options?: Glo3dLookupOptions,
): Promise<Map<string, Glo3dInventoryLookup>> {
  return fetchGlo3dByStocks(stocks, options);
}

function applyGlo3dEntryToItem(item: CatalogItem, glo3d: Glo3dInventoryEntry): CatalogItem {
  const raw = item.raw as Record<string, unknown>;
  const glo3dThumb = resolveGlo3dThumbnailFromRecord(glo3d.raw);
  const glo3dImages = glo3dThumb
    ? [glo3dThumb]
    : normalizeImageList(
        getStringFromKeys(glo3d.raw, [
          "thumb_url",
          "thumbnail",
          "thumb",
          "image",
          "main_image",
          "cover",
          "preview",
          "poster",
        ]) ?? pickString(glo3d.raw, ["thumb_url", "thumbnail", "thumb"]),
      );
  const thumbnailFragil =
    Boolean(item.thumbnail) &&
    (/blob\.core\.windows\.net/i.test(item.thumbnail ?? "") ||
      /vehiculoschocadosimages/i.test(item.thumbnail ?? ""));
  const mergedImages =
    item.images.length > 0 && !item.images.every((url) => /blob\.core\.windows\.net|vehiculoschocadosimages/i.test(url))
      ? item.images
      : glo3dImages.length > 0
        ? glo3dImages
        : item.images;
  const resolvedThumbnail =
    !isPlaceholderCatalogThumbnail(item.thumbnail) && item.thumbnail && !thumbnailFragil
      ? item.thumbnail
      : glo3dThumb ?? mergedImages[0];
  return {
    ...item,
    view3dUrl: item.view3dUrl ?? glo3d.view3dUrl,
    thumbnail: resolvedThumbnail,
    images: mergedImages,
    raw: {
      ...mergeRawPreferPrimary(raw, glo3d.technicalFields),
      glo3d: glo3d.raw,
    },
  };
}

export function mergeGlo3dLookupIntoCatalogItems(
  items: CatalogItem[],
  glo3dMap: Map<string, Glo3dInventoryLookup>,
): CatalogItem[] {
  if (glo3dMap.size === 0) return items;
  return items.map((item) => {
    const stock = getItemStock(item);
    if (!stock) return item;
    const glo3d = glo3dMap.get(stock);
    if (!glo3d) return item;
    return applyGlo3dEntryToItem(item, glo3d);
  });
}

async function enrichWithGlo3dInventory(items: CatalogItem[]): Promise<CatalogItem[]> {
  if (items.length === 0) return items;
  const stocks = Array.from(
    new Set(items.map(getItemStock).filter((value): value is string => !!value)),
  );
  if (stocks.length === 0) return items;

  const glo3dMap = await fetchGlo3dByStocks(stocks);
  return mergeGlo3dLookupIntoCatalogItems(items, glo3dMap);
}

function getItemStock(item: CatalogItem): string | undefined {
  const raw = item.raw as Record<string, unknown>;
  return normalizeStock(
    getStringFromKeys(raw, ["patente", "PPU", "stock_number", "stock", "sku"]) ??
      extractPatentFromText(item.subtitle) ??
      extractPatentFromText(item.title),
  );
}

function isMeaningfulValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (!normalized) return false;
    if (
      [
        "-",
        "--",
        "—",
        "n/a",
        "na",
        "s/i",
        "sin info",
        "sin información",
        "sin informacion",
        "no informado",
        "no informa",
      ].includes(normalized)
    ) {
      return false;
    }
    return true;
  }
  return true;
}

async function fetchAutoredByPatent(
  patent: string,
): Promise<Record<string, unknown> | null> {
  const { fetchAutoredPatentData } = await import("@/lib/autored-lookup");
  return fetchAutoredPatentData(patent);
}

async function normalizeAutoredTechnicalFields(
  autoredRaw: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const { mapAutoredToDraftPartial } = await import("@/lib/autored-lookup");
  const mapped = mapAutoredToDraftPartial(autoredRaw);
  const result: Record<string, unknown> = {};
  if (mapped.patente) {
    result.patente = mapped.patente;
    result.PPU = mapped.patente;
  }
  if (mapped.vin) result.vin = mapped.vin;
  if (mapped.nChasis) {
    result.n_de_chasis = mapped.nChasis;
    result.numero_chasis = mapped.nChasis;
  }
  if (mapped.nMotor) {
    result.n_de_motor = mapped.nMotor;
    result.numero_motor = mapped.nMotor;
  }
  if (mapped.nSerie) {
    result.n_de_serie = mapped.nSerie;
    result.numero_serie = mapped.nSerie;
  }
  if (mapped.brand) {
    result.marca = mapped.brand;
    result.brand = mapped.brand;
  }
  if (mapped.model) {
    result.modelo = mapped.model;
    result.model = mapped.model;
  }
  if (mapped.year) {
    result.ano = mapped.year;
    result.anio = mapped.year;
    result.year = mapped.year;
  }
  if (mapped.version) {
    result.version = mapped.version;
    result.ver = mapped.version;
    result.trim = mapped.version;
  }
  if (mapped.tipoVehiculo) {
    result.tipo_de_vehiculo = mapped.tipoVehiculo;
    result.tipo_vehiculo = mapped.tipoVehiculo;
  }
  if (mapped.category) result.categoria = mapped.category;
  if (mapped.kilometraje) {
    result.kilometraje = mapped.kilometraje;
    result.km = mapped.kilometraje;
  }
  if (mapped.color) result.color = mapped.color;
  if (mapped.combustible) {
    result.combustible = mapped.combustible;
    result.tipo_combustible = mapped.combustible;
  }
  if (mapped.transmision) {
    result.transmision = mapped.transmision;
    result.caja = mapped.transmision;
    result.tipo_caja = mapped.transmision;
  }
  if (mapped.traccion) {
    result.traccion = mapped.traccion;
    result.tipo_traccion = mapped.traccion;
  }
  if (mapped.aro) {
    result.aro = mapped.aro;
    result.rin = mapped.aro;
  }
  if (mapped.cilindrada) {
    result.cilindrada = mapped.cilindrada;
    result.cc = mapped.cilindrada;
    result.motor_cc = mapped.cilindrada;
  }
  return result;
}

function mergeRawPreferPrimary(
  primaryRaw: Record<string, unknown>,
  fallbackRaw: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...primaryRaw };
  for (const [key, value] of Object.entries(fallbackRaw)) {
    const current = merged[key];
    if (!isMeaningfulValue(current) && isMeaningfulValue(value)) {
      merged[key] = value;
    }
  }
  return merged;
}

function itemNeedsTechnicalFallback(item: CatalogItem): boolean {
  const raw = item.raw as Record<string, unknown>;
  const fieldsToCheck = [
    ["vin", "numero_chasis", "nro_chasis", "chasis"],
    ["kilometraje", "km", "kms", "odometro"],
    ["color", "color_exterior", "color_vehiculo"],
    ["combustible", "tipo_combustible", "fuel"],
    ["transmision", "caja", "tipo_caja"],
    ["traccion", "tipo_traccion"],
    ["aro", "rin", "rines"],
    ["cilindrada", "cc", "motor_cc"],
  ];
  return fieldsToCheck.some((aliases) => !getStringFromKeys(raw, aliases));
}

async function enrichWithAutoredFallback(
  items: CatalogItem[],
): Promise<CatalogItem[]> {
  if (!AUTORED_CONFIGURED || items.length === 0 || AUTORED_MAX_LOOKUPS <= 0) {
    return items;
  }

  const candidates = items
    .map((item) => ({ item, stock: getItemStock(item) }))
    .filter(
      (entry): entry is { item: CatalogItem; stock: string } =>
        !!entry.stock && itemNeedsTechnicalFallback(entry.item),
    );
  const limitedCandidates = candidates.slice(0, AUTORED_MAX_LOOKUPS);

  if (limitedCandidates.length === 0) return items;

  const byStock = new Map<string, Record<string, unknown>>();
  for (const entry of limitedCandidates) {
    try {
      const autored = await fetchAutoredByPatent(entry.stock);
      if (autored) byStock.set(entry.stock, await normalizeAutoredTechnicalFields(autored));
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? (error as { code?: string }).code
          : undefined;
      if (code === "RATE_LIMITED") {
        break;
      }
    }
  }

  if (byStock.size === 0) return items;

  return items.map((item) => {
    const stock = getItemStock(item);
    if (!stock) return item;
    const autored = byStock.get(stock);
    if (!autored) return item;
    const raw = item.raw as Record<string, unknown>;
    return {
      ...item,
      raw: {
        ...mergeRawPreferPrimary(raw, autored),
        autored,
      },
    };
  });
}

/** Completa fotos y datos vacíos del inventario VDO. No agrega vehículos que solo existen en AWS. */
function enrichPrimaryWithSecondary(primary: CatalogItem[], secondary: CatalogItem[]): CatalogItem[] {
  const byStock = new Map<string, CatalogItem>();
  for (const item of secondary) {
    const stock = getItemStock(item);
    if (stock) byStock.set(stock, item);
  }

  return primary.map((item) => {
    const stock = getItemStock(item);
    const extra = stock ? byStock.get(stock) : undefined;
    if (!extra) return item;
    return {
      ...item,
      subtitle: item.subtitle ?? extra.subtitle,
      lot: item.lot ?? extra.lot,
      status: item.status ?? extra.status,
      location: item.location ?? extra.location,
      auctionDate: item.auctionDate ?? extra.auctionDate,
      images: item.images.length > 0 ? item.images : extra.images,
      thumbnail: item.thumbnail ?? extra.thumbnail,
      view3dUrl: item.view3dUrl ?? extra.view3dUrl,
      raw: mergeRawPreferPrimary(
        item.raw as Record<string, unknown>,
        extra.raw as Record<string, unknown>,
      ),
    };
  });
}

// Requisito del negocio: el catálogo debe cargar el inventario completo.
const BODEGA_FILTER_ENABLED = false;

function filterEnBodega(items: CatalogItem[]): CatalogItem[] {
  if (!BODEGA_FILTER_ENABLED) return items;

  const hasEstadoRetiro = items.some((item) => item.enBodega !== undefined);
  if (!hasEstadoRetiro) return items;

  // Mantiene inventario sin estado explícito (ej. AWS/Rainworks) y excluye solo
  // los registros marcados como fuera de bodega.
  return items.filter((item) => item.enBodega !== false);
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

const HEAVY_RAW_KEYS = new Set([
  "fotos_urls",
  "fotos",
  "galeria",
  "galeria_fotos",
  "images",
  "imagenes",
  "photos",
  "photo_urls",
  "frames",
  "hotspots",
  "gallery",
]);

function slimRawValue(value: unknown, depth: number): unknown {
  if (value == null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (value.length > 1500 && (value.startsWith("data:") || value.includes("base64,"))) return undefined;
    return value.length > 8000 ? value.slice(0, 8000) : value;
  }
  if (Array.isArray(value)) {
    if (!value.every((entry) => typeof entry === "string")) return undefined;
    const strings = value.filter((entry) => entry.length > 0 && entry.length < 500).slice(0, 40);
    return strings.length > 0 ? strings : undefined;
  }
  if (typeof value !== "object" || depth >= 3) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (HEAVY_RAW_KEYS.has(key) || isPrivateRawKey(key)) continue;
    // Solo el precio de publicación de la fila sirve al sitio; las copias anidadas son internas.
    if (depth > 0 && key === "valor_venta") continue;
    if (key === "descripcion" && isInternalNote(nested)) continue;
    const next = slimRawValue(nested, depth + 1);
    if (next !== undefined) out[key] = next;
  }
  return out;
}

function slimPublicCatalogItem(item: CatalogItem): CatalogItem {
  const slim = slimRawValue(item.raw, 0);
  const raw = slim && typeof slim === "object" && !Array.isArray(slim) ? (slim as Record<string, unknown>) : {};
  const isSold = Boolean(item.raw.fecha_venta) || /^vendido/i.test(String(item.raw.estado_retiro ?? ""));
  if (isSold) delete raw.valor_venta;
  return {
    ...item,
    images: item.images.slice(0, 30),
    raw,
  };
}

function itemHasPublicPhoto(item: CatalogItem): boolean {
  if (item.images.length > 0) return true;
  return Boolean(item.thumbnail && !isPlaceholderCatalogThumbnail(item.thumbnail));
}

async function persistRecoveredCatalogPhotos(items: CatalogItem[], stocks: Set<string>): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey || stocks.size === 0) return;

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  for (const item of items) {
    const stock = getItemStock(item);
    if (!stock || !stocks.has(stock) || !itemHasPublicPhoto(item)) continue;
    const inventarioId = typeof item.raw.id === "string" ? item.raw.id : "";
    const thumb = item.thumbnail ?? item.images[0] ?? "";
    if (!inventarioId || !thumb.startsWith("http")) continue;
    const glo3dId = extractGlo3dId(item.view3dUrl);
    const patch: Record<string, unknown> = {
      foto_portada: thumb,
      imagenes: item.images.length > 0 ? item.images : [thumb],
    };
    if (glo3dId) patch.glo3d_id = glo3dId;
    const { error } = await supabase.from("inventario").update(patch).eq("id", inventarioId);
    if (error) console.warn("[catalog] No se pudo guardar foto", stock, error.message);
  }
}

async function fillMissingPhotos(items: CatalogItem[]): Promise<CatalogItem[]> {
  const missing = items
    .filter((item) => {
      if (!itemHasPublicPhoto(item)) return true;
      const thumb = item.thumbnail ?? item.images[0] ?? "";
      return /blob\.core\.windows\.net|vehiculoschocadosimages/i.test(thumb);
    })
    .slice(0, 24);
  if (missing.length === 0) return items;
  const stocks = Array.from(
    new Set(missing.map(getItemStock).filter((value): value is string => !!value)),
  );
  if (stocks.length === 0) return items;
  const glo3dMap = await withTimeout(
    fetchGlo3dByStocks(stocks, { targetedOnly: true }),
    12000,
    new Map<string, Glo3dInventoryEntry>(),
  );
  const filled = mergeGlo3dLookupIntoCatalogItems(items, glo3dMap);
  if (glo3dMap.size > 0) {
    await persistRecoveredCatalogPhotos(filled, new Set(glo3dMap.keys()));
  }
  return filled;
}

async function loadPublicCatalogFeed(): Promise<CatalogFeed> {
  try {
    const apiItems = await fetchFromTasacionesApi();
    if (apiItems && apiItems.length > 0) {
      return {
        source: "tasaciones-api",
        items: filterEnBodega(await fillMissingPhotos(apiItems)).map(slimPublicCatalogItem),
      };
    }
  } catch (error) {
    console.warn("[catalog] Fallo origen API Tasaciones:", error);
  }

  try {
    const supabaseItems = await fetchFromSupabase();
    const filtered = filterEnBodega(await fillMissingPhotos(supabaseItems)).map(slimPublicCatalogItem);
    return {
      source: filtered.length > 0 ? "supabase" : "empty",
      items: filtered,
      warning:
        filtered.length === 0
          ? "No hay inventario disponible por ahora."
          : undefined,
    };
  } catch (error) {
    return {
      source: "empty",
      items: [],
      warning:
        error instanceof Error
          ? `No fue posible cargar inventario en este momento. ${error.message}`
          : "No fue posible cargar inventario.",
    };
  }
}

const loadPublicCatalogFeedCached = unstable_cache(loadPublicCatalogFeed, ["vdo-public-catalog-v6"], {
  revalidate: 45,
});

export const getCatalogFeed = cache(async function getCatalogFeed(): Promise<CatalogFeed> {
  return loadPublicCatalogFeedCached();
});

export function sourceLabel(source: CatalogSource): string {
  if (source === "tasaciones-api") return "Tasaciones API";
  if (source === "supabase") return "Supabase";
  return "Sin datos";
}
