-- Rename only the legacy built-in arts subject. Keep its ID, grades and assignments.
UPDATE master_mata_pelajaran
SET kode='SBK', nama='Seni Budaya Keterampilan'
WHERE id='seni' AND kode='SBP' AND nama='Seni Budaya / Prakarya'
  AND dihapus=FALSE
  AND NOT EXISTS (SELECT 1 FROM (SELECT id,kode,dihapus FROM master_mata_pelajaran) existing
                  WHERE existing.id<>'seni' AND UPPER(existing.kode)='SBK' AND existing.dihapus=FALSE);

UPDATE status_master_mata_pelajaran
SET revisi=revisi+1
WHERE id=1 AND EXISTS (SELECT 1 FROM master_mata_pelajaran
                      WHERE id='seni' AND kode='SBK' AND nama='Seni Budaya Keterampilan' AND dihapus=FALSE);
