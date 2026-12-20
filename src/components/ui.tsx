"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CostCenter, Customer } from "@/lib/types";

export const inputCls =
  "w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600/40 focus:border-brand-600";

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  );
}

export function Btn({ variant = "primary", className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const v = {
    primary: "bg-brand-700 hover:bg-brand-800 text-white shadow-sm",
    ghost: "bg-white hover:bg-slate-50 text-slate-700 border border-slate-300",
    danger: "bg-white hover:bg-red-50 text-red-600 border border-red-200",
  }[variant];
  return <button {...p} className={`px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-60 transition-colors ${v} ${className}`} />;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-ink-900/50 backdrop-blur-[2px] flex items-start justify-center overflow-y-auto p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="bg-white rounded-xl w-full max-w-3xl my-8 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 rounded-t-xl">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800 text-xl leading-none" aria-label="Tutup">×</button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function PageHeader({ title, desc, children }: { title: string; desc?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
      {desc && <p className="text-sm text-slate-500 mt-1 max-w-2xl">{desc}</p>}
      {children && <div className="flex flex-wrap items-center gap-2 mt-4">{children}</div>}
    </div>
  );
}

/** Ringkasan angka di atas tabel */
export function Stats({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="grid grid-cols-2 sm:flex bg-white border border-slate-200 rounded-xl mb-4 divide-slate-200 sm:divide-x overflow-hidden">
      {items.map(([k, v]) => (
        <div key={k} className="px-5 py-3 sm:min-w-44">
          <dt className="text-xs text-slate-500">{k}</dt>
          <dd className="text-lg font-semibold text-slate-900 num">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Badge({ tone = "slate", children }: { tone?: "slate" | "green" | "amber" | "blue"; children: React.ReactNode }) {
  const t = { slate: "bg-slate-100 text-slate-700", green: "bg-emerald-50 text-emerald-800 ring-emerald-200", amber: "bg-amber-50 text-amber-800 ring-amber-200", blue: "bg-brand-50 text-brand-800 ring-brand-200" }[tone];
  return <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-medium ring-1 ring-inset ring-transparent ${t}`}>{children}</span>;
}

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={`grid place-items-center w-9 h-9 rounded-lg ${dark ? "bg-brand-700" : "bg-white/10 ring-1 ring-white/20"}`}>
        <svg viewBox="0 0 24 24" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 12l18-8-6 17-3-7z" /></svg>
      </span>
      <span className={`font-semibold leading-tight ${dark ? "text-slate-900" : "text-white"}`}>Rekap<br /><span className="font-normal text-[13px] opacity-70">Perjalanan Dinas</span></span>
    </div>
  );
}

export const tableCard = "bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto";
export const thCls = "px-3 py-2.5 whitespace-nowrap font-semibold text-xs text-slate-600";
export function Empty({ text, action }: { text: string; action?: React.ReactNode }) {
  return <div className="px-3 py-14 text-center"><p className="text-slate-500 text-sm">{text}</p>{action && <div className="mt-3">{action}</div>}</div>;
}

/** Ambil master customer & cost center untuk autocomplete */
export function useMaster() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [costCenters, setCostCenters] = useState<CostCenter[]>([]);
  useEffect(() => {
    const sb = createClient();
    sb.from("customers").select("*").order("name").range(0, 4999).then(({ data }) => setCustomers((data as Customer[]) ?? []));
    sb.from("cost_centers").select("*").order("code").range(0, 1999).then(({ data }) => setCostCenters((data as CostCenter[]) ?? []));
  }, []);
  return { customers, costCenters };
}

export function MasterDatalists({ customers, costCenters }: { customers: Customer[]; costCenters: CostCenter[] }) {
  return (
    <>
      <datalist id="dl-customers">{customers.map((c) => <option key={c.id} value={c.name} />)}</datalist>
      <datalist id="dl-costcenters">{costCenters.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</datalist>
    </>
  );
}

/** Daftar nama orang (bisa tambah/hapus baris). Dipakai oleh 3 form. */
export function NamaList({ names, setNames }: { names: string[]; setNames: (n: string[]) => void }) {
  return (
    <div className="space-y-2">
      {names.map((n, i) => (
        <div key={i} className="flex gap-2">
          <input className={inputCls} placeholder={`Nama ${i + 1}`} value={n} required
            onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} />
          {names.length > 1 && <Btn type="button" variant="danger" onClick={() => setNames(names.filter((_, j) => j !== i))}>Hapus</Btn>}
        </div>
      ))}
      <Btn type="button" variant="ghost" onClick={() => setNames([...names, ""])}>Tambah orang</Btn>
    </div>
  );
}
