'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { readSession } from '@/lib/authApi';
import {startProfileOperation,readPendingProfile,subscribeProfileOperations,retryPendingProfile,checkPendingProfile,closePendingProfile} from '@/lib/profilePendingOperation.mjs';
import { newPasswordError, passwordMinLength } from '@/lib/passwordPolicy';
import styles from './profile.module.css';
import { trackMutation } from '@/lib/pendingMutations.mjs';
import { createLatestRequest } from '@/lib/latestRequest';
import { readLatestRecovery } from '@/lib/latestRecoveryRead.mjs';

const roleLabels = {
  superadmin: 'Superadmin',
  admin: 'Admin',
  walikelas: 'Wali Kelas',
  gurumapel: 'Guru Mapel',
};

const photoTypes = ['image/png', 'image/jpeg', 'image/webp'];
const buttonBase = 'inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50';
const primaryButton = `${buttonBase} bg-brand-600 text-white enabled:hover:bg-brand-700`;
const secondaryButton = `${buttonBase} border border-slate-200 bg-white text-slate-700 enabled:hover:bg-slate-50`;
const formCard = 'min-w-0 space-y-5 rounded-[24px] border border-slate-200/80 bg-white p-5 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.3)] sm:px-6';
const usernamePattern = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const emptyPasswords = { passwordLama: '', passwordBaru: '', konfirmasi: '' };
const passwordFields = [
  { name: 'passwordLama', label: 'Password Saat Ini', autoComplete: 'current-password' },
  { name: 'passwordBaru', label: 'Password Baru', autoComplete: 'new-password' },
  { name: 'konfirmasi', label: 'Konfirmasi Password Baru', autoComplete: 'new-password' },
];

export default function ProfilPage() {
  const { currentUser } = useApp();
  if (!currentUser) return null;

  return <ProfileEditor key={currentUser.id} currentUser={currentUser} />;
}

