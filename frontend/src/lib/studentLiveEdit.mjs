import { studentEditExpectation } from './studentEditExpectation.mjs';

const fields = [
  ['nama','Nama siswa','identitas','nama'],['lp','L/P','identitas','lp'],['keterangan','Keterangan','identitas','keterangan'],
  ['tempatLahir','Tempat lahir','biodata','tempat_lahir'],['tanggalLahir','Tanggal lahir','biodata','tanggal_lahir'],['namaOrangTua','Nama orang tua','biodata','nama_orang_tua'],
];
const value = (row, key, group) => (group === 'biodata' ? row.biodata?.[key] : row[key]) || '';
export function studentDraft(student, isAdmin) {
  return {...student, biodata:{...student.biodata}, dataAwal:studentEditExpectation(student,isAdmin), remoteLatest:null, remoteMissing:false};
}
export function studentEditDifferences(draft, latest, isAdmin) {
  return fields.filter(([, , group])=>isAdmin || group==='biodata').map(([key,label,group,api])=>{
    const before=draft.dataAwal?.[group]?.[api] || '', mine=value(draft,key,group), current=value(latest,key,group);
    return {key,label,group,before,mine,current,conflict:mine!==before && current!==before && mine!==current};
  }).filter(row=>row.mine!==row.before || row.current!==row.before);
}
export function syncStudentDraft(draft, latest, isAdmin) {
  if (!latest || latest.classDbId!==draft.classDbId) return draft.remoteMissing ? draft : {...draft,remoteMissing:true,remoteLatest:null};
  const metadata={nis:latest.nis,nisn:latest.nisn,...(!isAdmin && {nama:latest.nama})};
  if (Object.keys(metadata).some(key=>draft[key]!==metadata[key])) draft={...draft,...metadata};
  const fresh=studentEditExpectation(latest,isAdmin);
  if (JSON.stringify(fresh)===JSON.stringify(draft.dataAwal)) return draft.remoteLatest || draft.remoteMissing ? {...draft,remoteLatest:null,remoteMissing:false} : draft;
  const dirty=JSON.stringify(studentEditExpectation(draft,isAdmin))!==JSON.stringify(draft.dataAwal);
  if (!dirty) return studentDraft({...draft,...latest},isAdmin);
  if (JSON.stringify(draft.remoteLatest)===JSON.stringify(latest) && !draft.remoteMissing) return draft;
  return {...draft,remoteLatest:latest,remoteMissing:false};
}
export function resolveStudentDraft(draft, decisions, isAdmin) {
  const latest=draft.remoteLatest;
  if (!latest || draft.remoteMissing) throw new Error('Data siswa terbaru belum tersedia.');
  const next={...draft,biodata:{...draft.biodata},dataAwal:studentEditExpectation(latest,isAdmin),remoteLatest:null};
  for (const {key,group,before,mine,current,conflict} of studentEditDifferences(draft,latest,isAdmin)) {
    if (conflict && !['mine','latest'].includes(decisions[key])) throw new Error('Pilih data yang digunakan pada setiap bagian yang bertabrakan.');
    const chosen=conflict ? (decisions[key]==='mine' ? mine : current) : mine===before ? current : mine;
    if (group==='biodata') next.biodata[key]=chosen; else next[key]=chosen;
  }
  return next;
}
