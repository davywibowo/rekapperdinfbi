"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Settlement } from "@/lib/types";
import { BEBAN, bulanIndonesia, downloadCsv, fmtTanggal, hitungHari, rupiah } from "@/lib/utils";
import { ImportExcel } from "@/components/ImportExcel";
import { Badge, Btn, Empty, Field, Stats, tableCard, MasterDatalists, Modal, PageHeader, inputCls, useMaster } from "@/components/ui";

const COST_FIELDS = [
  ["tiket_hotel", "Tiket / Hotel"],
  ["makan", "Makan"],
  ["biaya_pengganti", "Biaya Pengganti Dinas"],
  ["komunikasi", "Komunikasi"],
  ["transportasi", "Transportasi (Bensin & Tol)"],
  ["lain_lain", "Biaya Lain-lain"],
] as const;
type CostKey = (typeof COST_FIELDS)[number][0];

type Person = { name: string; est: string; actual: string; lain_lain_ket: string } & Record<CostKey, string>;
const newPerson = (): Person => ({ name: "", est: "", actual: "", lain_lain_ket: "", tiket_hotel: "", makan: "", biaya_pengganti: "", komunikasi: "", transportasi: "", lain_lain: "" });
const sum = (p: Person) => COST_FIELDS.reduce((s, [k]) => s + Number(p[k] || 0), 0);

type Form = {
  group_id: string; tgl_berangkat: string; tgl_pulang: string; so_po_ir: string; beban: string;
  cost_center: string; tujuan: string; ket_dinas: string; remark: string; tgl_settle: string;
  people: Person[]; oldIds: string[];
};
const empty: Form = { group_id: "", tgl_berangkat: "", tgl_pulang: "", so_po_ir: "", beban: "", cost_center: "", tujuan: "", ket_dinas: "", remark: "", tgl_settle: "", people: [newPerson()], oldIds: [] };

