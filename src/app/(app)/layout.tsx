"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ImportExcel } from "@/components/ImportExcel";
import { ExportAll } from "@/components/ExportAll";
import { Logo } from "@/components/ui";

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
const MENU = [
  { href: "/no-surat", label: "No Surat & Pengajuan Dinas", icon: icon("M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6") },
  { href: "/pengajuan-dana", label: "Pengajuan Dana", icon: icon("M3 7h18v12H3zM3 11h18M7 15h3") },
  { href: "/settlement", label: "Settlement", icon: icon("M5 12l4 4L19 6M4 20h16") },
  { href: "/master", label: "Master Data", icon: icon("M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6") },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();

  async function logout() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="md:w-64 md:sticky md:top-0 md:h-screen shrink-0 bg-ink-900 text-slate-300 px-3 py-3 md:py-5 flex md:flex-col gap-2 overflow-x-auto md:overflow-visible">
        <div className="hidden md:block px-3 pb-6"><Logo /></div>
        <nav className="flex md:flex-col gap-1 md:flex-1" aria-label="Menu utama">
          {MENU.map((m) => {
            const active = path.startsWith(m.href);
            return (
              <Link key={m.href} href={m.href} aria-current={active ? "page" : undefined}
                className={`relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm whitespace-nowrap transition-colors ${active ? "bg-white/10 text-white font-medium" : "hover:bg-white/5 hover:text-white"}`}>
                {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-brand-200" />}
                {m.icon}{m.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex md:flex-col gap-1 md:border-t md:border-white/10 md:pt-3">
          <ImportExcel kind="all" label="Import semua sheet" onDone={() => {}}
            className="!bg-transparent !text-slate-300 !border-white/15 hover:!bg-white/5 hover:!text-white whitespace-nowrap md:w-full !text-left" />
          <ExportAll className="!bg-transparent !text-slate-300 !border-white/15 hover:!bg-white/5 hover:!text-white whitespace-nowrap md:w-full !text-left" />
          <button onClick={logout} className="px-3 py-2 text-sm text-left rounded-lg hover:bg-white/5 hover:text-white whitespace-nowrap">Keluar</button>
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8 min-w-0 max-w-[1600px]">{children}</main>
    </div>
  );
}
