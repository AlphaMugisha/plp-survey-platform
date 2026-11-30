"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionResult } from "@/app/admin/surveys/actions";
import { cn } from "@/lib/utils";

/**
 * Delete one submitted application.
 *
 * Deleting somebody's own words cannot be undone, so the control states
 * plainly what goes and asks for the applicant's email to be typed before the
 * button does anything. That is deliberately more friction than a yes/no
 * dialog: a confirm dialog is dismissed reflexively, typing an address is not.
 */
export function DeleteResponse({
  responseId,
  email,
  fullName,
  answerCount,
  canManage,
  onDelete,
}: {
  responseId: string;
  email: string;
  fullName: string;
  /** How many answers go with it. Shown so the cost is visible up front. */
  answerCount: number;
  canManage: boolean;
  onDelete: (formData: FormData) => Promise<ActionResult>;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [result, setResult] = React.useState<ActionResult | null>(null);

  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  if (!canManage) return null;

  async function run() {
    setPending(true);
    setResult(null);
    try {
      const formData = new FormData();
      formData.set("responseId", responseId);
      formData.set("confirmEmail", typed);

      const res = await onDelete(formData);
      setResult(res);

      if (res.ok) {
        // The application no longer exists, so staying on its page would 404
        // on the next navigation. Go back to the list, which now excludes it.
        router.push("/admin/responses");
        router.refresh();
      }
    } catch (error) {
      setResult({
        ok: false,
        error: error instanceof Error ? error.message : "Something went wrong.",
      });
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <div className="space-y-3">
        {result && !result.ok && <Feedback result={result} />}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
          className="border-destructive/30 text-destructive hover:border-destructive/50 hover:bg-destructive-soft"
        >
          <Trash2 aria-hidden="true" />
          Delete application
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-destructive/30 bg-destructive-soft p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.9375rem] font-semibold text-destructive">
            Delete this application permanently?
          </p>
          <p className="mt-1.5 text-[0.875rem] leading-relaxed text-ink-soft">
            {fullName === "Not provided" ? "This application" : fullName} and{" "}
            {answerCount} {answerCount === 1 ? "answer" : "answers"} will be removed. This
            cannot be undone, and the applicant is not told.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0"
          onClick={() => {
            setOpen(false);
            setTyped("");
            setResult(null);
          }}
        >
          <X aria-hidden="true" />
          Cancel
        </Button>
      </div>

      <div className="mt-4 max-w-sm">
        <Label htmlFor="confirm-email" className="text-[0.8125rem] font-medium">
          Type <span className="font-semibold text-destructive">{email}</span> to confirm
        </Label>
        <Input
          id="confirm-email"
          value={typed}
          autoComplete="off"
          spellCheck={false}
          disabled={pending}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={email}
          className="mt-2"
        />
      </div>

      {result && !result.ok && (
        <div className="mt-4">
          <Feedback result={result} />
        </div>
      )}

      <Button
        type="button"
        size="sm"
        disabled={!matches || pending}
        onClick={run}
        className={cn(
          "mt-4 bg-destructive text-white hover:bg-destructive/90",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        <Trash2 aria-hidden="true" />
        {pending ? "Deleting…" : "Delete permanently"}
      </Button>
    </div>
  );
}

function Feedback({ result }: { result: ActionResult }) {
  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-2 text-[0.875rem] leading-relaxed",
        result.ok ? "text-plp-800" : "text-destructive",
      )}
    >
      {result.ok ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      ) : (
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      )}
      {result.ok ? result.message : result.error}
    </p>
  );
}
