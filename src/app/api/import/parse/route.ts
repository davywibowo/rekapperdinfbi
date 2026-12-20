import { NextResponse } from "next/server";
import { parseWorkbook } from "@/lib/importer";

export const runtime = "nodejs";

// Dilindungi middleware (harus login). Hanya mem-parsing file, tidak menulis ke database.
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "File tidak ditemukan." }, { status: 400 });
    if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: "File terlalu besar (maks 10 MB)." }, { status: 400 });
    if (!file.name.toLowerCase().endsWith(".xlsx")) return NextResponse.json({ error: "Gunakan file .xlsx" }, { status: 400 });
    const parsed = await parseWorkbook(await file.arrayBuffer());
    return NextResponse.json(parsed);
  } catch {
    return NextResponse.json({ error: "File tidak bisa dibaca. Pastikan formatnya .xlsx sesuai template." }, { status: 400 });
  }
}
