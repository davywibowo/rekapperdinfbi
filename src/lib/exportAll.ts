import type ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/client";
import type { CostCenter, Customer, PengajuanDana, Settlement, SuratDinas } from "@/lib/types";
import { pad3 } from "@/lib/utils";

/**
 * Nama sheet & judul kolom sengaja disamakan dengan template import,
 * jadi file hasil export bisa langsung di-import lagi lewat "Import semua sheet".
 */
export const SHEET = {
  surat: "No Surat & Form Pengajuan Dinas",
  dana: "Pengajuan Dana",
  settlement: "Settlement",
  customers: "List Customer",
  costCenters: "Cost Center",
} as const;

export type ExportData = {
  surat: SuratDinas[];
  dana: PengajuanDana[];
  settlement: Settlement[];
  customers: Customer[];
  costCenters: CostCenter[];
};

/** Supabase membatasi jumlah baris per request, jadi ambil per halaman sampai habis. */
async function fetchAll<T>(table: string, order: { col: string; asc?: boolean }[]): Promise<T[]> {
  const sb = createClient();
  const PAGE = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = sb.from(table).select("*");
    for (const o of order) q = q.order(o.col, { ascending: o.asc ?? true });
    const { data, error } = await q.range(from, from + PAGE - 1);
    if (error) throw new Error(`Gagal mengambil data ${table}: ${error.message}`);
    out.push(...((data as T[]) ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function fetchExportData(): Promise<ExportData> {
  const [surat, dana, settlement, customers, costCenters] = await Promise.all([
    fetchAll<SuratDinas>("surat_dinas", [{ col: "tahun" }, { col: "no_urut" }, { col: "created_at" }]),
    fetchAll<PengajuanDana>("pengajuan_dana", [{ col: "tgl_berangkat" }, { col: "created_at" }]),
    fetchAll<Settlement>("settlement", [{ col: "tgl_berangkat" }, { col: "created_at" }]),
    fetchAll<Customer>("customers", [{ col: "name" }]),
    fetchAll<CostCenter>("cost_centers", [{ col: "code" }]),
  ]);
  return { surat, dana, settlement, customers, costCenters };
}

/* ---------- helper pembuat sheet ---------- */
const FMT_TGL = "dd/mm/yyyy";
const FMT_RP = "#,##0";

/** "2026-05-10" -> Date (UTC) supaya tidak bergeser zona waktu */
const tgl = (d?: string | null) => (d ? new Date(`${d}T00:00:00Z`) : null);

type Col = { header: string; width: number; fmt?: string; align?: "center" | "right" };

function addSheet(wb: ExcelJS.Workbook, name: string, cols: Col[], rows: (string | number | Date | boolean | null | undefined)[][]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.header, width: c.width }));
  rows.forEach((r) => ws.addRow(r.map((v) => (v === undefined ? null : v))));

  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = { bottom: { style: "thin", color: { argb: "FF0F2742" } } };
  });

  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.fmt) col.numFmt = c.fmt;
    if (c.align) col.alignment = { horizontal: c.align };
  });
  // numFmt kolom tidak menimpa sel header; pastikan header tetap teks rata tengah
  head.eachCell((cell) => { cell.numFmt = "@"; cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }; });

  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

