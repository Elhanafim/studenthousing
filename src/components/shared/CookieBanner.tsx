"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Cookie, X, Settings } from "lucide-react";

const COOKIE_NAME = "consent_preferences";
const COOKIE_DAYS = 365;

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function setCookie(name: string, value: string, days: number) {
  const expires = new Date(Date.now() + days * 864e5).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Strict; Secure`;
}

// The consent cookie is only readable in the browser: the server render and hydration
// assume consent was given, and the banner appears right after hydration if it was not.
// The cookie only changes through save() below, so there is nothing to subscribe to.
const subscribe = () => () => {};
const hasConsentCookie = () => Boolean(getCookie(COOKIE_NAME));
const assumeConsentOnServer = () => true;

export default function CookieBanner() {
  const hasConsent = useSyncExternalStore(subscribe, hasConsentCookie, assumeConsentOnServer);
  const [dismissed, setDismissed] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [prefs, setPrefs] = useState({ analytics: false, marketing: false });

  const save = (analytics: boolean, marketing: boolean) => {
    setCookie(COOKIE_NAME, JSON.stringify({ essential: true, analytics, marketing }), COOKIE_DAYS);
    setDismissed(true);
  };

  if (hasConsent || dismissed) return null;

  return (
    <div
      className="fixed bottom-4 left-4 right-4 z-[1100] max-w-xl mx-auto"
      role="dialog"
      aria-label="Consentement aux cookies"
      aria-modal="false"
    >
      <div className="card-raised p-5">
        <div className="flex items-start gap-3 mb-4">
          <div className="icon-disc">
            <Cookie className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-medium text-ink mb-1">Nous utilisons des cookies</h2>
            <p className="text-xs text-ink-soft leading-relaxed">
              Des cookies essentiels sont requis pour le bon fonctionnement du site.
              Vous pouvez accepter les cookies analytiques pour nous aider à améliorer l&apos;expérience.{" "}
              <Link href="/legal/cookies" className="text-ink underline underline-offset-2">
                En savoir plus
              </Link>
            </p>
          </div>
          <button
            onClick={() => save(false, false)}
            className="w-7 h-7 flex items-center justify-center rounded-lg text-ink-soft hover:bg-cloud transition-colors shrink-0"
            aria-label="Refuser tous les cookies et fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {customOpen && (
          <div className="bg-cloud rounded-2xl p-4 mb-4 space-y-3">
            <label className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-ink">Cookies essentiels</p>
                <p className="text-xs text-ink-soft">Requis pour la connexion et la sécurité.</p>
              </div>
              <input type="checkbox" checked disabled className="accent-brand-600" aria-label="Cookies essentiels (obligatoires)" />
            </label>
            <label className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-ink">Cookies analytiques</p>
                <p className="text-xs text-ink-soft">Nous aident à améliorer la plateforme (anonymes).</p>
              </div>
              <input type="checkbox" checked={prefs.analytics}
                onChange={(e) => setPrefs((p) => ({ ...p, analytics: e.target.checked }))}
                className="accent-brand-600" aria-label="Cookies analytiques" />
            </label>
            <label className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-ink">Cookies marketing</p>
                <p className="text-xs text-ink-soft">Publicités personnalisées (désactivés par défaut).</p>
              </div>
              <input type="checkbox" checked={prefs.marketing}
                onChange={(e) => setPrefs((p) => ({ ...p, marketing: e.target.checked }))}
                className="accent-brand-600" aria-label="Cookies marketing" />
            </label>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => save(true, false)}
            className="btn btn-primary flex-1 py-2.5 text-xs"
          >
            Accepter tout
          </button>
          <button
            onClick={() => save(false, false)}
            className="btn btn-outline flex-1 py-2.5 text-xs"
          >
            Refuser
          </button>
          {customOpen ? (
            <button
              onClick={() => save(prefs.analytics, prefs.marketing)}
              className="btn btn-dark py-2.5 text-xs"
            >
              Enregistrer mes choix
            </button>
          ) : (
            <button
              onClick={() => setCustomOpen(true)}
              className="btn btn-outline py-2.5 text-xs"
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" /> Personnaliser
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
