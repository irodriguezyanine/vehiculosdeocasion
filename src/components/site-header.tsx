"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { SITE_HEADER_NAV_LINKS } from "@/lib/site-content";

type SiteHeaderProps = {
  onLogoClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  onLoginClick?: () => void;
  isAdmin?: boolean;
  adminView?: "home" | "editor";
  onViewHome?: () => void;
  onOpenEditor?: () => void;
  onLogout?: () => void;
  children?: ReactNode;
};

function navLinkClass(isActive: boolean) {
  return `premium-link-pill ui-focus ${isActive ? "border-cyan-300 bg-cyan-600 text-white" : ""}`;
}

function HeaderNavItem({
  link,
  pathname,
  className,
  onClick,
}: {
  link: (typeof SITE_HEADER_NAV_LINKS)[number];
  pathname: string;
  className?: string;
  onClick?: () => void;
}) {
  const classes = `${navLinkClass(!link.external && pathname === link.pathMatch)}${className ? ` ${className}` : ""}`;

  if (link.external) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer" className={classes} onClick={onClick}>
        {link.label}
      </a>
    );
  }

  return (
    <Link href={link.href} className={classes} onClick={onClick}>
      {link.label}
    </Link>
  );
}

export function SiteHeader({
  onLogoClick,
  onLoginClick,
  isAdmin = false,
  adminView = "home",
  onViewHome,
  onOpenEditor,
  onLogout,
  children,
}: SiteHeaderProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const loginButton =
    onLoginClick != null ? (
      <button
        type="button"
        className="ui-focus rounded-full bg-cyan-600 px-3 py-1 text-xs text-white transition hover:-translate-y-0.5 hover:bg-cyan-500"
        onClick={onLoginClick}
      >
        Login
      </button>
    ) : (
      <Link
        href="/?login=1"
        className="ui-focus rounded-full bg-cyan-600 px-3 py-1 text-xs text-white transition hover:-translate-y-0.5 hover:bg-cyan-500"
        onClick={() => setMobileMenuOpen(false)}
      >
        Login
      </Link>
    );

  const adminButtons = isAdmin ? (
    <>
      {adminView === "editor" ? (
        <button
          type="button"
          className="ui-focus rounded-full border border-slate-300 bg-white px-3 py-1 text-xs text-slate-700 transition hover:-translate-y-0.5 hover:bg-slate-100"
          onClick={() => {
            onViewHome?.();
            setMobileMenuOpen(false);
          }}
        >
          Ver home
        </button>
      ) : (
        <button
          type="button"
          className="ui-focus rounded-full border border-cyan-200 bg-stone-100 px-3 py-1 text-xs text-cyan-800 transition hover:-translate-y-0.5 hover:bg-stone-200"
          onClick={() => {
            onOpenEditor?.();
            setMobileMenuOpen(false);
          }}
        >
          Volver al editor
        </button>
      )}
      <button
        type="button"
        className="ui-focus rounded-full bg-slate-900 px-3 py-1 text-xs text-white transition hover:-translate-y-0.5 hover:bg-slate-700"
        onClick={() => {
          onLogout?.();
          setMobileMenuOpen(false);
        }}
      >
        Salir editor
      </button>
    </>
  ) : (
    loginButton
  );

  return (
    <section className="top-nav-shell sticky z-30">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-3 py-2 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 md:gap-4">
          <Link href="/" className="inline-flex items-center gap-2" onClick={onLogoClick}>
            <Image
              src="/vehiculos-de-ocasion-logo.png"
              alt="Logo Vehículos de Ocasión"
              width={220}
              height={56}
              priority
              className="h-11 w-auto max-w-[220px] object-contain sm:h-12"
            />
            <span className="sr-only">Vehiculos de Ocasion</span>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="ui-focus touch-target inline-flex items-center justify-center rounded-lg border border-cyan-200/70 bg-[#f0f9ff] text-[#155e75] md:hidden"
            aria-label={mobileMenuOpen ? "Cerrar menu" : "Abrir menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-main-menu"
          >
            <span className="text-lg leading-none">{mobileMenuOpen ? "×" : "☰"}</span>
          </button>
          <div className="hidden items-center gap-2 md:flex">
            <nav className="flex flex-wrap gap-2 text-sm">
              {SITE_HEADER_NAV_LINKS.map((link) => (
                <HeaderNavItem key={link.href} link={link} pathname={pathname} />
              ))}
            </nav>
            {adminButtons}
          </div>
        </div>
        {mobileMenuOpen ? (
          <>
            <button
              type="button"
              className="mobile-menu-backdrop md:hidden"
              aria-label="Cerrar menu"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div id="mobile-main-menu" className="mobile-menu-panel rounded-lg border border-slate-200 bg-white p-3 md:hidden">
              <nav className="flex flex-col gap-2 text-sm">
                {SITE_HEADER_NAV_LINKS.map((link) => (
                  <HeaderNavItem
                    key={`mobile-${link.href}`}
                    link={link}
                    pathname={pathname}
                    className="text-center"
                    onClick={() => setMobileMenuOpen(false)}
                  />
                ))}
              </nav>
              <div className="mt-3 flex flex-wrap gap-2">{adminButtons}</div>
            </div>
          </>
        ) : null}
        {children}
      </div>
    </section>
  );
}