function ProfileEditor({ currentUser }) {
  const { updateCurrentProfile } = useApp();
  const { id, nama, username, role, kelasWali, mapelNama, foto_url: savedPhotoUrl } = currentUser;
  const accountName = nama || username;
  const [draftName, setDraftName] = useState(accountName);
  const [draftUsername, setDraftUsername] = useState(username);
  const [photo, setPhoto] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoReady, setPhotoReady] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const [passwords, setPasswords] = useState(emptyPasswords);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveUncertain, setSaveUncertain] = useState(false);
  const [pendingProfile, setPendingProfile] = useState(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const alive = useRef(true);
  const recoveryRequests = useRef(createLatestRequest());
  const refreshProfileRecovery = useCallback(() => {
    if (!alive.current) return Promise.resolve(false);
    return readLatestRecovery(recoveryRequests.current, () => readPendingProfile(id),
      record => { if (alive.current) { setPendingProfile(record); setRecoveryReady(true); setRecoveryError(''); } },
      error => { if (alive.current) { setRecoveryReady(false); setRecoveryError(error.message || 'Catatan pemulihan Profil belum dapat dibaca.'); } });
  }, [id]);
  useEffect(() => {
    alive.current = true;
    refreshProfileRecovery(); const unsubscribe=subscribeProfileOperations(id,refreshProfileRecovery);window.addEventListener('focus',refreshProfileRecovery);
    return () => {alive.current=false;recoveryRequests.current.invalidate();unsubscribe();window.removeEventListener('focus',refreshProfileRecovery);};
  },[id,refreshProfileRecovery]);
  const editedName = draftName.trim();
  const editedUsername = draftUsername.trim().toLowerCase();
  const changePassword = Object.values(passwords).some(Boolean);
  const hasChanges = editedName !== accountName || editedUsername !== username || photo !== null || removePhoto || changePassword;
  const canSave = hasChanges && recoveryReady && !pendingProfile && !isSaving && !saveUncertain && !photoError && (!photo || photoReady);
  const avatarUrl = removePhoto ? null : (photo && photoUrl) || savedPhotoUrl;
  const previewName = draftName.trim() || accountName;
  const initials = previewName.split(/\s+/).slice(0, 2).map(word => word.charAt(0)).join('').toUpperCase();
  const roleLabels = {
  superadmin: 'Superadmin',
  admin: 'Administrator', // Ubah di sini
  walikelas: 'Wali Kelas',
  gurumapel: 'Guru Mapel',
  };
  const details = [{ label: 'Role', value: roleLabels[role] }];
  if (role === 'walikelas' && kelasWali) details.push({ label: 'Kelas Wali', value: kelasWali });
  if (role === 'gurumapel' && mapelNama) details.push({ label: 'Mata Pelajaran', value: mapelNama });

  useEffect(() => {
    if (!photo) {
      setPhotoUrl('');
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function choosePhoto(event) {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    setFeedback(null);
    setPhotoReady(false);
    if (!photoTypes.includes(file.type) || file.size > 1024 * 1024) {
      setPhoto(null);
      setPhotoError('Pilih foto PNG, JPEG, atau WebP maksimal 1 MB.');
      return;
    }
    setPhotoError('');
    setRemovePhoto(false);
    setPhoto(file);
  }

  function markPhotoForRemoval() {
    setPhoto(null);
    setPhotoReady(false);
    setPhotoError('');
    setRemovePhoto(Boolean(savedPhotoUrl));
    setFeedback(null);
  }

  function resetProfile() {
    setDraftName(accountName);
    setDraftUsername(username);
    setPhoto(null);
    setPhotoReady(false);
    setPhotoError('');
    setRemovePhoto(false);
    setPasswords(emptyPasswords);
    setVisiblePasswords({});
    setFeedback(null);
  }

  async function recoverProfile(mode) {
    if(isSaving||!pendingProfile)return;
    return trackMutation(async () => {
    setIsSaving(true);setFeedback(null);
    try {
      const result=await (mode==='close'?closePendingProfile(id):mode==='retry'?retryPendingProfile(id):checkPendingProfile(id));
      if(!alive.current)return;
      await refreshProfileRecovery();
      if (!alive.current) return;
      setSaveUncertain(false);setPasswords(emptyPasswords);setVisiblePasswords({});setPhoto(null);setRemovePhoto(false);
      let session;
      try {session=await readSession();}
      catch(error){if(alive.current){setRecoveryReady(false);setRecoveryError('Hasil proses sudah dipastikan, tetapi data akun terbaru belum dapat dimuat. Muat ulang Profil sebelum menyimpan lagi.');}return;}
      if(!alive.current)return;
      if(session?.id===id){updateCurrentProfile(id,session);setDraftName(session.nama||session.username);setDraftUsername(session.username);}
      setFeedback({text:result?.status==='dibatalkan'?'Proses dibatalkan. Perubahan yang belum diterima tidak akan diterapkan.':'Hasil proses sudah dipastikan tersimpan. Periksa kembali bagian lain yang belum disimpan.'});
    }catch(error){if(alive.current)setFeedback({error:true,text:error.message||'Hasil proses Profil belum dapat diperiksa.'});}
    finally{if(alive.current)setIsSaving(false);}
    });
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (!canSave) return;
    const { elements } = event.currentTarget;
    function showFieldError(field, text) {
      setFeedback({ error: true, field, text });
      elements[field].focus();
    }
    if (!editedName) {
      showFieldError('nama', 'Nama lengkap wajib diisi.');
      return;
    }
    if (editedUsername !== username && !usernamePattern.test(editedUsername)) {
      showFieldError('username', 'Username harus 3–64 karakter dan dimulai dengan huruf atau angka.');
      return;
    }
    if (changePassword) {
      if (!passwords.passwordLama) {
        showFieldError('passwordLama', 'Isi password saat ini untuk mengganti password.');
        return;
      }
      const passwordError = newPasswordError(passwords.passwordBaru);
      if (passwordError) {
        showFieldError('passwordBaru', passwordError);
        return;
      }
      if (passwords.passwordBaru !== passwords.konfirmasi) {
        showFieldError('konfirmasi', 'Konfirmasi password baru belum cocok.');
        return;
      }
    }
    setFeedback(null);
    return trackMutation(async () => {
    setIsSaving(true);
    const saved = [];
    let step = 'profil';
    const changes = {
      ...(editedName !== accountName && { nama: editedName }),
      ...(editedUsername !== username && { username: editedUsername }),
    };
    try {
      if (Object.keys(changes).length > 0) {
        await startProfileOperation(id,'identitas',[changes]);
        if(!alive.current)return;
        updateCurrentProfile(id, changes);
        setDraftName(editedName);
        setDraftUsername(editedUsername);
        saved.push('informasi akun');
      }
      if (photo) {
        step = 'foto';
        const url = await startProfileOperation(id,'foto',[photo]);
        if(!alive.current)return;
        updateCurrentProfile(id, { foto_url: url });
        setPhoto(null);
        saved.push('foto profil');
      }
      if (removePhoto) {
        step = 'foto';
        await startProfileOperation(id,'hapus_foto',[]);
        if(!alive.current)return;
        updateCurrentProfile(id, { foto_url: '' });
        setRemovePhoto(false);
        saved.push('penghapusan foto profil');
      }
      if (changePassword) {
        step = 'password';
        await startProfileOperation(id,'password',[passwords.passwordLama,passwords.passwordBaru]);
        if(!alive.current)return;
        setPasswords(emptyPasswords);
        setVisiblePasswords({});
      }
      setFeedback({ text: 'Perubahan berhasil disimpan.' });
    } catch (error) {
      await refreshProfileRecovery();
      if (!alive.current) return;
      if (!error.status || error.status === 408 || error.status >= 500) {
        setSaveUncertain(true);
        setFeedback({ error: true, text: `${saved.length ? `Berhasil menyimpan ${saved.join(' dan ')}. ` : ''}Hasil penyimpanan ${step} belum pasti.` });
        return;
      }
      const message = error.status ? error.message : 'Periksa koneksi ke server dan coba lagi.';
      setFeedback({
        error: true,
        field: step === 'profil' && error.status === 409 ? 'username' : step === 'password' && error.status === 403 ? 'passwordLama' : undefined,
        text: saved.length ? `Berhasil menyimpan ${saved.join(' dan ')}. Gagal menyimpan ${step}. ${message}` : message,
      });
    } finally {
      setIsSaving(false);
    }
    });
  }

  return (
    <div className="w-full space-y-5 sm:space-y-6">
      <h1 id="profil-heading" className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Profil Akun</h1>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(240px,320px)_minmax(0,1fr)] lg:gap-6">
        <section aria-labelledby="profil-heading" className="min-w-0 overflow-hidden rounded-[28px] border border-slate-200/70 bg-white shadow-[0_24px_48px_-34px_rgba(15,23,42,0.6)]">
          <div aria-hidden="true" className={`${styles.cover} m-2.5 h-32 rounded-[20px] sm:h-36`} />
          <div className="relative -mt-14 flex flex-col items-center px-5 pb-5 text-center">
            {avatarUrl ? (
              <img key={avatarUrl} src={avatarUrl} alt={photo ? 'Pratinjau foto profil' : 'Foto profil'}
                onLoad={photo ? () => setPhotoReady(true) : undefined}
                onError={photo ? () => {
                  setPhoto(null);
                  setPhotoError('Foto gagal dibaca. Pilih file gambar lain.');
                } : undefined}
                className="h-24 w-24 rounded-full border-[5px] border-white bg-brand-50 object-cover shadow-md" />
            ) : (
              <span aria-hidden="true" className="grid h-24 w-24 place-items-center rounded-full border-[5px] border-white bg-brand-100 text-2xl font-semibold text-brand-800 shadow-md">
                {initials}
              </span>
            )}
            <p className="mt-4 max-w-full break-words text-[1.4rem] font-bold leading-tight tracking-tight text-slate-950">{previewName}</p>
            <p className="mt-1 max-w-full break-words text-sm text-slate-600">@{editedUsername || username}</p>
            <dl className={`mt-5 grid w-full divide-x divide-slate-200 rounded-2xl bg-slate-50 ${details.length > 1 ? 'grid-cols-2' : ''}`}>
              {details.map(({ label, value }) => (
                <div key={label} className="flex min-w-0 flex-col px-3 py-3">
                  <dt className="order-last mt-0.5 text-xs text-slate-600">{label}</dt>
                  <dd className="break-words text-sm font-bold text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <form method="post" aria-labelledby="edit-profil-heading" onSubmit={saveProfile} className={formCard}>
          <ProfileCardHeading id="edit-profil-heading">Edit Profil</ProfileCardHeading>
          {recoveryError && <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">{recoveryError} Penyimpanan baru ditahan. Muat ulang setelah koneksi dan pemulihan tersedia.</div>}
          {pendingProfile && <section aria-label="Pemulihan perubahan Profil" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"><p className="font-bold">Hasil perubahan {({identitas:'nama / username',foto:'foto profil',hapus_foto:'penghapusan foto',password:'password'})[pendingProfile.kind]} perlu diperiksa.</p><p>Perubahan baru ditahan sampai hasil proses ini dipastikan. {pendingProfile.kind==='password'?'Password tidak disimpan dalam catatan pemulihan. Jika hasil belum ditemukan, tutup proses lalu isi kembali password.':'Periksa status, ulangi dengan identitas yang sama, atau tutup proses. Perubahan yang sudah tersimpan tetap berlaku.'}</p><div className="flex flex-wrap gap-2"><button type="button" disabled={isSaving} className={secondaryButton} onClick={()=>recoverProfile('check')}>Periksa Status</button>{pendingProfile.kind!=='password'&&<button type="button" disabled={isSaving} className={secondaryButton} onClick={()=>recoverProfile('retry')}>Ulangi Proses</button>}<button type="button" disabled={isSaving} className={secondaryButton} onClick={()=>recoverProfile('close')}>Periksa dan Tutup Proses</button></div></section>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="min-w-0 space-y-1 text-xs font-semibold text-slate-700">
              <span className="block">Nama Lengkap</span>
              <input name="nama" autoComplete="name" required maxLength={160} value={draftName} disabled={isSaving}
                aria-invalid={feedback?.field === 'nama' || undefined} aria-describedby={feedback?.field === 'nama' ? 'profile-feedback' : undefined}
                onChange={event => {
                  setDraftName(event.target.value);
                  setFeedback(null);
                }} className="module-control w-full" />
            </label>
            <label className="min-w-0 space-y-1 text-xs font-semibold text-slate-700">
              <span className="block">Username</span>
              <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={64}
                value={draftUsername} disabled={isSaving} aria-invalid={feedback?.field === 'username' || undefined}
                aria-describedby={feedback?.field === 'username' ? 'username-hint profile-feedback' : 'username-hint'}
                onChange={event => {
                  setDraftUsername(event.target.value);
                  setFeedback(null);
                }} className="module-control w-full" />
            </label>
            <div className="min-w-0 space-y-2 sm:col-span-2">
              <p id="foto-profil-label" className="text-xs font-semibold text-slate-700">Foto Profil</p>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                <input id="foto-profil" type="file" accept={photoTypes.join(',')} onChange={choosePhoto} disabled={isSaving}
                  aria-labelledby="foto-profil-label" aria-invalid={photoError ? true : undefined}
                  aria-describedby={photoError ? 'foto-profil-hint foto-profil-error' : 'foto-profil-hint'} className="peer sr-only" />
                <label htmlFor="foto-profil" className={`${secondaryButton} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-500 peer-disabled:cursor-not-allowed peer-disabled:opacity-50`}>
                  <i aria-hidden="true" className="fa-solid fa-image text-brand-600" /> Pilih Foto
                </label>
                <div className="min-w-0 flex-1 basis-40">
                  {photo && <p className="break-words text-xs font-medium text-slate-800">{photo.name}</p>}
                  <p id="foto-profil-hint" className="text-[11px] text-slate-600">PNG, JPEG, atau WebP, maks. 1 MB.</p>
                </div>
                {!removePhoto && (savedPhotoUrl || photo) && (
                  <button type="button" disabled={isSaving} onClick={markPhotoForRemoval}
                    className={secondaryButton}>
                    <i aria-hidden="true" className="fa-solid fa-trash-can text-rose-700" /> Hapus Foto
                  </button>
                )}
              </div>
              {removePhoto && <p className="text-xs text-slate-600" role="status">Foto akan dihapus saat perubahan disimpan.</p>}
              {photoError && <p id="foto-profil-error" role="alert" className="text-xs text-rose-700">{photoError}</p>}
            </div>
          </div>
          <section aria-labelledby="edit-password-heading" className="space-y-3 border-t border-slate-100 pt-4">
            <div className="space-y-1">
              <h2 id="edit-password-heading" className="text-base font-bold tracking-tight text-slate-950">Ganti Password Akun</h2>
              <p className="text-xs text-slate-600">Ganti password yang Anda pakai untuk masuk ke RADISTER.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {passwordFields.map(({ name, label, autoComplete }) => (
                <div key={name} className={`min-w-0 space-y-1 ${name === 'passwordLama' ? 'sm:col-span-2 xl:col-span-1' : ''}`}>
                  <label htmlFor={name} className="block text-xs font-semibold text-slate-700">{label}</label>
                  <div className="relative">
                    <input id={name} type={visiblePasswords[name] ? 'text' : 'password'} name={name} autoComplete={autoComplete} disabled={isSaving}
                      value={passwords[name]}
                      onChange={event => {
                        const value = event.target.value;
                        setPasswords(previous => ({ ...previous, [name]: value }));
                        setFeedback(null);
                      }}
                      aria-invalid={feedback?.field === name || undefined}
                      aria-describedby={feedback?.field === name ? 'profile-feedback' : undefined}
                      className="module-control w-full pr-10" />
                    <button type="button" disabled={isSaving} aria-controls={name} aria-pressed={Boolean(visiblePasswords[name])}
                      aria-label={`${visiblePasswords[name] ? 'Sembunyikan' : 'Tampilkan'} ${label.toLowerCase()}`}
                      onClick={() => setVisiblePasswords(previous => ({ ...previous, [name]: !previous[name] }))}
                      className="absolute inset-y-1 right-1 grid w-8 place-items-center rounded-md text-sm text-slate-500 hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-50">
                      <i aria-hidden="true" className={`fa-solid ${visiblePasswords[name] ? 'fa-eye-slash' : 'fa-eye'}`} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
          {feedback && (
            <p id="profile-feedback" role={feedback.error ? 'alert' : 'status'}
              className={`rounded-lg px-3 py-2 text-xs ${feedback.error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>
              {feedback.text}
            </p>
          )}
          {saveUncertain && <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Hasil perubahan belum pasti. Gunakan pemeriksaan proses di atas. Langkah lain yang belum dikirim tidak ikut tersimpan.</p>}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
            {(draftName !== accountName || draftUsername !== username || hasChanges || photoError) && (
              <button type="button" onClick={resetProfile} disabled={isSaving} className={secondaryButton}>Batalkan perubahan</button>
            )}
            <button type="submit" disabled={!canSave} className={primaryButton}>
              <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
              {isSaving ? 'Menyimpan…' : 'Simpan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ProfileCardHeading({ id, children }) {
  return <h2 id={id} className="border-b border-slate-100 pb-3 text-base font-bold tracking-tight text-slate-950">{children}</h2>;
}
