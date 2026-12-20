package siswa

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radister/backend/models"
)

func TestGradeRequestsRejectMissingOrChangedOwnerBeforeDatabase(t *testing.T) {
	c := Controller{} // No database: rejected requests must never reach a query.
	handlers := map[string]func(http.ResponseWriter, *http.Request, models.Account){
		"koreksi": c.CorrectLedger, "pendukung": c.SaveReportSupport,
		"kunci": c.UpdateLegerLock, "impor-dkn": c.ImportDKNOnce,
		"draft": c.SaveGradeDraft, "setoran": c.SubmitGradeDraft,
		"periksa-nilai": c.ReadGradeOperation, "tutup-nilai": c.CloseGradeOperation,
		"tutup-dkn":       c.CloseDKNOperation,
		"pemulihan-leger": c.LedgerWriteOperation,
	}
	for name, handler := range handlers {
		for _, owner := range []string{"", "42", "invalid"} {
			for _, admin := range []bool{false, true} {
				t.Run(name+"/"+owner+"/"+map[bool]string{true: "admin", false: "guru"}[admin], func(t *testing.T) {
					r := httptest.NewRequest(http.MethodPost, "/uji", nil)
					r.Header.Set("X-Radister-Account", owner)
					w := httptest.NewRecorder()
					handler(w, r, models.Account{ID: 43, Admin: admin})
					if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), "Akun sudah berubah") {
						t.Fatalf("got %d %s", w.Code, w.Body.String())
					}
				})
			}
		}
	}
}

func TestGradeMatchingOwnerContinuesToExistingInputValidation(t *testing.T) {
	c := Controller{}
	handlers := []func(http.ResponseWriter, *http.Request, models.Account){
		c.CorrectLedger, c.SaveReportSupport, c.UpdateLegerLock, c.ImportDKNOnce,
		c.SaveGradeDraft, c.SubmitGradeDraft, c.ReadGradeOperation, c.CloseGradeOperation,
		c.LedgerWriteOperation,
	}
	for i, handler := range handlers {
		r := httptest.NewRequest(http.MethodPost, "/uji", nil)
		r.Header.Set("X-Radister-Account", "43")
		w := httptest.NewRecorder()
		handler(w, r, models.Account{ID: 43, Admin: true})
		if w.Code != http.StatusBadRequest {
			t.Fatalf("handler %d: matching account should reach ID validation, got %d %s", i, w.Code, w.Body.String())
		}
	}
}
