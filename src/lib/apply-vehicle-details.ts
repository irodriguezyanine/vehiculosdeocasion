import {
  isFragileCatalogThumbnail,
  isPlaceholderCatalogThumbnail,
  pickBestCatalogThumbnail,
  resolveCatalogItemThumbnail,
} from "@/lib/catalog-image";
import type { CatalogItem } from "@/types/catalog";
import type { EditorVehicleDetails } from "@/types/editor";

export function parseImagesCsv(value?: string): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith("http"));
}

export function applyDetailsOverride(item: CatalogItem, override?: EditorVehicleDetails): CatalogItem {
  if (!override) {
    const resolvedThumbnail = resolveCatalogItemThumbnail(item);
    if (!resolvedThumbnail || !isPlaceholderCatalogThumbnail(item.thumbnail)) return item;
    return {
      ...item,
      thumbnail: resolvedThumbnail,
      images: item.images.length > 0 ? item.images : [resolvedThumbnail],
    };
  }
  const images = parseImagesCsv(override.imagesCsv);
  const overrideImagesFragiles =
    images.length > 0 && images.every((url) => isFragileCatalogThumbnail(url));
  const mergedImages =
    images.length > 0 && !overrideImagesFragiles
      ? [...images, ...item.images.filter((url) => !images.includes(url))]
      : item.images.length > 0
        ? item.images
        : images;
  const resolvedThumbnail = resolveCatalogItemThumbnail({
    ...item,
    images: mergedImages,
    thumbnail: pickBestCatalogThumbnail([override.thumbnail, item.thumbnail, ...mergedImages]) ?? item.thumbnail,
  });
  const overrideThumbnail = override.thumbnail?.trim();
  const thumbnail =
    overrideThumbnail &&
    !isPlaceholderCatalogThumbnail(overrideThumbnail) &&
    !isFragileCatalogThumbnail(overrideThumbnail)
      ? overrideThumbnail
      : resolvedThumbnail ?? item.thumbnail;
  return {
    ...item,
    title: override.title ?? item.title,
    subtitle: override.subtitle ?? item.subtitle,
    status: override.status ?? item.status,
    location: override.location ?? item.location,
    lot: override.lot ?? item.lot,
    auctionDate: override.auctionDate ?? item.auctionDate,
    thumbnail,
    view3dUrl: override.view3dUrl?.trim() || item.view3dUrl,
    images: mergedImages,
    raw: {
      ...item.raw,
      ...(override.patente ? { patente: override.patente, PPU: override.patente } : {}),
      ...(override.patenteVerifier ? { patente_verifier: override.patenteVerifier, ppu_dv: override.patenteVerifier, dv: override.patenteVerifier } : {}),
      ...(override.vin ? { vin: override.vin } : {}),
      ...(override.nChasis ? { n_de_chasis: override.nChasis, numero_chasis: override.nChasis, nro_chasis: override.nChasis, chasis: override.nChasis } : {}),
      ...(override.nMotor ? { n_de_motor: override.nMotor, numero_motor: override.nMotor, ndm: override.nMotor } : {}),
      ...(override.nSerie ? { n_de_serie: override.nSerie, numero_serie: override.nSerie, nds: override.nSerie } : {}),
      ...(override.nSiniestro ? { n_de_siniestro: override.nSiniestro, numero_siniestro: override.nSiniestro, n_s: override.nSiniestro, ns: override.nSiniestro } : {}),
      ...(override.version ? { version: override.version, ver: override.version, trim: override.version } : {}),
      ...(override.tipo ? { tipo: override.tipo, type: override.tipo } : {}),
      ...(override.tipoVehiculo ? { tipo_de_vehiculo: override.tipoVehiculo, tipo_vehiculo: override.tipoVehiculo, vehicle_type: override.tipoVehiculo } : {}),
      ...(override.vehicleCondition
        ? {
            condicion: override.vehicleCondition,
            condicion_vehiculo: override.vehicleCondition,
            estado_vehiculo: override.vehicleCondition,
          }
        : {}),
      ...(override.tags?.length
        ? {
            publication_tags: override.tags,
            tagsCsv: override.tags.join("|"),
          }
        : {}),
      ...(override.description ? { descripcion: override.description, description: override.description } : {}),
      ...(Array.isArray(override.highlights) && override.highlights.length
        ? { highlights: override.highlights, publication_highlights: override.highlights }
        : {}),
      ...(override.promoEnabled
        ? {
            promo_enabled: true,
            precio_promocional: override.promoPrice,
            promo_price: override.promoPrice,
            ...(override.originalPrice
              ? { precio_normal: override.originalPrice, original_price: override.originalPrice }
              : {}),
          }
          : override.promoEnabled === false
          ? { promo_enabled: false }
          : {}),
      ...(override.priceVisible === false ? { precio_visible: false } : { precio_visible: true }),
      ...(override.extendedDescription
        ? { descripcion_ampliada: override.extendedDescription, observaciones: override.extendedDescription }
        : {}),
      ...(override.brand ? { marca: override.brand, brand: override.brand } : {}),
      ...(override.model ? { modelo: override.model, model: override.model } : {}),
      ...(override.year ? { ano: override.year, anio: override.year, year: override.year } : {}),
      ...(override.category ? { categoria: override.category } : {}),
      ...(override.kilometraje ? { kilometraje: override.kilometraje, km: override.kilometraje } : {}),
      ...(override.color ? { color: override.color } : {}),
      ...(override.combustible ? { combustible: override.combustible } : {}),
      ...(override.transmision ? { transmision: override.transmision, caja: override.transmision } : {}),
      ...(override.traccion ? { traccion: override.traccion } : {}),
      ...(override.aro ? { aro: override.aro } : {}),
      ...(override.cilindrada ? { cilindrada: override.cilindrada } : {}),
      ...(override.location ? { ubicacion: override.location } : {}),
      ...(override.ubicacionFisica ? { ubicacion_fisica: override.ubicacionFisica, ubi: override.ubicacionFisica } : {}),
      ...(override.transportista ? { transportista: override.transportista, tra: override.transportista } : {}),
      ...(override.taller ? { taller: override.taller, tal: override.taller } : {}),
      ...(override.llaves ? { llaves: override.llaves } : {}),
      ...(override.aireAcondicionado ? { aire_acondicionado: override.aireAcondicionado } : {}),
      ...(override.unicoPropietario ? { unico_propietario: override.unicoPropietario } : {}),
      ...(override.condicionado ? { condicionado: override.condicionado } : {}),
      ...(override.multas ? { multas: override.multas, mul: override.multas } : {}),
      ...(override.tag ? { tag: override.tag } : {}),
      ...(override.vencRevisionTecnica ? { vencimiento_revision_tecnica: override.vencRevisionTecnica, vrt: override.vencRevisionTecnica } : {}),
      ...(override.vencPermisoCirculacion ? { vencimiento_permiso_circulacion: override.vencPermisoCirculacion, vpc: override.vencPermisoCirculacion } : {}),
      ...(override.vencSeguroObligatorio ? { vencimiento_seguro_obligatorio: override.vencSeguroObligatorio, vso: override.vencSeguroObligatorio } : {}),
      ...(override.pruebaMotor ? { prueba_motor: override.pruebaMotor, pdm: override.pruebaMotor } : {}),
      ...(override.pruebaDesplazamiento ? { prueba_desplazamiento: override.pruebaDesplazamiento, pdd: override.pruebaDesplazamiento } : {}),
      ...(override.estadoAirbags ? { estado_airbags: override.estadoAirbags, eda: override.estadoAirbags } : {}),
      ...(override.nombrePropietarioAnterior ? { nombre_propietario_anterior: override.nombrePropietarioAnterior, npa: override.nombrePropietarioAnterior } : {}),
      ...(override.rutPropietarioAnterior ? { rut_propietario_anterior: override.rutPropietarioAnterior, rpa: override.rutPropietarioAnterior } : {}),
      ...(override.rutVerificador ? { rut_verificador: override.rutVerificador, verifier_rut: override.rutVerificador } : {}),
      ...(override.taxFee
        ? {
            gasto_impuesto: override.taxFee,
            gastos_impuesto: override.taxFee,
            impuesto: override.taxFee,
            tax_fee: override.taxFee,
          }
        : {}),
      ...(override.transferFee
        ? {
            gasto_transferencia: override.transferFee,
            gastos_transferencia: override.transferFee,
            transferencia: override.transferFee,
            transfer_fee: override.transferFee,
          }
        : {}),
    },
  };
}
