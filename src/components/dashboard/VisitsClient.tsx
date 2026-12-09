"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Calendar, CalendarCheck, Clock, CheckCircle, Plus, Trash2,
  User, AlertCircle, Download, MessageSquare,
} from "lucide-react";
import { createVisitSlot, deleteVisitSlot } from "@/lib/actions/visits";
import EmptyState from "@/components/shared/EmptyState";

interface HostedSlot {
  id: string;
  date: string;
  durationMinutes: number;
  isBooked: boolean;
  listing: { id: string; title: string };
  bookedBy: { name: string | null; email: string | null } | null;
}

interface BookedSlot {
  id: string;
  date: string;
  durationMinutes: number;
  listing: { id: string; title: string };
  host: { name: string | null };
}

type VisitRequestStatus = "PENDING" | "ACCEPTED" | "REJECTED";

interface SentVisitRequest {
  id: string;
  proposedAt: string;
  status: VisitRequestStatus;
  hostId: string;
  listing: { id: string; title: string };
  host: { name: string | null };
}

interface VisitsClientProps {
  isHost: boolean;
  /** Host view: the slots they offer, and the listings they can add slots to */
  hostedSlots: HostedSlot[];
  myListings: { id: string; title: string }[];
  /** Student view: the dates they proposed in messaging, and the slots they booked */
  visitRequests: SentVisitRequest[];
  bookedSlots: BookedSlot[];
}

const REQUEST_STATUS: Record<VisitRequestStatus, { label: string; cls: string }> = {
  PENDING:  { label: "En attente", cls: "bg-sand text-warning" },
  ACCEPTED: { label: "Acceptée",   cls: "bg-mint-50 text-mint" },
  REJECTED: { label: "Refusée",    cls: "bg-rose-50 text-danger" },
};

