import { trackMutation } from "./pendingMutations.mjs";
import { withMutationRequest } from "./mutationLifecycle.mjs";

const prefix = "/api/v1";
const uncertainMessage =
  "Hasil penerbitan belum dapat dipastikan. Periksa daftar versi sebelum mencoba lagi.";
export class ArchiveUncertainError extends Error {
  constructor() {
    super(uncertainMessage);
    this.name = "ArchiveUncertainError";
  }
}

function safeId(value) {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(
      "Identitas arsip, rombel, periode, atau siswa tidak valid.",
    );
  return String(value);
}

async function responseError(response, uncertain = false) {
  if (response.status === 401 && typeof window !== "undefined")
    window.dispatchEvent(new Event("radister:session-rejected"));
  if (uncertain && (response.status === 408 || response.status >= 500))
    return new ArchiveUncertainError();
  const payload = await response.json().catch(() => null);
  const error = new Error(
    payload?.error || "Permintaan arsip gagal. Periksa koneksi dan coba lagi.",
  );
  error.status = response.status;
  return error;
}

async function jsonRequest(path, { signal } = {}) {
  const response = await fetch(`${prefix}${path}`, {
    cache: "no-store",
    credentials: "same-origin",
    signal,
  });
  if (!response.ok) throw await responseError(response);
  return response.json();
}

export async function prepareReportArchive(classId, periodId, signal) {
  const result = await jsonRequest(
    `/rombel/${safeId(classId)}/arsip-raport/sumber?periode_id=${safeId(periodId)}`,
    { signal },
  );
  if (
    !result?.sumber ||
    !/^[0-9a-f]{64}$/i.test(result.sha256 || "") ||
    result.template_versi !== "raport-sts-v3"
  )
    throw new Error(
      "Sumber arsip tidak lengkap atau versi template tidak didukung.",
    );
  return result;
}

export async function listReportArchives(classId, periodId, signal) {
  const result = await jsonRequest(
    `/rombel/${safeId(classId)}/arsip-raport?periode_id=${safeId(periodId)}`,
    { signal },
  );
  if (!Array.isArray(result?.versi))
    throw new Error("Daftar versi arsip tidak lengkap.");
  return result;
}

export async function listReportArchiveStudents(publicationId, signal) {
  const result = await jsonRequest(
    `/arsip-raport/${safeId(publicationId)}/siswa`,
    { signal },
  );
  if (!Array.isArray(result?.siswa))
    throw new Error("Daftar siswa arsip tidak lengkap.");
  return result.siswa;
}

export async function readReportArchivePdf(publicationId, studentId, signal) {
  const response = await fetch(
    `${prefix}/arsip-raport/${safeId(publicationId)}/siswa/${safeId(studentId)}`,
    { cache: "no-store", credentials: "same-origin", signal },
  );
  if (!response.ok) throw await responseError(response);
  if (
    !(response.headers.get("content-type") || "")
      .toLowerCase()
      .startsWith("application/pdf")
  )
    throw new Error("Berkas arsip bukan PDF.");
  const blob = await response.blob();
  if (!blob.size) throw new Error("Berkas arsip kosong.");
  return blob;
}

export async function deleteReportArchiveStudent(
  publicationId,
  studentId,
  scope,
) {
  if (!["versi", "semua"].includes(scope))
    throw new Error("Cakupan penghapusan arsip tidak valid.");
  return trackMutation(() =>
    withMutationRequest(undefined, async (signal) => {
      const response = await fetch(
        `${prefix}/arsip-raport/${safeId(publicationId)}/siswa/${safeId(studentId)}?cakupan=${scope}`,
        {
          method: "DELETE",
          credentials: "same-origin",
          cache: "no-store",
          signal,
        },
      );
      if (!response.ok) throw await responseError(response);
      const result = await response.json();
      if (!Number.isSafeInteger(result?.dihapus) || result.dihapus < 1)
        throw new Error("Hasil penghapusan arsip tidak lengkap.");
      return result.dihapus;
    }),
  );
}

