import ExcelJS from "exceljs";

/* ---------- tipe hasil parsing ---------- */
export type SuratImport = {
  no_urut: number; tahun: number; kode: "DN" | "LN"; user_name: string;
  tgl_berangkat: string; tgl_pulang: string; tujuan: string; ket_dinas: string | null;
  cost_center: string | null; so_po_ir: string | null; inisial: string | null;
};
export type DanaImport = {
  user_name: string; tgl_pengajuan: string | null; tgl_berangkat: string; tgl_pulang: string;
  cost_center: string | null; so_po_ir: string | null; tujuan: string; ket_dinas: string | null;
  jumlah_dana: number; beban_perusahaan: string | null; settle: boolean;
};
export type SettlementImport = {
  tgl_berangkat: string; tgl_pulang: string; so_po_ir: string | null; beban_perusahaan: string | null;
  cost_center: string | null; tujuan: string; user_name: string; ket_dinas: string | null;
  est_hari: number | null; actual_hari: number | null;
  tiket_hotel: number; makan: number; biaya_pengganti: number; komunikasi: number;
  transportasi: number; lain_lain: number; remark: string | null; tgl_settle: string | null;
};
export type ParsedWorkbook = {
  surat?: { rows: SuratImport[]; warnings: string[] };
  dana?: { rows: DanaImport[]; warnings: string[] };
  settlement?: { rows: SettlementImport[]; warnings: string[] };
  customers?: { rows: string[]; warnings: string[] };
  costCenters?: { rows: { code: string; name: string }[]; warnings: string[] };
};

const BEBAN = ["FBI", "TGS", "JFI", "HI", "GMS"];
const ROMAWI_IMP = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/* ---------- pembaca sel ---------- */
function raw(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    const o = v as unknown as Record<string, unknown>;
    if ("result" in o) return raw(o.result as ExcelJS.CellValue);
    if ("richText" in o) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if ("text" in o) return o.text;
    return null;
  }
  return v;
}
const text = (v: ExcelJS.CellValue): string | null => {
  const r = raw(v);
  if (r === null || r === undefined) return null;
  const s = r instanceof Date ? r.toISOString().slice(0, 10) : String(r).trim();
  return s === "" ? null : s;
};
const num = (v: ExcelJS.CellValue): number => {
  const r = raw(v);
  if (typeof r === "number") return r;
  let s = String(r ?? "").replace(/[^\d.,-]/g, "");
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); // 1.500.000,50
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");              // 1,500,000.50
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
};
/** teks mata uang asing di sel angka (mis. "USD 210") – angka diambil apa adanya, jadi perlu dicek manual */
const foreign = (v: ExcelJS.CellValue): string | null => {
  const r = raw(v);
  return typeof r === "string" && /usd|eur|sgd|myr|jpy|cny|rmb|aud|\$|€|¥/i.test(r) ? r.trim() : null;
};
/** "5 Hari" -> 5 */
const hari = (v: ExcelJS.CellValue): number | null => {
  const r = raw(v);
  if (r === null || r === "") return null;
  const n = parseInt(String(r), 10);
  return Number.isFinite(n) ? n : null;
};
/** Date / "22/5/2025" (dd/mm/yyyy) / "2025-05-22" -> "2025-05-22" */
const date = (v: ExcelJS.CellValue): string | null => {
  const r = raw(v);
  if (r === null || r === "") return null;
  if (r instanceof Date) return isNaN(r.getTime()) ? null : r.toISOString().slice(0, 10);
  const s = String(r).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  return null;
};
function iso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}
const fmtID = (d: string) => d.split("-").reverse().join("/");
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
/** "2025-10-06" -> "2025-06-10" (hari & bulan ditukar); null kalau hari > 12 (tidak mungkin tertukar) */
function swapDM(d: string): string | null {
  const [y, m, day] = d.split("-").map(Number);
  return day <= 12 ? iso(y, day, m) : null;
}
/** salah ketik tahun (mis. pulang 2005 padahal berangkat 2025) */
function fixYearTypo(brkt: string, pulang: string): string | null {
  if (pulang >= brkt) return null;
  const f = `${brkt.slice(0, 4)}${pulang.slice(4)}`;
  return f >= brkt && daysBetween(brkt, f) <= 60 ? f : null;
}
function beban(v: ExcelJS.CellValue, warn: (m: string) => void): string | null {
  const s = text(v);
  if (!s) return null;
  const k = s.toUpperCase().replace(/PT\.?/g, "").replace(/[^A-Z]/g, "");
  if (BEBAN.includes(k)) return k;
  warn(`Beban Perusahaan "${s}" tidak dikenal (pilihan: ${BEBAN.join(", ")}) – dikosongkan`);
  return null;
}
const yesNo = (v: ExcelJS.CellValue) => /^(y|yes|ya|true|1|sudah)/i.test(String(raw(v) ?? "").trim());

