"use client";

import { useActionState } from "react";
import { CheckCircle, XCircle } from "lucide-react";
import type { BookingStatus } from "@prisma/client";
import { updateBookingStatus } from "@/lib/actions/bookings";
import { canTransition } from "@/lib/utils/bookings";

interface HostBookingActionsProps {
  bookingId: string;
  status: BookingStatus;
}

/**
 * The host's buttons for one booking request. Shows only the changes the
 * server allows from the current status, and the error it returns if one
 * is refused.
 */
export default function HostBookingActions({ bookingId, status }: HostBookingActionsProps) {
  const [error, formAction, pending] = useActionState(
    async (_previousError: string | null, formData: FormData) => {
      const result = await updateBookingStatus(bookingId, formData.get("status") as BookingStatus);
      return result.error ?? null;
    },
    null,
  );

  const canAccept = canTransition(status, "ACCEPTED");
  const canReject = canTransition(status, "REJECTED");
  const canConfirm = canTransition(status, "BOOKED");
  if (!canAccept && !canReject && !canConfirm) return null;

  return (
    <form action={formAction} className="space-y-4">
      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex gap-3">
        {canAccept && (
          <button
            type="submit"
            name="status"
            value="ACCEPTED"
            disabled={pending}
            className="flex items-center gap-2 px-6 py-3 bg-mint text-white rounded-2xl font-bold text-sm hover:bg-mint/90 transition-colors shadow disabled:opacity-60"
          >
            <CheckCircle className="w-4 h-4" /> Accepter
          </button>
        )}
        {canReject && (
          <button
            type="submit"
            name="status"
            value="REJECTED"
            disabled={pending}
            className="flex items-center gap-2 px-6 py-3 bg-rose-50 text-danger rounded-2xl font-bold text-sm hover:bg-rose transition-colors disabled:opacity-60"
          >
            <XCircle className="w-4 h-4" /> Refuser
          </button>
        )}
        {canConfirm && (
          <button
            type="submit"
            name="status"
            value="BOOKED"
            disabled={pending}
            className="flex items-center gap-2 px-6 py-3 bg-mint text-white rounded-2xl font-bold text-sm hover:bg-mint/90 transition-colors shadow disabled:opacity-60"
          >
            <CheckCircle className="w-4 h-4" /> Confirmer la réservation
          </button>
        )}
      </div>
    </form>
  );
}
