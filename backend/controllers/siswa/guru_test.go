package siswa

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"radistes/backend/models"
)

func TestTeachersRequiresAdmin(t *testing.T) {
	w := httptest.NewRecorder()
	Controller{}.Teachers(w, httptest.NewRequest(http.MethodGet, "/api/v1/guru", nil), models.Account{})
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d", w.Code)
	}
}

func TestAddTeacherRequiresAdmin(t *testing.T) {
	w := httptest.NewRecorder()
	Controller{}.AddTeacher(w, httptest.NewRequest(http.MethodPost, "/api/v1/guru", nil), models.Account{})
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d", w.Code)
	}
}

func TestSubjectTeacherAssignmentsRequiresAdmin(t *testing.T) {
	w := httptest.NewRecorder()
	Controller{}.SubjectTeacherAssignments(w, httptest.NewRequest(http.MethodGet, "/api/v1/guru-mapel?periode_id=1", nil), models.Account{})
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d", w.Code)
	}
}