/* ---------- pencari sheet & header ---------- */
function findSheet(wb: ExcelJS.Workbook, key: string) {
  return wb.worksheets.find((w) => norm(w.name).includes(key));
}
type ColMap = Record<string, number>;
/** cari baris header (maks 15 baris pertama) lalu petakan field -> nomor kolom berdasar nama kolom */
function mapHeader(ws: ExcelJS.Worksheet, fields: Record<string, string[]>, required: string[]) {
  for (let r = 1; r <= Math.min(15, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const map: ColMap = {};
    row.eachCell((cell, col) => {
      const h = norm(text(cell.value));
      if (!h) return;
      for (const [f, aliases] of Object.entries(fields)) {
        if (map[f] === undefined && aliases.some((a) => h === a || h.startsWith(a))) map[f] = col;
      }
    });
    if (required.every((f) => map[f] !== undefined)) return { map, headerRow: r };
  }
  return null;
}

type Ctx = { ws: ExcelJS.Worksheet; map: ColMap; row: ExcelJS.Row; n: number };
function eachDataRow(ws: ExcelJS.Worksheet, headerRow: number, map: ColMap, fn: (c: Ctx) => void) {
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const empty = Object.values(map).every((c) => text(row.getCell(c).value) === null);
    if (!empty) fn({ ws, map, row, n: r });
  }
}
const cell = (c: Ctx, f: string) => (c.map[f] === undefined ? null : c.row.getCell(c.map[f]).value);

