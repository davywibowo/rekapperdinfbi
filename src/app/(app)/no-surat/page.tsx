"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SuratDinas } from "@/lib/types";
import { bulanRomawi, downloadCsv, fmtTanggal, hitungHari, pad3, tahunDari } from "@/lib/utils";
import { ImportExcel } from "@/components/ImportExcel";
import { Badge, Btn, Empty, Field, Stats, tableCard, MasterDatalists, Modal, NamaList, PageHeader, inputCls, useMaster } from "@/components/ui";

type Form = {
  group_id: string; kode: "DN" | "LN"; tgl_berangkat: string; tgl_pulang: string;
  tujuan: string; ket_dinas: string; cost_center: string; so_po_ir: string; inisial: string; names: string[];
};
const empty: Form = { group_id: "", kode: "DN", tgl_berangkat: "", tgl_pulang: "", tujuan: "", ket_dinas: "", cost_center: "", so_po_ir: "", inisial: "", names: [""] };

export default function NoSuratPage() {
  const sb = useMemo(() => createClient(), []);
  const master = useMaster();
  const [rows, setRows] = useState<SuratDinas[]>([]);
  const [tahun, setTahun] = useState<number>(new Date().getFullYear());
  const [q, setQ] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [existingNo, setExistingNo] = useState<{ tahun: number; no: number } | null>(null);
  const [nextNo, setNextNo] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const { data } = await sb.from("surat_dinas").select("*").order("tahun").order("no_urut").order("created_at").range(0, 9999);
    setRows((data as SuratDinas[]) ?? []);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  const tahunList = useMemo(() => {
    const s = new Set(rows.map((r) => r.tahun));
    s.add(new Date().getFullYear());
    return [...s].sort((a, b) => b - a);
  }, [rows]);

  const shown = rows.filter((r) =>
    r.tahun === tahun &&
    (!q || [r.user_name, r.tujuan, r.ket_dinas, r.cost_center, r.so_po_ir, r.inisial, pad3(r.no_urut)].join(" ").toLowerCase().includes(q.toLowerCase()))
  );

  // preview nomor berikutnya untuk tahun keberangkatan
  const formYear = form ? tahunDari(form.tgl_berangkat) : 0;
  useEffect(() => {
    if (!formYear) return setNextNo(null);
    sb.from("surat_dinas").select("no_urut").eq("tahun", formYear).order("no_urut", { ascending: false }).limit(1)
      .then(({ data }) => setNextNo((data?.[0]?.no_urut ?? 0) + 1));
  }, [formYear, sb, rows]);

  function openNew() { setForm({ ...empty }); setExistingNo(null); setErr(""); }
  function openEdit(r: SuratDinas) {
    const grp = rows.filter((x) => x.group_id === r.group_id);
    setForm({
      group_id: r.group_id, kode: r.kode, tgl_berangkat: r.tgl_berangkat, tgl_pulang: r.tgl_pulang,
      tujuan: r.tujuan, ket_dinas: r.ket_dinas ?? "", cost_center: r.cost_center ?? "",
      so_po_ir: r.so_po_ir ?? "", inisial: r.inisial ?? "", names: grp.map((g) => g.user_name),
    });
    setExistingNo({ tahun: r.tahun, no: r.no_urut });
    setErr("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true); setErr("");
    const names = form.names.map((n) => n.trim()).filter(Boolean);
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) {
      setSaving(false); return setErr("Ada nama yang dobel.");
    }
    const { error } = await sb.rpc("simpan_surat_dinas", { p: { ...form, users: names } });
    setSaving(false);
    if (error) return setErr(error.message);
    setForm(null);
    setTahun(tahunDari(form.tgl_berangkat));
    load();
  }

  async function removeRow(r: SuratDinas) {
    if (!confirm(`Hapus ${r.user_name} dari No. ${pad3(r.no_urut)}?`)) return;
    await sb.from("surat_dinas").delete().eq("id", r.id);
    load();
  }
  async function removeGroup() {
    if (!form?.group_id || !confirm("Hapus semua orang di nomor surat ini?")) return;
    await sb.from("surat_dinas").delete().eq("group_id", form.group_id);
    setForm(null); load();
  }

  const previewNo = existingNo && existingNo.tahun === formYear ? existingNo.no : nextNo;

  return (
    <>
      <PageHeader title="No Surat & Pengajuan Dinas" desc="Nomor surat berurutan otomatis tiap tahun. Satu perjalanan bisa dicatat untuk banyak orang dengan nomor yang sama.">
        <select className={inputCls + " !w-auto"} value={tahun} onChange={(e) => setTahun(Number(e.target.value))}>
          {tahunList.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <input className={inputCls + " !w-56"} placeholder="Cari…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Btn variant="ghost" onClick={() => downloadCsv(`no-surat-${tahun}.csv`,
          ["No","No. Surat","Bulan","Tahun","Kode","User","Tgl Keberangkatan","Tgl Kepulangan","Tujuan","Kett Dinas","Cost Center","SO/PO/IR","Lama Hari Dinas","Inisial"],
          shown.map((r, i) => [i + 1, pad3(r.no_urut), r.bulan, r.tahun, r.kode, r.user_name, fmtTanggal(r.tgl_berangkat), fmtTanggal(r.tgl_pulang), r.tujuan, r.ket_dinas, r.cost_center, r.so_po_ir, `${r.lama_hari} Hari`, r.inisial]))}>
          Export CSV
        </Btn>
        <ImportExcel kind="surat" onDone={load} />
        <Btn onClick={openNew}>Tambah perjalanan</Btn>
      </PageHeader>

      <Stats items={[
        [`Perjalanan ${tahun}`, new Set(shown.map((r) => r.group_id)).size],
        ["Jumlah orang", shown.length],
        ["Nomor terakhir", shown.length ? pad3(Math.max(...shown.map((r) => r.no_urut))) : "—"],
      ]} />
      <div className={tableCard}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600 border-b border-slate-200">
            <tr>{["No","No. Surat","Bulan","Tahun","Kode","User","Tgl Berangkat","Tgl Pulang","Tujuan","Ket. Dinas","Cost Center","SO/PO/IR","Lama","Inisial",""].map((h) => <th key={h} className="px-3 py-2.5 whitespace-nowrap">{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const first = i === 0 || shown[i - 1].group_id !== r.group_id;
              return (
              <tr key={r.id} className={`hover:bg-brand-50/50 ${first ? "border-t border-slate-200" : "border-t border-slate-100"}`}>
                <td className="px-3 py-2">{i + 1}</td>
                <td className="px-3 py-2">{first ? <span className="font-mono font-semibold text-brand-800 bg-brand-50 ring-1 ring-brand-200 rounded-md px-2 py-0.5">{pad3(r.no_urut)}</span> : <span className="text-slate-400 text-lg leading-none pl-3" title={`No. ${pad3(r.no_urut)}`}>″</span>}</td>
                <td className="px-3 py-2">{r.bulan}</td>
                <td className="px-3 py-2">{r.tahun}</td>
                <td className="px-3 py-2"><Badge tone={r.kode === "LN" ? "amber" : "blue"}>{r.kode}</Badge></td>
                <td className="px-3 py-2 whitespace-nowrap">{r.user_name}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtTanggal(r.tgl_berangkat)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtTanggal(r.tgl_pulang)}</td>
                <td className="px-3 py-2 min-w-48">{r.tujuan}</td>
                <td className="px-3 py-2 min-w-40">{r.ket_dinas}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.cost_center}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.so_po_ir}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.lama_hari} Hari</td>
                <td className="px-3 py-2">{r.inisial}</td>
                <td className="px-3 py-2 whitespace-nowrap text-right">
                  <button className="text-brand-700 font-medium hover:underline mr-3" onClick={() => openEdit(r)}>Edit</button>
                  <button className="text-red-600 hover:underline" onClick={() => removeRow(r)}>Hapus</button>
                </td>
              </tr>
            );})}
            {!shown.length && <tr><td colSpan={15}><Empty text={`Belum ada perjalanan di ${tahun}.`} action={<Btn onClick={openNew}>Tambah perjalanan</Btn>} /></td></tr>}
          </tbody>
        </table>
      </div>

      {form && (
        <Modal title={form.group_id ? "Edit Perjalanan" : "Tambah Perjalanan"} onClose={() => setForm(null)}>
          <form onSubmit={save} className="space-y-4">
            <div className="rounded-lg bg-brand-50 border border-brand-200 px-4 py-3 text-sm flex flex-wrap gap-x-6 gap-y-1">
              <span>No. Surat: <b className="font-mono">{previewNo ? pad3(previewNo) : "—"}</b></span>
              <span>Bulan: <b>{bulanRomawi(form.tgl_berangkat) || "—"}</b></span>
              <span>Tahun: <b>{formYear || "—"}</b></span>
              <span>Lama: <b>{form.tgl_berangkat && form.tgl_pulang ? `${hitungHari(form.tgl_berangkat, form.tgl_pulang)} Hari` : "—"}</b></span>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Tgl Keberangkatan"><input type="date" required className={inputCls} value={form.tgl_berangkat} onChange={(e) => setForm({ ...form, tgl_berangkat: e.target.value, tgl_pulang: form.tgl_pulang < e.target.value ? e.target.value : form.tgl_pulang })} /></Field>
              <Field label="Tgl Kepulangan"><input type="date" required min={form.tgl_berangkat} className={inputCls} value={form.tgl_pulang} onChange={(e) => setForm({ ...form, tgl_pulang: e.target.value })} /></Field>
              <Field label="Kode"><select className={inputCls} value={form.kode} onChange={(e) => setForm({ ...form, kode: e.target.value as "DN" | "LN" })}><option>DN</option><option>LN</option></select></Field>
            </div>
            <Field label="Tujuan"><input required list="dl-customers" className={inputCls} value={form.tujuan} onChange={(e) => setForm({ ...form, tujuan: e.target.value })} /></Field>
            <Field label="Keterangan Dinas"><input className={inputCls} value={form.ket_dinas} onChange={(e) => setForm({ ...form, ket_dinas: e.target.value })} /></Field>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Cost Center"><input list="dl-costcenters" className={inputCls} value={form.cost_center} onChange={(e) => setForm({ ...form, cost_center: e.target.value })} /></Field>
              <Field label="SO/PO/IR"><input className={inputCls} value={form.so_po_ir} onChange={(e) => setForm({ ...form, so_po_ir: e.target.value })} /></Field>
              <Field label="Inisial"><input className={inputCls} value={form.inisial} onChange={(e) => setForm({ ...form, inisial: e.target.value })} /></Field>
            </div>
            <Field label="Nama yang berangkat" hint="Semua nama di sini mendapat nomor surat yang sama. Kalau ada data yang berbeda, buat perjalanan terpisah.">
              <NamaList names={form.names} setNames={(names) => setForm({ ...form, names })} />
            </Field>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex gap-2 pt-2">
              {form.group_id && <Btn type="button" variant="danger" onClick={removeGroup}>Hapus semua</Btn>}
              <span className="flex-1" />
              <Btn type="button" variant="ghost" onClick={() => setForm(null)}>Batal</Btn>
              <Btn disabled={saving}>{saving ? "Menyimpan…" : "Simpan"}</Btn>
            </div>
          </form>
        </Modal>
      )}
      <MasterDatalists {...master} />
    </>
  );
}
