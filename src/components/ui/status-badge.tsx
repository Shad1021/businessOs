const TONES: Record<string, string> = {
  DRAFT: "", SENT: "badge-accent", ISSUED: "badge-accent", ACCEPTED: "badge-success", PAID: "badge-success",
  PARTIALLY_PAID: "badge-warning", OVERDUE: "badge-danger", REJECTED: "badge-danger", EXPIRED: "", CANCELLED: "", VOID: "",
  RECORDED: "badge-success", VOIDED: "", PENDING: "badge-warning", APPROVED: "badge-success",
  OPEN: "badge-accent", RESOLVED: "badge-success", ARCHIVED: "", ACTIVE: "badge-success",
  NEW: "badge-accent", CONTACTED: "", QUALIFIED: "badge-accent", PROPOSAL: "badge-warning", WON: "badge-success", LOST: "",
  HIGH: "badge-danger", MEDIUM: "badge-warning", LOW: "", COMPLETED: "badge-success", FAILED: "badge-danger",
  PROCESSING: "badge-accent", UNSUPPORTED: "", DONE: "badge-success", SUCCEEDED: "badge-success", SKIPPED: "", RUNNING: "badge-accent",
  NOT_CONFIGURED: "badge-warning", QUEUED: "badge-accent", PENDING_PAYMENT: "badge-warning", PAST_DUE: "badge-danger",
};

export function statusLabel(status: string) {
  return status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " ");
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <span className={`badge ${TONES[status] ?? ""}`}>{label ?? statusLabel(status)}</span>;
}
