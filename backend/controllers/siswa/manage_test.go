package siswa

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"radistes/backend/models"
)

func TestStudentManagementAdminOnly(t *testing.T) {
	for name, handler := range map[string]func(http.ResponseWriter, *http.Request, models.Account){"add": Controller{}.AddStudent, "import": Controller{}.ImportStudents, "end": Controller{}.EndMembership, "history": Controller{}.MembershipHistory} {
		t.Run(name, func(t *testing.T) {
			w := httptest.NewRecorder()
			handler(w, httptest.NewRequest(http.MethodPost, "/", nil), models.Account{})
			if w.Code != http.StatusForbidden {
				t.Fatalf("status %d", w.Code)
			}
		})
	}
}
