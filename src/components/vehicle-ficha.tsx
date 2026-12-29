"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { VehicleFichaIcon, type VehicleIconName } from "@/components/vehicle-ficha-icons";
import { catalogDisplaySrc } from "@/lib/catalog-image";
import { CONTACT_PHONE, CONTACT_WHATSAPP_DIGITS } from "@/lib/contact";
import { SITE_LOCATIONS, buildMapExternalUrl } from "@/lib/site-content";
import type { FichaDocument, FichaSpec, FichaStatus, FichaTone, VehicleFichaModel } from "@/lib/vehicle-ficha";

export type VehicleFichaPrice = {
  /** Precio vigente: el promocional si hay promoción. */
  current: string | null;
  previous?: string | null;
  taxFee?: string | null;
  transferFee?: string | null;
};

type Props = {
  model: VehicleFichaModel;
  price: VehicleFichaPrice;
  images: string[];
  view3dUrl?: string;
  shareUrl: string;
  descriptionHtml?: string | null;
  headingLevel?: "h1" | "h3";
  /** El detalle del catálogo ya tiene una barra fija con estas acciones en el teléfono. */
  hasMobileBar?: boolean;
  isFavorite?: boolean;
  isCompared?: boolean;
  onOpenImage?: (url: string) => void;
  onOffer?: () => void;
  onToggleFavorite?: () => void;
  onToggleCompare?: () => void;
  onWhatsapp?: () => void;
};

const TONE_PILL: Record<FichaTone, string> = {
  ok: "bg-emerald-50 text-emerald-800",
  warn: "bg-amber-50 text-amber-900",
  danger: "bg-rose-50 text-rose-800",
  sky: "bg-sky-50 text-sky-800",
  neutral: "bg-[#eef1f3] text-[#0c2340]",
};

const TONE_BAR: Record<FichaTone, string> = {
  ok: "bg-emerald-500",
  warn: "bg-amber-400",
  danger: "bg-rose-500",
  sky: "bg-sky-400",
  neutral: "bg-[#8c9295]",
};

export function vehicleWhatsappUrl(title: string, shareUrl: string, question?: string): string {
  const text = `Hola, me interesa este vehículo: ${title}. ${question ?? "¿Me puedes asesorar?"} ${shareUrl}`.trim();
  return `https://wa.me/${CONTACT_WHATSAPP_DIGITS}?text=${encodeURIComponent(text)}`;
}

function parseClp(value?: string | null): number {
  return Number(String(value ?? "").replace(/[^\d]/g, "")) || 0;
}

function formatClp(value: number): string {
  return `$${Math.round(value).toLocaleString("es-CL")}`;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Revela los bloques al entrar en pantalla. Sin JavaScript o con movimiento reducido quedan visibles. */
function useReveal() {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.reveal = "in";
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -6% 0px" },
    );
    root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((node) => {
      node.dataset.reveal = "wait";
      observer.observe(node);
    });
    return () => observer.disconnect();
  }, []);
  return ref;
}

const COUNT_UP_MS = 900;

function CountUp({ value, suffix }: { value: number; suffix: string }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / COUNT_UP_MS);
      setShown(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <>
      <span aria-hidden="true">{`${shown.toLocaleString("es-CL")}${suffix}`}</span>
      <span className="sr-only">{`${value.toLocaleString("es-CL")}${suffix}`}</span>
    </>
  );
}