/* ---------- parser per sheet ---------- */
function parseSurat(ws: ExcelJS.Worksheet) {
  const warnings: string[] = [];
  const h = mapHeader(ws, {
    no: ["nosurat"], bulan: ["bulan"], kode: ["kode"], user: ["user"], brkt: ["tglkeberangkatan", "tglberangkat", "tanggalberangkat"],
    pulang: ["tglkepulangan", "tglpulang"], tujuan: ["tujuan"], ket: ["kett", "ketdinas", "keterangan"],
    cc: ["costcenter"], so: ["sopoir", "so"], inisial: ["inisial"], lama: ["lamahari"],
  }, ["no", "user", "brkt", "pulang", "tujuan"]);
  if (!h) return { rows: [], warnings: ["Header sheet 'No Surat & Form Pengajuan Dinas' tidak ditemukan."] };
  const rows: SuratImport[] = [];
  eachDataRow(ws, h.headerRow, h.map, (c) => {
    const W = (m: string) => warnings.push(`Baris ${c.n}: ${m}`);
    const user = text(cell(c, "user") as ExcelJS.CellValue);
    const noUrut = parseInt(text(cell(c, "no") as ExcelJS.CellValue) ?? "", 10);
    let brkt = date(cell(c, "brkt") as ExcelJS.CellValue);
    let pulang = date(cell(c, "pulang") as ExcelJS.CellValue);
    const tujuan = text(cell(c, "tujuan") as ExcelJS.CellValue);
    if (!user) return W("nama User kosong – dilewati");
    if (!Number.isFinite(noUrut)) return W(`${user}: No. Surat kosong – dilewati`);
    if (!brkt || !pulang) return W(`${user}: tanggal tidak valid – dilewati`);
    if (!tujuan) return W(`${user}: Tujuan kosong – dilewati`);
    const lama = hari(cell(c, "lama") as ExcelJS.CellValue);
    const romawi = (text(cell(c, "bulan") as ExcelJS.CellValue) ?? "").toUpperCase();

    // Excel kadang membaca dd/mm sebagai mm/dd (10/6 jadi 6 Okt). Kalau tanggal tidak cocok dengan
    // Lama Hari / Bulan romawi di sheet, coba tukar hari-bulan dan pakai yang cocok.
    const cocok = (b: string, p: string) =>
      p >= b && (lama === null || daysBetween(b, p) === lama) && (!romawi || ROMAWI_IMP[Number(b.slice(5, 7)) - 1] === romawi);
    if (!cocok(brkt, pulang)) {
      const bs = swapDM(brkt), ps = swapDM(pulang);
      const kandidat: [string, string][] = [];
      if (bs) kandidat.push([bs, pulang]);
      if (ps) kandidat.push([brkt, ps]);
      if (bs && ps) kandidat.push([bs, ps]);
      const ok = kandidat.find(([b, p]) => cocok(b, p));
      if (ok) {
        W(`${user}: tanggal tertukar hari/bulan dikoreksi ${fmtID(brkt)}–${fmtID(pulang)} → ${fmtID(ok[0])}–${fmtID(ok[1])}`);
        [brkt, pulang] = ok;
      }
    }
    if (pulang < brkt) {
      const f = fixYearTypo(brkt, pulang);
      if (!f) return W(`${user}: tanggal pulang (${fmtID(pulang)}) lebih awal dari berangkat (${fmtID(brkt)}) – dilewati`);
      W(`${user}: tahun tanggal pulang ${fmtID(pulang)} dikoreksi jadi ${fmtID(f)}`);
      pulang = f;
    }
    const hitung = daysBetween(brkt, pulang);
    if (lama !== null && lama !== hitung) W(`${user}: Lama dinas di Excel ${lama} hari, tapi dari tanggal = ${hitung} hari (cek format tanggal)`);
    const kode = (text(cell(c, "kode") as ExcelJS.CellValue) ?? "DN").toUpperCase() === "LN" ? "LN" : "DN";
    rows.push({
      no_urut: noUrut, tahun: Number(brkt.slice(0, 4)), kode, user_name: user, tgl_berangkat: brkt, tgl_pulang: pulang,
      tujuan, ket_dinas: text(cell(c, "ket") as ExcelJS.CellValue), cost_center: text(cell(c, "cc") as ExcelJS.CellValue),
      so_po_ir: text(cell(c, "so") as ExcelJS.CellValue), inisial: text(cell(c, "inisial") as ExcelJS.CellValue),
    });
  });
  return { rows, warnings };
}

