package helper

import (
	"encoding/json"
	"io"
	"mime"
	"net/http"
)

func ReadJSON(w http.ResponseWriter, r *http.Request, limit int64, target any) bool {
	contentType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || contentType != "application/json" {
		Problem(w, http.StatusUnsupportedMediaType, "Gunakan application/json.")
		return false
	}

	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil || decoder.Decode(new(any)) != io.EOF {
		Problem(w, http.StatusBadRequest, "Data permintaan tidak valid.")
		return false
	}
	return true
}