function Pill({ text, tone }: { text: string; tone: FichaTone }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold ${TONE_PILL[tone]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${TONE_BAR[tone]}`} aria-hidden="true" />
      {text}
    </span>
  );
}

function Panel({
  id,
  icon,
  title,
  aside,
  wide = false,
  children,
}: {
  id: string;
  icon: VehicleIconName;
  title: string;
  aside?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={`ficha-${id}`}
      data-ficha-section={id}
      data-reveal=""
      aria-labelledby={`ficha-${id}-titulo`}
      className={`ficha-panel scroll-mt-16 rounded-[18px] border border-[#e3e7e9] bg-white p-4 sm:p-5 ${wide ? "lg:col-span-2" : ""}`}
    >
      <div className="mb-4 flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#0c2340] text-[#ffd100]">
          <VehicleFichaIcon name={icon} className="h-[18px] w-[18px]" />
        </span>
        <h4 id={`ficha-${id}-titulo`} className="min-w-0 flex-1 text-[16.5px] font-extrabold tracking-tight text-[#0c2340]">
          {title}
        </h4>
        {aside}
      </div>
      {children}
    </section>
  );
}

function StatusRing({ ok, total }: { ok: number; total: number }) {
  const circumference = 2 * Math.PI * 15;
  return (
    <span className="relative flex h-10 w-10 shrink-0 items-center justify-center" title={`${ok} de ${total} en orden`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r="15" fill="none" stroke="#e3e7e9" strokeWidth="4" />
        <circle
          className="ficha-ring"
          cx="18"
          cy="18"
          r="15"
          fill="none"
          stroke={ok === total ? "#10b981" : "#f59e0b"}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          style={{ strokeDashoffset: circumference * (1 - ok / total) }}
        />
      </svg>
      <span className="text-[11px] font-black text-[#0c2340]" aria-label={`${ok} de ${total} en orden`}>
        {ok}/{total}
      </span>
    </span>
  );
}

function StatusRow({ entry }: { entry: FichaStatus }) {
  return (
    <li className="ficha-row flex items-center gap-3 rounded-xl bg-[#f7f8f9] px-3 py-2.5">
      <VehicleFichaIcon name={entry.icon} className="h-[18px] w-[18px] shrink-0 text-[#4a5256]" />
      <span className="min-w-0 flex-1 text-sm font-semibold text-[#0c2340]">{entry.label}</span>
      <Pill text={entry.value} tone={entry.tone} />
    </li>
  );
}

function DocumentCard({ entry }: { entry: FichaDocument }) {
  return (
    <li className="ficha-row rounded-xl border border-[#e3e7e9] bg-[#f8f9fa] p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] font-bold text-[#4a5256]">{entry.label}</span>
        <span className="shrink-0 text-[11.5px] font-bold tabular-nums text-[#5c656a]">{entry.detail}</span>
      </div>
      <p className="mt-1 text-lg font-black tracking-tight text-[#0c2340]">{entry.value}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e3e7e9]" aria-hidden="true">
        <div className={`ficha-bar h-full rounded-full ${TONE_BAR[entry.tone]}`} style={{ width: `${entry.progress}%` }} />
      </div>
    </li>
  );
}

function SpecCard({ spec }: { spec: FichaSpec }) {
  return (
    <li className="ficha-spec flex min-w-0 items-center gap-3 rounded-[14px] border border-[#e3e7e9] bg-white p-3">
      <span className="ficha-spec-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
        <VehicleFichaIcon name={spec.icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] font-bold uppercase tracking-wide text-[#5c656a]">{spec.label}</span>
        <span className="flex items-center gap-1.5 text-[15px] font-extrabold leading-tight tabular-nums text-[#0c2340]">
          {spec.swatch ? (
            <span
              className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20"
              style={{ backgroundColor: spec.swatch }}
              aria-hidden="true"
            />
          ) : null}
          <span className="min-w-0 break-words">
            {spec.count ? <CountUp value={spec.count} suffix=" km" /> : spec.value}
          </span>
        </span>
      </span>
    </li>
  );
}

const SWIPE_MIN_PX = 40;

function VehicleMedia({
  title,
  images,
  view3dUrl,
  askPhotosUrl,
  onOpenImage,
}: {
  title: string;
  images: string[];
  view3dUrl?: string;
  askPhotosUrl: string;
  onOpenImage?: (url: string) => void;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const [selected, setSelected] = useState(0);
  const [show3d, setShow3d] = useState(false);
  const [loaded3d, setLoaded3d] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const thumbs = useRef<HTMLDivElement | null>(null);

  const available = useMemo(() => images.filter((url) => !failed.includes(url)), [images, failed]);
  const index = Math.min(selected, Math.max(0, available.length - 1));
  const current = available[index];
  const hasMany = available.length > 1;

  const move = useCallback(
    (step: number) => {
      if (available.length < 2) return;
      setSelected((index + step + available.length) % available.length);
    },
    [available.length, index],
  );

  useEffect(() => {
    const rail = thumbs.current;
    const active = rail?.children[index] as HTMLElement | undefined;
    if (!rail || !active) return;
    rail.scrollTo({ left: active.offsetLeft - rail.clientWidth / 2 + active.clientWidth / 2, behavior: "smooth" });
  }, [index]);

  const onTouchEnd = (event: TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const deltaX = event.changedTouches[0].clientX - start.x;
    const deltaY = event.changedTouches[0].clientY - start.y;
    if (Math.abs(deltaX) > SWIPE_MIN_PX && Math.abs(deltaX) > Math.abs(deltaY)) move(deltaX < 0 ? 1 : -1);
  };

  const arrowClass =
    "ui-focus absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[#0c2340]/60 text-white backdrop-blur-sm transition hover:bg-[#0c2340]";

  return (
    <div className="min-w-0 space-y-2">
      <div
        className="ficha-media relative aspect-[4/3] overflow-hidden rounded-[18px] border border-[#e3e7e9] bg-[#0c2340] sm:aspect-[16/10]"
        role="group"
        aria-roledescription="galería"
        aria-label={`Fotos de ${title}`}
        onKeyDown={(event) => {
          if (show3d) return;
          if (event.key === "ArrowLeft") move(-1);
          if (event.key === "ArrowRight") move(1);
        }}
        onTouchStart={(event) => {
          touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
        }}
        onTouchEnd={onTouchEnd}
      >
        {show3d && view3dUrl ? (
          <>
            {loaded3d ? null : (
              <span className="absolute inset-0 flex items-center justify-center text-white" role="status" aria-label="Cargando 3D">
                <VehicleFichaIcon name="cube" className="ficha-pulse h-10 w-10" />
              </span>
            )}
            <iframe
              src={view3dUrl}
              title={`Visor 3D ${title}`}
              className="relative h-full w-full border-0"
              allow="fullscreen; autoplay"
              onLoad={() => setLoaded3d(true)}
            />
          </>
        ) : current ? (
          <button
            type="button"
            onClick={() => onOpenImage?.(current)}
            disabled={!onOpenImage}
            className="ui-focus block h-full w-full cursor-zoom-in disabled:cursor-default"
            aria-label="Ampliar foto"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={current}
              src={catalogDisplaySrc(current, 1200)}
              alt={`${title}, foto ${index + 1}`}
              className="ficha-photo h-full w-full object-cover"
              fetchPriority="high"
              decoding="async"
              onError={() => setFailed((list) => [...list, current])}
            />
          </button>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-white">
            <VehicleFichaIcon name="camera" className="h-12 w-12 text-[#ffd100]" />
            <a
              href={askPhotosUrl}
              target="_blank"
              rel="noreferrer"
              className="ui-focus inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-extrabold text-[#0c2340]"
            >
              <VehicleFichaIcon name="whatsapp" className="h-4 w-4 text-[#128c4b]" />
              Pedir fotos
            </a>
          </div>
        )}

        {hasMany && !show3d ? (
          <>
            <button type="button" onClick={() => move(-1)} className={`${arrowClass} left-2`} aria-label="Foto anterior" title="Anterior">
              <VehicleFichaIcon name="left" className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => move(1)} className={`${arrowClass} right-2`} aria-label="Foto siguiente" title="Siguiente">
              <VehicleFichaIcon name="right" className="h-5 w-5" />
            </button>
            <span className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-[#0c2340]/70 px-2.5 py-1 text-xs font-bold tabular-nums text-white">
              <VehicleFichaIcon name="camera" className="h-3.5 w-3.5" />
              {index + 1}/{available.length}
            </span>
          </>
        ) : null}

        {view3dUrl ? (
          <button
            type="button"
            onClick={() => setShow3d((value) => !value)}
            aria-pressed={show3d}
            className="ui-focus absolute bottom-3 right-3 z-10 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#ffd100] px-4 text-sm font-black text-[#0c2340] shadow-lg transition hover:brightness-95"
            title={show3d ? "Ver fotos" : "Visor 3D"}
          >
            <VehicleFichaIcon name={show3d ? "camera" : "cube"} className="h-4 w-4" />
            {show3d ? "Fotos" : "3D"}
          </button>
        ) : null}
      </div>

      {hasMany ? (
        <div ref={thumbs} className="ficha-thumbs relative flex gap-2 overflow-x-auto py-1">
          {available.map((url, position) => {
            const active = position === index && !show3d;
            return (
              <button
                key={url}
                type="button"
                onClick={() => {
                  setShow3d(false);
                  setSelected(position);
                }}
                aria-label={`Foto ${position + 1}`}
                aria-current={active ? "true" : undefined}
                className={`ui-focus h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                  active ? "border-[#ffd100]" : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={catalogDisplaySrc(url, 160)}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                  decoding="async"
                  onError={() => setFailed((list) => (list.includes(url) ? list : [...list, url]))}
                />
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

const COPIED_MS = 1800;

function ShareButton({ title, url, className }: { title: string; url: string; className: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      // El usuario cerró el menú de compartir o el navegador no dio permiso: no hay nada que hacer.
    }
  };
  return (
    <button
      type="button"
      onClick={() => void share()}
      className={className}
      aria-label={copied ? "Enlace copiado" : "Compartir"}
      title={copied ? "Copiado" : "Compartir"}
    >
      <VehicleFichaIcon name={copied ? "check" : "share"} className="h-[18px] w-[18px]" />
    </button>
  );
}

function PriceCard({
  price,
  whatsappUrl,
  askPriceUrl,
  actions,
  hasMobileBar,
  onOffer,
  onWhatsapp,
}: {
  price: VehicleFichaPrice;
  whatsappUrl: string;
  askPriceUrl: string;
  actions: ReactNode;
  hasMobileBar: boolean;
  onOffer?: () => void;
  onWhatsapp?: () => void;
}) {
  const amount = parseClp(price.current);
  const previous = parseClp(price.previous);
  const saving = previous > amount && amount > 0 ? previous - amount : 0;
  const tax = parseClp(price.taxFee);
  const transfer = parseClp(price.transferFee);
  const total = amount + tax + transfer;
  const hasIva = /\+\s*iva/i.test(price.current ?? "");
  const parts = [
    { id: "vehiculo", label: "Vehículo", value: amount, color: "bg-[#0c2340]" },
    { id: "impuesto", label: "Impuesto", value: tax, color: "bg-sky-500" },
    { id: "transferencia", label: "Transferencia", value: transfer, color: "bg-amber-500" },
  ].filter((part) => part.value > 0);

  return (
    <div
      data-reveal=""
      className="ficha-price rounded-[18px] border border-[#f2dc78] bg-gradient-to-br from-[#fffdf2] to-[#fff8d6] p-4 sm:p-5"
    >
      {amount > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[#7a5d00]">Precio</p>
            {saving > 0 ? <Pill text={`Ahorras ${formatClp(saving)}`} tone="ok" /> : null}
          </div>
          {saving > 0 ? (
            <p className="mt-1 text-sm font-bold tabular-nums text-[#6e767a] line-through">{formatClp(previous)}</p>
          ) : null}
          <p className="mt-0.5 text-[2rem] font-black leading-none tracking-tight tabular-nums text-[#0c2340]">{price.current}</p>
          {parts.length > 1 ? (
            <div className="mt-4">
              <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                {parts.map((part) => (
                  <span
                    key={part.id}
                    className={`ficha-bar block h-full ${part.color}`}
                    style={{ width: `${Math.max(3, (part.value / total) * 100)}%` }}
                  />
                ))}
              </div>
              <dl className="mt-2.5 space-y-1 text-sm">
                {parts.map((part) => (
                  <div key={part.id} className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${part.color}`} aria-hidden="true" />
                    <dt className="flex-1 font-semibold text-[#4a5256]">{part.label}</dt>
                    <dd className="font-bold tabular-nums text-[#0c2340]">{formatClp(part.value)}</dd>
                  </div>
                ))}
                <div className="flex items-center gap-2 border-t border-[#f2dc78] pt-1.5">
                  <dt className="flex-1 font-extrabold text-[#0c2340]">Total</dt>
                  <dd className="text-base font-black tabular-nums text-[#0c2340]">
                    {formatClp(total)}
                    {hasIva ? " + IVA" : ""}
                  </dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="mt-2 text-[12.5px] font-semibold text-[#5c656a]">+ impuesto y transferencia</p>
          )}
        </>
      ) : (
        <a
          href={askPriceUrl}
          target="_blank"
          rel="noreferrer"
          onClick={onWhatsapp}
          className="ui-focus block text-2xl font-black tracking-tight text-[#0c2340] underline decoration-[#ffd100] decoration-4 underline-offset-4"
        >
          Consultar precio
        </a>
      )}

      <div className={`mt-4 gap-2 sm:grid-cols-2 ${hasMobileBar ? "hidden md:grid" : "grid"}`}>
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noreferrer"
          onClick={onWhatsapp}
          className={`ui-focus ficha-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0f7a41] px-4 text-sm font-extrabold text-white transition hover:brightness-110 ${
            onOffer && amount > 0 ? "" : "sm:col-span-2"
          }`}
        >
          <VehicleFichaIcon name="whatsapp" className="h-5 w-5" />
          Me interesa
        </a>
        {onOffer && amount > 0 ? (
          <button
            type="button"
            onClick={onOffer}
            className="ui-focus inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0c2340] px-4 text-sm font-extrabold text-white transition hover:bg-[#16365e]"
          >
            <VehicleFichaIcon name="tag" className="h-[18px] w-[18px] text-[#ffd100]" />
            Ofertar
          </button>
        ) : null}
      </div>
      <div className="mt-3 flex justify-center gap-2">{actions}</div>
    </div>
  );
}

/** Motor, desplazamiento y airbags: con menos que eso se ofrece consultar el estado. */
const COMPLETE_STATUS_COUNT = 3;

const EXHIBITION = SITE_LOCATIONS.find((place) => place.id === "exhibicion");

const CONDITIONS: Array<{ icon: VehicleIconName; label: string; value: string; mapsQuery?: string }> = [
  { icon: "tag", label: "Valor", value: "Precio publicado + impuesto y transferencia" },
  {
    icon: "pin",
    label: "Visita con coordinación previa",
    value: EXHIBITION?.addressLine ?? "Presencial",
    mapsQuery: EXHIBITION?.mapsQuery,
  },
  { icon: "document", label: "Entrega", value: "Guía de despacho y carta tag por correo" },
  { icon: "home", label: "Retiro", value: "En bodega, en horario establecido" },
];

function PurchaseGuide({ whatsappUrl, onWhatsapp }: { whatsappUrl: string; onWhatsapp?: () => void }) {
  const whatsappLink = (
    <a
      href={whatsappUrl}
      target="_blank"
      rel="noreferrer"
      onClick={onWhatsapp}
      className="ui-focus whitespace-nowrap font-extrabold text-[#067a9c] underline underline-offset-2"
    >
      {CONTACT_PHONE}
    </a>
  );
  const steps: Array<{ icon: VehicleIconName; title: string; body: ReactNode }> = [
    {
      icon: "body",
      title: "Elige",
      body: <>Selecciona el vehículo que deseas adquirir y escríbenos por WhatsApp al {whatsappLink}.</>,
    },
    {
      icon: "tag",
      title: "Revisa los valores",
      body: (
        <ul className="list-disc space-y-1 pl-4">
          <li>
            <strong>Vehículos operativos:</strong> valor publicado + gastos de impuesto y transferencia.
          </li>
          <li>
            <strong>Vehículos considerados chatarra:</strong> valor publicado + gastos administrativos + 19% de IVA.
          </li>
        </ul>
      ),
    },
    {
      icon: "wallet",
      title: "Paga",
      body: (
        <>
          Una vez confirmada tu compra, realiza la transferencia por el monto total y envía el comprobante por WhatsApp al{" "}
          {whatsappLink}.
        </>
      ),
    },
    {
      icon: "document",
      title: "Recibe tus documentos",
      body: "Confirmado el pago, te enviaremos por correo la guía de despacho y la carta tag, necesarias para retirar el vehículo.",
    },
    {
      icon: "key",
      title: "Retira",
      body: "Retira tu vehículo en los horarios establecidos de bodega, entregando la documentación correspondiente.",
    },
  ];
  return (
    <>
      <p className="text-lg font-black tracking-tight text-[#0c2340]">¿Quieres comprar este vehículo?</p>
      <p className="mb-4 text-sm font-semibold text-[#5c656a]">Sigue estos pasos sencillos:</p>
      <ol className="ficha-steps grid gap-3 lg:grid-cols-5">
        {steps.map((step, position) => (
          <li
            key={step.title}
            data-reveal=""
            style={{ transitionDelay: `${position * 90}ms` }}
            className="ficha-step relative flex gap-3 rounded-2xl border border-[#e3e7e9] bg-[#f7f8f9] p-3.5 lg:flex-col"
          >
            <span className="ficha-step-icon relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0c2340] text-[#ffd100]">
              <VehicleFichaIcon name={step.icon} className="h-5 w-5" />
              <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#ffd100] text-[11px] font-black text-[#0c2340]">
                {position + 1}
              </span>
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-extrabold text-[#0c2340]">{step.title}</p>
              <div className="mt-1 text-[13.5px] leading-relaxed text-[#33404a]">{step.body}</div>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 rounded-xl border border-[#0a2342]/15 border-l-4 border-l-[#ffd100] bg-[#fffdf2] p-3.5">
        <p className="text-[11px] font-black uppercase tracking-[0.14em] text-[#0c2340]">Importante</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13.5px] leading-relaxed text-[#33404a]">
          <li>
            En nuestro sitio encontrarás material audiovisual e información detallada de cada vehículo, asegurando
            transparencia total en el proceso.
          </li>
          <li>
            Si deseas ver el vehículo presencialmente antes de comprarlo, puedes hacerlo en la ubicación y horarios de
            exhibición establecidos, previa coordinación con nuestro Contact Center.
          </li>
        </ul>
      </div>
    </>
  );
}

/** Margen bajo la barra para dar por alcanzada una sección. */
const SECTION_LINE_PX = 32;
const SAME_ROW_PX = 8;

function SectionNav({
  sections,
  price,
}: {
  sections: Array<{ id: string; icon: VehicleIconName; label: string }>;
  price: string | null;
}) {
  const nav = useRef<HTMLElement | null>(null);
  const [active, setActive] = useState("");

  // La pestaña elegida manda hasta que la persona vuelva a desplazarse por su cuenta.
  const pinned = useRef(false);

  useEffect(() => {
    const bar = nav.current;
    const root = bar?.parentElement;
    if (!bar || !root) return;

    const update = (scroller: Element | null) => {
      if (pinned.current) return;
      const panels = [...root.querySelectorAll<HTMLElement>("[data-ficha-section]")].map((node) => ({
        id: node.dataset.fichaSection ?? "",
        top: node.getBoundingClientRect().top,
      }));
      if (!panels.length) return;
      const atEnd =
        scroller !== null &&
        scroller.scrollTop > 0 &&
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      const line = bar.getBoundingClientRect().bottom + SECTION_LINE_PX;
      const reached = atEnd ? panels : panels.filter((panel) => panel.top <= line);
      const top = Math.max(...reached.map((panel) => panel.top));
      // En escritorio hay paneles lado a lado: comparten altura y se respeta el que ya estaba marcado.
      const row = reached.filter((panel) => top - panel.top <= SAME_ROW_PX).map((panel) => panel.id);
      setActive((current) => (row.includes(current) ? current : (row[0] ?? "")));
    };

    const onScroll = (event: Event) => {
      const scroller = event.target instanceof Element ? event.target : document.scrollingElement;
      if (scroller?.contains(bar)) update(scroller);
    };
    const release = () => {
      pinned.current = false;
    };
    const manualScrollEvents = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

    update(null);
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    for (const name of manualScrollEvents) window.addEventListener(name, release, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      for (const name of manualScrollEvents) window.removeEventListener(name, release);
    };
  }, []);

  const goTo = (id: string) => {
    pinned.current = true;
    setActive(id);
    nav.current?.parentElement
      ?.querySelector(`[data-ficha-section="${id}"]`)
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  };

  return (
    <nav
      ref={nav}
      aria-label="Secciones de la ficha"
      className="ficha-nav sticky top-0 z-20 flex items-center gap-1 overflow-x-auto rounded-2xl border border-[#e3e7e9] bg-white/95 p-1.5 shadow-[0_6px_18px_rgba(12,35,64,.08)] backdrop-blur"
    >
      {sections.map((section) => (
        <button
          key={section.id}
          type="button"
          onClick={() => goTo(section.id)}
          aria-label={section.label}
          aria-current={active === section.id ? "true" : undefined}
          title={section.label}
          className={`ui-focus inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-[13px] font-bold transition ${
            active === section.id ? "bg-[#0c2340] text-white" : "text-[#0c2340] hover:bg-[#eef1f3]"
          }`}
        >
          <VehicleFichaIcon name={section.icon} className="h-[18px] w-[18px]" />
          <span className="hidden lg:inline">{section.label}</span>
        </button>
      ))}
      {price ? (
        <span className="ml-auto hidden shrink-0 px-2 md:block text-[15px] font-black tabular-nums text-[#0c2340]">{price}</span>
      ) : null}
    </nav>
  );
}

export function VehicleFicha({
  model,
  price,
  images,
  view3dUrl,
  shareUrl,
  descriptionHtml,
  headingLevel: Heading = "h3",
  hasMobileBar = false,
  isFavorite = false,
  isCompared = false,
  onOpenImage,
  onOffer,
  onToggleFavorite,
  onToggleCompare,
  onWhatsapp,
}: Props) {
  const root = useReveal();
  const ask = (question?: string) => vehicleWhatsappUrl(model.title, shareUrl, question);
  const whatsappUrl = ask();
  const okCount = model.status.filter((entry) => entry.tone === "ok").length;
  const hasDocuments = model.documents.length > 0 || model.fines !== null;

  const sections: Array<{ id: string; icon: VehicleIconName; label: string }> = [
    { id: "condiciones", icon: "check", label: "Condiciones" },
    { id: "estado", icon: "engine", label: "Estado" },
    ...(hasDocuments ? [{ id: "documentos", icon: "document" as const, label: "Documentos" }] : []),
    ...(model.equipment.length ? [{ id: "equipamiento", icon: "shield" as const, label: "Equipamiento" }] : []),
    ...(descriptionHtml ? [{ id: "descripcion", icon: "text" as const, label: "Descripción" }] : []),
    { id: "compra", icon: "wallet", label: "Cómo comprar" },
    { id: "tecnica", icon: "gear", label: "Ficha técnica" },
  ];

  const iconButton =
    "ui-focus inline-flex h-11 w-11 items-center justify-center rounded-full border transition";
  const idleButton = "border-[#0c2340]/15 bg-white text-[#0c2340] hover:bg-[#eef1f3]";

  return (
    <div ref={root} className="vehicle-ficha space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <VehicleMedia
          title={model.title}
          images={images}
          view3dUrl={view3dUrl}
          askPhotosUrl={ask("¿Me pueden enviar fotos?")}
          onOpenImage={onOpenImage}
        />
        <div className="flex min-w-0 flex-col gap-4">
          <header className="ficha-hero relative overflow-hidden rounded-[18px] bg-gradient-to-br from-[#0c2340] to-[#16365e] p-4 pr-14 text-white sm:p-5 md:pr-16">
            <Heading className="text-[1.45rem] font-black leading-tight tracking-tight [overflow-wrap:anywhere]">
              {model.title}
            </Heading>
            {model.version ? <p className="mt-1 text-sm font-semibold text-[#c7d9ec]">{model.version}</p> : null}
            {model.subtitle ? <p className="mt-2 text-sm font-semibold leading-snug text-[#e4edf7]">{model.subtitle}</p> : null}
            {model.location ? (
              <p className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-[#c7d9ec]">
                <VehicleFichaIcon name="pin" className="h-4 w-4 shrink-0 text-[#ffd100]" />
                {model.location}
              </p>
            ) : null}
            {model.isSalvaged || model.chips.length || model.bodyType ? (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {model.isSalvaged ? (
                  <li className="rounded-full bg-[#c0392b] px-2.5 py-0.5 text-[11.5px] font-extrabold text-white">
                    Siniestrado
                  </li>
                ) : null}
                {[...(model.bodyType ? [model.bodyType] : []), ...model.chips].map((chip) => (
                  <li
                    key={chip}
                    className="rounded-full border border-[#ffd100]/35 bg-[#ffd100]/15 px-2.5 py-0.5 text-[11.5px] font-extrabold text-[#ffd100]"
                  >
                    {chip}
                  </li>
                ))}
              </ul>
            ) : null}
          </header>
          <PriceCard
            price={price}
            whatsappUrl={whatsappUrl}
            askPriceUrl={ask("¿Cuál es el precio?")}
            hasMobileBar={hasMobileBar}
            onOffer={onOffer}
            onWhatsapp={onWhatsapp}
            actions={
              <>
                {onToggleFavorite ? (
                  <button
                    type="button"
                    onClick={onToggleFavorite}
                    aria-pressed={isFavorite}
                    aria-label="Favorito"
                    title="Favorito"
                    className={`${iconButton} ${isFavorite ? "border-rose-200 bg-rose-50 text-rose-600" : idleButton}`}
                  >
                    <VehicleFichaIcon name="heart" className={`h-[18px] w-[18px] ${isFavorite ? "fill-current" : ""}`} />
                  </button>
                ) : null}
                {onToggleCompare ? (
                  <button
                    type="button"
                    onClick={onToggleCompare}
                    aria-pressed={isCompared}
                    aria-label="Comparar"
                    title="Comparar"
                    className={`${iconButton} ${isCompared ? "border-[#0c2340] bg-[#0c2340] text-[#ffd100]" : idleButton}`}
                  >
                    <VehicleFichaIcon name="compare" className="h-[18px] w-[18px]" />
                  </button>
                ) : null}
                <ShareButton title={model.title} url={shareUrl} className={`${iconButton} ${idleButton}`} />
              </>
            }
          />
        </div>
      </div>

      {model.specs.length ? (
        <ul data-reveal="" className="ficha-specs grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(175px,1fr))]" aria-label="Características">
          {model.specs.map((spec) => (
            <SpecCard key={spec.id} spec={spec} />
          ))}
        </ul>
      ) : null}

      <SectionNav sections={sections} price={price.current} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel id="condiciones" icon="check" title="Condiciones">
          <dl className="space-y-2">
            {CONDITIONS.map((condition) => (
              <div key={condition.label} className="ficha-row flex items-center gap-3 rounded-xl bg-[#f7f8f9] px-3 py-2.5">
                <VehicleFichaIcon name={condition.icon} className="h-[18px] w-[18px] shrink-0 text-[#4a5256]" />
                <div className="min-w-0">
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-[#5c656a]">{condition.label}</dt>
                  <dd className="text-sm font-semibold text-[#0c2340]">{condition.value}</dd>
                </div>
                {condition.mapsQuery ? (
                  <a
                    href={buildMapExternalUrl(condition.mapsQuery)}
                    target="_blank"
                    rel="noreferrer"
                    className="ui-focus ml-auto inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#067a9c] hover:bg-white"
                    aria-label="Ver mapa"
                    title="Ver mapa"
                  >
                    <VehicleFichaIcon name="right" className="h-4 w-4" />
                  </a>
                ) : null}
              </div>
            ))}
          </dl>
        </Panel>

        <Panel
          id="estado"
          icon="engine"
          title="Estado operativo"
          aside={model.status.length > 1 ? <StatusRing ok={okCount} total={model.status.length} /> : null}
        >
          {model.status.length ? (
            <ul className="space-y-2">
              {model.status.map((entry) => (
                <StatusRow key={entry.id} entry={entry} />
              ))}
            </ul>
          ) : null}
          {model.status.length < COMPLETE_STATUS_COUNT ? (
            <a
              href={ask("¿Cuál es su estado mecánico?")}
              target="_blank"
              rel="noreferrer"
              onClick={onWhatsapp}
              className="ui-focus ficha-row mt-2 flex min-h-14 items-center gap-3 rounded-xl bg-[#f7f8f9] px-3 text-sm first:mt-0 font-extrabold text-[#0c2340]"
            >
              <VehicleFichaIcon name="whatsapp" className="h-5 w-5 shrink-0 text-[#0f7a41]" />
              <span className="flex-1">Consultar estado</span>
              <VehicleFichaIcon name="right" className="h-4 w-4" />
            </a>
          ) : null}
        </Panel>

        {hasDocuments ? (
          <Panel id="documentos" icon="document" title="Documentación y multas" wide={!model.equipment.length}>
            <ul className={`grid gap-2 ${model.equipment.length ? "" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
              {model.documents.map((entry) => (
                <DocumentCard key={entry.id} entry={entry} />
              ))}
              {model.fines ? <StatusRow entry={model.fines} /> : null}
            </ul>
          </Panel>
        ) : null}

        {model.equipment.length ? (
          <Panel id="equipamiento" icon="shield" title="Equipamiento" wide={!hasDocuments}>
            <ul className="flex flex-wrap gap-2">
              {model.equipment.map((entry) => (
                <li
                  key={entry.id}
                  className="ficha-chip inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-[13px] font-bold text-emerald-900"
                >
                  <VehicleFichaIcon name={entry.icon} className="h-4 w-4 text-emerald-700" />
                  {entry.label}
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}

        {descriptionHtml ? (
          <Panel id="descripcion" icon="text" title="Descripción" wide>
            <div className="ficha-richtext" dangerouslySetInnerHTML={{ __html: descriptionHtml }} />
          </Panel>
        ) : null}

        <Panel id="compra" icon="wallet" title="Cómo comprar" wide>
          <PurchaseGuide whatsappUrl={whatsappUrl} onWhatsapp={onWhatsapp} />
        </Panel>

        <section id="ficha-tecnica" data-ficha-section="tecnica" data-reveal="" className="ficha-panel scroll-mt-16 rounded-[18px] border border-[#e3e7e9] bg-white lg:col-span-2">
          <details className="ficha-details group">
            <summary className="ui-focus flex cursor-pointer list-none items-center gap-2.5 rounded-[18px] p-4 sm:p-5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#0c2340] text-[#ffd100]">
                <VehicleFichaIcon name="gear" className="h-[18px] w-[18px]" />
              </span>
              <span className="flex-1 text-[16.5px] font-extrabold tracking-tight text-[#0c2340]">Ficha técnica</span>
              <VehicleFichaIcon name="down" className="h-5 w-5 text-[#0c2340] transition group-open:rotate-180" />
            </summary>
            <dl className="grid gap-x-6 px-4 pb-4 sm:grid-cols-2 sm:px-5 sm:pb-5">
              {model.sheet.map((entry) => (
                <div key={entry.label} className="flex justify-between gap-4 border-b border-[#eef1f3] py-2 text-sm">
                  <dt className="shrink-0 font-semibold text-[#5c656a]">{entry.label}</dt>
                  <dd className="min-w-0 text-right font-bold text-[#0c2340] [overflow-wrap:anywhere]">{entry.value}</dd>
                </div>
              ))}
            </dl>
          </details>
        </section>
      </div>
    </div>
  );
}
