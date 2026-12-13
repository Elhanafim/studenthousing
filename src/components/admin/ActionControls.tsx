"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import type { ActionResult } from "@/lib/actions/collector";
import { ACTION_BUTTON, ACTION_TONE, type Tone } from "./ui";

/** The answer of an admin action: a refusal in red, a success in green. */
export function Message({ state }: { state: ActionResult }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-danger">
        {state.error}
      </p>
    );
  }
  if (state.ok) {
    return (
      <p role="status" className="rounded-xl bg-mint-50 px-4 py-3 text-sm text-mint">
        {state.ok}
      </p>
    );
  }
  return null;
}

/**
 * One admin action (bound server action). While it is sent the button is disabled and
 * shows a spinner; the server's answer, success or refusal, is shown under it.
 */
export function ActionButton({
  action,
  label,
  icon,
  tone = "neutral",
  confirm,
}: {
  action: () => Promise<ActionResult>;
  label: string;
  icon?: ReactNode;
  tone?: Tone;
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionResult>(() => action(), {});
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="contents"
    >
      <button type="submit" disabled={pending} className={`${ACTION_BUTTON} ${ACTION_TONE[tone]}`}>
        {pending ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : icon}
        {label}
      </button>
      {(state.error || state.ok) && (
        <div className="basis-full">
          <Message state={state} />
        </div>
      )}
    </form>
  );
}

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn btn-primary">
      {pending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
      {label}
    </button>
  );
}

/** A form posting to a server action of the shape (previous result, form data). */
export function ActionForm({
  action,
  submitLabel,
  children,
  className = "space-y-4",
  id,
}: {
  action: (prev: ActionResult, formData: FormData) => Promise<ActionResult>;
  submitLabel: string;
  children: ReactNode;
  className?: string;
  /** Lets fields elsewhere on the page join this form (their `form` attribute). */
  id?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form id={id} action={formAction} className={className}>
      {children}
      <Message state={state} />
      <div>
        <SubmitButton label={submitLabel} />
      </div>
    </form>
  );
}
