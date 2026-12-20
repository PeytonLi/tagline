"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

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

/** Keeps the dashboard live: refreshes every few seconds and pops a toast when a new tag lands. */
export function Live({ latest }: { latest: { id: string; text: string } | null }) {
  const router = useRouter();
  const seen = useRef(latest?.id);
  const [toast, setToast] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 5000);
    return () => clearInterval(t);
  }, [router]);
  useEffect(() => {
    if (!latest || latest.id === seen.current) return;
    seen.current = latest.id;
    setToast(latest);
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [latest]);
  return toast ? (
    <Link href={`/office/t/${toast.id}`} className="pop fixed right-4 bottom-4 z-20 flex max-w-sm items-center gap-3 rounded-2xl bg-ink px-5 py-4 text-white shadow-2xl">
      <span className="text-2xl">🏷️</span>
      <span>
        <b className="block">New tag from the field</b>
        <span className="text-sm text-white/80">{toast.text}</span>
      </span>
    </Link>
  ) : null;
}
