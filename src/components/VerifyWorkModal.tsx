"use client";

import { useEffect, useId, useState } from "react";
import { CheckIcon, WarningIcon } from "@/components/ui/icons";
import { CATEGORY_LABEL, formatDateTime } from "@/lib/format";
import { moveTicket } from "@/lib/store/demo";
import type { Complaint, Role } from "@/lib/types";

interface Props {
  complaint: Complaint;
  actor: { role: Role; name: string };
  onClose: () => void;
}

/** Lets the executive engineer check the completion photo and verify the finished work. */
export function VerifyWorkModal({ complaint, actor, onClose }: Props) {
  const titleId = useId();
  const checkId = useId();
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasPhoto = Boolean(complaint.proofPhoto);
  const resolvedAt = [...complaint.history]
    .reverse()
    .find((event) => event.status === "resolved")?.at;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [submitting, onClose]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (hasPhoto && !checked) {
      setError("Confirm that you have checked the completion photo.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const problem = await moveTicket(complaint.id, actor);
    setSubmitting(false);
    if (problem) {
      setError(problem);
      return;
    }
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 backdrop-blur-sm sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border-l-[6px] border-brand bg-panel p-6 shadow-lift sm:rounded-ui sm:p-8"
      >
        <p className="flex items-center gap-2 font-semibold text-brand-ink">
          <CheckIcon size={20} /> Executive engineer check
        </p>
        <h2 id={titleId} className="mt-1 text-3xl font-bold">Verify {complaint.id}</h2>
        <p className="mt-1 text-muted">
          {complaint.title} in {complaint.area}, Ward {complaint.ward}, {complaint.corporation}
        </p>

        <dl className="mt-4 divide-y divide-line border-y border-line">
          <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
            <dt className="font-semibold">Category</dt>
            <dd>{CATEGORY_LABEL[complaint.category]}</dd>
          </div>
          <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
            <dt className="font-semibold">Handled by</dt>
            <dd>{complaint.assignee ?? "Not recorded"}</dd>
          </div>
          {resolvedAt && (
            <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
              <dt className="font-semibold">Marked resolved</dt>
              <dd>{formatDateTime(resolvedAt)}</dd>
            </div>
          )}
        </dl>

        <div className="mt-5">
          <h3 className="text-xl font-bold">Completion photo</h3>
          {complaint.proofPhoto ? (
            <figure className="mt-3 max-w-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={complaint.proofPhoto}
                alt={`Completion photo for ${complaint.id}`}
                className="w-full rounded-ui border border-line"
              />
              <figcaption className="mt-1 text-sm text-muted">
                Photo submitted by the ward engineer when the work was marked resolved.
              </figcaption>
            </figure>
          ) : (
            <p className="mt-2 rounded-ui border border-line bg-wash px-4 py-3 text-sm">
              No completion photo was submitted for this ticket. Verify only if you are satisfied
              the work is complete.
            </p>
          )}
        </div>

        <form onSubmit={submit} noValidate className="mt-5 space-y-4">
          {hasPhoto && (
            <label className="flex items-start gap-3 rounded-ui border border-line bg-wash px-4 py-3">
              <input
                id={checkId}
                type="checkbox"
                checked={checked}
                onChange={(event) => {
                  setChecked(event.target.checked);
                  if (event.target.checked) setError(null);
                }}
                className="mt-1 accent-brand"
              />
              <span className="font-medium">
                I have checked the completion photo and the work looks complete.
              </span>
            </label>
          )}

          {error && (
            <p role="alert" className="flex items-start gap-2 font-medium text-signal-ink">
              <WarningIcon size={18} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-ui border-2 border-ink px-5 py-2.5 font-semibold hover:bg-ink hover:text-paper disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (hasPhoto && !checked)}
              className="inline-flex items-center gap-2 rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:opacity-60"
            >
              <CheckIcon size={18} />
              {submitting ? "Verifying..." : "Verify repair"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
