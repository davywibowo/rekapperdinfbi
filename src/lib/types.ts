export type SuratDinas = {
  id: string; group_id: string; no_urut: number; tahun: number; bulan: string;
  kode: "DN" | "LN"; user_name: string; tgl_berangkat: string; tgl_pulang: string;
  tujuan: string; ket_dinas: string | null; cost_center: string | null;
  so_po_ir: string | null; inisial: string | null; lama_hari: number;
};

export type PengajuanDana = {
  id: string; group_id: string; user_name: string; tgl_pengajuan: string | null;
  tgl_berangkat: string; tgl_pulang: string; cost_center: string | null;
  so_po_ir: string | null; tujuan: string; ket_dinas: string | null;
  jumlah_dana: number; beban_perusahaan: string | null; settle: boolean;
};

export type Settlement = {
  id: string; group_id: string; bulan: string; tgl_berangkat: string; tgl_pulang: string;
  so_po_ir: string | null; beban_perusahaan: string | null; cost_center: string | null;
  tujuan: string; user_name: string; ket_dinas: string | null;
  est_hari: number | null; actual_hari: number | null;
  tiket_hotel: number; makan: number; biaya_pengganti: number; komunikasi: number;
  transportasi: number; lain_lain: number; lain_lain_ket: string | null;
  amount: number; remark: string | null; tgl_settle: string | null;
};

export type CostCenter = { code: string; name: string };
export type Customer = { id: number; name: string };
