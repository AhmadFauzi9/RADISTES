package services

import (
	"crypto/sha256"
	"testing"
)

func TestIdempotentOperationValidation(t *testing.T) {
	valid := IdempotentOperation{AccountID: 1, Key: "abcdefghijklmnop", Kind: "siswa.edit", Payload: []byte(`{"nilai":0}`)}
	if err := valid.validate(); err != nil {
		t.Fatal(err)
	}
	for _, operation := range []IdempotentOperation{
		{Key: valid.Key, Kind: valid.Kind, Payload: valid.Payload},
		{AccountID: 1, Key: "short", Kind: valid.Kind, Payload: valid.Payload},
		{AccountID: 1, Key: valid.Key, Kind: "INVALID", Payload: valid.Payload},
		{AccountID: 1, Key: valid.Key, Kind: valid.Kind},
	} {
		if operation.validate() == nil {
			t.Fatalf("accepted invalid operation: %+v", operation)
		}
	}
	hash := sha256.Sum256(valid.Payload)
	if !equalOperationHash(hash[:], hash) || equalOperationHash(hash[:31], hash) {
		t.Fatal("hash comparison failed")
	}
}
