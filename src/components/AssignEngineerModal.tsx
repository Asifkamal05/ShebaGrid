"use client";

import { useEffect, useId, useState } from "react";
import { CheckIcon, WarningIcon } from "@/components/ui/icons";
import { DEMO_ACCOUNTS } from "@/lib/people";
import { listAssignableEngineers, type AssignableEngineer } from "@/lib/remote";
import { assignTicket } from "@/lib/store/demo";
import { useSession } from "@/lib/store/hooks";
import type { Complaint } from "@/lib/types";

interface Props {
  complaint: Complaint;
  onClose: () => void;
}

/**
 * The demo ward engineers who may take this complaint: same corporation and same ward, the
 * same rule as the database's assignable_engineers. An engineer with no ward set may work anywhere
 * in their corporation.
 */
function demoEngineers(complaint: Complaint): AssignableEngineer[] {
  return DEMO_ACCOUNTS.filter(
    (p) =>
      p.role === "engineer" &&
      (!p.corporation || p.corporation === complaint.corporation) &&
      (!p.ward || p.ward === complaint.ward),
  )
    .map((p) => ({
      id: p.id,
      name: p.name,
      ward: p.ward ? String(p.ward) : null,
      inWard: p.ward === complaint.ward,
    }))
    .sort((a, b) => Number(b.inWard) - Number(a.inWard));
}

/**
 * Lets the executive engineer choose which ward engineer gets a complaint. Only that engineer
 * is told, and only they can start and finish the work.
 */
export function AssignEngineerModal({ complaint, onClose }: Props) {
  const titleId = useId();
  const isAccount = useSession().account !== null;
  const [engineers, setEngineers] = useState<AssignableEngineer[] | null>(
    isAccount ? null : demoEngineers(complaint),
  );
  const [chosen, setChosen] = useState<string | null>(() => {
    if (isAccount) return null;
    const own = demoEngineers(complaint).filter((e) => e.inWard);
    return own.length === 1 ? own[0].id : null;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAccount || !complaint.dbId) return;
    let live = true;
    listAssignableEngineers(complaint.dbId)
      .then((list) => {
        if (!live) return;
        setEngineers(list);
        // Pre-select when only one engineer works in this ward.
        const own = list.filter((e) => e.inWard);
        if (own.length === 1) setChosen(own[0].id);
      })
      .catch((err: unknown) => {
        if (!live) return;
        setEngineers([]);
        setError(err instanceof Error ? err.message : "The engineers could not be loaded.");
      });
    return () => {
      live = false;
    };
  }, [isAccount, complaint.dbId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  const list = isAccount && !complaint.dbId ? [] : engineers;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const engineer = list?.find((e) => e.id === chosen);
    if (!engineer) {
      setError("Choose an engineer first.");
      return;
    }
    setSaving(true);
    setError(null);
    const problem = await assignTicket(complaint.id, {
      id: isAccount ? engineer.id : null,
      name: engineer.name,
    });
    setSaving(false);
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
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border-l-[6px] border-brand bg-panel p-6 shadow-lift sm:rounded-ui sm:p-8"
      >
        <p className="font-semibold text-brand-ink">Assign engineer</p>
        <h2 id={titleId} className="mt-1 text-3xl font-bold">{complaint.id}</h2>
        <p className="mt-1 text-muted">
          {complaint.title} in {complaint.area}, Ward {complaint.ward}, {complaint.corporation}
        </p>

        <form onSubmit={submit} noValidate className="mt-5 space-y-4">
          <p>Choose who will do this repair. Only they will see it as their work and be notified.</p>

          {list === null ? (
            <p className="text-muted" role="status">
              Loading engineers…
            </p>
          ) : list.length === 0 ? (
            <p className="text-muted">
              No ward engineer is set up for Ward {complaint.ward}, {complaint.corporation} yet.
            </p>
          ) : (
            <fieldset>
              <legend className="sr-only">Engineers</legend>
              <ul className="space-y-2">
                {list.map((e) => (
                  <li key={e.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-ui border-2 border-line px-4 py-3 hover:border-brand-ink has-[:checked]:border-brand-ink has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-ink">
                      <input
                        type="radio"
                        name="engineer"
                        value={e.id}
                        checked={chosen === e.id}
                        onChange={() => setChosen(e.id)}
                        className="size-4 accent-brand"
                      />
                      <span className="font-semibold">{e.name}</span>
                      <span className="ml-auto text-sm text-muted">
                        {e.inWard ? `Ward ${e.ward} engineer` : e.ward ? `Ward ${e.ward}` : "Any ward"}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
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
              disabled={saving}
              className="rounded-ui border-2 border-ink px-5 py-2.5 font-semibold hover:bg-ink hover:text-paper disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !chosen}
              className="inline-flex items-center gap-2 rounded-ui bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-deep disabled:opacity-60"
            >
              <CheckIcon size={18} />
              {saving ? "Assigning…" : "Assign"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
