package services

import (
	"context"
	"database/sql"
)

// A missing snapshot indicates damaged locked-roster data; editing must not
// silently recreate it or report success while the report source is unusable.
func ensureLockedIdentityPresent(ctx context.Context, tx *sql.Tx, studentID uint64) error {
	var missing bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS (
		SELECT 1 FROM keanggotaan_rombel k
		JOIN kunci_leger l ON l.periode_id=k.periode_id AND l.rombel_id=k.rombel_id AND l.terkunci=TRUE
		LEFT JOIN identitas_siswa_terkunci i ON i.periode_id=k.periode_id AND i.rombel_id=k.rombel_id AND i.siswa_id=k.siswa_id
		WHERE k.siswa_id=? AND k.aktif=TRUE AND i.siswa_id IS NULL
	)`, studentID).Scan(&missing)
	if err != nil {
		return err
	}
	if missing {
		return studentInputError("Salinan identitas siswa pada Leger terkunci tidak tersedia. Periksa integritas data sebelum memperbaiki biodata.")
	}
	return nil
}

// Lock each affected class before changing identity snapshots. Publishing and
// ledger locking take the same class lock, so they cannot observe a partial
// identity update. Existing published archives are separate immutable rows.
func lockStudentIdentityScopes(ctx context.Context, tx *sql.Tx, studentID, classID uint64) error {
	rows, err := tx.QueryContext(ctx, `SELECT r.id FROM rombel r WHERE r.id=? OR EXISTS (SELECT 1 FROM identitas_siswa_terkunci i WHERE i.rombel_id=r.id AND i.siswa_id=?) OR EXISTS (SELECT 1 FROM keanggotaan_rombel k WHERE k.rombel_id=r.id AND k.siswa_id=? AND k.aktif=TRUE) ORDER BY r.id FOR UPDATE`, classID, studentID, studentID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var ignored uint64
		if err = rows.Scan(&ignored); err != nil {
			return err
		}
	}
	return rows.Err()
}

func syncLockedStudentIdentity(ctx context.Context, tx *sql.Tx, studentID uint64) error {
	_, err := tx.ExecContext(ctx, `UPDATE identitas_siswa_terkunci i JOIN siswa s ON s.id=i.siswa_id SET i.nis=s.nis,i.nisn=s.nisn,i.nama=s.nama,i.lp=s.lp,i.keterangan=s.keterangan,i.tempat_lahir=s.tempat_lahir,i.tanggal_lahir=s.tanggal_lahir,i.nama_orang_tua=s.nama_orang_tua WHERE i.siswa_id=?`, studentID)
	return err
}
