import Link from "next/link";
import { Nav } from "./ui";

export default function OfficeLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <Link href="/office" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-7 w-7" />
            <span className="font-display text-lg font-extrabold">Tagline</span>
          </Link>
          <Nav />
        </div>
      </header>
      {children}
    </>
  );
}
