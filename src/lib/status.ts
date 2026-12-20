// One place for how a ticket status reads to a non-technical office manager.
export const STATUS: Record<string, { label: string; cls: string }> = {
  captured: { label: "Processing", cls: "bg-line text-ink-soft" },
  needs_info: { label: "Missing info", cls: "bg-warn-soft text-warn" },
  ready: { label: "Ready to send", cls: "bg-safety-soft text-safety-dark" },
  failed: { label: "Needs you", cls: "bg-stop-soft text-stop" },
  sent: { label: "Waiting on GC", cls: "bg-line text-ink" },
  approved: { label: "Approved", cls: "bg-go-soft text-go" },
  disputed: { label: "Disputed", cls: "bg-stop-soft text-stop" },
};

export const ago = (d: Date | string) => {
  const days = Math.floor((Date.now() - +new Date(d)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};

export const when = (d: Date | string) => new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
