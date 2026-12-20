import { trackMutation } from "./pendingMutations.mjs";
import { withMutationRequest } from "./mutationLifecycle.mjs";
import { newOperationKey, retryUncertainOperation } from "./retryOperation.mjs";

export const sessionRejectedEvent = "radister:session-rejected";

async function authRequest(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  if (path === "/kehadiran-wali") return performAuthRequest(path, options);
  if (
    !["GET", "HEAD"].includes(method) &&
    path !== "/auth/logout" &&
    path !== "/auth/login"
  ) {
    return trackMutation(() => performAuthRequest(path, options), {
      background:
        path === "/akun-guru/siapkan" ||
        path === "/admin/aktivitas-browser" ||
        path === "/siswa/impor/status",
    });
  }
  return performAuthRequest(path, options);
}

async function performAuthRequest(path, options = {}) {
  if (!["GET", "HEAD"].includes((options.method || "GET").toUpperCase())) {
    return withMutationRequest(options.signal, (signal) =>
      sendAuthRequest(path, { ...options, signal }),
    );
  }
  return sendAuthRequest(path, options);
}

async function sendAuthRequest(path, options = {}) {
  const {
    body,
    contentType = "application/json",
    method = "GET",
    requiresSession = false,
    signal,
    idempotencyKey,
    expectedAccountId,
  } = options;
  const response = await fetch(`/api/v1${path}`, {
    method,
    signal,
    cache: "no-store",
    credentials: "same-origin",
    ...((body !== undefined || idempotencyKey || expectedAccountId) && {
      headers: {
        ...(body !== undefined && { "Content-Type": contentType }),
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
        ...(expectedAccountId && {
          "X-Radister-Account": String(expectedAccountId),
        }),
      },
    }),
    ...(body !== undefined && {
      body: contentType === "application/json" ? JSON.stringify(body) : body,
    }),
  });
  if (!response.ok) {
    if (response.status === 401 && requiresSession)
      window.dispatchEvent(new Event(sessionRejectedEvent));
    const payload = await response.json().catch(() => null);
    const error = new Error(
      payload?.error || "Server RADISTER belum bisa dihubungi.",
    );
    error.status = response.status;
    error.details = payload;
    throw error;
  }
  if (response.status === 204 || response.status === 201) return;
  return response.json();
}

