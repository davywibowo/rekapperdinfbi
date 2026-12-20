"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CostCenter, Customer } from "@/lib/types";
import { ImportExcel } from "@/components/ImportExcel";
import { Btn, PageHeader, inputCls } from "@/components/ui";

export default function MasterPage() {
  const sb = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<"customer" | "cc">("customer");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [ccs, setCcs] = useState<CostCenter[]>([]);
  const [q, setQ] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const c = await sb.from("customers").select("*").order("name").range(0, 4999);
    const k = await sb.from("cost_centers").select("*").order("code").range(0, 1999);
    setCustomers((c.data as Customer[]) ?? []);
    setCcs((k.data as CostCenter[]) ?? []);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    const { error } = tab === "customer"
      ? await sb.from("customers").insert({ name: a.trim().toUpperCase() })
      : await sb.from("cost_centers").insert({ code: a.trim().toUpperCase(), name: b.trim() });
    if (error) return setErr(error.code === "23505" ? "Data sudah ada." : error.message);
    setA(""); setB(""); load();
  }
  async function del(key: string | number) {
    if (!confirm("Hapus data ini?")) return;
    if (tab === "customer") await sb.from("customers").delete().eq("id", key);
    else await sb.from("cost_centers").delete().eq("code", key);
    load();
  }

  const lq = q.toLowerCase();
  const cShown = customers.filter((c) => c.name.toLowerCase().includes(lq)).slice(0, 300);
  const kShown = ccs.filter((c) => (c.code + c.name).toLowerCase().includes(lq));

  return (
    <>
      <PageHeader title="Master Data" desc="Daftar customer dan cost center. Dipakai sebagai pilihan otomatis saat mengisi form.">
        <div className="flex gap-1 bg-slate-200/70 rounded-lg p-1">
          {([["customer", `List Customer (${customers.length})`], ["cc", `Cost Center (${ccs.length})`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => { setTab(k); setQ(""); setErr(""); }} className={`px-3 py-1 rounded-md text-sm ${tab === k ? "bg-white shadow-sm font-medium" : ""}`}>{l}</button>
          ))}
        </div>
        <ImportExcel kind="master" onDone={load} />
      </PageHeader>

      <form onSubmit={add} className="flex flex-wrap gap-2 mb-3">
        <input required className={inputCls + " !w-64"} placeholder={tab === "customer" ? "Nama customer baru" : "Kode (mis. G10030)"} value={a} onChange={(e) => setA(e.target.value)} />
        {tab === "cc" && <input required className={inputCls + " !w-64"} placeholder="Nama cost center" value={b} onChange={(e) => setB(e.target.value)} />}
        <Btn>Tambah</Btn>
        <input className={inputCls + " !w-56 ml-auto"} placeholder="Cari…" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      {err && <p className="text-sm text-red-600 mb-2">{err}</p>}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600 border-b border-slate-200">
            <tr>{tab === "customer" ? <th className="px-3 py-2">Customer</th> : <><th className="px-3 py-2">Cost Center Dept.</th><th className="px-3 py-2">Cost Center Name</th></>}<th /></tr>
          </thead>
          <tbody>
            {tab === "customer" ? cShown.map((c) => (
              <tr key={c.id} className="border-t border-slate-100"><td className="px-3 py-2">{c.name}</td><td className="px-3 py-2 text-right"><button className="text-red-600 hover:underline" onClick={() => del(c.id)}>Hapus</button></td></tr>
            )) : kShown.map((c) => (
              <tr key={c.code} className="border-t border-slate-100"><td className="px-3 py-2 font-mono">{c.code}</td><td className="px-3 py-2">{c.name}</td><td className="px-3 py-2 text-right"><button className="text-red-600 hover:underline" onClick={() => del(c.code)}>Hapus</button></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {tab === "customer" && customers.length > 300 && <p className="text-xs text-slate-500 mt-2">Menampilkan 300 pertama — gunakan pencarian untuk menyaring.</p>}
    </>
  );
}
