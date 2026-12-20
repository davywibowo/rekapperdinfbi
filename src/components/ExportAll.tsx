"use client";
import { useState } from "react";
import { Btn } from "@/components/ui";
import { exportSemuaMenu } from "@/lib/exportAll";

/** Tombol export: seluruh menu jadi satu file Excel, satu sheet per menu. */
export function ExportAll({ label = "Export semua sheet", className = "" }: { label?: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run() {
    setBusy(true); setMsg(null);
    try {
      const { sheets } = await exportSemuaMenu();
      const total = Object.values(sheets).reduce((a, b) => a + b, 0);
      setMsg({ ok: true, text: `Selesai: ${Object.keys(sheets).length} sheet, ${total} baris.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "Export gagal." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Btn variant="ghost" className={className} disabled={busy} onClick={run}>{busy ? "Menyiapkan…" : label}</Btn>
      {msg && <p role="status" className={`px-3 text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}
    </>
  );
}