export async function readReportArchivePresence(
  publicationId,
  studentId,
  scope,
) {
  if (!["versi", "semua"].includes(scope))
    throw new Error("Cakupan penghapusan arsip tidak valid.");
  const result = await jsonRequest(
    `/arsip-raport/${safeId(publicationId)}/siswa/${safeId(studentId)}/kehadiran-wali?cakupan=${scope}`,
  );
  if (
    !Array.isArray(result?.aktif) ||
    result.aktif.some(
      (item) =>
        !Number.isSafeInteger(item.periode_id) ||
        item.periode_id <= 0 ||
        ![item.kelas, item.tahun_ajaran, item.semester, item.jenis].every(
          (value) => typeof value === "string" && value,
        ),
    )
  )
    throw new Error("Status Wali tidak lengkap.");
  return result.aktif;
}

export async function publishReportArchive(
  classId,
  periodId,
  hash,
  reason,
  documents,
  templateVersion,
  templateFingerprint,
  operationKey,
) {
  return trackMutation(async () => {
    try {
      return await doPublishReportArchive(
        classId,
        periodId,
        hash,
        reason,
        documents,
        templateVersion,
        templateFingerprint,
        operationKey,
      );
    } catch (error) {
      if (!(error instanceof ArchiveUncertainError)) throw error;
      try {
        return await doPublishReportArchive(
          classId,
          periodId,
          hash,
          reason,
          documents,
          templateVersion,
          templateFingerprint,
          operationKey,
        );
      } catch {
        throw new ArchiveUncertainError();
      }
    }
  });
}

async function doPublishReportArchive(
  classId,
  periodId,
  hash,
  reason,
  documents,
  templateVersion,
  templateFingerprint,
  operationKey,
) {
  const classKey = safeId(classId),
    periodKey = safeId(periodId);
  if (
    !/^[0-9a-f]{64}$/i.test(hash || "") ||
    !Array.isArray(documents) ||
    !documents.length ||
    templateVersion !== "raport-sts-v3" ||
    !/^[0-9a-f]{64}$/.test(templateFingerprint || "") ||
    !/^[a-f0-9]{32}$/.test(operationKey || "")
  )
    throw new Error(
      "Sumber, template, identitas proses, atau dokumen arsip tidak lengkap.",
    );
  const form = new FormData();
  form.append("sha256", hash);
  form.append("template_versi", templateVersion);
  form.append("template_sidik", templateFingerprint);
  form.append("alasan", reason || "");
  const seen = new Set();
  let total = 0;
  for (const item of documents) {
    const id = safeId(item.studentId);
    if (
      seen.has(id) ||
      !(item.pdf instanceof Blob) ||
      !item.pdf.size ||
      item.pdf.size > 20 * 1024 * 1024
    )
      throw new Error("Dokumen siswa ganda, kosong, atau terlalu besar.");
    seen.add(id);
    total += item.pdf.size;
    if (total > 100_000_000 || seen.size > 100)
      throw new Error("Jumlah atau ukuran dokumen arsip terlalu besar.");
    form.append("dokumen", item.pdf, `${id}.pdf`);
  }
  return withMutationRequest(undefined, async (signal) => {
    let response;
    try {
      response = await fetch(
        `${prefix}/rombel/${classKey}/arsip-raport?periode_id=${periodKey}`,
        {
          method: "POST",
          headers: { "Idempotency-Key": operationKey },
          body: form,
          credentials: "same-origin",
          cache: "no-store",
          signal,
        },
      );
    } catch {
      throw new ArchiveUncertainError();
    }
    if (!response.ok) throw await responseError(response, true);
    const result = await response.json().catch(() => null);
    if (
      !Number.isSafeInteger(result?.id) ||
      result.id <= 0 ||
      !Number.isSafeInteger(result?.versi) ||
      result.versi <= 0
    )
      throw new ArchiveUncertainError();
    return result;
  });
}

export async function readReportArchiveOperation(operationKey) {
  if (!/^[a-f0-9]{32}$/.test(operationKey || ""))
    throw new Error("Identitas proses penerbitan tidak valid.");
  const result = await jsonRequest(`/operasi-arsip-raport/${operationKey}`);
  if (
    result?.status !== "selesai" ||
    !Number.isSafeInteger(result?.hasil?.id) ||
    !Number.isSafeInteger(result?.hasil?.versi)
  )
    throw new Error("Hasil proses penerbitan tidak lengkap.");
  return result.hasil;
}
