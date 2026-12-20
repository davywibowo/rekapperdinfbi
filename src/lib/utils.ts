export const ROMAWI = ["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII"];
export const BULAN_ID = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
export const BEBAN = ["FBI", "TGS", "JFI", "HI", "GMS"] as const;

/** "2026-05-10" -> "V" */
export function bulanRomawi(date: string): string {
  if (!date) return "";
  const m = Number(date.split("-")[1]);
  return ROMAWI[m - 1] ?? "";
}

export function bulanIndonesia(date: string): string {
  if (!date) return "";
  const m = Number(date.split("-")[1]);
  return BULAN_ID[m - 1] ?? "";
}

export const tahunDari = (date: string) => (date ? Number(date.split("-")[0]) : 0);

export const pad3 = (n: number) => String(n).padStart(3, "0");

/** inklusif: 22 -> 26 = 5 hari */
export function hitungHari(a: string, b: string): number {
  if (!a || !b) return 0;
  const d = (new Date(b).getTime() - new Date(a).getTime()) / 86400000;
  return Math.round(d) + 1;
}

export function fmtTanggal(d?: string | null): string {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return `${day}/${m}/${y}`;
}

export function rupiah(n?: number | string | null): string {
  if (n === null || n === undefined || n === "") return "";
  return new Intl.NumberFormat("id-ID").format(Number(n));
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
