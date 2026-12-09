"use client";

import { useState } from "react";
import { signIn, getSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";

/** The page to return to after signing in: a path on this site only, never another origin. */
function safeCallback(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin || url.pathname.startsWith("/auth/")) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

// Outcome of the link in the confirmation email (?verify=… set by /api/auth/verify-email).
const VERIFY_NOTICES: Record<string, { text: string; cls: string }> = {
  success: {
    text: "Adresse email confirmée ! Connectez-vous pour continuer.",
    cls: "bg-mint-50 text-mint",
  },
  expired: {
    text: "Ce lien de confirmation a expiré. Connectez-vous pour en recevoir un nouveau depuis votre tableau de bord.",
    cls: "bg-sand text-warning",
  },
  invalid: {
    text: "Ce lien de confirmation n'est plus valide. Connectez-vous pour en recevoir un nouveau depuis votre tableau de bord.",
    cls: "bg-sand text-warning",
  },
};

export default function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const verifyParam = params.get("verify") ?? "";
  const verifyNotice = Object.prototype.hasOwnProperty.call(VERIFY_NOTICES, verifyParam)
    ? VERIFY_NOTICES[verifyParam]
    : null;
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const result = await signIn("credentials", {
      email: formData.email,
      password: formData.password,
      redirect: false,
    });

    setLoading(false);

    if (result?.error) {
      setError("Email ou mot de passe incorrect.");
    } else {
      const session = await getSession();
      const role = (session?.user as { role?: string } | undefined)?.role;
      router.push(safeCallback(params.get("callbackUrl")) ?? (role === "ADMIN" ? "/admin" : "/dashboard"));
      router.refresh();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {verifyNotice && (
        <p role="status" className={`rounded-xl px-4 py-3 text-center text-sm ${verifyNotice.cls}`}>
          {verifyNotice.text}
        </p>
      )}

      <div>
        <label htmlFor="signin-email" className="field-label">
          Adresse email
        </label>
        <input
          id="signin-email"
          type="email"
          required
          value={formData.email}
          onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
          placeholder="vous@exemple.com"
          className="field"
          autoComplete="email"
        />
      </div>

      <div>
        <label htmlFor="signin-password" className="field-label">
          Mot de passe
        </label>
        <div className="relative">
          <input
            id="signin-password"
            type={showPassword ? "text" : "password"}
            required
            value={formData.password}
            onChange={(e) => setFormData((p) => ({ ...p, password: e.target.value }))}
            className="field pr-12"
            autoComplete="current-password"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-pressed={showPassword}
            aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft hover:bg-cloud hover:text-ink"
          >
            {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-center text-sm text-danger">
          {error}
        </p>
      )}

      <button type="submit" disabled={loading} className="btn btn-primary btn-lg h-14 w-full text-base disabled:opacity-60">
        {loading && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
        {loading ? "Connexion…" : "Se connecter"}
      </button>
    </form>
  );
}
