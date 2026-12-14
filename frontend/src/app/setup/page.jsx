"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createSuperuser, readSetupStatus } from "@/lib/authApi";
import { newPasswordError, passwordMinLength } from "@/lib/passwordPolicy";

export default function SetupPage() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [created, setCreated] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    readSetupStatus(controller.signal)
      .then(setStatus)
      .catch((failure) => {
        if (failure.name !== "AbortError")
          setError(
            "Status setup tidak dapat diperiksa. Pastikan backend Go berjalan.",
          );
      });
    return () => controller.abort();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSaving) return;
    const input = Object.fromEntries(new FormData(event.currentTarget));
    const passwordError = newPasswordError(input.password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (input.password !== input.password_confirmation) {
      setError("Konfirmasi password belum sama.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await createSuperuser({
        nama: input.nama,
        username: input.username,
        password: input.password,
        setup_token: input.setup_token,
      });
      setCreated(true);
    } catch (failure) {
      setError(failure.message || "Admin belum dapat dibuat. Coba lagi.");
    } finally {
      setIsSaving(false);
    }
  }

  const canSetup = status?.available && !created;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-white shadow-2xl">
        <header className="bg-slate-950 p-6 text-center text-white">
          <div className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-2xl bg-brand-600">
            <i aria-hidden="true" className="fa-solid fa-user-shield text-xl" />
          </div>
          <h1 className="text-lg font-black">Setup Admin RADISTER</h1>
          <p className="text-xs text-slate-400">
            Buat akun Admin pertama untuk portal.
          </p>
        </header>
        <div className="space-y-4 p-6 text-xs">
          {created && (
            <p
              role="status"
              className="rounded-lg bg-emerald-50 p-3 text-emerald-800"
            >
              Admin berhasil dibuat. Silakan masuk menggunakan akun tersebut.
            </p>
          )}
          {!created && status?.initialized && (
            <p className="text-slate-700">
              Admin sudah tersedia. Gunakan halaman login.
            </p>
          )}
          {status && !status.available && !status.initialized && (
            <p className="text-slate-700">
              Setup belum diaktifkan. Isi token setup di backend dan mulai ulang
              server Go.
            </p>
          )}
          {!status && !error && (
            <p role="status" className="text-slate-600">
              Memeriksa status setup…
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">
              {error}
            </p>
          )}
          {canSetup && (
            <form onSubmit={handleSubmit} className="space-y-3">
              <label className="block space-y-1 font-semibold text-slate-700">
                <span>Nama Admin</span>
                <input
                  name="nama"
                  required
                  maxLength={160}
                  className="module-control w-full"
                />
              </label>
              <label className="block space-y-1 font-semibold text-slate-700">
                <span>Username</span>
                <input
                  name="username"
                  required
                  minLength={3}
                  maxLength={64}
                  autoComplete="username"
                  className="module-control w-full"
                />
              </label>
              <label className="block space-y-1 font-semibold text-slate-700">
                <span>Password</span>
                <input
                  name="password"
                  required
                  type="password"
                  minLength={passwordMinLength}
                  autoComplete="new-password"
                  className="module-control w-full"
                />
              </label>
              <label className="block space-y-1 font-semibold text-slate-700">
                <span>Konfirmasi password</span>
                <input
                  name="password_confirmation"
                  required
                  type="password"
                  autoComplete="new-password"
                  className="module-control w-full"
                />
              </label>
              <label className="block space-y-1 font-semibold text-slate-700">
                <span>Token setup</span>
                <input
                  name="setup_token"
                  required
                  type="password"
                  autoComplete="off"
                  className="module-control w-full"
                />
                <span className="block font-normal text-slate-500">
                  Gunakan nilai RADISTER_SETUP_TOKEN dari backend/.env.
                </span>
              </label>
              <button
                type="submit"
                disabled={isSaving}
                className="w-full rounded-xl bg-brand-600 px-4 py-2.5 font-bold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {isSaving ? "Membuat akun…" : "Buat Admin Pertama"}
              </button>
            </form>
          )}
          <Link
            href="/login"
            className="inline-block font-semibold text-brand-700 hover:underline"
          >
            Kembali ke Login
          </Link>
        </div>
      </div>
    </main>
  );
}
