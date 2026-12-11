import { createHash } from "node:crypto";
import { asciiDigits } from "./text";

/** +2126XXXXXXXX form of a Moroccan number, or null. */
export function normalizeMoroccanPhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let d = asciiDigits(input).replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = `+${d.slice(2)}`;
  if (d.startsWith("+212")) d = d.slice(4);
  else if (d.startsWith("212") && d.length === 12) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return /^[5-7]\d{8}$/.test(d) ? `+212${d}` : null;
}

/**
 * A one-way hash of a contact, used only to spot the same advertiser on two sites.
 * The pepper (COLLECTOR_HASH_PEPPER) keeps the hash from being reversed by trying
 * every Moroccan number.
 */
export function contactHash(phone: string | null, email?: string | null): string | null {
  const key = phone ?? (email ? email.trim().toLowerCase() : null);
  if (!key) return null;
  const pepper = process.env.COLLECTOR_HASH_PEPPER ?? process.env.AUTH_SECRET ?? "";
  return createHash("sha256").update(`${pepper}:${key}`).digest("hex");
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?:\+|00)?(?:212[\s.-]?)?0?[5-7](?:[\s.-]?\d){8}/g;

/** Removes email addresses and phone numbers from free text (logs, excerpts of private ads). */
export function redactContacts(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[téléphone]");
}