export default function SettlementPage() {
  const sb = useMemo(() => createClient(), []);
  const master = useMaster();
  const [rows, setRows] = useState<Settlement[]>([]);
  const [q, setQ] = useState("");
  const [tahun, setTahun] = useState<number | "all">("all");
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const { data } = await sb.from("settlement").select("*").order("tgl_berangkat").order("created_at").range(0, 9999);
    setRows((data as Settlement[]) ?? []);
  }, [sb]);
  useEffect(() => { load(); }, [load]);

  const tahunList = [...new Set(rows.map((r) => Number(r.tgl_berangkat.slice(0, 4))))].sort((a, b) => b - a);
  const shown = rows.filter((r) =>
    (tahun === "all" || r.tgl_berangkat.startsWith(String(tahun))) &&
    (!q || [r.user_name, r.tujuan, r.ket_dinas, r.cost_center, r.so_po_ir, r.bulan].join(" ").toLowerCase().includes(q.toLowerCase()))
  );
  const total = shown.reduce((s, r) => s + Number(r.amount), 0);

  function openEdit(r: Settlement) {
    const grp = rows.filter((x) => x.group_id === r.group_id);
    setForm({
      group_id: r.group_id, tgl_berangkat: r.tgl_berangkat, tgl_pulang: r.tgl_pulang, so_po_ir: r.so_po_ir ?? "",
      beban: r.beban_perusahaan ?? "", cost_center: r.cost_center ?? "", tujuan: r.tujuan, ket_dinas: r.ket_dinas ?? "",
      remark: r.remark ?? "", tgl_settle: r.tgl_settle ?? "",
      people: grp.map((g) => ({
        name: g.user_name, est: g.est_hari?.toString() ?? "", actual: g.actual_hari?.toString() ?? "", lain_lain_ket: g.lain_lain_ket ?? "",
        tiket_hotel: String(g.tiket_hotel || ""), makan: String(g.makan || ""), biaya_pengganti: String(g.biaya_pengganti || ""),
        komunikasi: String(g.komunikasi || ""), transportasi: String(g.transportasi || ""), lain_lain: String(g.lain_lain || ""),
      })),
      oldIds: grp.map((g) => g.id),
    });
    setErr("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true); setErr("");
    const gid = form.group_id || crypto.randomUUID();
    const hari = hitungHari(form.tgl_berangkat, form.tgl_pulang);
    const payload = form.people.filter((p) => p.name.trim()).map((p) => ({
      group_id: gid, bulan: bulanIndonesia(form.tgl_berangkat),
      tgl_berangkat: form.tgl_berangkat, tgl_pulang: form.tgl_pulang,
      so_po_ir: form.so_po_ir || null, beban_perusahaan: form.beban || null, cost_center: form.cost_center || null,
      tujuan: form.tujuan, user_name: p.name.trim(), ket_dinas: form.ket_dinas || null,
      est_hari: p.est ? Number(p.est) : hari, actual_hari: p.actual ? Number(p.actual) : hari,
      ...Object.fromEntries(COST_FIELDS.map(([k]) => [k, Number(p[k] || 0)])),
      lain_lain_ket: p.lain_lain_ket || null, remark: form.remark || null, tgl_settle: form.tgl_settle || null,
    }));
    const { error } = await sb.from("settlement").insert(payload);
    if (error) { setSaving(false); return setErr(error.message); }
    if (form.oldIds.length) await sb.from("settlement").delete().in("id", form.oldIds);
    setSaving(false); setForm(null); load();
  }

  async function remove(r: Settlement) {
    if (!confirm(`Hapus settlement ${r.user_name}?`)) return;
    await sb.from("settlement").delete().eq("id", r.id);
    load();
  }

  const setPerson = (i: number, patch: Partial<Person>) =>
    setForm((f) => f && { ...f, people: f.people.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  const heads = ["Bulan","Tgl Brkt","Tgl Pulang","SO/PO/IR","Beban","Cost Center","Tujuan (Customer)","User","Ket. Dinas","Est. Hari","Actual Hari","Tiket/Hotel","Makan","Biaya Pengganti","Komunikasi","Transportasi","Lain-lain","Amount (Rp)","Remark","Tgl Settle",""];

  return (
    <>
      <PageHeader title="Settlement" desc="Rincian biaya aktual perjalanan dinas. Bulan dan total amount dihitung otomatis.">
        <select className={inputCls + " !w-auto"} value={tahun} onChange={(e) => setTahun(e.target.value === "all" ? "all" : Number(e.target.value))}>
          <option value="all">Semua tahun</option>
          {tahunList.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <input className={inputCls + " !w-56"} placeholder="Cari…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Btn variant="ghost" onClick={() => downloadCsv("settlement.csv", heads.slice(0, -1),
          shown.map((r) => [r.bulan, fmtTanggal(r.tgl_berangkat), fmtTanggal(r.tgl_pulang), r.so_po_ir, r.beban_perusahaan, r.cost_center, r.tujuan, r.user_name, r.ket_dinas, `${r.est_hari ?? ""} Hari`, `${r.actual_hari ?? ""} Hari`, r.tiket_hotel, r.makan, r.biaya_pengganti, r.komunikasi, r.transportasi, r.lain_lain, r.amount, r.remark, fmtTanggal(r.tgl_settle)]))}>Export CSV</Btn>
        <ImportExcel kind="settlement" onDone={load} />
        <Btn onClick={() => { setForm({ ...empty, people: [newPerson()] }); setErr(""); }}>Tambah settlement</Btn>
      </PageHeader>

      <Stats items={[
        ["Total amount", `Rp ${rupiah(total) || 0}`],
        ["Jumlah data", shown.length],
        ["Sudah ada tgl settle", shown.filter((r) => r.tgl_settle).length],
      ]} />
      <div className={tableCard}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600 border-b border-slate-200">
            <tr>{heads.map((h) => <th key={h} className="px-3 py-2.5 whitespace-nowrap">{h}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 hover:bg-brand-50/50">
                <td className="px-3 py-2">{r.bulan}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtTanggal(r.tgl_berangkat)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtTanggal(r.tgl_pulang)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.so_po_ir}</td>
                <td className="px-3 py-2">{r.beban_perusahaan && <Badge>{r.beban_perusahaan}</Badge>}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.cost_center}</td>
                <td className="px-3 py-2 min-w-48">{r.tujuan}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.user_name}</td>
                <td className="px-3 py-2 min-w-40">{r.ket_dinas}</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.est_hari} Hari</td>
                <td className="px-3 py-2 whitespace-nowrap">{r.actual_hari} Hari</td>
                {[r.tiket_hotel, r.makan, r.biaya_pengganti, r.komunikasi, r.transportasi, r.lain_lain].map((v, i) => <td key={i} className="px-3 py-2 text-right whitespace-nowrap num">{Number(v) ? rupiah(v) : ""}</td>)}
                <td className="px-3 py-2 text-right font-semibold whitespace-nowrap num">{rupiah(r.amount)}</td>
                <td className="px-3 py-2">{r.remark && <Badge tone={r.remark === "Instalasi" ? "amber" : "blue"}>{r.remark}</Badge>}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmtTanggal(r.tgl_settle)}</td>
                <td className="px-3 py-2 whitespace-nowrap text-right">
                  <button className="text-brand-700 font-medium hover:underline mr-3" onClick={() => openEdit(r)}>Edit</button>
                  <button className="text-red-600 hover:underline" onClick={() => remove(r)}>Hapus</button>
                </td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={heads.length}><Empty text="Belum ada settlement." action={<Btn onClick={() => { setForm({ ...empty, people: [newPerson()] }); setErr(""); }}>Tambah settlement</Btn>} /></td></tr>}
          </tbody>
          {!!shown.length && <tfoot><tr className="border-t-2 border-slate-200 font-semibold bg-slate-50"><td colSpan={17} className="px-3 py-2 text-right">Total</td><td className="px-3 py-2 text-right num">{rupiah(total)}</td><td colSpan={3} /></tr></tfoot>}
        </table>
      </div>

      {form && (
        <Modal title={form.group_id ? "Edit Settlement" : "Tambah Settlement"} onClose={() => setForm(null)}>
          <form onSubmit={save} className="space-y-4">
            <div className="rounded-lg bg-brand-50 border border-brand-200 px-4 py-3 text-sm flex flex-wrap gap-x-6">
              <span>Bulan: <b>{bulanIndonesia(form.tgl_berangkat) || "—"}</b></span>
              <span>Lama dinas: <b>{form.tgl_berangkat && form.tgl_pulang ? `${hitungHari(form.tgl_berangkat, form.tgl_pulang)} Hari` : "—"}</b></span>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Tanggal Berangkat"><input type="date" required className={inputCls} value={form.tgl_berangkat} onChange={(e) => setForm({ ...form, tgl_berangkat: e.target.value, tgl_pulang: form.tgl_pulang < e.target.value ? e.target.value : form.tgl_pulang })} /></Field>
              <Field label="Tgl Kepulangan"><input type="date" required min={form.tgl_berangkat} className={inputCls} value={form.tgl_pulang} onChange={(e) => setForm({ ...form, tgl_pulang: e.target.value })} /></Field>
              <Field label="Tgl Settle"><input type="date" className={inputCls} value={form.tgl_settle} onChange={(e) => setForm({ ...form, tgl_settle: e.target.value })} /></Field>
            </div>
            <Field label="Tujuan (Customer)"><input required list="dl-customers" className={inputCls} value={form.tujuan} onChange={(e) => setForm({ ...form, tujuan: e.target.value })} /></Field>
            <Field label="Keterangan Dinas"><input className={inputCls} value={form.ket_dinas} onChange={(e) => setForm({ ...form, ket_dinas: e.target.value })} /></Field>
            <div className="grid sm:grid-cols-4 gap-3">
              <Field label="SO/PO/IR Number"><input className={inputCls} value={form.so_po_ir} onChange={(e) => setForm({ ...form, so_po_ir: e.target.value })} /></Field>
              <Field label="Beban Perusahaan"><select className={inputCls} value={form.beban} onChange={(e) => setForm({ ...form, beban: e.target.value })}><option value="">—</option>{BEBAN.map((b) => <option key={b}>{b}</option>)}</select></Field>
              <Field label="Cost Center"><input list="dl-costcenters" className={inputCls} value={form.cost_center} onChange={(e) => setForm({ ...form, cost_center: e.target.value })} /></Field>
              <Field label="Remark"><select className={inputCls} value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })}><option value="">—</option><option>Operational</option><option>Instalasi</option></select></Field>
            </div>

            <div className="space-y-3">
              <span className="block text-xs font-medium text-slate-600">Orang & biaya (boleh beda tiap orang)</span>
              {form.people.map((p, i) => (
                <div key={i} className="border border-slate-200 rounded-lg p-3 space-y-3 bg-slate-50">
                  <div className="flex flex-wrap gap-2">
                    <input required placeholder={`Nama ${i + 1}`} className={inputCls + " flex-1 min-w-40"} value={p.name} onChange={(e) => setPerson(i, { name: e.target.value })} />
                    <input type="number" min={0} placeholder="Est. hari" className={inputCls + " !w-28"} value={p.est} onChange={(e) => setPerson(i, { est: e.target.value })} />
                    <input type="number" min={0} placeholder="Actual hari" className={inputCls + " !w-28"} value={p.actual} onChange={(e) => setPerson(i, { actual: e.target.value })} />
                    {form.people.length > 1 && <Btn type="button" variant="danger" onClick={() => setForm({ ...form, people: form.people.filter((_, j) => j !== i) })}>Hapus</Btn>}
                  </div>
                  <div className="grid sm:grid-cols-3 gap-2">
                    {COST_FIELDS.map(([k, label]) => (
                      <Field key={k} label={label}><input type="number" min={0} className={inputCls} value={p[k]} onChange={(e) => setPerson(i, { [k]: e.target.value } as Partial<Person>)} /></Field>
                    ))}
                  </div>
                  {Number(p.lain_lain) > 0 && <Field label="Keterangan biaya lain-lain"><input className={inputCls} value={p.lain_lain_ket} onChange={(e) => setPerson(i, { lain_lain_ket: e.target.value })} /></Field>}
                  <div className="text-sm text-right">Amount: <b>Rp {rupiah(sum(p)) || 0}</b></div>
                </div>
              ))}
              <Btn type="button" variant="ghost" onClick={() => setForm({ ...form, people: [...form.people, newPerson()] })}>Tambah orang</Btn>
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
