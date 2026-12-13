export function studentEditExpectation(student, includeIdentity = false, includeBiodata = true) {
  return {
    ...(includeBiodata && { biodata: {
      tempat_lahir: student.biodata?.tempatLahir || '',
      tanggal_lahir: student.biodata?.tanggalLahir || '',
      nama_orang_tua: student.biodata?.namaOrangTua || '',
    } }),
    ...(includeIdentity && { identitas: { nama: student.nama || '', lp: student.lp || '', keterangan: student.keterangan || '' } }),
  };
}
