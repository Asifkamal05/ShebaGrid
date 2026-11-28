'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';

interface VerifyModalProps {
  ticket: {
    id: string;
    title: string;
    assigned_engineer_name?: string;
    proof_photo_url?: string;
  } | null;
  onClose: () => void;
  onUpdated: () => void;
}

export function VerifyWorkModal({ ticket, onClose, onUpdated }: VerifyModalProps) {
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!ticket) return null;

  async function handleDecision(approved: boolean) {
    if (!ticket) return;
    setSubmitting(true);

    await supabase
      .from('tickets')
      .update({
        status: approved ? 'verified' : 'in_progress',
        verification_notes: notes || null,
      })
      .eq('id', ticket.id);

    setSubmitting(false);
    onUpdated();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-lg border border-zinc-700 bg-zinc-900 p-6 text-white">
        <h2 className="text-lg font-semibold">Verify Completed Work</h2>
        <p className="mt-1 text-sm text-zinc-300">{ticket.title}</p>
        <p className="text-xs text-zinc-400">
          Submitted by: {ticket.assigned_engineer_name ?? 'Ward Engineer'}
        </p>

        {ticket.proof_photo_url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={ticket.proof_photo_url}
              alt="Completion proof"
              className="mt-4 max-h-64 w-full rounded border border-zinc-700 object-cover"
            />
          </>
        ) : (
          <p className="mt-4 text-sm text-amber-400">No proof photo attached.</p>
        )}

        <textarea
          placeholder="Optional verification notes or reason for rejection..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="mt-4 w-full rounded border border-zinc-700 bg-zinc-800 p-2 text-sm text-white"
        />

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-zinc-600 px-3 py-1.5 text-sm text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDecision(false)}
            className="rounded bg-red-500/80 px-3 py-1.5 text-sm font-medium text-white"
          >
            Reject (Send Back)
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleDecision(true)}
            className="rounded bg-emerald-400 px-4 py-1.5 text-sm font-medium text-black"
          >
            Verify Done
          </button>
        </div>
      </div>
    </div>
  );
}