package routes

import (
	"database/sql"
	"net/http"
	"os"

	"radistes/backend/config"
	"radistes/backend/controllers"
	"radistes/backend/controllers/auth"
	"radistes/backend/controllers/siswa"
	"radistes/backend/controllers/wali"
	"radistes/backend/middleware"
	"radistes/backend/services"
)

func New(db *sql.DB, secureCookies bool) http.Handler {
	return NewWithRecovery(db, secureCookies, services.NewRecovery(db, os.Getenv("RADISTES_RECOVERY_KEY"), config.RecoveryMailer()))
}

func NewWithRecovery(db *sql.DB, secureCookies bool, recovery *services.Recovery) http.Handler {
	accounts := auth.New(db, secureCookies, os.Getenv("RADISTES_SETUP_TOKEN"), recovery)
	students := siswa.Controller{DB: db}
	homeroom := wali.Controller{DB: db}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/health", controllers.Health(db))
	mux.HandleFunc("GET /api/v1/setup", accounts.SetupStatus)
	mux.HandleFunc("POST /api/v1/setup/superuser", accounts.CreateSuperuser)
	mux.HandleFunc("POST /api/v1/auth/login", accounts.Login)
	mux.HandleFunc("POST /api/v1/auth/logout", accounts.Logout)
	mux.HandleFunc("GET /api/v1/auth/recovery", accounts.RecoveryOptions)
	mux.HandleFunc("POST /api/v1/auth/recovery/email", accounts.RequestRecoveryEmail)
	mux.HandleFunc("POST /api/v1/auth/recovery/reset", accounts.ResetPassword)
	mux.HandleFunc("GET /api/v1/me", middleware.RequireSession(db, accounts.Me))
	mux.HandleFunc("GET /api/v1/akun-guru", middleware.RequireSession(db, accounts.TeacherAccounts))
	mux.HandleFunc("GET /api/v1/guru", middleware.RequireSession(db, students.Teachers))
	mux.HandleFunc("POST /api/v1/guru", middleware.RequireSession(db, students.AddTeacher))
	mux.HandleFunc("DELETE /api/v1/guru/{id}", middleware.RequireSession(db, students.DeleteTeacher))
	mux.HandleFunc("GET /api/v1/guru-mapel", middleware.RequireSession(db, students.SubjectTeacherAssignments))
	mux.HandleFunc("POST /api/v1/guru-mapel", middleware.RequireSession(db, students.SaveSubjectTeacherAssignments))
	mux.HandleFunc("DELETE /api/v1/guru-mapel/{id}", middleware.RequireSession(db, students.DeleteSubjectTeacherAssignment))
	mux.HandleFunc("POST /api/v1/akun-guru/siapkan", middleware.RequireSession(db, accounts.PrepareTeacherAccounts))
	mux.HandleFunc("POST /api/v1/akun-guru/{kode}/password-sementara", middleware.RequireSession(db, accounts.CreateTeacherTemporaryPassword))
	mux.HandleFunc("PATCH /api/v1/me", middleware.RequireSession(db, accounts.UpdateProfile))
	mux.HandleFunc("GET /api/v1/me/foto", middleware.RequireSession(db, accounts.ProfilePhoto))
	mux.HandleFunc("PUT /api/v1/me/foto", middleware.RequireSession(db, accounts.UpdateProfilePhoto))
	mux.HandleFunc("DELETE /api/v1/me/foto", middleware.RequireSession(db, accounts.RemoveProfilePhoto))
	mux.HandleFunc("PUT /api/v1/me/password", middleware.RequireSession(db, accounts.UpdatePassword))
	mux.HandleFunc("GET /api/v1/me/recovery", middleware.RequireSession(db, accounts.RecoveryStatus))
	mux.HandleFunc("POST /api/v1/me/recovery/authenticator", middleware.RequireSession(db, accounts.StartAuthenticator))
	mux.HandleFunc("POST /api/v1/me/recovery/authenticator/confirm", middleware.RequireSession(db, accounts.ConfirmAuthenticator))
	mux.HandleFunc("POST /api/v1/me/recovery/authenticator/rotate", middleware.RequireSession(db, accounts.StartAuthenticatorRotation))
	mux.HandleFunc("POST /api/v1/me/recovery/authenticator/rotate/confirm", middleware.RequireSession(db, accounts.ConfirmAuthenticatorRotation))
	mux.HandleFunc("POST /api/v1/me/recovery/backup", middleware.RequireSession(db, accounts.RenewBackup))
	mux.HandleFunc("POST /api/v1/me/recovery/email", middleware.RequireSession(db, accounts.BeginRecoveryEmail))
	mux.HandleFunc("POST /api/v1/me/recovery/email/confirm", middleware.RequireSession(db, accounts.ConfirmRecoveryEmail))
	mux.HandleFunc("GET /api/v1/periode", middleware.RequireSession(db, students.ListPeriods))
	mux.HandleFunc("GET /api/v1/tahun-ajaran", middleware.RequireSession(db, students.AcademicYears))
	mux.HandleFunc("POST /api/v1/tahun-ajaran", middleware.RequireSession(db, students.AddAcademicYear))
	mux.HandleFunc("PUT /api/v1/tahun-ajaran/{id}/aktif", middleware.RequireSession(db, students.ActivateAcademicYear))
	mux.HandleFunc("GET /api/v1/rombel", middleware.RequireSession(db, students.ListClasses))
	mux.HandleFunc("GET /api/v1/master-kelas", middleware.RequireSession(db, students.MasterClasses))
	mux.HandleFunc("POST /api/v1/master-kelas", middleware.RequireSession(db, students.AddMasterClass))
	mux.HandleFunc("DELETE /api/v1/master-kelas/{id}", middleware.RequireSession(db, students.DeleteMasterClass))
	mux.HandleFunc("GET /api/v1/rombel/{id}/siswa", middleware.RequireSession(db, students.List))
	mux.HandleFunc("PATCH /api/v1/siswa/{id}/biodata", middleware.RequireSession(db, students.UpdateBiodata))
	mux.HandleFunc("POST /api/v1/siswa/biodata/impor", middleware.RequireSession(db, students.ImportBiodata))
	mux.HandleFunc("POST /api/v1/wali/penugasan", middleware.RequireSession(db, homeroom.Save))
	return middleware.Protect(mux)
}
