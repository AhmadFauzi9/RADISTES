package services

import (
	"context"
	"database/sql"
	"encoding/json"
)

type TeacherMutationFailure struct {
	Status  int    `json:"status"`
	Message string `json:"error"`
}

func (e *TeacherMutationFailure) Error() string { return e.Message }

func NewTeacherOperation(accountID uint64, key, kind string, payload any) (*IdempotentOperation, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	op := &IdempotentOperation{AccountID: accountID, Key: key, Kind: kind, Payload: raw}
	if op.validate() != nil {
		return nil, studentInputError("Identitas proses guru tidak valid.")
	}
	return op, nil
}
func beginTeacherMutation(ctx context.Context, tx *sql.Tx, operations []*IdempotentOperation) (bool, error) {
	if len(operations) == 0 || operations[0] == nil {
		return false, nil
	}
	op := operations[0]
	if err := requireActiveAdminRead(ctx, tx, op.AccountID); err != nil {
		return false, err
	}
	previous, replay, err := BeginIdempotentOperation(ctx, tx, *op)
	if err == nil && replay {
		var failure TeacherMutationFailure
		if json.Unmarshal(previous, &failure) == nil && failure.Message != "" {
			return false, &failure
		}
	}
	return replay, err
}

func recordTeacherFailure(ctx context.Context, tx *sql.Tx, operations []*IdempotentOperation, original error, status int, message string) error {
	if len(operations) == 0 || operations[0] == nil {
		return original
	}
	failure := &TeacherMutationFailure{Status: status, Message: message}
	raw, err := json.Marshal(failure)
	if err != nil {
		return err
	}
	if err = CompleteIdempotentOperation(ctx, tx, *operations[0], json.RawMessage(raw)); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	return failure
}
func finishTeacherMutation(ctx context.Context, tx *sql.Tx, operations []*IdempotentOperation) error {
	if len(operations) > 0 && operations[0] != nil {
		if err := CompleteIdempotentOperation(ctx, tx, *operations[0], json.RawMessage(`{"ok":true}`)); err != nil {
			return err
		}
	}
	return tx.Commit()
}
