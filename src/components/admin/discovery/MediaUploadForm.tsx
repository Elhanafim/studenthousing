"use client";

// Upload of a screenshot or a photo for one advertisement. Files go to the admin-only
// route (server actions accept 1 MB bodies at most); the server validates and
// re-encodes them, and keeps them private unless a permission is recorded.

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Message } from "../ActionControls";

export default function MediaUploadForm({ listingId, kind }: { listingId: string; kind: "photo" | "screenshot" }) {
  const router = useRouter();
  const [state, setState] = useState<{ ok?: string; error?: string }>({});
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    data.set("kind", kind);
    setPending(true);
    setState({});
    try {
      const res = await fetch(`/api/admin/discovered-listings/${encodeURIComponent(listingId)}/media`, { method: "POST", body: data });
      const body = (await res.json().catch(() => ({}))) as { ok?: string; error?: string };
      if (res.ok) {
        setState({ ok: body.ok ?? "Fichier ajouté." });
        form.reset();
        router.refresh();
      } else {
        setState({ error: body.error ?? `Envoi refusé (HTTP ${res.status}).` });
      }
    } catch {
      setState({ error: "Envoi impossible : vérifiez la connexion et réessayez." });
    } finally {
      setPending(false);
    }
  }

  const fileId = `${kind}-file-${listingId}`;
  return (
    <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2 items-end">
      <label className="block" htmlFor={fileId}>
        <span className="field-label">{kind === "photo" ? "Photo (JPEG, PNG ou WebP, 4 Mo au plus)" : "Capture d'écran (JPEG, PNG ou WebP, 4 Mo au plus)"}</span>
        <input id={fileId} name="file" type="file" accept="image/jpeg,image/png,image/webp" required className="field" />
      </label>
      <label className="block">
        <span className="field-label">{kind === "photo" ? "Légende ou crédit (facultatif)" : "Note (facultatif)"}</span>
        <input name="note" className="field" maxLength={300} />
      </label>
      {kind === "photo" && (
        <>
          <label className="flex items-center gap-3 text-sm text-ink md:col-span-2">
            <input type="checkbox" name="reuseAllowed" className="h-5 w-5 accent-terracotta" />
            J&apos;ai l&apos;autorisation de publier cette photo sur Bayt-Talib
          </label>
          <label className="block md:col-span-2">
            <span className="field-label">Autorisation (obligatoire si cochée : accord, date, personne)</span>
            <input name="permissionBasis" className="field" maxLength={300} placeholder="Ex. : accord écrit de l'agence X, courriel du 12/12/2026" />
          </label>
        </>
      )}
      <div className="md:col-span-2 space-y-3">
        <Message state={state} />
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          {kind === "photo" ? "Ajouter la photo" : "Ajouter la capture"}
        </button>
      </div>
    </form>
  );
}