/** Susun workbook dari data (tanpa akses jaringan, jadi gampang dites). */
export function buildWorkbook(ExcelJSLib: typeof ExcelJS, d: ExportData): ExcelJS.Workbook {
  const wb = new ExcelJSLib.Workbook();
  wb.creator = "Rekap Perjalanan Dinas";
  wb.created = new Date();

  addSheet(wb, SHEET.surat,
    [
      { header: "No", width: 6, align: "center" },
      { header: "No. Surat", width: 11, align: "center" },
      { header: "Bulan", width: 8, align: "center" },
      { header: "Tahun", width: 8, align: "center" },
      { header: "Kode", width: 7, align: "center" },
      { header: "User", width: 26 },
      { header: "Tgl Keberangkatan", width: 18, fmt: FMT_TGL, align: "center" },
      { header: "Tgl Kepulangan", width: 16, fmt: FMT_TGL, align: "center" },
      { header: "Tujuan", width: 34 },
      { header: "Kett Dinas", width: 34 },
      { header: "Cost Center", width: 14 },
      { header: "SO/PO/IR", width: 18 },
      { header: "Lama Hari Dinas", width: 16, align: "center" },
      { header: "Inisial", width: 9, align: "center" },
    ],
    d.surat.map((r, i) => [i + 1, pad3(r.no_urut), r.bulan, r.tahun, r.kode, r.user_name, tgl(r.tgl_berangkat), tgl(r.tgl_pulang), r.tujuan, r.ket_dinas, r.cost_center, r.so_po_ir, `${r.lama_hari} Hari`, r.inisial]));

  addSheet(wb, SHEET.dana,
    [
      { header: "No", width: 6, align: "center" },
      { header: "User", width: 26 },
      { header: "Tgl Pengajuan Dana", width: 19, fmt: FMT_TGL, align: "center" },
      { header: "Tgl Berangkat", width: 15, fmt: FMT_TGL, align: "center" },
      { header: "Tgl Pulang", width: 15, fmt: FMT_TGL, align: "center" },
      { header: "Cost Center", width: 14 },
      { header: "SO/PO/IR", width: 18 },
      { header: "Tujuan", width: 34 },
      { header: "Keterangan Dinas", width: 34 },
      { header: "Jumlah Dana", width: 16, fmt: FMT_RP },
      { header: "Beban Perusahaan", width: 17, align: "center" },
      { header: "Settle", width: 9, align: "center" },
    ],
    d.dana.map((r, i) => [i + 1, r.user_name, tgl(r.tgl_pengajuan), tgl(r.tgl_berangkat), tgl(r.tgl_pulang), r.cost_center, r.so_po_ir, r.tujuan, r.ket_dinas, Number(r.jumlah_dana), r.beban_perusahaan, r.settle ? "Yes" : "No"]));

  addSheet(wb, SHEET.settlement,
    [
      { header: "Bulan", width: 12 },
      { header: "Tanggal Brkt", width: 14, fmt: FMT_TGL, align: "center" },
      { header: "Tgl Kepulangan", width: 15, fmt: FMT_TGL, align: "center" },
      { header: "SO/PO/IR", width: 18 },
      { header: "Beban Perusahaan", width: 17, align: "center" },
      { header: "Cost Center", width: 14 },
      { header: "Tujuan", width: 34 },
      { header: "User", width: 26 },
      { header: "Keterangan Dinas", width: 34 },
      { header: "Estimasi Hari", width: 14, align: "center" },
      { header: "Actual Hari", width: 12, align: "center" },
      { header: "Tiket / Hotel", width: 15, fmt: FMT_RP },
      { header: "Makan", width: 13, fmt: FMT_RP },
      { header: "Biaya Pengganti Dinas", width: 20, fmt: FMT_RP },
      { header: "Komunikasi", width: 13, fmt: FMT_RP },
      { header: "Transportasi", width: 14, fmt: FMT_RP },
      { header: "Biaya Lain-lain", width: 15, fmt: FMT_RP },
      { header: "Keterangan Lain-lain", width: 26 },
      { header: "Amount", width: 16, fmt: FMT_RP },
      { header: "Remark", width: 13, align: "center" },
      { header: "Tgl Settle", width: 13, fmt: FMT_TGL, align: "center" },
    ],
    d.settlement.map((r) => [r.bulan, tgl(r.tgl_berangkat), tgl(r.tgl_pulang), r.so_po_ir, r.beban_perusahaan, r.cost_center, r.tujuan, r.user_name, r.ket_dinas,
      r.est_hari === null ? null : `${r.est_hari} Hari`, r.actual_hari === null ? null : `${r.actual_hari} Hari`,
      Number(r.tiket_hotel), Number(r.makan), Number(r.biaya_pengganti), Number(r.komunikasi), Number(r.transportasi), Number(r.lain_lain), r.lain_lain_ket,
      Number(r.amount), r.remark, tgl(r.tgl_settle)]));

  addSheet(wb, SHEET.customers,
    [{ header: "List Customer", width: 50 }],
    d.customers.map((c) => [c.name]));

  addSheet(wb, SHEET.costCenters,
    [{ header: "Cost Center Dept.", width: 20 }, { header: "Cost Center Name", width: 44 }],
    d.costCenters.map((c) => [c.code, c.name]));

  return wb;
}

/** Ambil semua data, buat file .xlsx, lalu unduh di browser. */
export async function exportSemuaMenu(): Promise<{ sheets: Record<string, number> }> {
  const [{ default: ExcelJSLib }, data] = await Promise.all([import("exceljs"), fetchExportData()]);
  const wb = buildWorkbook(ExcelJSLib, data);
  const buf = await wb.xlsx.writeBuffer();

  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `rekap-perdin-semua-menu-${stamp}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);

  return {
    sheets: {
      [SHEET.surat]: data.surat.length, [SHEET.dana]: data.dana.length, [SHEET.settlement]: data.settlement.length,
      [SHEET.customers]: data.customers.length, [SHEET.costCenters]: data.costCenters.length,
    },
  };
}
