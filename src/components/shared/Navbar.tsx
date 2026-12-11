"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Heart,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  PlusCircle,
  ShieldCheck,
  X,
  CalendarCheck,
} from "lucide-react";
import { signOut, useSession } from "next-auth/react";
import Logo from "@/components/brand/Logo";

const LINKS = [
  { href: "/how-it-works", label: "Comment ça marche" },
  { href: "/search", label: "Logements" },
  { href: "/residences", label: "Résidences" },
  { href: "/dashboard/favorites", label: "Favoris" },
  { href: "/help", label: "Aide" },
];

export default function Navbar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const user = session?.user as { name?: string | null; email?: string | null; role?: string } | undefined;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close both menus after navigating.
  const [menusPath, setMenusPath] = useState(pathname);
  if (menusPath !== pathname) {
    setMenusPath(pathname);
    setMobileOpen(false);
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const isHome = pathname === "/";
  const isActive = (href: string) => pathname.startsWith(href);
  const initial = user?.name?.trim().charAt(0).toUpperCase() || "U";

  return (
    <header className={`sticky top-0 z-[1000] bg-white ${isHome ? "" : "border-b border-line-soft"}`}>
      <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between gap-6 px-5 lg:px-6">
        <Logo />

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Navigation principale">
          <Link href="/hosts" className="btn btn-outline mr-3 px-5 py-[11px] font-normal">
            Je suis propriétaire
          </Link>
          {LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-normal transition-colors hover:text-majorelle ${
                isActive(href) ? "text-majorelle" : "text-ink"
              }`}
            >
              {label}
            </Link>
          ))}

          {user ? (
            <div className="relative ml-3" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-sm transition-colors hover:border-ink"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-majorelle text-sm font-medium text-white">
                  {initial}
                </span>
                <span className="max-w-[110px] truncate">{user.name?.split(" ")[0] ?? "Mon compte"}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${menuOpen ? "rotate-180" : ""}`} aria-hidden="true" />
              </button>

              {menuOpen && (
                <div role="menu" className="absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-line-soft bg-white py-2 shadow-[var(--shadow-card)]">
                  <p className="truncate px-4 pb-2 pt-1 text-xs text-ink-soft">{user.email}</p>
                  {[
                    { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
                    { href: "/dashboard/messages", label: "Messagerie", icon: MessageSquare },
                    { href: "/dashboard/bookings", label: "Mes demandes", icon: CalendarCheck },
                    { href: "/dashboard/favorites", label: "Mes favoris", icon: Heart },
                    { href: "/publish", label: "Publier une annonce", icon: PlusCircle },
                    ...(user.role === "ADMIN" ? [{ href: "/admin", label: "Administration", icon: ShieldCheck }] : []),
                  ].map(({ href, label, icon: Icon }) => (
                    <Link key={href} href={href} role="menuitem" className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-cloud">
                      <Icon className="h-4 w-4 text-ink-soft" aria-hidden="true" /> {label}
                    </Link>
                  ))}
                  <div className="my-1 border-t border-line-soft" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => signOut({ callbackUrl: "/" })}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-danger hover:bg-cloud"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" /> Se déconnecter
                  </button>
                </div>
              )}
            </div>
          ) : (
            <span className="ml-2 flex items-center text-sm">
              <Link href="/auth/signup" className="rounded-lg px-2 py-2 hover:text-majorelle">Inscription</Link>
              <span className="text-line" aria-hidden="true">|</span>
              <Link href="/auth/signin" className="rounded-lg px-2 py-2 hover:text-majorelle">Connexion</Link>
            </span>
          )}
        </nav>

        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-line lg:hidden"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div id="mobile-menu" className="border-t border-line-soft bg-white lg:hidden">
          <nav className="space-y-1 px-5 py-4" aria-label="Menu mobile">
            {LINKS.map(({ href, label }) => (
              <Link key={href} href={href} className="block rounded-xl px-3 py-3 text-base hover:bg-cloud">
                {label}
              </Link>
            ))}
            <Link href="/hosts" className="block rounded-xl px-3 py-3 text-base hover:bg-cloud">
              Je suis propriétaire
            </Link>
          </nav>
          <div className="space-y-2 border-t border-line-soft px-5 pb-6 pt-4">
            {user ? (
              <>
                <Link href="/dashboard" className="btn btn-outline w-full">Tableau de bord</Link>
                <button type="button" onClick={() => signOut({ callbackUrl: "/" })} className="btn w-full text-danger">
                  Se déconnecter
                </button>
              </>
            ) : (
              <>
                <Link href="/auth/signup" className="btn btn-primary w-full">Créer un compte</Link>
                <Link href="/auth/signin" className="btn btn-outline w-full">Se connecter</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
