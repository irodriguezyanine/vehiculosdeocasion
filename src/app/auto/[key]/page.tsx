import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { StructuredData } from "@/components/structured-data";
import { VehicleFicha, type VehicleFichaPrice } from "@/components/vehicle-ficha";
import { applyDetailsOverride } from "@/lib/apply-vehicle-details";
import { getCatalogFeed, resolveCatalogItemThumbnail } from "@/lib/catalog";
import {
  buildPriceLabelMap,
  formatCatalogPrice,
  getVehicleKey,
  getVisibleCatalogItems,
} from "@/lib/catalog-visibility";
import { getEditorConfig } from "@/lib/editor-config";
import { buildPageMetadata } from "@/lib/seo/metadata";
import {
  buildPublicVehicleCatalogDeepLink,
  buildPublicVehicleSeoPath,
  buildPublicVehicleSeoUrl,
  buildVehicleSeoKeywords,
  extractPublicVehicleSeoDescription,
  extractVehicleSeoTitle,
  getPublicVehicleSeoKey,
  vehicleKeysMatch,
} from "@/lib/seo/vehicle-seo";
import { formatExtendedDescriptionHtml } from "@/lib/rich-html";
import { buildVehicleFicha, type VehicleFichaModel } from "@/lib/vehicle-ficha";
import { buildVehicleOfferJsonLd } from "@/lib/seo/json-ld";
import { catalogImageCandidates } from "@/lib/catalog-image";
import { BUSINESS, SITE_NAME } from "@/lib/seo/site-config";
import type { CatalogItem } from "@/types/catalog";

export const revalidate = 120;
export const dynamicParams = true;

type PageProps = {
  params: Promise<{ key: string }>;
};

async function findVehicleByKey(key: string): Promise<{
  item: CatalogItem;
  vehicleKey: string;
  priceLabel: string | null;
  price: VehicleFichaPrice;
  ficha: VehicleFichaModel;
} | null> {
  const decoded = decodeURIComponent(key);
  const [feed, editorConfigResult] = await Promise.all([getCatalogFeed(), getEditorConfig()]);
  const visibleItems = getVisibleCatalogItems(feed.items, editorConfigResult.config);
  const priceLabels = buildPriceLabelMap(editorConfigResult.config);

  for (const item of visibleItems) {
    const vehicleKey = getVehicleKey(item);
    const publicKey = getPublicVehicleSeoKey(item);
    if (
      vehicleKeysMatch(publicKey, decoded) ||
      vehicleKeysMatch(item.id, decoded) ||
      vehicleKeysMatch(vehicleKey, decoded)
    ) {
      const details = editorConfigResult.config.vehicleDetails[vehicleKey];
      const listPrice = priceLabels[vehicleKey] ?? null;
      const promoPrice = listPrice && details?.promoEnabled ? formatCatalogPrice(details.promoPrice) : null;
      const published = applyDetailsOverride(item, details);
      return {
        item: published,
        vehicleKey,
        priceLabel: promoPrice ?? listPrice,
        price: {
          current: promoPrice ?? listPrice,
          previous: promoPrice ? listPrice : null,
          taxFee: details?.taxFee,
          transferFee: details?.transferFee,
        },
        ficha: buildVehicleFicha(published, details),
      };
    }
  }
  return null;
}

export async function generateStaticParams() {
  const [feed, editorConfigResult] = await Promise.all([getCatalogFeed(), getEditorConfig()]);
  const visibleItems = getVisibleCatalogItems(feed.items, editorConfigResult.config);
  return visibleItems.map((item) => ({
    key: getPublicVehicleSeoKey(item),
  }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { key } = await params;
  const found = await findVehicleByKey(key);
  if (!found) return { robots: { index: false, follow: false } };

  const { item, priceLabel } = found;
  const title = `${extractVehicleSeoTitle(item)} | Autos usados Chile — ${SITE_NAME}`;
  const description = `${extractPublicVehicleSeoDescription(item, priceLabel)} Compra auto usado en Chile con VEDISA REMATES. WhatsApp ${BUSINESS.phone}.`;
  const image = resolveCatalogItemThumbnail(item) ?? item.images[0];
  const path = buildPublicVehicleSeoPath(item).replace(/^\//, "");

  return buildPageMetadata({
    path,
    title,
    description,
    keywords: buildVehicleSeoKeywords(item),
    ogImage: image,
    ogImageAlt: item.title,
  });
}

export default async function VehicleSeoPage({ params }: PageProps) {
  const { key } = await params;
  const found = await findVehicleByKey(key);
  if (!found) notFound();

  const { item, priceLabel, price, ficha } = found;
  const publicKey = getPublicVehicleSeoKey(item);
  if (!vehicleKeysMatch(decodeURIComponent(key), publicKey)) {
    redirect(buildPublicVehicleSeoPath(item));
  }

  const catalogLink = buildPublicVehicleCatalogDeepLink(item);

  return (
    <>
      <StructuredData data={buildVehicleOfferJsonLd(item, priceLabel)} />
      <div className="min-h-screen bg-[#eef4fb] text-[#18181b]">
        <header className="border-b border-[#dbe7ff] bg-white/95">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
            <Link href="/" className="font-semibold text-[#1d4ed8]">
              {SITE_NAME}
            </Link>
            <Link href="/autos-usados-chile" className="text-sm text-[#1d4ed8] hover:underline">
              Autos usados Chile
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-8">
          <nav aria-label="Breadcrumb" className="mb-4 text-sm text-neutral-600">
            <Link href="/" className="hover:underline">
              Inicio
            </Link>
            {" / "}
            <Link href="/autos-usados" className="hover:underline">
              Autos usados
            </Link>
            {" / "}
            <span>{item.title}</span>
          </nav>
          <VehicleFicha
            model={ficha}
            price={price}
            images={catalogImageCandidates(item)}
            view3dUrl={item.view3dUrl}
            shareUrl={buildPublicVehicleSeoUrl(item)}
            descriptionHtml={ficha.description ? formatExtendedDescriptionHtml(ficha.description) : null}
            headingLevel="h1"
          />
          <Link
            href={catalogLink}
            className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-[#0c2340] px-5 text-sm font-bold text-white hover:bg-[#16365e]"
          >
            Ver catálogo
          </Link>
        </main>
      </div>
    </>
  );
}
