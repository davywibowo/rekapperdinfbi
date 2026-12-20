"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { PengajuanDana } from "@/lib/types";
import { BEBAN, downloadCsv, fmtTanggal, rupiah } from "@/lib/utils";
import { ImportExcel } from "@/components/ImportExcel";
import { Badge, Btn, Empty, Field, Stats, tableCard, MasterDatalists, Modal, PageHeader, inputCls, useMaster } from "@/components/ui";

type Person = { name: string; jumlah: string; settle: boolean };
type Form = {
  group_id: string; tgl_pengajuan: string; tgl_berangkat: string; tgl_pulang: string;
  cost_center: string; so_po_ir: string; tujuan: string; ket_dinas: string; beban: string;
  people: Person[]; oldIds: string[];
};
const empty: Form = { group_id: "", tgl_pengajuan: new Date().toISOString().slice(0, 10), tgl_berangkat: "", tgl_pulang: "", cost_center: "", so_po_ir: "", tujuan: "", ket_dinas: "", beban: "", people: [{ name: "", jumlah: "", settle: false }], oldIds: [] };

export default function PengajuanDanaPage() {
  const sb = useMemo(() => createClient(), []);
  const master = useMaster();
  const [rows, setRows] = useState<PengajuanDana[]>([]);
  const [q, setQ] = useState("");
  const [tahun, setTahun] = useState<number | "all">("all");
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const { data } = await sb.from("pengajuan_dana").select("*").order("tgl_berangkat").order("created_at").range(0, 9999);
    setRows((data as PengajuanDana[]) ?? []);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  const tahunList = [...new Set(rows.map((r) => Number(r.tgl_berangkat.slice(0, 4))))].sort((a, b) => b - a);
  const shown = rows.filter((r) =>
    (tahun === "all" || r.tgl_berangkat.startsWith(String(tahun))) &&
    (!q || [r.user_name, r.tujuan, r.ket_dinas, r.cost_center, r.so_po_ir].join(" ").toLowerCase().includes(q.toLowerCase()))
  );
  const total = shown.reduce((s, r) => s + Number(r.jumlah_dana), 0);

  function openEdit(r: PengajuanDana) {
    const grp = rows.filter((x) => x.group_id === r.group_id);
    setForm({
      group_id: r.group_id, tgl_pengajuan: r.tgl_pengajuan ?? "", tgl_berangkat: r.tgl_berangkat, tgl_pulang: r.tgl_pulang,
      cost_center: r.cost_center ?? "", so_po_ir: r.so_po_ir ?? "", tujuan: r.tujuan, ket_dinas: r.ket_dinas ?? "",
      beban: r.beban_perusahaan ?? "",
      people: grp.map((g) => ({ name: g.user_name, jumlah: String(g.jumlah_dana), settle: g.settle })),
      oldIds: grp.map((g) => g.id),
    });
    setErr("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true); setErr("");
    const gid = form.group_id || crypto.randomUUID();
    const payload = form.people.filter((p) => p.name.trim()).map((p) => ({
      group_id: gid, user_name: p.name.trim(), tgl_pengajuan: form.tgl_pengajuan || null,
      tgl_berangkat: form.tgl_berangkat, tgl_pulang: form.tgl_pulang,
      cost_center: form.cost_center || null, so_po_ir: form.so_po_ir || null,
      tujuan: form.tujuan, ket_dinas: form.ket_dinas || null,
      jumlah_dana: Number(p.jumlah || 0), beban_perusahaan: form.beban || null, settle: p.settle,
    }));
    const { error } = await sb.from("pengajuan_dana").insert(payload);
    if (error) { setSaving(false); return setErr(error.message); }
    if (form.oldIds.length) await sb.from("pengajuan_dana").delete().in("id", form.oldIds);
    setSaving(false); setForm(null); load();
  }

  async function toggleSettle(r: PengajuanDana) {
    await sb.from("pengajuan_dana").update({ settle: !r.settle }).eq("id", r.id);
    load();
  }
  async function remove(r: PengajuanDana) {
    if (!confirm(`Hapus pengajuan ${r.user_name}?`)) return;
    await sb.from("pengajuan_dana").delete().eq("id", r.id);
    load();
  }

  const setPerson = (i: number, patch: Partial<Person>) =>
    setForm((f) => f && { ...f, people: f.people.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  return (
    <>
      <PageHeader title="Pengajuan Dana" desc="Catat dana dinas yang diajukan. Jumlah dana dan status settle bisa berbeda untuk tiap orang.">
        <select className={inputCls + " !w-auto"} value={tahun} onChange={(e) => setTahun(e.target.value === "all" ? "all" : Number(e.target.value))}>
          <option value="all">Semua tahun</option>
          {tahunList.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <input className={inputCls + " !w-56"} placeholder="Cari…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Btn variant="ghost" onClick={() => downloadCsv("pengajuan-dana.csv",
          ["No","User","Tgl Pengajuan Dana","Tgl Berangkat","Tgl Pulang","Cost Center","SO/PO/IR","Tujuan","Keterangan Dinas","Jumlah Dana","Beban Perusahaan","Settle"],
          shown.map((r, i) => [i + 1, r.user_name, fmtTanggal(r.tgl_pengajuan), fmtTanggal(r.tgl_berangkat), fmtTanggal(r.tgl_pulang), r.cost_center, r.so_po_ir, r.tujuan, r.ket_dinas, r.jumlah_dana, r.beban_perusahaan, r.settle ? "Yes" : "No"]))}>Export CSV</Btn>
        <ImportExcel kind="dana" onDone={load} />
        <Btn onClick={() => { setForm({ ...empty, people: [{ name: "", jumlah: "", settle: false }] }); setErr(""); }}>Tambah pengajuan</Btn>
      </PageHeader>

      <Stats items={[
        ["Total pengajuan", `Rp ${rupiah(total) || 0}`],
        ["Jumlah data", shown.length],
        ["Belum settle", shown.filter((r) => !r.settle).length],
      ]} />
      <div className={tableCard}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600 border-b border-slate-200">
            <tr>{["No","User","Tgl Pengajuan","Tgl Berangkat","Tgl Pulang","Cost Center","SO/PO/IR","Tujuan","Ket. Dinas","Jumlah Dana","Beban","Settle",""].map((h) => <th key={h} className="px-3 py-2.5 whitespace-nowrap">{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-brand-50/50">
                <td className="px-3 py-2">{i + 1}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.user_name}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtTanggal(r.tgl_pengajuan)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtTanggal(r.tgl_berangkat)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtTanggal(r.tgl_pulang)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.cost_center}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.so_po_ir}</td>
                <td className="px-3 py-2 min-w-48">{r.tujuan}</td>
                <td className="px-3 py-2 min-w-40">{r.ket_dinas}</td>
                <td className="px-3 py-2 text-right whitespace-nowrap num">{rupiah(r.jumlah_dana)}</td>
                <td className="px-3 py-2">{r.beban_perusahaan && <Badge>{r.beban_perusahaan}</Badge>}</td>
                <td className="px-3 py-2">
                  <button onClick={() => toggleSettle(r)} title="Klik untuk ubah status" className={`px-2.5 py-0.5 rounded-md text-xs font-medium ring-1 ring-inset ${r.settle ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-amber-50 text-amber-800 ring-amber-200"}`}>{r.settle ? "Sudah settle" : "Belum settle"}</button>
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-right">
                  <button className="text-brand-700 font-medium hover:underline mr-3" onClick={() => openEdit(r)}>Edit</button>
                  <button className="text-red-600 hover:underline" onClick={() => remove(r)}>Hapus</button>
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={13}><Empty text="Belum ada pengajuan dana." action={<Btn onClick={() => { setForm({ ...empty, people: [{ name: "", jumlah: "", settle: false }] }); setErr(""); }}>Tambah pengajuan</Btn>} /></td></tr>}
          </tbody>
          {!!shown.length && <tfoot><tr className="border-t-2 border-slate-200 font-semibold bg-slate-50"><td colSpan={9} className="px-3 py-2 text-right">Total</td><td className="px-3 py-2 text-right num">{rupiah(total)}</td><td colSpan={3} /></tr></tfoot>}
        </table>
      </div>

      {form && (
        <Modal title={form.group_id ? "Edit Pengajuan Dana" : "Tambah Pengajuan Dana"} onClose={() => setForm(null)}>
          <form onSubmit={save} className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Tgl Pengajuan Dana"><input type="date" className={inputCls} value={form.tgl_pengajuan} onChange={(e) => setForm({ ...form, tgl_pengajuan: e.target.value })} /></Field>
              <Field label="Tgl Berangkat"><input type="date" required className={inputCls} value={form.tgl_berangkat} onChange={(e) => setForm({ ...form, tgl_berangkat: e.target.value, tgl_pulang: form.tgl_pulang < e.target.value ? e.target.value : form.tgl_pulang })} /></Field>
              <Field label="Tgl Pulang"><input type="date" required min={form.tgl_berangkat} className={inputCls} value={form.tgl_pulang} onChange={(e) => setForm({ ...form, tgl_pulang: e.target.value })} /></Field>
            </div>
            <Field label="Tujuan"><input required list="dl-customers" className={inputCls} value={form.tujuan} onChange={(e) => setForm({ ...form, tujuan: e.target.value })} /></Field>
            <Field label="Keterangan Dinas"><input className={inputCls} value={form.ket_dinas} onChange={(e) => setForm({ ...form, ket_dinas: e.target.value })} /></Field>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Cost Center"><input list="dl-costcenters" className={inputCls} value={form.cost_center} onChange={(e) => setForm({ ...form, cost_center: e.target.value })} /></Field>
              <Field label="SO/PO/IR"><input className={inputCls} value={form.so_po_ir} onChange={(e) => setForm({ ...form, so_po_ir: e.target.value })} /></Field>
              <Field label="Beban Perusahaan"><select className={inputCls} value={form.beban} onChange={(e) => setForm({ ...form, beban: e.target.value })}><option value="">—</option>{BEBAN.map((b) => <option key={b}>{b}</option>)}</select></Field>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1">Orang & jumlah dana (boleh beda tiap orang)</span>
              <div className="space-y-2">
                {form.people.map((p, i) => (
                  <div key={i} className="flex flex-wrap gap-2 items-center">
                    <input required placeholder={`Nama ${i + 1}`} className={inputCls + " flex-1 min-w-40"} value={p.name} onChange={(e) => setPerson(i, { name: e.target.value })} />
                    <input required type="number" min={0} placeholder="Jumlah dana (Rp)" className={inputCls + " !w-44"} value={p.jumlah} onChange={(e) => setPerson(i, { jumlah: e.target.value })} />
                    <label className="text-sm flex items-center gap-1"><input type="checkbox" checked={p.settle} onChange={(e) => setPerson(i, { settle: e.target.checked })} /> Settle</label>
                    {form.people.length > 1 && <Btn type="button" variant="danger" onClick={() => setForm({ ...form, people: form.people.filter((_, j) => j !== i) })}>Hapus</Btn>}
                  </div>
                ))}
              </div>
              <Btn type="button" variant="ghost" className="mt-2" onClick={() => setForm({ ...form, people: [...form.people, { name: "", jumlah: form.people.at(-1)?.jumlah ?? "", settle: false }] })}>Tambah orang</Btn>
            </div>

            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex gap-2 pt-2 justify-end">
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
