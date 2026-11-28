'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';

export function CompleteWorkForm({
  ticketId,
  onSubmitted,
}: {
  ticketId: string;
  onSubmitted: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;

    setUploading(true);
    const fileExt = file.name.split('.').pop();
    const filePath = `${ticketId}-${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
      .from('proof-photos')
      .upload(filePath, file);

    if (uploadError) {
      setUploading(false);
      alert(uploadError.message);
      return;
    }

    const { data: urlData } = supabase.storage
      .from('proof-photos')
      .getPublicUrl(filePath);

    await supabase
      .from('tickets')
      .update({
        proof_photo_url: urlData.publicUrl,
        status: 'fixed_pending_verification',
      })
      .eq('id', ticketId);

    setUploading(false);
    onSubmitted();
  }

  return (
    <form onSubmit={handleSubmitProof} className="mt-3 space-y-2">
      <input
        type="file"
        accept="image/*"
        required
        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        className="block w-full text-xs text-zinc-300"
      />
      <button
        type="submit"
        disabled={!file || uploading}
        className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-medium text-black disabled:opacity-50"
      >
        {uploading ? 'Uploading Proof...' : 'Send Completion Photo'}
      </button>
    </form>
  );
}