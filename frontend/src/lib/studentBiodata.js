export const STUDENT_BIODATA_KEY = "radister_student_biodata";
export const STUDENT_BIODATA_FIELDS = [
  { key: "tempatLahir", label: "Tempat Lahir", type: "text" },
  { key: "tanggalLahir", label: "Tanggal Lahir", type: "date" },
  { key: "namaOrangTua", label: "Nama Orang Tua", type: "text" },
];

export function removeLegacyStudentBiodata(storage) {
  storage.removeItem(STUDENT_BIODATA_KEY);
}

const birthDateFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function formatStudentBirth({ tempatLahir, tanggalLahir }) {
  const date = new Date(tanggalLahir);
  const dateLabel =
    tanggalLahir && !Number.isNaN(date.getTime())
      ? birthDateFormat.format(date)
      : "";
  return [tempatLahir, dateLabel].filter(Boolean).join(", ");
}
