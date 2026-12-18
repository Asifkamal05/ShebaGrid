"use client";

import { useEffect, useId, useState } from "react";
import { CameraIcon, CheckIcon, WarningIcon } from "@/components/ui/icons";
import { shrinkPhoto } from "@/lib/photo";
import { moveTicket } from "@/lib/store/demo";
import type { Complaint, Role } from "@/lib/types";

interface Props {
  complaint: Complaint;
  actor: { role: Role; name: string };
  onClose: () => void;
}

/** Asks the engineer for the mandatory photo of the finished work before resolving a ticket. */
export function CompleteWorkModal({ complaint, actor, onClose }: Props) {
  const titleId = useId();
  const photoId = useId();
  const [photo, setPhoto] = useState<{ url: string; name: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = reading || submitting;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      const url = await shrinkPhoto(file);
      setPhoto({ url, name: file.name });
    } catch {
      setPhoto(null);
      setError("That file could not be read as a photo. Try a JPG or PNG.");
    } finally {
      setReading(false);
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!photo) {
      setError("A completion photo is required before this ticket can be marked resolved.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const problem = await moveTicket(complaint.id, actor, photo.url);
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
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border-l-[6px] border-brand bg-panel p-6 shadow-lift sm:rounded-ui sm:p-8"
      >
        <p className="flex items-center gap-2 font-semibold text-brand-ink">
          <CameraIcon size={20} /> Completion photo
        </p>
        <h2 id={titleId} className="mt-1 text-3xl font-bold">{complaint.id}</h2>
        <p className="mt-1 text-muted">
          {complaint.title} in {complaint.area}, Ward {complaint.ward}, {complaint.corporation}
        </p>

        <form onSubmit={submit} noValidate className="mt-5 space-y-4">
          <p>
            Attach a photo of the finished work before marking this ticket resolved. The executive
            engineer will check this photo before the ticket is verified.
          </p>

          <div>
            <label
              htmlFor={photoId}
              className="flex cursor-pointer items-center justify-center gap-3 rounded-ui border-2 border-dashed border-ink/50 bg-paper px-4 py-5 text-center hover:border-brand-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-ink"
            >
              <CameraIcon size={22} />
              <span className="font-semibold">{photo ? "Choose a different photo" : "Take or choose a photo"}</span>
              <input
                id={photoId}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  void chooseFile(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
            <p className="mt-1 text-sm text-muted">Required. The photo is saved with the ticket.</p>
          </div>

          {photo && (
            <div className="max-w-xs">
              <div className="overflow-hidden rounded-ui border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.url}
                  alt="Preview of the completion photo"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
              <p className="mt-1 truncate text-sm text-muted">{photo.name}</p>
            </div>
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
              disabled={busy}
              className="rounded-ui border-2 border-ink px-5 py-2.5 font-semibold hover:bg-ink hover:text-paper disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !photo}
              className="inline-flex items-center gap-2 rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:opacity-60"
            >
              <CheckIcon size={18} />
              {reading ? "Reading photo..." : submitting ? "Submitting photo..." : "Mark resolved"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
