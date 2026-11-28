'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface WardEngineer {
  id: string;
  full_name: string;
  ward: string;
}

interface AssignModalProps {
  ticket: { id: string; title: string; area: string; urgency: number } | null;
  engineers: WardEngineer[];
  onClose: () => void;
  onAssigned: () => void;
}

export function AssignEngineerModal({
  ticket,
  engineers,
  onClose,
  onAssigned,
}: AssignModalProps) {
  const [selectedId, setSelectedId] = useState('');
  const [saving, setSaving] = useState(false);

  if (!ticket) return null;

  async function handleAssign() {
    const engineer = engineers.find((e) => e.id === selectedId);
    if (!engineer || !ticket) return;

    setSaving(true);
    const { error } = await supabase
      .from('tickets')
      .update({
        assigned_engineer_id: engineer.id,
        assigned_engineer_name: engineer.full_name,
        status: 'in_progress',
      })
      .eq('id', ticket.id);

    setSaving(false);
    if (!error) {
      onAssigned();
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-900 p-6 text-white">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">New Work — Assign Ward Engineer</h2>
          <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs text-amber-300">
            Urgency {ticket.urgency}/5
          </span>
        </div>

        <p className="mt-2 text-sm text-zinc-300">{ticket.title}</p>
        <p className="text-xs text-zinc-400">Location: {ticket.area}</p>

        <label className="mt-4 block text-sm font-medium text-zinc-300">
          Select Ward Engineer
        </label>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="mt-1 w-full rounded border border-zinc-700 bg-zinc-800 p-2 text-sm text-white"
        >
          <option value="">-- Choose an engineer --</option>
          {engineers.map((eng) => (
            <option key={eng.id} value={eng.id}>
              {eng.full_name} ({eng.ward})
            </option>
          ))}
        </select>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-zinc-600 px-4 py-1.5 text-sm text-zinc-300"
          >
            Later
          </button>
          <button
            type="button"
            disabled={!selectedId || saving}
            onClick={handleAssign}
            className="rounded bg-amber-400 px-4 py-1.5 text-sm font-medium text-black disabled:opacity-50"
          >
            {saving ? 'Assigning...' : 'Assign Work'}
          </button>
        </div>
      </div>
    </div>
  );
}