export async function readSession(signal) {
  try {
    return await authRequest("/me", { signal });
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export function signIn(username, password) {
  return authRequest("/auth/login", {
    method: "POST",
    body: { username, password },
  });
}

export function signOut() {
  return authRequest("/auth/logout", { method: "POST" });
}

export function readAccountActivity(signal) {
  return authRequest("/me/aktivitas", { signal, requiresSession: true });
}

export function readApplicationActivity(signal) {
  return authRequest("/admin/aktivitas-aplikasi", {
    signal,
    requiresSession: true,
  });
}

export function recordBrowserActivity(action) {
  return authRequest("/admin/aktivitas-browser", {
    method: "POST",
    body: { aksi: action },
    requiresSession: true,
  });
}

export function readTeacherAccounts(signal) {
  return authRequest("/akun-guru", { signal, requiresSession: true });
}

export function prepareTeacherAccounts(signal) {
  return authRequest("/akun-guru/siapkan", {
    method: "POST",
    signal,
    requiresSession: true,
  });
}

export function createTeacherTemporaryPassword(code, signal) {
  return authRequest(
    `/akun-guru/${encodeURIComponent(code)}/password-sementara`,
    {
      method: "POST",
      requiresSession: true,
      signal,
    },
  );
}

export function readWaliPeriods(signal) {
  return authRequest("/periode", { signal, requiresSession: true });
}

export function readWaliRecovery(accountId, year, semester, key = '') {
  return authRequest(`/wali/pemulihan?tahun=${encodeURIComponent(year)}&semester=${encodeURIComponent(semester)}&kunci=${encodeURIComponent(key)}`, { requiresSession:true, expectedAccountId:accountId });
}
export function reserveWaliRecovery(accountId, record) {
  return authRequest('/wali/pemulihan', { method:'PUT', body:record, idempotencyKey:record.key, requiresSession:true, expectedAccountId:accountId });
}
export function finishWaliRecovery(accountId, year, semester, key) {
  return authRequest(`/wali/pemulihan/${encodeURIComponent(key)}?tahun=${encodeURIComponent(year)}&semester=${encodeURIComponent(semester)}`, { method:'DELETE', requiresSession:true, expectedAccountId:accountId });
}

export function readTeachers(signal) {
  return authRequest("/guru", { signal, requiresSession: true });
}

export function readInactiveTeachers(signal) {
  return authRequest("/guru?status=nonaktif", { signal, requiresSession: true });
}

export function readSubjectCatalogFromServer(signal) {
  return authRequest("/mata-pelajaran", { signal, requiresSession: true });
}

export function saveSubjectCatalogToServer(
  items,
  revision,
  signal,
  idempotencyKey = newOperationKey(),
  expectedAccountId,
) {
  return trackMutation(async () => {
    try {
      const capability = await authRequest("/kapabilitas-operasi-siswa", {
        requiresSession: true,
        signal,
      });
      if (capability?.idempotensi_mapel !== 1)
        throw new Error("Kemampuan tidak tersedia");
    } catch {
      const error = new Error(
        "Server belum mendukung pemulihan mata pelajaran. Perbarui backend sebelum menyimpan.",
      );
      error.status = 412;
      throw error;
    }
    const action = () =>
      authRequest("/mata-pelajaran", {
        method: "PUT",
        body: { items, revision },
        signal,
        requiresSession: true,
        expectedAccountId,
        idempotencyKey,
      });
    try {
      return await action();
    } catch (error) {
      if (error?.status && error.status !== 408 && error.status < 500)
        throw error;
      try {
        return await action();
      } catch {
        const uncertain = new Error(
          "Hasil penyimpanan mata pelajaran belum pasti. Periksa proses.",
        );
        uncertain.operationKey = idempotencyKey;
        throw uncertain;
      }
    }
  });
}

export function closeSubjectCatalogOperation(key, expectedAccountId) {
  if (!/^[a-f0-9]{32}$/.test(key || ""))
    throw new Error("Identitas proses mata pelajaran tidak valid.");
  return trackMutation(() =>
    authRequest(`/mata-pelajaran/operasi/${key}/tutup`, {
      method: "POST",
      requiresSession: true,
      expectedAccountId,
    }),
  );
}

export function readCatalogRecovery(accountId, localKey = '') {
  return authRequest(`/mata-pelajaran/pemulihan?kunci=${encodeURIComponent(localKey)}`, { requiresSession: true, expectedAccountId: accountId });
}
export function reserveCatalogRecovery(accountId, record, signal) {
  return authRequest('/mata-pelajaran/pemulihan', { method:'PUT', body:{key:record.key,items:record.items,revision:record.revision}, idempotencyKey:record.key, requiresSession:true, expectedAccountId:accountId, signal });
}
export function finishCatalogRecovery(accountId, key) {
  return authRequest(`/mata-pelajaran/pemulihan/${encodeURIComponent(key)}`, { method:'DELETE', requiresSession:true, expectedAccountId:accountId });
}

export function readReportSettings(signal) {
  return authRequest("/pengaturan-raport", { signal, requiresSession: true });
}
export function saveReportSettings(data, revision, signal, idempotencyKey, expectedAccountId) {
  return authRequest("/pengaturan-raport", {
    method: "PUT",
    body: { data, revision },
    signal,
    requiresSession: true,
    idempotencyKey,
    expectedAccountId,
  });
}
export function readReportWaliSettings(period, signal) {
  return authRequest(
    `/pengaturan-raport/wali?periode_id=${encodeURIComponent(period)}`,
    { signal, requiresSession: true },
  );
}
export function readWaliSettingsOperation(classId, period, key, expectedAccountId) {
  return authRequest(
    `/rombel/${encodeURIComponent(classId)}/operasi-pengaturan/${encodeURIComponent(key)}?periode_id=${encodeURIComponent(period)}`,
    { requiresSession: true, expectedAccountId },
  );
}
export function closeSettingsOperation(key, expectedAccountId) {
  return authRequest(`/operasi-pengaturan/${encodeURIComponent(key)}/tutup`, {
    method: "POST",
    requiresSession: true,
    expectedAccountId,
  });
}
export function readSettingsRecovery(accountId, key = '') {
  return authRequest(`/pengaturan-raport/pemulihan?kunci=${encodeURIComponent(key)}`, { requiresSession:true, expectedAccountId:accountId });
}
export function reserveSettingsRecovery(accountId, record) {
  return authRequest('/pengaturan-raport/pemulihan', { method:'PUT', body:{key:record.key,kind:record.kind,args:record.args}, idempotencyKey:record.key, requiresSession:true, expectedAccountId:accountId });
}
export function finishSettingsRecovery(accountId, key) {
  return authRequest(`/pengaturan-raport/pemulihan/${encodeURIComponent(key)}`, { method:'DELETE', requiresSession:true, expectedAccountId:accountId });
}
export async function ensureSettingsRecovery() {
  const value = await authRequest("/kapabilitas-operasi-siswa", {
    requiresSession: true,
  });
  if (value?.idempotensi_pengaturan !== 1) {
    const error = new Error(
      "Server belum mendukung pemulihan pengaturan. Perbarui backend.",
    );
    error.status = 412;
    throw error;
  }
}
export function saveReportWaliSettings(
  classId,
  period,
  revision,
  nipy,
  signature,
  signal,
  idempotencyKey,
  confirmConflict = false,
  conflictToken = "",
  expectedAccountId,
) {
  return authRequest(
    `/rombel/${encodeURIComponent(classId)}/pengaturan-raport?periode_id=${encodeURIComponent(period)}`,
    {
      method: "PUT",
      body: {
        revision,
        nipy,
        signature,
        ...(confirmConflict && {
          konfirmasi_konflik: true,
          konflik_sidik: conflictToken,
        }),
      },
      signal,
      requiresSession: true,
      idempotencyKey,
      expectedAccountId,
    },
  );
}

export function addTeacher(schoolCode, name, teacherCode = "") {
  return authRequest("/guru", {
    method: "POST",
    body: { kode_kurikulum: schoolCode, nama: name, kode_guru: teacherCode },
    requiresSession: true,
  });
}

export function deleteTeacher(id) {
  return authRequest(`/guru/${encodeURIComponent(id)}`, {
    method: "DELETE",
    requiresSession: true,
  });
}

export function editTeacherWithAssignments(id, data) {
  return authRequest(`/guru/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: data,
    requiresSession: true,
  });
}

export async function teacherMutationOnce(kind, args, key, expectedAccountId) {
  const capability = await authRequest("/kapabilitas-operasi-siswa", {
    requiresSession: true,
  });
  if (capability?.idempotensi_guru !== 1) {
    const e = new Error(
      "Server belum mendukung pemulihan perubahan guru. Perbarui backend.",
    );
    e.status = 412;
    throw e;
  }
  let path, method, body;
  if (["hapus", "hapus-permanen"].includes(kind)) {
    if (capability.catatan_hapus_guru !== 1) {
      const error = new Error("Jalankan ulang backend terbaru agar catatan penghapusan guru tersimpan.");
      error.status = 412;
      throw error;
    }
    const note = String((kind === "hapus" ? args[2] : args[1]) || "").trim();
    if (!note || [...note].length > 1000) {
      const error = new Error("Isi catatan penghapusan akun guru, maksimal 1.000 karakter.");
      error.status = 422;
      throw error;
    }
    body = { catatan: note };
  }
  if (["aktifkan", "hapus-permanen"].includes(kind) && capability.akun_guru_nonaktif_v2 !== 1) {
    const error = new Error("Jalankan ulang backend terbaru untuk aktivasi dengan sandi otomatis dan hapus permanen akun guru.");
    error.status = 412;
    throw error;
  }
  if (kind === "penugasan" && args[8] === true && capability.impor_guru_parsial !== 1) {
    const error = new Error("Jalankan ulang backend terbaru agar impor dapat melewati data identik dan melanjutkan baris yang valid.");
    error.status = 412;
    throw error;
  }
  if (kind === "tambah") {
    path = "/guru";
    method = "POST";
    body = { kode_kurikulum: args[0], nama: args[1], kode_guru: args[2] || "" };
  } else if (kind === "edit") {
    path = `/guru/${encodeURIComponent(args[0])}`;
    method = "PUT";
    body = args[1];
  } else if (kind === "hapus") {
    if (args[1] === true && capability.hapus_guru_dan_penugasan !== 1) {
      const e = new Error(
        "Server belum mendukung hapus guru beserta penugasan. Jalankan ulang backend terbaru.",
      );
      e.status = 412;
      throw e;
    }
    path = `/guru/${encodeURIComponent(args[0])}${args[1] === true ? "?beserta_penugasan=1" : ""}`;
    method = "DELETE";
  } else if (kind === "hapus-permanen") {
    path = `/guru/${encodeURIComponent(args[0])}?permanen=1`;
    method = "DELETE";
  } else if (kind === "aktifkan") {
    path = `/guru/${encodeURIComponent(args[0])}/aktifkan`;
    method = "PATCH";
  } else if (kind === "akhiri") {
    path = `/guru-mapel/${encodeURIComponent(args[0])}`;
    method = "DELETE";
  } else if (kind === "penugasan") {
    const [year, semester, rows, teacher = "", subject = "", ids, name = null, schoolCode = null] = args;
    path = "/guru-mapel";
    method = "POST";
    body = {
      tahun_ajaran: year,
      semester,
      rows,
      ganti_guru: teacher,
      ganti_mapel: subject,
      penugasan_asal_ids: ids,
      ...(name !== null && { nama: name }),
      ...(schoolCode !== null && { kode_kurikulum: schoolCode }),
      ...(args[8] === true && { impor: true }),
    };
  } else throw new Error("Jenis perubahan guru tidak valid.");
  const result = await authRequest(path, {
    method,
    body,
    requiresSession: true,
    idempotencyKey: key,
    expectedAccountId,
  });
  if (result?.ok !== true) throw new Error("Hasil perubahan guru belum pasti.");
  return result;
}
export function closeTeacherOperation(key, expectedAccountId) {
  return authRequest(`/operasi-guru/${encodeURIComponent(key)}/tutup`, {
    method: "POST",
    requiresSession: true,
    expectedAccountId,
  });
}
export function readTeacherRecovery(accountId,key='') {
  return authRequest(`/guru/pemulihan?kunci=${encodeURIComponent(key)}`,{requiresSession:true,expectedAccountId:accountId});
}
export function reserveTeacherRecovery(accountId,record) {
  return authRequest('/guru/pemulihan',{method:'PUT',body:{key:record.key,kind:record.kind,args:record.args,context:record.context || {},...(record.kind==='hapus-terpilih'?{items:record.items,next:record.next}:{})},idempotencyKey:record.key,requiresSession:true,expectedAccountId:accountId});
}
export function finishTeacherRecovery(accountId,key) {
  return authRequest(`/guru/pemulihan/${encodeURIComponent(key)}`,{method:'DELETE',requiresSession:true,expectedAccountId:accountId});
}
export function closeTeacherRecovery(accountId,key) {
  return authRequest(`/guru/pemulihan/${encodeURIComponent(key)}/tutup`,{method:'POST',requiresSession:true,expectedAccountId:accountId});
}
export function recordTeacherRecoveryFailure(accountId,key,rowKey,error) {
  return authRequest('/guru/pemulihan/hasil',{method:'POST',body:{key,rowKey,error},requiresSession:true,expectedAccountId:accountId});
}

export function readSubjectTeacherAssignments(periodId, signal) {
  return authRequest(`/guru-mapel?periode_id=${encodeURIComponent(periodId)}`, {
    signal,
    requiresSession: true,
  });
}

export function saveSubjectTeacherAssignments(
  year,
  semester,
  rows,
  replaceTeacher = "",
  replaceSubject = "",
  expectedIds = undefined,
) {
  return authRequest("/guru-mapel", {
    method: "POST",
    body: {
      tahun_ajaran: year,
      semester,
      rows,
      ganti_guru: replaceTeacher,
      ganti_mapel: replaceSubject,
      penugasan_asal_ids: expectedIds,
    },
    requiresSession: true,
  });
}

export function deleteSubjectTeacherAssignment(id) {
  return authRequest(`/guru-mapel/${encodeURIComponent(id)}`, {
    method: "DELETE",
    requiresSession: true,
  });
}

export function readAcademicYears(signal) {
  return authRequest("/tahun-ajaran", { signal, requiresSession: true });
}

function masterMutationOnce(action, key) {
  return trackMutation(async () => {
    try {
      const capability = await authRequest("/kapabilitas-operasi-siswa", {
        requiresSession: true,
      });
      if (capability?.idempotensi_master !== 1)
        throw new Error("Kemampuan tidak tersedia");
    } catch {
      const error = new Error(
        "Server belum mendukung pemulihan master. Perbarui backend sebelum menyimpan.",
      );
      error.status = 412;
      throw error;
    }
    const execute = async () => {
      const result = await action(key);
      if (result?.ok !== true)
        throw new Error("Hasil perubahan master tidak lengkap.");
      return result;
    };
    try {
      return await execute();
    } catch (error) {
      if (error?.status && error.status !== 408 && error.status < 500)
        throw error;
      try {
        return await execute();
      } catch {
        const uncertain = new Error(
          "Hasil perubahan master belum pasti. Periksa proses.",
        );
        uncertain.operationKey = key;
        throw uncertain;
      }
    }
  });
}

export function addAcademicYear(name, key = newOperationKey(), expectedAccountId) {
  return masterMutationOnce(
    (idempotencyKey) =>
      authRequest("/tahun-ajaran", {
        method: "POST",
        body: { nama: name },
        requiresSession: true,
        expectedAccountId,
        idempotencyKey,
      }),
    key,
  );
}

export function activateAcademicYear(id, key = newOperationKey(), expectedAccountId) {
  return masterMutationOnce(
    (idempotencyKey) =>
      authRequest(`/tahun-ajaran/${encodeURIComponent(id)}/aktif`, {
        method: "PUT",
        requiresSession: true,
        expectedAccountId,
        idempotencyKey,
      }),
    key,
  );
}

export function readWaliClasses(periodId, signal) {
  return authRequest(`/rombel?periode_id=${encodeURIComponent(periodId)}`, {
    signal,
    requiresSession: true,
  });
}

export function heartbeatWali(signal) {
  return authRequest("/kehadiran-wali", {
    method: "POST",
    requiresSession: true,
    signal,
  });
}

export function readWaliPresence(periodId, signal) {
  return authRequest(
    `/kehadiran-wali?periode_id=${encodeURIComponent(periodId)}`,
    { requiresSession: true, signal },
  );
}

export function readTeachingClasses(periodId, signal) {
  return authRequest(
    `/rombel-mengajar?periode_id=${encodeURIComponent(periodId)}`,
    { signal, requiresSession: true },
  );
}

export function readLegerLocks(periodId, signal) {
  return authRequest(
    `/kunci-leger?periode_id=${encodeURIComponent(periodId)}`,
    { signal, requiresSession: true },
  );
}

export function updateLegerLock(classId, periodId, locked, expectedAccountId) {
  return authRequest(
    `/rombel/${encodeURIComponent(classId)}/kunci-leger?periode_id=${encodeURIComponent(periodId)}`,
    { method: "PUT", body: { terkunci: locked }, requiresSession: true, expectedAccountId },
  );
}

export function readClassLedger(classId, periodId, signal) {
  return authRequest(
    `/rombel/${encodeURIComponent(classId)}/leger?periode_id=${encodeURIComponent(periodId)}`,
    { signal, requiresSession: true },
  );
}

export function correctClassLedger(classId, periodId, rows, expectedAccountId, idempotencyKey) {
  return authRequest(
    `/rombel/${encodeURIComponent(classId)}/leger?periode_id=${encodeURIComponent(periodId)}`,
    { method: "PUT", body: { nilai: rows }, requiresSession: true, expectedAccountId, idempotencyKey },
  );
}

export function importDKNOnce(classId, periodId, rows, key, expectedAccountId) {
  return trackMutation(async () => {
    const capability = await authRequest("/kapabilitas-operasi-siswa", {
      requiresSession: true,
    });
    if (capability?.idempotensi_dkn !== 1 || capability?.impor_baris_parsial !== 1) {
      const error = new Error(
        "Server belum mendukung pemulihan impor DKN. Perbarui backend.",
      );
      error.status = 412;
      throw error;
    }
    const result = await authRequest(
      `/rombel/${encodeURIComponent(classId)}/impor-dkn?periode_id=${encodeURIComponent(periodId)}`,
      {
        method: "POST",
        body: { nilai: rows },
        requiresSession: true,
        idempotencyKey: key,
        expectedAccountId,
      },
    );
    if (result?.ok !== true) throw new Error("Hasil impor DKN belum pasti.");
    return result;
  });
}

export function closeDKNOperation(key, expectedAccountId) {
  return trackMutation(() =>
    authRequest(`/admin/operasi-dkn/${encodeURIComponent(key)}/tutup`, {
      method: "POST",
      requiresSession: true,
      expectedAccountId,
    }),
  );
}

export function saveReportSupport(
  classId,
  periodId,
  studentId,
  revision,
  data,
  expectedAccountId,
  idempotencyKey,
) {
  return authRequest(
    `/rombel/${encodeURIComponent(classId)}/pendukung-raport?periode_id=${encodeURIComponent(periodId)}`,
    {
      method: "PUT",
      body: { siswa_id: studentId, revisi: revision, data },
      requiresSession: true,
      expectedAccountId,
      idempotencyKey,
    },
  );
}

export function readLedgerWriteOperation(classId,periodId,key,expectedAccountId,closing=false) {
  return authRequest(`/rombel/${encodeURIComponent(classId)}/operasi-leger/${encodeURIComponent(key)}${closing?'/tutup':''}?periode_id=${encodeURIComponent(periodId)}`,{method:closing?'POST':'GET',requiresSession:true,expectedAccountId});
}

export async function ensureLedgerWriteRecovery() {
  const capability=await authRequest('/kapabilitas-operasi-siswa',{requiresSession:true});
  if(capability?.idempotensi_leger_langsung!==1){const error=new Error('Server belum mendukung pemulihan penyimpanan langsung Leger. Perbarui backend.');error.status=412;throw error;}
}

export function readGradeDraft(assignmentId, signal) {
  return authRequest(`/penugasan/${encodeURIComponent(assignmentId)}/draft`, {
    signal,
    requiresSession: true,
  });
}

export function saveGradeDraftApi(
  assignmentId,
  revision,
  rows,
  idempotencyKey,
  expectedAccountId,
) {
  return authRequest(`/penugasan/${encodeURIComponent(assignmentId)}/draft`, {
    method: "PUT",
    body: { revisi: revision, nilai: rows },
    requiresSession: true,
    idempotencyKey,
    expectedAccountId,
  });
}

export function submitGradeDraft(assignmentId, revision, idempotencyKey, expectedAccountId) {
  return authRequest(`/penugasan/${encodeURIComponent(assignmentId)}/setoran`, {
    method: "POST",
    body: { revisi: revision },
    requiresSession: true,
    idempotencyKey,
    expectedAccountId,
  });
}

export async function gradeMutationOnce(
  kind,
  assignmentId,
  revision,
  rows,
  key,
  expectedAccountId,
) {
  const capability = await authRequest("/kapabilitas-operasi-siswa", {
    requiresSession: true,
  });
  if (capability?.idempotensi_nilai !== 1) {
    const error = new Error(
      "Server belum mendukung pemulihan nilai. Perbarui backend.",
    );
    error.status = 412;
    throw error;
  }
  if (kind === "draft")
    return saveGradeDraftApi(assignmentId, revision, rows, key, expectedAccountId);
  if (kind === "kirim") return submitGradeDraft(assignmentId, revision, key, expectedAccountId);
  throw new Error("Jenis proses nilai tidak valid.");
}

export function readGradeOperation(assignmentId, key, expectedAccountId) {
  return authRequest(
    `/penugasan/${encodeURIComponent(assignmentId)}/operasi-nilai/${encodeURIComponent(key)}`,
    { requiresSession: true, expectedAccountId },
  );
}

export function closeGradeOperation(assignmentId, key, expectedAccountId) {
  return authRequest(
    `/penugasan/${encodeURIComponent(assignmentId)}/operasi-nilai/${encodeURIComponent(key)}/tutup`,
    { method: "POST", requiresSession: true, expectedAccountId },
  );
}

export function readSubmissionStatuses(periodId, signal) {
  return authRequest(`/setoran?periode_id=${encodeURIComponent(periodId)}`, {
    signal,
    requiresSession: true,
  });
}

export function readSubmissionNotices(periodId, signal) {
  return authRequest(
    `/notifikasi-setoran?periode_id=${encodeURIComponent(periodId)}`,
    { signal, requiresSession: true },
  );
}

export function markSubmissionNoticeRead(id) {
  return authRequest(`/notifikasi-setoran/${encodeURIComponent(id)}/dibaca`, {
    method: "POST",
    requiresSession: true,
  });
}

export function readClassStudents(classId, periodId, signal) {
  return authRequest(
    `/rombel/${encodeURIComponent(classId)}/siswa?periode_id=${encodeURIComponent(periodId)}`,
    { signal, requiresSession: true },
  );
}

export function readStudentUpdates(periodId, fingerprint = '', signal) {
  return authRequest(`/siswa/pembaruan?periode_id=${encodeURIComponent(periodId)}&sidik=${encodeURIComponent(fingerprint)}`, { signal, requiresSession: true });
}

export function readStudentRecovery(accountId, localKey = '') {
  return authRequest(`/siswa/pemulihan?kunci=${encodeURIComponent(localKey)}`, { requiresSession: true, expectedAccountId: accountId });
}
export function reserveStudentRecovery(accountId, record) {
  return authRequest('/siswa/pemulihan', { method: 'PUT', body: { key: record.key, kind: record.kind, args: record.args }, idempotencyKey: record.key, requiresSession: true, expectedAccountId: accountId });
}
export function finishStudentRecovery(accountId, key) {
  return authRequest(`/siswa/pemulihan/${encodeURIComponent(key)}/selesai`, { method: 'DELETE', requiresSession: true, expectedAccountId: accountId });
}

export function addStudent(details) {
  return authRequest("/siswa", {
    method: "POST",
    body: details,
    requiresSession: true,
  });
}

export function importStudents(year, semester, rows, idempotencyKey) {
  return authRequest("/siswa/impor", {
    method: "POST",
    body: { tahun_ajaran: year, semester, rows },
    requiresSession: true,
    idempotencyKey,
  });
}

export async function ensureStudentImportRecovery() {
  const capability = await authRequest("/kapabilitas-operasi-siswa", {
    requiresSession: true,
  });
  if (capability?.idempotensi_impor_siswa !== 1) {
    const error = new Error(
      "Server belum mendukung pemulihan impor siswa. Perbarui backend.",
    );
    error.status = 412;
    throw error;
  }
}

export async function importStudentsOnce(year, semester, rows, idempotencyKey) {
  await ensureStudentImportRecovery();
  return importStudents(year, semester, rows, idempotencyKey);
}

export function inspectStudentImport(year, semester, rows, idempotencyKey) {
  return authRequest("/siswa/impor/status", {
    method: "POST",
    body: { tahun_ajaran: year, semester, rows },
    requiresSession: true,
    idempotencyKey,
  });
}

export function closeStudentImport(year, semester, rows, idempotencyKey) {
  return authRequest("/siswa/impor/tutup", {
    method: "POST",
    body: { tahun_ajaran: year, semester, rows },
    requiresSession: true,
    idempotencyKey,
  });
}

export function readStudentImportRecovery() {
  return authRequest("/siswa/impor/pemulihan", { requiresSession: true });
}

export function registerStudentImportRecovery(record) {
  return authRequest("/siswa/impor/pemulihan", {
    method: "POST",
    body: record,
    requiresSession: true,
  });
}

export function finishStudentImportRecovery(key) {
  return authRequest("/siswa/impor/pemulihan", {
    method: "DELETE",
    body: { key },
    requiresSession: true,
  });
}

export function editStudent(id, classId, periodId, details) {
  return authRequest(
    `/siswa/${encodeURIComponent(id)}?rombel_id=${encodeURIComponent(classId)}&periode_id=${encodeURIComponent(periodId)}`,
    { method: "PATCH", body: details, requiresSession: true },
  );
}

export function endStudentMembership(id, classId, periodId) {
  return authRequest(
    `/siswa/${encodeURIComponent(id)}/keanggotaan?rombel_id=${encodeURIComponent(classId)}&periode_id=${encodeURIComponent(periodId)}`,
    { method: "DELETE", requiresSession: true },
  );
}

export function readProgressionCandidates(periodId, classId, signal) {
  return authRequest(`/siswa/perkembangan?periode_id=${encodeURIComponent(periodId)}&rombel_id=${encodeURIComponent(classId)}`, {signal, requiresSession:true});
}
export function readAlumni(options = {}, signal) {
  const query = new URLSearchParams(); for(const [key,value] of Object.entries(options)) if(value !== "" && value != null) query.set(key,String(value));
  return authRequest(`/alumni?${query}`,{signal,requiresSession:true});
}
export function readStudentTransferNote(studentId,classId,periodId,signal) {
  return authRequest(`/siswa/${encodeURIComponent(studentId)}/perpindahan?periode_id=${encodeURIComponent(periodId)}&rombel_id=${encodeURIComponent(classId)}`,{signal,requiresSession:true});
}

export function readStudentMembershipHistory(periodId, signal, options = {}) {
  const query = new URLSearchParams({ periode_id: String(periodId) });
  for (const [key, value] of Object.entries(options)) if (value !== "" && value != null) query.set(key, String(value));
  return authRequest(
    `/siswa/riwayat-keanggotaan?${query}`,
    { signal, requiresSession: true },
  );
}

export function importStudentBiodataApi(periodId, rows) {
  return authRequest(
    `/siswa/biodata/impor?periode_id=${encodeURIComponent(periodId)}`,
    { method: "POST", body: { rows }, requiresSession: true },
  );
}

// A preflight avoids replaying against older servers that ignore the key.
export async function studentMutationOnce(kind, args, key, expectedAccountId) {
  if (!/^[a-f0-9]{32}$/.test(key || "") || !Array.isArray(args))
    throw new Error("Identitas proses siswa tidak valid.");
  let action;
  if (kind === "tambah" && args.length === 1)
    action = (idempotencyKey) =>
      authRequest("/siswa", {
        method: "POST",
        body: args[0],
        requiresSession: true,
        expectedAccountId,
        idempotencyKey,
      });
  else if (kind === "edit" && args.length === 4)
    action = (idempotencyKey) =>
      authRequest(
        `/siswa/${encodeURIComponent(args[0])}?rombel_id=${encodeURIComponent(args[1])}&periode_id=${encodeURIComponent(args[2])}`,
        {
          method: "PATCH",
          body: args[3],
          requiresSession: true,
          expectedAccountId,
          idempotencyKey,
        },
      );
  else if (kind === "biodata" && args.length === 4)
    action = (idempotencyKey) =>
      authRequest(
        `/siswa/${encodeURIComponent(args[0])}/biodata?rombel_id=${encodeURIComponent(args[1])}&periode_id=${encodeURIComponent(args[2])}`,
        {
          method: "PATCH",
          body: args[3],
          requiresSession: true,
          expectedAccountId,
          idempotencyKey,
        },
      );
  else if (kind === "akhiri" && args.length === 3)
    action = (idempotencyKey) =>
      authRequest(
        `/siswa/${encodeURIComponent(args[0])}/keanggotaan?rombel_id=${encodeURIComponent(args[1])}&periode_id=${encodeURIComponent(args[2])}`,
        { method: "DELETE", requiresSession: true, idempotencyKey, expectedAccountId },
      );
  else if (kind === "perkembangan" && args.length === 4)
    action = idempotencyKey => authRequest(`/siswa/${encodeURIComponent(args[0])}/perkembangan?rombel_id=${encodeURIComponent(args[1])}&periode_id=${encodeURIComponent(args[2])}`, {method:"POST",body:args[3],requiresSession:true,expectedAccountId,idempotencyKey});
  else if (kind === "pembersihan" && args.length === 4)
    action = (idempotencyKey) => authRequest(`/siswa/${encodeURIComponent(args[0])}/pembersihan`, { method: "POST", body: args[3], requiresSession: true, expectedAccountId, idempotencyKey });
  else if (kind === "impor-biodata" && args.length === 2)
    action = (idempotencyKey) =>
      authRequest(
        `/siswa/biodata/impor?periode_id=${encodeURIComponent(args[0])}`,
        {
          method: "POST",
          body: { rows: args[1] },
          requiresSession: true,
          expectedAccountId,
          idempotencyKey,
        },
      );
  else throw new Error("Jenis proses siswa tidak valid.");
  return trackMutation(async () => {
    try {
      const capability = await authRequest("/kapabilitas-operasi-siswa", {
        requiresSession: true,
      });
      if (capability?.idempotensi_siswa !== 1 || (kind === "perkembangan" && capability?.perkembangan_siswa !== 1) || (kind === "pembersihan" && capability?.pembersihan_siswa !== 1) || (kind === "impor-biodata" && capability?.impor_baris_parsial !== 1))
        throw new Error("Kemampuan tidak tersedia");
    } catch {
      const error = new Error(
        "Server belum mendukung pemulihan proses siswa. Perbarui backend sebelum menyimpan.",
      );
      error.status = 412;
      throw error;
    }
    try {
      return await action(key);
    } catch (error) {
      if (error?.status && error.status !== 408 && error.status < 500)
        throw error;
      try {
        return await action(key);
      } catch {
        const uncertain = new Error(
          "Hasil perubahan siswa belum pasti. Periksa hasil proses.",
        );
        uncertain.operationKey = key;
        throw uncertain;
      }
    }
  });
}

export function readStudentEditOperation(key, signal) {
  if (!/^[a-f0-9]{32}$/.test(key || ""))
    throw new Error("Identitas proses siswa tidak valid.");
  return authRequest(`/operasi-edit-siswa/${key}`, {
    signal,
    requiresSession: true,
  });
}

export function cancelStudentOperation(key) {
  if (!/^[a-f0-9]{32}$/.test(key || ""))
    throw new Error("Identitas proses siswa tidak valid.");
  return trackMutation(() =>
    authRequest(`/operasi-siswa/${key}/batalkan`, {
      method: "POST",
      requiresSession: true,
    }),
  );
}

export function closeStudentOperation(key) {
  if (!/^[a-f0-9]{32}$/.test(key || ""))
    throw new Error("Identitas proses siswa tidak valid.");
  return trackMutation(() =>
    authRequest(`/operasi-siswa/${key}/tutup`, {
      method: "POST",
      requiresSession: true,
    }),
  );
}

export function readMasterClasses(year, signal) {
  return authRequest(`/master-kelas?tahun_ajaran=${encodeURIComponent(year)}`, {
    signal,
    requiresSession: true,
  });
}

export function addMasterClass(year, code, key = newOperationKey(), importing = false, expectedAccountId) {
  return masterMutationOnce(
    (idempotencyKey) =>
      authRequest("/master-kelas", {
        method: "POST",
        body: { tahun_ajaran: year, kode: code, ...(importing && {impor:true}) },
        requiresSession: true,
        expectedAccountId,
        idempotencyKey,
      }),
    key,
  );
}

export function deleteMasterClass(id, key = newOperationKey(), expectedAccountId) {
  return masterMutationOnce(
    (idempotencyKey) =>
      authRequest(`/master-kelas/${encodeURIComponent(id)}`, {
        method: "DELETE",
        requiresSession: true,
        expectedAccountId,
        idempotencyKey,
      }),
    key,
  );
}

export function closeMasterOperation(key, expectedAccountId) {
  if (!/^[a-f0-9]{32}$/.test(key || ""))
    throw new Error("Identitas proses master tidak valid.");
  return trackMutation(() =>
    authRequest(`/admin/operasi-master/${key}/tutup`, {
      method: "POST",
      requiresSession: true,
      expectedAccountId,
    }),
  );
}

export function readMasterRecovery(accountId,localKey='') {
  return authRequest(`/master/pemulihan?kunci=${encodeURIComponent(localKey)}`,{requiresSession:true,expectedAccountId:accountId});
}
export function reserveMasterRecovery(accountId,operation) {
  return authRequest('/master/pemulihan',{method:'PUT',body:{key:operation.key,kind:operation.kind,args:operation.args},idempotencyKey:operation.key,requiresSession:true,expectedAccountId:accountId});
}
export function finishMasterRecovery(accountId,key) {
  return authRequest(`/master/pemulihan/${encodeURIComponent(key)}`,{method:'DELETE',requiresSession:true,expectedAccountId:accountId});
}

export function readAdminOperation(key, signal, expectedAccountId) {
  return authRequest(`/admin/operasi/${encodeURIComponent(key)}`, {
    signal,
    requiresSession: true,
    expectedAccountId,
  });
}

export function saveWaliAssignments(
  periodId,
  year,
  semester,
  rows,
  key = newOperationKey(),
  expectedAccountId,
) {
  return trackMutation(() =>
    retryUncertainOperation(async (idempotencyKey) => {
      const result = await authRequest("/wali/penugasan", {
        method: "POST",
        body: { periode_id: periodId, tahun_ajaran: year, semester, rows },
        requiresSession: true,
        idempotencyKey,
        expectedAccountId,
      });
      if (
        !result ||
        !Array.isArray(result.baru) ||
        !Number.isSafeInteger(result.updated) ||
        result.updated !== rows.length
      )
        throw new Error("Hasil penyimpanan penugasan tidak lengkap.");
      return result;
    }, key),
  );
}

export function importWaliAssignments(
  periodId,
  year,
  semester,
  rows,
  key = newOperationKey(),
  expectedAccountId,
) {
  return trackMutation(() =>
    retryUncertainOperation(async (idempotencyKey) => {
      const result = await authRequest("/wali/penugasan/impor", {
        method: "POST",
        body: { periode_id: periodId, tahun_ajaran: year, semester, rows },
        requiresSession: true,
        idempotencyKey,
        expectedAccountId,
      });
      const expected = new Set(rows.map((item) => item.row));
      if (
        !result ||
        !Array.isArray(result.baru) ||
        !Array.isArray(result.hasil) ||
        result.hasil.length !== rows.length ||
        result.hasil.some(
          (item) =>
            !expected.delete(item.row) ||
            typeof item.kelas !== "string" ||
            (item.error && typeof item.error.error !== "string"),
        ) ||
        expected.size
      ) {
        throw new Error("Hasil impor penugasan tidak lengkap.");
      }
      return result;
    }, key),
  );
}

export function readSetupStatus(signal) {
  return authRequest("/setup", { signal });
}

export function createSuperuser(details) {
  return authRequest("/setup/superuser", { method: "POST", body: details });
}

export function updateProfile(details, idempotencyKey, expectedAccountId) {
  return authRequest("/me", {
    method: "PATCH",
    body: details,
    requiresSession: true,
    idempotencyKey,
    expectedAccountId,
  });
}

export async function updateProfilePhoto(
  photo,
  idempotencyKey,
  expectedAccountId,
) {
  await authRequest("/me/foto", {
    method: "PUT",
    contentType: photo.type,
    body: photo,
    requiresSession: true,
    idempotencyKey,
    expectedAccountId,
  });
  return `/api/v1/me/foto?v=${Date.now()}`;
}

export function removeProfilePhoto(idempotencyKey, expectedAccountId) {
  return authRequest("/me/foto", {
    method: "DELETE",
    requiresSession: true,
    idempotencyKey,
    expectedAccountId,
  });
}

export function updateProfilePassword(
  current,
  next,
  idempotencyKey,
  expectedAccountId,
) {
  return authRequest("/me/password", {
    method: "PUT",
    body: { password_saat_ini: current, password_baru: next },
    requiresSession: true,
    idempotencyKey,
    expectedAccountId,
  });
}

export async function ensureProfileRecovery() {
  const capability = await authRequest("/me/kapabilitas", {
    requiresSession: true,
  });
  if (capability?.idempotensi_profil !== 1) {
    const error = new Error(
      "Server belum mendukung pemulihan Profil. Perbarui backend sebelum menyimpan.",
    );
    error.status = 412;
    throw error;
  }
}
export function readProfileOperation(key, expectedAccountId) {
  return authRequest(`/me/operasi/${encodeURIComponent(key)}`, {
    requiresSession: true,
    expectedAccountId,
  });
}
export function closeProfileOperation(key, expectedAccountId) {
  return authRequest(`/me/operasi/${encodeURIComponent(key)}/tutup`, {
    method: "POST",
    requiresSession: true,
    expectedAccountId,
  });
}
export function readProfileRecovery(accountId,key='') {
  return authRequest(`/me/pemulihan?kunci=${encodeURIComponent(key)}`,{requiresSession:true,expectedAccountId:accountId});
}
export function reserveProfileRecovery(accountId,record) {
  return authRequest('/me/pemulihan',{method:'PUT',body:{key:record.key,kind:record.kind,args:record.args},idempotencyKey:record.key,requiresSession:true,expectedAccountId:accountId});
}
export function finishProfileRecovery(accountId,key) {
  return authRequest(`/me/pemulihan/${encodeURIComponent(key)}`,{method:'DELETE',requiresSession:true,expectedAccountId:accountId});
}

export function readAdminRecovery(signal) {
  return authRequest("/me/recovery", { signal, requiresSession: true });
}

export function updateAdminRecovery(action, body) {
  return authRequest(`/me/recovery/${action}`, {
    method: "POST",
    body,
    requiresSession: true,
  });
}

export function readRecoveryOptions(signal) {
  return authRequest("/auth/recovery", { signal });
}

export function requestRecoveryEmail(username) {
  return authRequest("/auth/recovery/email", {
    method: "POST",
    body: { username },
  });
}

export async function resetAdminPassword(body) {
  await authRequest("/auth/recovery/reset", { method: "POST", body });
  window.dispatchEvent(new Event(sessionRejectedEvent));
}
