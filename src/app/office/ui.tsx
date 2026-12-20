"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export function CopyLink({ path, label = "Copy link" }: { path: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={async () => {
        await navigator.clipboard.writeText(new URL(path, location.origin).toString());
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
      className="btn-quiet px-3 py-1.5 text-sm"
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

export function Nav() {
  const path = usePathname();
  const tab = (href: string, label: string, active: boolean) => (
    <Link href={href} className={`rounded-full px-4 py-2 text-sm font-semibold transition ${active ? "bg-ink text-white" : "text-ink-soft hover:bg-card"}`}>
      {label}
    </Link>
  );
  return (
    <nav className="flex items-center gap-1">
      {tab("/office", "Change orders", !path.startsWith("/office/settings"))}
      {tab("/office/settings", "Settings", path.startsWith("/office/settings"))}
    </nav>
  );
}