// Visits take place in Morocco: print every date in Moroccan time, so the
// server render and the browser render produce the same text.
function formatVisitDate(date: string): string {
  const d = new Date(date);
  const day = d.toLocaleDateString("fr-MA", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Casablanca" });
  const time = d.toLocaleTimeString("fr-MA", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" });
  return `${day} à ${time}`;
}

function slotStatus(date: string, isBooked: boolean): "past" | "booked" | "available" {
  if (new Date(date) < new Date()) return "past";
  if (isBooked) return "booked";
  return "available";
}

function generateICS(slot: BookedSlot): string {
  const start = new Date(slot.date);
  const end = new Date(start.getTime() + slot.durationMinutes * 60000);
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:Visite — ${slot.listing.title}`,
    `DESCRIPTION:Visite du logement ${slot.listing.title}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\n");
}

export default function VisitsClient({ isHost, hostedSlots, myListings, visitRequests, bookedSlots }: VisitsClientProps) {
  const [tab, setTab] = useState<"booked" | "requests">(
    bookedSlots.length === 0 && visitRequests.length > 0 ? "requests" : "booked",
  );
  const [isPending, startTransition] = useTransition();
  const [addOpen, setAddOpen] = useState(false);
  const [newSlot, setNewSlot] = useState({ listingId: myListings[0]?.id ?? "", date: "", time: "", duration: 30 });
  // Errors of the add-slot form, shown in the modal
  const [feedback, setFeedback] = useState("");
  // Outcome of an add or a delete, shown above the slot list once the modal is closed
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const handleAddSlot = () => {
    if (!newSlot.listingId || !newSlot.date || !newSlot.time) {
      setFeedback("Veuillez remplir tous les champs.");
      return;
    }
    const isoDate = new Date(`${newSlot.date}T${newSlot.time}`).toISOString();
    startTransition(async () => {
      const res = await createVisitSlot({ listingId: newSlot.listingId, date: isoDate, durationMinutes: newSlot.duration });
      if (res.error) setFeedback(res.error);
      else { setFeedback(""); setAddOpen(false); setNotice({ kind: "success", text: "Créneau ajouté !" }); }
    });
  };

  const handleDelete = (slotId: string) => {
    startTransition(async () => {
      const res = await deleteVisitSlot(slotId);
      setNotice(res.error ? { kind: "error", text: res.error } : null);
    });
  };

  const handleDownloadICS = (slot: BookedSlot) => {
    const content = generateICS(slot);
    const blob = new Blob([content], { type: "text/calendar" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `visite-${slot.listing.title.toLowerCase().replace(/\s+/g, "-")}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge = (status: ReturnType<typeof slotStatus>) => {
    const config = {
      available: "bg-accent-100 text-accent-700",
      booked:    "bg-sand text-warning",
      past:      "bg-cloud text-ink-soft",
    };
    const labels = { available: "Disponible", booked: "Réservé", past: "Passé" };
    return (
      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${config[status]}`}>
        {labels[status]}
      </span>
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Mes visites</h1>
          <p className="text-ink-soft text-sm mt-1">
            {isHost
              ? "Gérez vos créneaux de visite et vos visites planifiées."
              : "Suivez vos visites réservées et vos demandes de visite."}
          </p>
        </div>
        {isHost && myListings.length > 0 && (
          <button
            onClick={() => { setFeedback(""); setNotice(null); setAddOpen(true); }}
            className="flex items-center gap-2 px-4 py-2 brand-gradient text-white text-sm font-semibold rounded-xl hover:shadow-md transition-shadow"
          >
            <Plus className="w-4 h-4" /> Ajouter un créneau
          </button>
        )}
      </div>

      {/* ── HOST: slot management ── */}
      {isHost && (
        <>
          {/* Add slot modal */}
          {addOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/40 backdrop-blur-sm">
              <div className="bg-white rounded-2xl ring-1 ring-line-soft p-6 w-full max-w-md shadow-[var(--shadow-card)]">
                <h2 className="text-lg font-semibold text-ink mb-5">Nouveau créneau de visite</h2>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1.5" htmlFor="sl-listing">
                      Annonce
                    </label>
                    <select
                      id="sl-listing"
                      value={newSlot.listingId}
                      onChange={(e) => setNewSlot((p) => ({ ...p, listingId: e.target.value }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-line text-sm text-ink focus:border-brand-500 focus:ring-2 focus:ring-brand-100 outline-none"
                    >
                      {myListings.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1.5" htmlFor="sl-date">Date</label>
                      <input id="sl-date" type="date" value={newSlot.date} min={new Date().toISOString().split("T")[0]}
                        onChange={(e) => setNewSlot((p) => ({ ...p, date: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl border border-line text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1.5" htmlFor="sl-time">Heure</label>
                      <input id="sl-time" type="time" value={newSlot.time}
                        onChange={(e) => setNewSlot((p) => ({ ...p, time: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl border border-line text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 outline-none" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wider mb-1.5" htmlFor="sl-dur">
                      Durée
                    </label>
                    <select id="sl-dur" value={newSlot.duration}
                      onChange={(e) => setNewSlot((p) => ({ ...p, duration: parseInt(e.target.value) }))}
                      className="w-full px-3 py-2.5 rounded-xl border border-line text-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 outline-none">
                      <option value={15}>15 min</option>
                      <option value={30}>30 min</option>
                      <option value={45}>45 min</option>
                      <option value={60}>1 heure</option>
                    </select>
                  </div>
                </div>

                {feedback && (
                  <p className="mt-3 text-xs text-danger flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" /> {feedback}
                  </p>
                )}

                <div className="flex gap-3 mt-6">
                  <button onClick={() => setAddOpen(false)}
                    className="flex-1 py-2.5 rounded-xl border border-line-soft text-sm font-medium text-ink hover:bg-cloud">
                    Annuler
                  </button>
                  <button onClick={handleAddSlot} disabled={isPending}
                    className="flex-1 py-2.5 rounded-xl brand-gradient text-white text-sm font-semibold hover:shadow-md transition-shadow disabled:opacity-50">
                    {isPending ? "…" : "Ajouter"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {notice && (notice.kind === "success" ? (
            <p role="status" className="mb-6 flex items-center gap-2 rounded-2xl border border-mint/20 bg-mint-50 p-4 text-sm text-mint">
              <CheckCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {notice.text}
            </p>
          ) : (
            <p role="alert" className="mb-6 rounded-xl bg-rose-50 px-4 py-3 text-sm text-danger">
              {notice.text}
            </p>
          ))}

          {/* Hosted slots */}
          <div className="space-y-3">
            {hostedSlots.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-2xl ring-1 ring-line-soft">
                <Calendar className="w-10 h-10 text-line mx-auto mb-3" />
                <p className="text-ink-soft text-sm font-medium">Aucun créneau défini</p>
                <p className="text-ink-soft text-xs mt-1">Ajoutez des créneaux pour permettre aux étudiants de visiter vos logements.</p>
              </div>
            ) : hostedSlots.map((slot) => {
              const status = slotStatus(slot.date, slot.isBooked);
              return (
                <div key={slot.id} className="bg-white rounded-xl ring-1 ring-line-soft p-4 flex items-center gap-4">
                  <div className="w-12 h-12 brand-gradient rounded-xl flex items-center justify-center text-white shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <Link href={`/listings/${slot.listing.id}`} className="font-medium text-ink text-sm hover:text-brand-600 truncate">
                        {slot.listing.title}
                      </Link>
                      {statusBadge(status)}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-ink-soft">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatVisitDate(slot.date)}
                      </span>
                      <span>{slot.durationMinutes} min</span>
                    </div>
                    {slot.isBooked && slot.bookedBy && (
                      <div className="flex items-center gap-1 mt-1 text-xs text-ink-soft">
                        <User className="w-3 h-3" />
                        {slot.bookedBy.name ?? slot.bookedBy.email}
                      </div>
                    )}
                  </div>
                  {status !== "booked" && status !== "past" && (
                    <button onClick={() => handleDelete(slot.id)} disabled={isPending}
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-ink-soft hover:text-danger hover:bg-rose-50 transition-colors"
                      aria-label="Supprimer le créneau">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ── STUDENT: booked visits and visit requests ── */}
      {!isHost && (
        <>
          {/* Tabs */}
          <div className="flex gap-1 p-1 bg-cloud rounded-xl mb-6 w-fit">
            {(["booked", "requests"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  tab === t ? "bg-white text-ink shadow-sm" : "text-ink-soft hover:text-ink"
                }`}>
                {t === "booked" ? `Visites réservées (${bookedSlots.length})` : `Demandes de visite (${visitRequests.length})`}
              </button>
            ))}
          </div>

          {/* Booked slots */}
          {tab === "booked" && (
            <div className="space-y-3">
              {bookedSlots.length === 0 ? (
                <EmptyState
                  icon={<Calendar className="h-7 w-7" aria-hidden="true" />}
                  title="Aucune visite planifiée"
                  description="Réservez une visite depuis la page d'un logement."
                  action={{ label: "Chercher un logement", href: "/search" }}
                />
              ) : bookedSlots.map((slot) => {
                const status = slotStatus(slot.date, true);
                return (
                  <div key={slot.id} className="bg-white rounded-xl ring-1 ring-line-soft p-4 flex items-center gap-4">
                    <div className="w-12 h-12 bg-accent-100 rounded-xl flex items-center justify-center shrink-0">
                      <CheckCircle className="w-5 h-5 text-accent-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <Link href={`/listings/${slot.listing.id}`} className="font-medium text-ink text-sm hover:text-brand-600 truncate">
                          {slot.listing.title}
                        </Link>
                        {statusBadge(status)}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-ink-soft">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatVisitDate(slot.date)}
                        </span>
                        {slot.host.name && (
                          <span className="flex items-center gap-1">
                            <User className="w-3 h-3" /> {slot.host.name}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => handleDownloadICS(slot)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-soft text-xs font-medium text-ink-soft hover:bg-cloud transition-colors"
                      aria-label="Ajouter à mon calendrier"
                    >
                      <Download className="w-3.5 h-3.5" /> .ics
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Visit requests sent from the messaging thread */}
          {tab === "requests" && (
            <div className="space-y-3">
              {visitRequests.length === 0 ? (
                <EmptyState
                  icon={<CalendarCheck className="h-7 w-7" aria-hidden="true" />}
                  title="Aucune demande de visite"
                  description="Les dates de visite que vous proposez à un hôte depuis la messagerie apparaîtront ici."
                  action={{ label: "Chercher un logement", href: "/search" }}
                />
              ) : visitRequests.map((vr) => {
                const status = REQUEST_STATUS[vr.status];
                const threadId = encodeURIComponent(`${vr.hostId}__${vr.listing.id}`);
                return (
                  <div key={vr.id} className="bg-white rounded-xl ring-1 ring-line-soft p-4 flex items-center gap-4">
                    <div className="w-12 h-12 bg-brand-50 rounded-xl flex items-center justify-center shrink-0">
                      <CalendarCheck className="w-5 h-5 text-brand-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <Link href={`/listings/${vr.listing.id}`} className="font-medium text-ink text-sm hover:text-brand-600 truncate">
                          {vr.listing.title}
                        </Link>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${status.cls}`}>
                          {status.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-ink-soft">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatVisitDate(vr.proposedAt)}
                        </span>
                        {vr.host.name && (
                          <span className="flex items-center gap-1">
                            <User className="w-3 h-3" /> {vr.host.name}
                          </span>
                        )}
                      </div>
                    </div>
                    <Link
                      href={`/dashboard/messages?threadId=${threadId}`}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-soft text-xs font-medium text-ink-soft hover:bg-cloud transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Conversation
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
