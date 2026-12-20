"use client";
import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ParsedWorkbook } from "@/lib/importer";
import { fmtTanggal, pad3 } from "@/lib/utils";
import { Btn, Modal } from "./ui";

export type ImportKind = "surat" | "dana" | "settlement" | "master" | "all";
type SingleKind = Exclude<ImportKind, "all">;
type Row = Record<string, unknown>;
type Plan = {
  toInsert: Row[];            // baris baru yang akan disimpan
  skipped: number;            // baris yang sudah ada di database
  warnings: string[];
  cols: [string, string][];   // kolom preview [label, key]
  preview: Row[];
  extra?: string;
  commit: () => Promise<string | null>; // return pesan error / null
};

const LABEL: Record<ImportKind, string> = {
  all: "Semua Sheet",
  surat: "No Surat & Form Pengajuan Dinas",
  dana: "Pengajuan Dana",
  settlement: "Settlement",
  master: "List Customer & Cost Center",
};
const chunk = <T,>(a: T[], n = 200) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
// crypto.randomUUID hanya ada di HTTPS/localhost; di http://IP-lain undefined -> pakai cadangan.
const uuid = () =>
  globalThis.crypto?.randomUUID?.() ??
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
const countKeys = (keys: string[]) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());
const showDate = (k: string) => (r: Row) => fmtTanggal(r[k] as string);

