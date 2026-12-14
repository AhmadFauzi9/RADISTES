import test from "node:test";
import assert from "node:assert/strict";
import { removeLegacyGradeDrafts } from "../src/lib/gradeDraftStorage.js";
import { removeLegacyStudentBiodata } from "../src/lib/studentBiodata.js";
import { SCHOOL_INFO } from "../src/lib/masterData.js";

test("hanya menghapus seluruh kunci draft browser lama", () => {
  const values = new Map([
    ["radister_grade_draft:satu", "dummy"],
    ["radister_grade_draft:dua", "dummy"],
    ["radister_pengaturan", "tetap"],
  ]);
  const storage = {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
  };
  assert.equal(removeLegacyGradeDrafts(storage), 2);
  assert.deepEqual([...values.keys()], ["radister_pengaturan"]);
  assert.equal(removeLegacyGradeDrafts(storage), 0);
});

test("biodata contoh lama dibuang tanpa menghapus data browser lainnya", () => {
  const values = new Map([
    ["radister_student_biodata", '{"7A": "dummy"}'],
    ["radister_school_settings", "tetap"],
  ]);
  const storage = { removeItem: (key) => values.delete(key) };
  removeLegacyStudentBiodata(storage);
  removeLegacyStudentBiodata(storage);
  assert.deepEqual([...values.keys()], ["radister_school_settings"]);
});

test("pengaturan awal tidak mengisi identitas sekolah dan tanggal contoh", () => {
  for (const key of [
    "yayasan",
    "namaMadrasah",
    "nsm",
    "npsn",
    "alamatKop",
    "alamatLengkap",
    "tahunAjaran",
    "tglRaport",
    "titimangsa",
    "kepalaMadrasah",
    "nipKepala",
    "nipyKepala",
  ]) {
    assert.equal(SCHOOL_INFO[key], "", key);
  }
});
