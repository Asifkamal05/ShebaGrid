"use client";

import { useState } from "react";
import { AssignEngineerModal } from "@/components/AssignEngineerModal";
import { CompleteWorkModal } from "@/components/CompleteWorkModal";
import { VerifyWorkModal } from "@/components/VerifyWorkModal";
import { requiresCompletionPhoto } from "@/lib/sla";
import { moveTicket } from "@/lib/store/demo";
import { pushToast } from "@/lib/store/toasts";
import type { Complaint, Role } from "@/lib/types";

interface Props {
  complaint: Complaint;
  role: Role;
  name: string;
  action: string;
  className?: string;
}

/**
 * The next-step button for a ticket. Steps that finish the work ask for a photo first, and
 * verification opens the completion photo for the executive engineer to check.
 */
export function TicketAction({ complaint, role, name, action, className }: Props) {
  const [open, setOpen] = useState<"assign" | "complete" | "verify" | null>(null);
  const actor = { role, name };

  async function moveDirectly() {
    const problem = await moveTicket(complaint.id, actor);
    if (problem) pushToast({ tone: "alert", text: problem });
  }

  function onClick() {
    if (complaint.status === "open" && role === "official") {
      setOpen("assign");
    } else if (complaint.status === "resolved" && role === "official") {
      setOpen("verify");
    } else if (
      requiresCompletionPhoto(complaint.status) &&
      (role === "engineer" || role === "senior")
    ) {
      setOpen("complete");
    } else {
      void moveDirectly();
    }
  }

  return (
    <>
      <button type="button" onClick={onClick} className={className}>
        {action}
      </button>
      {open === "assign" && <AssignEngineerModal complaint={complaint} onClose={() => setOpen(null)} />}
      {open === "complete" && (
        <CompleteWorkModal complaint={complaint} actor={actor} onClose={() => setOpen(null)} />
      )}
      {open === "verify" && (
        <VerifyWorkModal complaint={complaint} actor={actor} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
