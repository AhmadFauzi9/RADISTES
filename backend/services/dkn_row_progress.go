package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
)

// Each committed snapshot and its grade changes are atomic. A lost connection
// rolls back only the current row; retrying the same payload continues from the
// persisted cursor. Closing takes the same locks and preserves completed rows.
func importDKNRowsOnce(ctx context.Context, db *sql.DB, op IdempotentOperation, rows []LedgerCorrection, apply func(*sql.Tx, int) (bool, ImportRowFailure, error)) (ImportBatchResult, error) {
	result := ImportBatchResult{OK: true, Failed: []ImportRowFailure{}}
	if len(rows) < 1 || len(rows) > 1000 || op.validate() != nil {
		return result, studentInputError("Kirim 1–1.000 baris dengan identitas proses yang valid.")
	}
	for {
		if err := ctx.Err(); err != nil {
			return result, err
		}
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			return result, err
		}
		// Keep each iteration in its own scope so rollback is immediate on error.
		err = func() error {
			defer tx.Rollback()
			if e := requireActiveAdmin(ctx, tx, op.AccountID); e != nil {
				return e
			}
			previous, replay, e := BeginIdempotentOperation(ctx, tx, op)
			if e != nil {
				return e
			}
			if replay {
				// Completed snapshots omit pending/stopped fields. Decode into a
				// fresh value when another request advanced this same operation.
				result = ImportBatchResult{}
				if e = json.Unmarshal(previous, &result); e != nil {
					return e
				}
				if result.Stopped || len(result.Pending) == 0 {
					return tx.Commit()
				}
			} else {
				// Register remaining rows durably before applying the first grade.
				result.Pending = make([]ImportRowFailure, len(rows))
				ids := make([]any, len(rows))
				for i, row := range rows {
					number := row.RowNumber
					if number <= 0 {
						number = i + 1
					}
					result.Pending[i] = ImportRowFailure{Row: number, Subject: row.Subject}
					ids[i] = row.StudentID
				}
				students, e := tx.QueryContext(ctx, "SELECT id,nis,nama FROM siswa WHERE id IN ("+strings.TrimSuffix(strings.Repeat("?,", len(ids)), ",")+")", ids...)
				if e != nil {
					return e
				}
				identities := map[uint64]ImportRowFailure{}
				for students.Next() {
					var id uint64
					var identity ImportRowFailure
					if e = students.Scan(&id, &identity.NIS, &identity.Name); e != nil {
						students.Close()
						return e
					}
					identities[id] = identity
				}
				e = students.Err()
				students.Close()
				if e != nil {
					return e
				}
				for i, row := range rows {
					identity := identities[row.StudentID]
					result.Pending[i].NIS, result.Pending[i].Name = identity.NIS, identity.Name
				}
				raw, e := json.Marshal(result)
				if e != nil {
					return e
				}
				if e = CompleteIdempotentOperation(ctx, tx, op, raw); e != nil {
					return e
				}
				return tx.Commit()
			}
			index := len(rows) - len(result.Pending)
			if index < 0 || index >= len(rows) || result.Updated+result.Skipped+len(result.Failed) != index {
				return errors.New("catatan kemajuan impor DKN tidak valid")
			}
			if _, e = tx.ExecContext(ctx, "SAVEPOINT dkn_row"); e != nil {
				return e
			}
			changed, failure, rowErr := apply(tx, index)
			if rowErr != nil {
				var input StudentInputError
				if !errors.As(rowErr, &input) && !errors.Is(rowErr, sql.ErrNoRows) {
					return rowErr
				}
				if _, e = tx.ExecContext(ctx, "ROLLBACK TO SAVEPOINT dkn_row"); e != nil {
					return e
				}
				identity := result.Pending[0]
				failure.Row, failure.NIS, failure.Name, failure.Subject = identity.Row, identity.NIS, identity.Name, identity.Subject
				failure.Message = rowErr.Error()
				if errors.Is(rowErr, sql.ErrNoRows) {
					failure.Message = "Siswa tidak ditemukan pada kelas dan periode yang dipilih."
				}
				result.Failed = append(result.Failed, failure)
			} else if changed {
				result.Updated++
			} else {
				result.Skipped++
			}
			result.Pending = result.Pending[1:]
			raw, e := json.Marshal(result)
			if e != nil {
				return e
			}
			if len(raw) > 1<<20 {
				return errors.New("hasil proses DKN terlalu besar")
			}
			if _, e = tx.ExecContext(ctx, "UPDATE operasi_idempoten SET hasil_json=? WHERE akun_id=? AND kunci=?", raw, op.AccountID, op.Key); e != nil {
				return e
			}
			return tx.Commit()
		}()
		if err != nil {
			return result, err
		}
		if result.Stopped || len(result.Pending) == 0 {
			return result, nil
		}
	}
}