function parseDana(ws: ExcelJS.Worksheet) {
  const warnings: string[] = [];
  const h = mapHeader(ws, {
    user: ["user"], pengajuan: ["tglpengajuan"], brkt: ["tglberangkat"], pulang: ["tglpulang"], cc: ["costcenter"],
    so: ["sopoir"], tujuan: ["tujuan"], ket: ["keterangan"], jumlah: ["jumlahdana"], beban: ["bebanperusahaan"], settle: ["settle"],
  }, ["user", "brkt", "pulang", "tujuan", "jumlah"]);
  if (!h) return { rows: [], warnings: ["Header sheet 'Pengajuan Dana' tidak ditemukan."] };
  const rows: DanaImport[] = [];
  eachDataRow(ws, h.headerRow, h.map, (c) => {
    const W = (m: string) => warnings.push(`Baris ${c.n}: ${m}`);
    const user = text(cell(c, "user") as ExcelJS.CellValue);
    const brkt = date(cell(c, "brkt") as ExcelJS.CellValue);
    let pulang = date(cell(c, "pulang") as ExcelJS.CellValue) ?? brkt;
    const tujuan = text(cell(c, "tujuan") as ExcelJS.CellValue);
    if (!user) return W("nama User kosong – dilewati");
    if (!brkt || !pulang) return W(`${user}: tanggal berangkat/pulang tidak valid – dilewati`);
    if (pulang < brkt) {
      const f = fixYearTypo(brkt, pulang);
      if (!f) return W(`${user}: tanggal pulang (${fmtID(pulang)}) lebih awal dari berangkat (${fmtID(brkt)}) – dilewati`);
      W(`${user}: tahun tanggal pulang ${fmtID(pulang)} dikoreksi jadi ${fmtID(f)}`);
      pulang = f;
    }
    if (!tujuan) return W(`${user}: Tujuan kosong – dilewati`);
    const fx = foreign(cell(c, "jumlah") as ExcelJS.CellValue);
    if (fx) W(`${user}: Jumlah Dana "${fx}" bukan Rupiah – tersimpan sebagai angka ${num(cell(c, "jumlah") as ExcelJS.CellValue)}, mohon cek manual`);
    rows.push({
      user_name: user, tgl_pengajuan: date(cell(c, "pengajuan") as ExcelJS.CellValue), tgl_berangkat: brkt, tgl_pulang: pulang,
      cost_center: text(cell(c, "cc") as ExcelJS.CellValue), so_po_ir: text(cell(c, "so") as ExcelJS.CellValue),
      tujuan, ket_dinas: text(cell(c, "ket") as ExcelJS.CellValue), jumlah_dana: num(cell(c, "jumlah") as ExcelJS.CellValue),
      beban_perusahaan: beban(cell(c, "beban") as ExcelJS.CellValue, W), settle: yesNo(cell(c, "settle") as ExcelJS.CellValue),
    });
  });
  return { rows, warnings };
}

function parseSettlement(ws: ExcelJS.Worksheet) {
  const warnings: string[] = [];
  const h = mapHeader(ws, {
    brkt: ["tanggalbrkt", "tglbrkt", "tglberangkat", "tanggalberangkat"], pulang: ["tglkepulangan", "tglpulang"],
    so: ["sopoir"], beban: ["bebanperusahaan"], cc: ["costcenter"], tujuan: ["tujuan"], user: ["user"],
    ket: ["keterangan"], est: ["estimasi"], actual: ["actual"], tiket: ["tikethotel", "tiket"], makan: ["makan"],
    pengganti: ["biayapengganti"], komunikasi: ["komunikasi"], transport: ["transportasi"], lain: ["biayalain"],
    remark: ["remark"], settle: ["tglsettle"],
  }, ["brkt", "pulang", "tujuan", "user"]);
  if (!h) return { rows: [], warnings: ["Header sheet 'Settlement' tidak ditemukan."] };
  const rows: SettlementImport[] = [];
  eachDataRow(ws, h.headerRow, h.map, (c) => {
    const W = (m: string) => warnings.push(`Baris ${c.n}: ${m}`);
    const user = text(cell(c, "user") as ExcelJS.CellValue);
    const brkt = date(cell(c, "brkt") as ExcelJS.CellValue);
    let pulang = date(cell(c, "pulang") as ExcelJS.CellValue) ?? brkt;
    const tujuan = text(cell(c, "tujuan") as ExcelJS.CellValue);
    if (!user) return W("nama User kosong – dilewati");
    if (!brkt || !pulang) return W(`${user}: tanggal tidak valid – dilewati`);
    if (pulang < brkt) {
      const f = fixYearTypo(brkt, pulang);
      if (!f) return W(`${user}: tanggal pulang (${fmtID(pulang)}) lebih awal dari berangkat (${fmtID(brkt)}) – dilewati`);
      W(`${user}: tahun tanggal pulang ${fmtID(pulang)} dikoreksi jadi ${fmtID(f)}`);
      pulang = f;
    }
    if (!tujuan) return W(`${user}: Tujuan kosong – dilewati`);
    for (const [f, label] of [["tiket", "Tiket/Hotel"], ["makan", "Makan"], ["pengganti", "Biaya Pengganti"], ["komunikasi", "Komunikasi"], ["transport", "Transportasi"], ["lain", "Lain-lain"]] as const) {
      const fx = foreign(cell(c, f) as ExcelJS.CellValue);
      if (fx) W(`${user}: ${label} "${fx}" bukan Rupiah – tersimpan sebagai angka ${num(cell(c, f) as ExcelJS.CellValue)}, mohon cek manual`);
    }
    const remarkRaw = text(cell(c, "remark") as ExcelJS.CellValue);
    const remark = ["Operational", "Instalasi"].find((x) => x.toLowerCase() === remarkRaw?.toLowerCase()) ?? null;
    if (remarkRaw && !remark) W(`${user}: Remark "${remarkRaw}" tidak dikenal (Operational / Instalasi) – dikosongkan`);
    const r: SettlementImport = {
      tgl_berangkat: brkt, tgl_pulang: pulang, so_po_ir: text(cell(c, "so") as ExcelJS.CellValue),
      beban_perusahaan: beban(cell(c, "beban") as ExcelJS.CellValue, W), cost_center: text(cell(c, "cc") as ExcelJS.CellValue),
      tujuan, user_name: user, ket_dinas: text(cell(c, "ket") as ExcelJS.CellValue),
      est_hari: hari(cell(c, "est") as ExcelJS.CellValue), actual_hari: hari(cell(c, "actual") as ExcelJS.CellValue),
      tiket_hotel: num(cell(c, "tiket") as ExcelJS.CellValue), makan: num(cell(c, "makan") as ExcelJS.CellValue),
      biaya_pengganti: num(cell(c, "pengganti") as ExcelJS.CellValue), komunikasi: num(cell(c, "komunikasi") as ExcelJS.CellValue),
      transportasi: num(cell(c, "transport") as ExcelJS.CellValue), lain_lain: num(cell(c, "lain") as ExcelJS.CellValue),
      remark, tgl_settle: date(cell(c, "settle") as ExcelJS.CellValue),
    };
    const total = r.tiket_hotel + r.makan + r.biaya_pengganti + r.komunikasi + r.transportasi + r.lain_lain;
    const amountExcel = c.map.amount === undefined ? null : num(cell(c, "amount") as ExcelJS.CellValue);
    if (amountExcel !== null && amountExcel !== total) W(`${user}: Amount Excel ${amountExcel} ≠ jumlah biaya ${total} (dipakai ${total})`);
    rows.push(r);
  });
  return { rows, warnings };
}

