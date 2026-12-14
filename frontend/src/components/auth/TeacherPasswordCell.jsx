'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { createTeacherTemporaryPassword, prepareTeacherAccounts, readTeacherAccounts } from '@/lib/authApi';
import { teacherUsernameLabel } from '@/lib/teacherAccounts';
import useAppDialog from '@/components/common/useAppDialog';

const TemporaryPasswords = createContext(null);

export function TeacherPasswordProvider({ children }) {
  const { showToast } = useApp();
  const dialog = useAppDialog();
  const [accounts, setAccounts] = useState([]);
  const [status, setStatus] = useState('loading');
  const [passwords, setPasswords] = useState(() => new Map());
  const [pending, setPending] = useState(() => new Map());
  const requests = useRef(new Map());
  const loadRequest = useRef(null);

  useEffect(() => {
    const activeRequests = requests.current;
    return () => {
      activeRequests.forEach(controller => controller.abort());
      activeRequests.clear();
      loadRequest.current?.abort();
      loadRequest.current = null;
    };
  }, []);

  const load = useCallback(async (prepare = true, force = false) => {
    if (loadRequest.current) {
      if (!force) return;
      loadRequest.current.abort();
    }
    const controller = new AbortController();
    loadRequest.current = controller;
    try {
      if (prepare) {
        let result;
        do {
          result = await prepareTeacherAccounts(controller.signal);
          if (controller.signal.aborted) return;
          if (result.baru.length > 0) {
            setPasswords(previous => new Map([...previous, ...result.baru.map(item => [item.kode, item])]));
          }
        } while (result.masih_ada);
      }
      const list = await readTeacherAccounts(controller.signal);
      if (controller.signal.aborted) return;
      setAccounts(list);
      setPasswords(new Map(list.filter(item => item.password).map(item => [item.kode, item])));
      setStatus('ready');
    } catch {
      if (!controller.signal.aborted) setStatus('error');
    } finally {
      if (loadRequest.current === controller) loadRequest.current = null;
    }
  }, []);

  async function create(account) {
    const { kode, username } = account;
    if (requests.current.has(kode)) return;
    if (!await dialog.open({ title: 'Reset Sandi Guru', message: `Buat sandi baru untuk ${username}? Sandi sebelumnya tidak bisa digunakan lagi dan guru akan keluar dari sesi yang aktif.`, confirmLabel: 'Reset Sandi' })) return;

    const controller = new AbortController();
    requests.current.set(kode, controller);
    setPending(previous => new Map(previous).set(kode, true));
    try {
      const result = await createTeacherTemporaryPassword(kode, controller.signal);
      if (controller.signal.aborted) return;
      setPasswords(previous => new Map(previous).set(kode, result));
      setAccounts(previous => previous.map(item => item.kode === kode ? { ...item, password: result.password } : item));
      showToast('Sandi baru dibuat. Gunakan tombol mata untuk melihatnya.');
    } catch (error) {
      if (!controller.signal.aborted) showToast(error.message, 'warning');
    } finally {
      requests.current.delete(kode);
      if (!controller.signal.aborted) setPending(previous => new Map(previous).set(kode, false));
    }
  }

  async function rememberNewAccounts(issued) {
    setPasswords(previous => new Map([...previous, ...issued.map(item => [item.kode, item])]));
    try {
      const list = await readTeacherAccounts();
      setAccounts(list);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }

  return <TemporaryPasswords.Provider value={{ accounts, status, load, passwords, pending, create, rememberNewAccounts }}>{children}{dialog.modal}</TemporaryPasswords.Provider>;
}

export function useTeacherAccounts(enabled, prepare = true) {
  const { accounts, status, load, rememberNewAccounts, passwords } = useContext(TemporaryPasswords);
  useEffect(() => {
    if (enabled) load(prepare);
  }, [enabled, load, prepare]);
  return { accounts, status, rememberNewAccounts, passwords, reloadAccounts: () => load(false, true) };
}

export default function TeacherAccountCells({ account, status }) {
  return (
    <>
      <td className="whitespace-nowrap font-mono text-slate-600">{teacherUsernameLabel(account, status)}</td>
      <td className="whitespace-nowrap">{account ? <TeacherPasswordControls key={account.kode} account={account} /> : '—'}</td>
    </>
  );
}

function TeacherPasswordControls({ account }) {
  const { passwords, pending, create } = useContext(TemporaryPasswords);
  const [revealed, setRevealed] = useState(null);
  const password = account.password || passwords.get(account.kode)?.password;
  const visible = Boolean(password && revealed === password);

  return (
    <div className="flex items-center gap-1.5">
      {account.password_tidak_tersedia && !password && <span className="text-rose-700">Sandi tidak tersedia</span>}
      {password && (
        <>
          <span className="min-w-16 font-mono text-slate-700" aria-label={visible ? undefined : 'Sandi tersembunyi'}>
            {visible ? password : '••••••••'}
          </span>
          <button type="button" aria-label={visible ? 'Sembunyikan sandi' : 'Lihat sandi'}
            data-tooltip={visible ? 'Sembunyikan sandi' : 'Lihat sandi'}
            className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
            onClick={() => setRevealed(visible ? null : password)}>
            <i aria-hidden="true" className={visible ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye'} />
          </button>
        </>
      )}
      <button type="button" aria-label={'Reset sandi untuk ' + account.username}
        data-tooltip="Reset sandi guru" disabled={pending.get(account.kode)}
        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-brand-50 px-2 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50"
        onClick={() => create(account)}>
        <i aria-hidden="true" className="fa-solid fa-key" />{!password && 'Reset Sandi'}
      </button>
    </div>
  );
}
