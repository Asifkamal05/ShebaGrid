"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { WarningIcon } from "@/components/ui/icons";
import type { DuplicateInfo, DuplicateMatch } from "@/lib/duplicate-detection";
import { CATEGORY_LABEL, formatDateTime, formatDistance } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/sla";

interface Props {
  info: DuplicateInfo;
  onClose: () => void;
}

function Details({ match }: { match: DuplicateMatch }) {
  return (
    <dl className="divide-y divide-line border-y border-line">
      <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
        <dt className="font-semibold">Existing ticket</dt>
        <dd>
          <span className="plate">{match.ticket}</span>
        </dd>
      </div>
      <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
        <dt className="font-semibold">Category</dt>
        <dd>{CATEGORY_LABEL[match.category]}</dd>
      </div>
      <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
        <dt className="font-semibold">Reported</dt>
        <dd>{formatDateTime(match.reportedAt)}</dd>
      </div>
      <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
        <dt className="font-semibold">Status</dt>
        <dd>{STATUS_LABEL[match.status]}</dd>
      </div>
      {match.distance !== null && (
        <div className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
          <dt className="font-semibold">Distance</dt>
          <dd>{formatDistance(match.distance)} from your spot</dd>
        </div>
      )}
    </dl>
  );
}

function ViewReport({ match, onClose }: { match: DuplicateMatch; onClose: () => void }) {
  if (match.viewable) {
    return (
      <Link
        href={`/complaints/${match.ticket}`}
        onClick={onClose}
        className="inline-flex items-center justify-center rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep"
      >
        View existing report
      </Link>
    );
  }
  return (
    <div className="rounded-ui border border-line bg-wash px-4 py-3 text-sm">
      <p className="font-semibold">This report belongs to another resident.</p>
      <p className="mt-1 text-muted">
        You cannot open their complaint. Our team is already handling it, so please wait for updates
        instead of filing a new one.
      </p>
    </div>
  );
}

/** The duplicate warning: a half-screen panel on desktop, a bottom sheet on mobile. */
export function DuplicateWarning({ info, onClose }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const { photo, location, primary } = info;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sameTicket = photo !== null && location !== null && photo.ticket === location.ticket;
  const alsoMatched: DuplicateMatch[] = [];
  if (photo && photo.ticket !== primary.ticket) alsoMatched.push(photo);
  if (location && location.ticket !== primary.ticket) alsoMatched.push(location);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 backdrop-blur-sm sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="duplicate-title"
        aria-describedby="duplicate-message"
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border-l-[6px] border-survey bg-panel shadow-lift sm:w-1/2 sm:max-w-2xl sm:rounded-ui sm:border-l-[8px]"
      >
        <div className="p-6 sm:p-8">
          <p className="flex items-center gap-2 font-semibold text-survey-ink">
            <WarningIcon size={22} /> Already reported
          </p>
          <h2 id="duplicate-title" className="mt-1 text-3xl font-bold sm:text-4xl">
            Duplicate report detected!
          </h2>

          <div id="duplicate-message" className="mt-4 space-y-2">
            {photo && (
              <p className="text-lg">
                Another citizen has already submitted a report with the same photograph.
              </p>
            )}
            {location && (
              <p className="text-lg">
                A report about this location has already been submitted within 20 metres.
              </p>
            )}
            <p className="rounded-ui bg-survey-soft px-4 py-3 text-base">
              Someone has already reported this problem. Our team is aware of the issue and is working
              on it. Please wait for further updates instead of submitting another report.
            </p>
            <p lang="bn" className="text-base text-muted">
              এই সমস্যাটি সম্পর্কে ইতিমধ্যে একজন নাগরিক অভিযোগ জমা দিয়েছেন। আমাদের টিম বিষয়টি সম্পর্কে
              অবগত রয়েছে এবং সমাধানের কাজ করছে। অনুগ্রহ করে নতুন করে অভিযোগ জমা না দিয়ে পরবর্তী
              আপডেটের জন্য অপেক্ষা করুন।
            </p>
          </div>

          <div className="mt-5">
            <Details match={primary} />
          </div>

          {sameTicket && (
            <p className="mt-3 text-sm text-muted">
              The same report matched both the photograph and the location.
            </p>
          )}

          {alsoMatched.length > 0 && (
            <div className="mt-4 rounded-ui border border-line bg-wash p-4">
              <p className="font-semibold">Another report also matched</p>
              <ul className="mt-2 space-y-2 text-sm">
                {alsoMatched.map((match) => (
                  <li key={match.ticket} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="plate">{match.ticket}</span>
                    <span>
                      {CATEGORY_LABEL[match.category]}, {STATUS_LABEL[match.status].toLowerCase()}
                      {match.distance !== null && `, ${formatDistance(match.distance)} away`}.
                    </span>
                    {match.viewable && (
                      <Link
                        href={`/complaints/${match.ticket}`}
                        onClick={onClose}
                        className="font-semibold text-brand-ink underline underline-offset-4"
                      >
                        Open
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3">
            <ViewReport match={primary} onClose={onClose} />
            <button
              type="button"
              onClick={onClose}
              autoFocus
              className="rounded-ui border-2 border-ink px-5 py-2.5 font-semibold hover:bg-ink hover:text-paper"
            >
              Go back
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
