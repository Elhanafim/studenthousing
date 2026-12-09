"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { CheckCircle, Loader2, XCircle } from "lucide-react";
import type { BookingStatus } from "@prisma/client";
import { updateBookingStatus } from "@/lib/actions/bookings";
import { canTransition } from "@/lib/utils/bookings";

interface HostBookingActionsProps {
  bookingId: string;
  status: BookingStatus;
}

const ACCEPT_STYLE =
  "flex items-center gap-2 px-6 py-3 bg-mint text-white rounded-2xl font-bold text-sm hover:bg-mint/90 transition-colors shadow disabled:opacity-50";
const REFUSE_STYLE =
  "flex items-center gap-2 px-6 py-3 bg-rose-50 text-danger rounded-2xl font-bold text-sm hover:bg-rose transition-colors disabled:opacity-50";

/** One decision button. While the form is sent, every button is disabled and the clicked one shows a spinner. */
function DecisionButton({ value, icon, label, className }: { value: BookingStatus; icon: React.ReactNode; label: string; className: string }) {
  const { pending, data } = useFormStatus();
  const sending = pending && data?.get("status") === value;
  return (
    <button type="submit" name="status" value={value} disabled={pending} className={className}>
      {sending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : icon}
      {label}
    </button>
  );
}

/**
 * The host's buttons for one booking request. Shows only the changes the
 * server allows from the current status, and the error it returns if one
 * is refused.
 */
export default function HostBookingActions({ bookingId, status }: HostBookingActionsProps) {
  const [error, formAction] = useActionState(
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
          <DecisionButton value="ACCEPTED" icon={<CheckCircle className="w-4 h-4" aria-hidden="true" />} label="Accepter" className={ACCEPT_STYLE} />
        )}
        {canReject && (
          <DecisionButton value="REJECTED" icon={<XCircle className="w-4 h-4" aria-hidden="true" />} label="Refuser" className={REFUSE_STYLE} />
        )}
        {canConfirm && (
          <DecisionButton value="BOOKED" icon={<CheckCircle className="w-4 h-4" aria-hidden="true" />} label="Confirmer la réservation" className={ACCEPT_STYLE} />
        )}
      </div>
    </form>
  );
}