export function ImportExcel({ kind, onDone, label = "Import Excel", className = "" }: { kind: ImportKind; onDone: () => void; label?: string; className?: string }) {
  const sb = useMemo(() => createClient(), []);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [done, setDone] = useState("");

  function close() {
    if (done && kind === "all") return window.location.reload();
    setOpen(false); setPlan(null); setErr(""); setDone(""); }

  async function onFile(file: File) {
    setBusy(true); setErr(""); setPlan(null); setDone("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/import/parse", { method: "POST", body: fd });
      const parsed = (await res.json()) as ParsedWorkbook & { error?: string };
      if (!res.ok) throw new Error(parsed.error ?? "Gagal membaca file.");
      setPlan(kind === "all" ? await buildAll(parsed) : await buildPlan(kind, parsed));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal membaca file.");
    }
    setBusy(false);
  }

  async function insertChunks(table: string, rows: Row[]) {
    for (const part of chunk(rows)) {
      const { error } = await sb.from(table).insert(part);
      if (error) return error.message;
    }
    return null;
  }

  async function buildAll(p: ParsedWorkbook): Promise<Plan> {
    const order: SingleKind[] = ["master", "surat", "dana", "settlement"];
    const plans: { k: SingleKind; plan: Plan }[] = [];
    const failed: string[] = [];
    for (const k of order) {
      try { plans.push({ k, plan: await buildPlan(k, p) }); } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // semua menu yang dilewati ditampilkan, supaya tidak hilang diam-diam
        failed.push(`[${LABEL[k]}] DILEWATI, tidak akan diimport: ${msg}`);
      }
    }
    if (!plans.length) throw new Error(failed[0] ?? "Tidak ada sheet yang dikenali. Pastikan nama sheet sama seperti contoh.");
    return {
      toInsert: plans.flatMap((x) => x.plan.toInsert),
      skipped: plans.reduce((n, x) => n + x.plan.skipped, 0),
      warnings: [...failed, ...plans.flatMap((x) => x.plan.warnings.map((w) => `[${LABEL[x.k]}] ${w}`))],
      cols: [["Menu", "menu"], ["Data baru", "n"], ["Sudah ada (dilewati)", "s"]],
      preview: plans.map((x) => ({ menu: LABEL[x.k], n: x.plan.toInsert.length, s: x.plan.skipped })),
      extra: "Sheet yang tidak ada di file otomatis dilewati.",
      commit: async () => {
        for (const x of plans) {
          const e = await x.plan.commit();
          if (e) return `${LABEL[x.k]}: ${e}`;
        }
        return null;
      },
    };
  }

  async function buildPlan(kind: SingleKind, p: ParsedWorkbook): Promise<Plan> {
    if (kind === "surat") {
      const src = p.surat;
      if (!src) throw new Error("Sheet 'No Surat & Form Pengajuan Dinas' tidak ditemukan di file ini.");
      const years = [...new Set(src.rows.map((r) => r.tahun))];
      const { data } = await sb.from("surat_dinas").select("group_id,no_urut,tahun,user_name").in("tahun", years);
      const existing = (data ?? []) as { group_id: string; no_urut: number; tahun: number; user_name: string }[];
      const groups = new Map<string, string>();
      existing.forEach((e) => groups.set(`${e.tahun}-${e.no_urut}`, e.group_id));
      const have = new Set(existing.map((e) => `${e.tahun}-${e.no_urut}-${e.user_name.toLowerCase()}`));
      const toInsert: Row[] = [];
      let skipped = 0;
      for (const r of src.rows) {
        if (have.has(`${r.tahun}-${r.no_urut}-${r.user_name.toLowerCase()}`)) { skipped++; continue; }
        have.add(`${r.tahun}-${r.no_urut}-${r.user_name.toLowerCase()}`);
        const key = `${r.tahun}-${r.no_urut}`;
        if (!groups.has(key)) groups.set(key, uuid());
        toInsert.push({ ...r, group_id: groups.get(key), bulan: "" });
      }
      return {
        toInsert, skipped, warnings: src.warnings,
        cols: [["No. Surat", "no"], ["Tahun", "tahun"], ["User", "user_name"], ["Berangkat", "brkt"], ["Pulang", "pulang"], ["Tujuan", "tujuan"]],
        preview: toInsert.slice(0, 8).map((r) => ({ ...r, no: pad3(r.no_urut as number), brkt: showDate("tgl_berangkat")(r), pulang: showDate("tgl_pulang")(r) })),
        extra: "Nomor surat mengikuti angka di file Excel. Orang dengan nomor & tahun yang sama otomatis digabung dalam satu perjalanan. Bulan romawi diisi otomatis dari tanggal berangkat.",
        commit: () => insertChunks("surat_dinas", toInsert),
      };
    }

    if (kind === "dana") {
      const src = p.dana;
      if (!src) throw new Error("Sheet 'Pengajuan Dana' tidak ditemukan di file ini.");
      const { data } = await sb.from("pengajuan_dana").select("user_name,tgl_berangkat,tgl_pulang,tujuan,jumlah_dana").range(0, 9999);
      const dk = (r: Row) => `${String(r.user_name).toLowerCase()}|${r.tgl_berangkat}|${r.tgl_pulang}|${r.tujuan}|${Number(r.jumlah_dana)}`;
      const inDb = countKeys(((data ?? []) as Row[]).map(dk));
      const inFile = new Map<string, number>();
      const warnings = [...src.warnings];
      const groups = new Map<string, string>();
      const toInsert: Row[] = [];
      let skipped = 0;
      for (const r of src.rows) {
        const n = inFile.get(dk(r)) ?? 0; inFile.set(dk(r), n + 1);
        if (n < (inDb.get(dk(r)) ?? 0)) { skipped++; continue; }
        if (n > 0) warnings.push(`${r.user_name} ${fmtTanggal(r.tgl_berangkat as string)}–${fmtTanggal(r.tgl_pulang as string)} (${r.tujuan}): data kembar muncul ${n + 1}x di file – tetap diimpor, cek kalau dobel`);
        const gk = [r.tgl_pengajuan, r.tgl_berangkat, r.tgl_pulang, r.tujuan, r.ket_dinas, r.cost_center, r.so_po_ir, r.beban_perusahaan].join("|");
        if (!groups.has(gk)) groups.set(gk, uuid());
        toInsert.push({ ...r, group_id: groups.get(gk) });
      }
      return {
        toInsert, skipped, warnings,
        cols: [["User", "user_name"], ["Berangkat", "brkt"], ["Pulang", "pulang"], ["Tujuan", "tujuan"], ["Jumlah Dana", "jumlah_dana"], ["Beban", "beban_perusahaan"]],
        preview: toInsert.slice(0, 8).map((r) => ({ ...r, brkt: showDate("tgl_berangkat")(r), pulang: showDate("tgl_pulang")(r) })),
        commit: () => insertChunks("pengajuan_dana", toInsert),
      };
    }

    if (kind === "settlement") {
      const src = p.settlement;
      if (!src) throw new Error("Sheet 'Settlement' tidak ditemukan di file ini.");
      const { data } = await sb.from("settlement").select("user_name,tgl_berangkat,tgl_pulang,tujuan").range(0, 9999);
      const dk = (r: Row) => `${String(r.user_name).toLowerCase()}|${r.tgl_berangkat}|${r.tgl_pulang}|${r.tujuan}`;
      const inDb = countKeys(((data ?? []) as Row[]).map(dk));
      const inFile = new Map<string, number>();
      const warnings = [...src.warnings];
      const groups = new Map<string, string>();
      const toInsert: Row[] = [];
      let skipped = 0;
      for (const r of src.rows) {
        const n = inFile.get(dk(r)) ?? 0; inFile.set(dk(r), n + 1);
        if (n < (inDb.get(dk(r)) ?? 0)) { skipped++; continue; }
        if (n > 0) warnings.push(`${r.user_name} ${fmtTanggal(r.tgl_berangkat as string)}–${fmtTanggal(r.tgl_pulang as string)} (${r.tujuan}): data kembar muncul ${n + 1}x di file – tetap diimpor, cek kalau dobel`);
        const gk = [r.tgl_berangkat, r.tgl_pulang, r.tujuan, r.ket_dinas, r.cost_center, r.so_po_ir, r.beban_perusahaan].join("|");
        if (!groups.has(gk)) groups.set(gk, uuid());
        toInsert.push({ ...r, group_id: groups.get(gk), bulan: "" });
      }
      return {
        toInsert, skipped, warnings,
        cols: [["User", "user_name"], ["Berangkat", "brkt"], ["Pulang", "pulang"], ["Tujuan", "tujuan"], ["Makan", "makan"], ["Remark", "remark"]],
        preview: toInsert.slice(0, 8).map((r) => ({ ...r, brkt: showDate("tgl_berangkat")(r), pulang: showDate("tgl_pulang")(r) })),
        extra: "Kolom Bulan dan Amount dihitung ulang otomatis dari tanggal dan rincian biaya.",
        commit: () => insertChunks("settlement", toInsert),
      };
    }

    // master: customer + cost center
    const cust = p.customers?.rows ?? [];
    const ccs = p.costCenters?.rows ?? [];
    if (!p.customers && !p.costCenters) throw new Error("Sheet 'List Customer' / 'Cost Center' tidak ditemukan di file ini.");
    const [c1, c2] = await Promise.all([
      sb.from("customers").select("name").range(0, 9999),
      sb.from("cost_centers").select("code").range(0, 9999),
    ]);
    const haveC = new Set(((c1.data ?? []) as { name: string }[]).map((x) => x.name.toUpperCase()));
    const haveK = new Set(((c2.data ?? []) as { code: string }[]).map((x) => x.code));
    const newC = cust.filter((n) => !haveC.has(n.toUpperCase()));
    const newK = ccs.filter((k) => !haveK.has(k.code));
    const updK = ccs.filter((k) => haveK.has(k.code));
    return {
      toInsert: [...newC.map((name) => ({ jenis: "Customer", kode: "", nama: name })), ...newK.map((k) => ({ jenis: "Cost Center", kode: k.code, nama: k.name }))],
      skipped: cust.length - newC.length,
      warnings: [...(p.customers?.warnings ?? []), ...(p.costCenters?.warnings ?? [])],
      cols: [["Jenis", "jenis"], ["Kode", "kode"], ["Nama", "nama"]],
      preview: [...newC.slice(0, 4).map((name) => ({ jenis: "Customer", kode: "", nama: name })), ...newK.slice(0, 4).map((k) => ({ jenis: "Cost Center", kode: k.code, nama: k.name }))],
      extra: `Customer baru: ${newC.length}. Cost center baru: ${newK.length}${updK.length ? `, nama ${updK.length} cost center yang sudah ada akan diperbarui` : ""}.`,
      commit: async () => {
        for (const part of chunk(newC.map((name) => ({ name })), 500)) {
          const { error } = await sb.from("customers").upsert(part, { onConflict: "name", ignoreDuplicates: true });
          if (error) return error.message;
        }
        for (const part of chunk(ccs, 500)) {
          const { error } = await sb.from("cost_centers").upsert(part, { onConflict: "code" });
          if (error) return error.message;
        }
        return null;
      },
    };
  }

  async function commit() {
    if (!plan) return;
    setBusy(true); setErr("");
    const e = await plan.commit();
    setBusy(false);
    if (e) return setErr(`Gagal menyimpan: ${e}`);
    setDone(`Berhasil import ${plan.toInsert.length} data.`);
    setPlan(null);
    onDone();
  }

  return (
    <>
      <Btn variant="ghost" className={className} onClick={() => setOpen(true)}>{label}</Btn>
      {open && (
        <Modal title={`Import Excel – ${LABEL[kind]}`} onClose={close}>
          <div className="space-y-4 text-sm">
            <p className="text-slate-600">
              Pilih file <b>.xlsx</b> dengan format yang sama seperti contoh (nama sheet & judul kolom sama).
              Data yang sudah ada tidak akan dobel.{" "}
              <a className="text-brand-700 underline" href="/template-import.xlsx" download>Unduh contoh format</a>
            </p>
            <input type="file" accept=".xlsx" disabled={busy}
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }}
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-700 file:px-3 file:py-2 file:text-white" />
            {busy && <p className="text-slate-500">Memproses…</p>}
            {err && <p className="text-red-600">{err}</p>}
            {done && <p className="text-emerald-700 font-medium">{done}</p>}

            {plan && (
              <div className="space-y-3">
                <div className="rounded-lg bg-brand-50 border border-brand-200 px-4 py-3">
                  Akan diimport: <b>{plan.toInsert.length}</b> data baru
                  {plan.skipped > 0 && <> · <b>{plan.skipped}</b> sudah ada (dilewati)</>}
                  {plan.extra && <p className="text-xs text-slate-600 mt-1">{plan.extra}</p>}
                </div>
                {plan.preview.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-left text-slate-500"><tr>{plan.cols.map(([l]) => <th key={l} className="px-2 py-1.5">{l}</th>)}</tr></thead>
                      <tbody>{plan.preview.map((r, i) => <tr key={i} className="border-t border-slate-100">{plan.cols.map(([l, k]) => <td key={l} className="px-2 py-1.5">{String(r[k] ?? "")}</td>)}</tr>)}</tbody>
                    </table>
                    {kind !== "all" && plan.toInsert.length > plan.preview.length && <p className="px-2 py-1.5 text-xs text-slate-500 border-t border-slate-100">…dan {plan.toInsert.length - plan.preview.length} lainnya</p>}
                  </div>
                )}
                {plan.warnings.length > 0 && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3">
                    <p className="font-medium text-amber-800 mb-1">Perhatian ({plan.warnings.length})</p>
                    <ul className="list-disc pl-5 text-xs text-amber-900 max-h-36 overflow-y-auto space-y-0.5">
                      {plan.warnings.map((w, i) => <li key={i}>{w}</li>)}
                    </ul>
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <Btn variant="ghost" onClick={close}>Batal</Btn>
                  <Btn disabled={busy || plan.toInsert.length === 0} onClick={commit}>Import {plan.toInsert.length} data</Btn>
                </div>
              </div>
            )}
            {done && <div className="flex justify-end"><Btn onClick={close}>Tutup</Btn></div>}
          </div>
        </Modal>
      )}
    </>
  );
}
