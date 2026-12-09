import type { BookingStatus } from "@prisma/client";

/**
 * Status changes the host may make on a booking request.
 *
 * Both the guard in `updateBookingStatus` and the host's buttons read this
 * table, so the buttons never offer a change the server refuses.
 *
 * APPLICATION_SENT and PENDING_HOST_REVIEW belonged to the removed rental
 * dossier step. No new request reaches them, but older requests may still
 * hold them, so the host can still accept or refuse those.
 */
export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  INQUIRY: ["ACCEPTED", "REJECTED"],
  APPLICATION_SENT: ["ACCEPTED", "REJECTED"],
  PENDING_HOST_REVIEW: ["ACCEPTED", "REJECTED"],
  ACCEPTED: ["BOOKED"],
  REJECTED: [],
  BOOKED: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return BOOKING_TRANSITIONS[from].includes(to);
}

/** Requests still waiting for the host to accept or refuse them. */
export const AWAITING_HOST_STATUSES = (Object.keys(BOOKING_TRANSITIONS) as BookingStatus[]).filter(
  (status) => canTransition(status, "ACCEPTED"),
);
