"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Logo } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) return setError("Email atau password salah. Periksa lagi lalu coba masuk.");
    router.replace("/no-surat");
    router.refresh();
  }

  const field = "w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600";

  return (
    <main className="min-h-screen grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="hidden lg:flex flex-col justify-between bg-ink-900 text-white p-12">
        <Logo />
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-snug">Satu tempat untuk nomor surat, dana, dan settlement dinas.</h1>
          <p className="mt-4 text-slate-300 leading-relaxed">Nomor surat berurutan otomatis tiap tahun, dan satu perjalanan bisa dicatat untuk banyak orang sekaligus.</p>
        </div>
        <p className="text-xs text-slate-400">Rekap Perjalanan Dinas</p>
      </section>
      <section className="grid place-items-center px-6 py-12">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div className="lg:hidden"><Logo dark /></div>
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">Masuk</h2>
            <p className="text-sm text-slate-500 mt-1">Gunakan akun yang diberikan administrator.</p>
          </div>
          <label className="block"><span className="block text-sm font-medium text-slate-700 mb-1.5">Email</span>
            <input className={field} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="block"><span className="block text-sm font-medium text-slate-700 mb-1.5">Password</span>
            <input className={field} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <button disabled={loading} className="w-full bg-brand-700 hover:bg-brand-800 text-white rounded-lg py-2.5 font-medium disabled:opacity-60 transition-colors">
            {loading ? "Memproses…" : "Masuk"}
          </button>
        </form>
      </section>
    </main>
  );
}
