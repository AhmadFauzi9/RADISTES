package siswa

import (
	"net/http"
	"net/http/httptest"
	"radister/backend/models"
	"testing"
)

func TestStudentRecoveryRejectsChangedAccountBeforeReadingOrWriting(t *testing.T) {
	c := Controller{}
	handlers := []func(http.ResponseWriter, *http.Request, models.Account){c.ReadStudentRecovery, c.ReserveStudentRecovery, c.FinishStudentRecovery, c.AddStudent, c.EditStudent, c.EndMembership, c.UpdateBiodata, c.ImportBiodata, c.ReadCatalogRecovery, c.ReserveCatalogRecovery, c.FinishCatalogRecovery, c.SaveSubjectCatalog, c.CloseSubjectCatalogOperation, c.ReadMasterRecovery, c.ReserveMasterRecovery, c.FinishMasterRecovery, c.AddMasterClass, c.DeleteMasterClass, c.AddAcademicYear, c.ActivateAcademicYear, c.CloseMasterOperation}
	for i, handler := range handlers {
		r := httptest.NewRequest("POST", "/uji", nil)
		r.Header.Set("X-Radister-Account", "42")
		w := httptest.NewRecorder()
		handler(w, r, models.Account{ID: 43, Admin: true})
		if w.Code != 409 {
			t.Fatalf("handler %d: got %d", i, w.Code)
		}
	}
}
