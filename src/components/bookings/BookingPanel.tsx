"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, CheckCircle, Clock, Loader2 } from "lucide-react";
import { createBookingRequest } from "@/lib/actions/bookings";
import { BookingStatus } from "@prisma/client";

const STATUS_CONFIG: Record<BookingStatus, { label: string; color: string; description: string }> = {
  INQUIRY: {
    label: "Demande envoyée",
    color: "bg-chaouen text-majorelle",
    description: "Votre demande a été transmise à l'hôte.",
  },
  APPLICATION_SENT: {
    label: "Demande envoyée",
    color: "bg-chaouen text-majorelle",
    description: "Votre demande a été transmise à l'hôte.",
  },
  PENDING_HOST_REVIEW: {
    label: "En cours d'examen",
    color: "bg-sand text-ink",
    description: "L'hôte examine votre demande.",
  },
  ACCEPTED: {
    label: "Acceptée !",
    color: "bg-mint-50 text-mint",
    description: "Félicitations ! Votre demande a été acceptée.",
  },
  REJECTED: {
    label: "Refusée",
    color: "bg-rose-50 text-danger",
    description: "Votre demande a été refusée. Vous pouvez contacter l'hôte ou chercher d'autres logements.",
  },
  BOOKED: {
    label: "Réservé !",
    color: "bg-mint-50 text-mint",
    description: "Ce logement vous est réservé. Bon emménagement !",
  },
};

interface BookingPanelProps {
  listingId: string;
  hostId: string;
  price: number;
  currentUser: { id: string; role: string } | null;
  existingBooking: { status: BookingStatus; id: string } | null;
}

export default function BookingPanel({
  listingId,
  hostId,
  currentUser,
  existingBooking,
}: BookingPanelProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [moveInDate, setMoveInDate] = useState("");
  const [duration, setDuration] = useState(3);

  const isStudent = currentUser?.role === "STUDENT";
  const isOwner = currentUser?.id === hostId;

  async function handleRequest() {
    if (!currentUser) {
      router.push(`/auth/signin?callbackUrl=${encodeURIComponent(`/listings/${listingId}`)}`);
      return;
    }
    setLoading(true);
    setError("");
    const result = await createBookingRequest({
      listingId,
      moveInDate: moveInDate || undefined,
      durationMonths: duration,
      tenantNote: note || undefined,
    });
    setLoading(false);
    if (result.error) {
      setError(result.error);
    } else {
      router.refresh();
    }
  }

  // If owner viewing their own listing
  if (isOwner) {
    return (
      <div className="rounded-2xl bg-sand p-5 text-center text-sm">
        Ceci est votre annonce.{" "}
        <Link href="/dashboard/listings" className="link-underline">
          Gérer mes annonces
        </Link>
      </div>
    );
  }

  // Active booking exists
  if (existingBooking && existingBooking.status !== "REJECTED") {
    const config = STATUS_CONFIG[existingBooking.status];
    const done = existingBooking.status === "ACCEPTED" || existingBooking.status === "BOOKED";
    return (
      <div className={`rounded-2xl p-5 ${config.color}`}>
        <div className="mb-2 flex items-center gap-2">
          {done ? <CheckCircle className="h-5 w-5" aria-hidden="true" /> : <Clock className="h-5 w-5" aria-hidden="true" />}
          <span className="text-[15px] font-medium">{config.label}</span>
        </div>
        <p className="text-sm text-ink">{config.description}</p>
        <Link href="/dashboard/bookings" className="link-underline mt-3 inline-block text-sm text-ink">
          Voir mes demandes
        </Link>
      </div>
    );
  }

  // Not logged in
  if (!currentUser) {
    return (
      <div>
        <Link
          href={`/auth/signin?callbackUrl=${encodeURIComponent(`/listings/${listingId}`)}`}
          className="btn btn-primary btn-lg h-14 w-full text-base"
        >
          Se connecter pour réserver
        </Link>
        <p className="mt-4 text-center text-sm text-ink-soft">
          Pas encore de compte ?{" "}
          <Link href="/auth/signup" className="link-underline text-ink">
            Inscription gratuite
          </Link>
        </p>
      </div>
    );
  }

  // HOST role — no booking
  if (!isStudent) {
    return (
      <div className="rounded-2xl bg-cloud p-5 text-center text-sm text-ink-soft">
        Seuls les comptes étudiants peuvent envoyer une demande de location.
      </div>
    );
  }

  // Student — show booking form
  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex items-stretch gap-3">
        <label className="flex-1 rounded-lg border border-line px-3 py-2.5 focus-within:border-ink">
          <span className="block text-xs uppercase tracking-[0.04em] text-ink-soft">Emménagement</span>
          <input
            type="date"
            value={moveInDate}
            onChange={(e) => setMoveInDate(e.target.value)}
            min={new Date().toISOString().split("T")[0]}
            className="mt-0.5 w-full bg-transparent text-[15px] text-ink focus:outline-none"
          />
        </label>
        <ArrowRight className="h-4 w-4 shrink-0 self-center text-line" aria-hidden="true" />
        <label className="flex-1 rounded-lg border border-line px-3 py-2.5 focus-within:border-ink">
          <span className="block text-xs uppercase tracking-[0.04em] text-ink-soft">Durée</span>
          <select
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="mt-0.5 w-full bg-transparent text-[15px] text-ink focus:outline-none"
          >
            {[1, 2, 3, 4, 6, 9, 12, 18, 24].map((m) => (
              <option key={m} value={m}>
                {m} mois
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block">
        <span className="sr-only">Message à l&apos;hôte (optionnel)</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Présentez-vous : université, filière, date d'arrivée… (optionnel)"
          className="field resize-none text-sm"
        />
      </label>

      <button type="button" onClick={handleRequest} disabled={loading} className="btn btn-primary btn-lg h-14 w-full text-base">
        {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {loading ? "Envoi en cours…" : "Envoyer une demande"}
      </button>
      <p className="text-center text-xs text-ink-soft">Gratuit et sans engagement · rien à payer à cette étape</p>
    </div>
  );
}
