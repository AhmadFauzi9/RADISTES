-- Add the approved Mulok subject and disable the former Bahasa Daerah entry.
-- Keep stable IDs so existing grades and assignments remain addressable.
INSERT INTO master_mata_pelajaran (id,nama,kode,induk_id,aktif,urutan,dihapus)
SELECT 'mulok','Muatan Lokal','MULOK',NULL,FALSE,
       COALESCE((SELECT MAX(urutan)+1 FROM master_mata_pelajaran),1),FALSE
WHERE NOT EXISTS (SELECT 1 FROM master_mata_pelajaran WHERE id='mulok');

UPDATE master_mata_pelajaran
SET aktif=FALSE
WHERE id='mulok' AND dihapus=FALSE;

UPDATE master_mata_pelajaran
SET aktif=FALSE
WHERE id='bdaerah' AND dihapus=FALSE;

INSERT INTO master_mata_pelajaran (id,nama,kode,induk_id,aktif,urutan,dihapus)
SELECT 'albalaghy','Al Balaghy','AB','mulok',TRUE,
       COALESCE((SELECT MAX(urutan)+1 FROM master_mata_pelajaran),1),FALSE
WHERE NOT EXISTS (SELECT 1 FROM master_mata_pelajaran WHERE id='albalaghy');

UPDATE master_mata_pelajaran
SET nama='Al Balaghy', kode='AB', induk_id='mulok', aktif=TRUE, dihapus=FALSE
WHERE id='albalaghy';

UPDATE status_master_mata_pelajaran
SET revisi=revisi+1
WHERE id=1;