function parseCustomers(ws: ExcelJS.Worksheet) {
  const seen = new Set<string>();
  const rows: string[] = [];
  ws.eachRow((row, n) => {
    const v = text(row.getCell(1).value);
    if (!v || (n === 1 && norm(v).includes("listcustomer"))) return;
    if (!seen.has(v.toUpperCase())) { seen.add(v.toUpperCase()); rows.push(v); }
  });
  return { rows, warnings: [] as string[] };
}

function parseCostCenters(ws: ExcelJS.Worksheet) {
  const rows: { code: string; name: string }[] = [];
  const seen = new Set<string>();
  const warnings: string[] = [];
  ws.eachRow((row, n) => {
    const code = text(row.getCell(1).value);
    if (!code || (n === 1 && norm(code).startsWith("costcenter"))) return;
    if (seen.has(code)) return warnings.push(`Baris ${n}: kode ${code} dobel – dilewati`);
    seen.add(code);
    rows.push({ code, name: text(row.getCell(2).value) ?? "" });
  });
  return { rows, warnings };
}

/* ---------- entry point ---------- */
export async function parseWorkbook(buf: ArrayBuffer): Promise<ParsedWorkbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const out: ParsedWorkbook = {};
  let ws: ExcelJS.Worksheet | undefined;
  if ((ws = findSheet(wb, "nosurat") ?? findSheet(wb, "formpengajuandinas") ?? findSheet(wb, "pengajuandinas"))) out.surat = parseSurat(ws);
  if ((ws = findSheet(wb, "pengajuandana"))) out.dana = parseDana(ws);
  if ((ws = findSheet(wb, "settlement"))) out.settlement = parseSettlement(ws);
  if ((ws = findSheet(wb, "listcustomer") ?? findSheet(wb, "customer"))) out.customers = parseCustomers(ws);
  if ((ws = findSheet(wb, "costcenter"))) out.costCenters = parseCostCenters(ws);
  return out;
}
