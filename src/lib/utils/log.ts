/**
 * Makes user-supplied text (an email address, a name in a subject) safe to
 * write on one log line: without line breaks it cannot start a fake entry.
 * Pass it as an argument after a constant format string, never inside one.
 */
export function logSafe(value: unknown): string {
  return String(value).replace(/\n|\r/g, "");
}
