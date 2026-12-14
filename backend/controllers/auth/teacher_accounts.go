package auth

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"math/big"
	"net/http"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func (c *Controller) TeacherAccounts(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Daftar akun guru hanya tersedia untuk Admin.")
		return
	}
	accounts, err := models.TeacherAccounts(r.Context(), c.DB)
	if err != nil {
		helper.InternalError(w, "baca daftar akun guru", err)
		return
	}
	for i := range accounts {
		if len(accounts[i].EncryptedPassword) > 0 {
			accounts[i].Password, err = helper.DecryptTeacherPassword(accounts[i].Code, accounts[i].EncryptedPassword)
			if err != nil {
				accounts[i].PasswordUnavailable = true
			}
		}
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, accounts)
}

func (c *Controller) PrepareTeacherAccounts(w http.ResponseWriter, r *http.Request, account models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin yang bisa menyiapkan akun guru.")
		return
	}
	const batchSize = 6
	ctx := r.Context()
	teachers, err := models.UnregisteredTeachers(ctx, c.DB, batchSize+1)
	if err != nil {
		helper.InternalError(w, "baca guru tanpa akun", err)
		return
	}
	type issuedPassword struct {
		Code     string `json:"kode"`
		Password string `json:"password"`
	}
	issued := []issuedPassword{}
	more := len(teachers) > batchSize
	if len(teachers) > 0 {
		type pendingAccount struct {
			teacher  models.UnregisteredTeacher
			username string
			password string
			salt     [16]byte
			hash     []byte
		}
		pending := make([]pendingAccount, 0, batchSize)
		for _, teacher := range teachers[:min(len(teachers), batchSize)] {
			password, err := temporaryTeacherPassword()
			if err != nil {
				helper.InternalError(w, "buat sandi awal guru", err)
				return
			}
			item := pendingAccount{teacher: teacher, password: password}
			if username, valid := services.NormalizeUsername(services.WaliUsernameBase(teacher.Name)); valid {
				item.username = username
			}
			rand.Read(item.salt[:])
			item.hash, err = services.PasswordHash(password, item.salt[:])
			if err != nil {
				helper.InternalError(w, "siapkan sandi awal guru", err)
				return
			}
			pending = append(pending, item)
		}
		tx, err := c.DB.BeginTx(ctx, nil)
		if err != nil {
			helper.InternalError(w, "mulai penyiapan akun guru", err)
			return
		}
		defer tx.Rollback()
		for _, item := range pending {
			encrypted, err := helper.EncryptTeacherPassword(item.teacher.Code, item.password)
			if err != nil {
				helper.InternalError(w, "amankan password guru", err)
				return
			}
			created, err := models.CreateTeacherAccount(ctx, tx, item.teacher.ID, item.username, item.salt[:], item.hash, encrypted)
			if err != nil {
				helper.InternalError(w, "simpan akun guru", err)
				return
			}
			if created {
				issued = append(issued, issuedPassword{item.teacher.Code, item.password})
			}
		}
		if err := tx.Commit(); err != nil {
			helper.InternalError(w, "selesaikan penyiapan akun guru", err)
			return
		}
	}
	helper.JSON(w, http.StatusOK, map[string]any{"baru": issued, "masih_ada": more})
}

func (c *Controller) CreateTeacherTemporaryPassword(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin yang bisa membuat sandi sementara guru.")
		return
	}
	password, err := services.NewWaliTemporaryPassword()
	if err != nil {
		helper.InternalError(w, "buat sandi sementara guru", err)
		return
	}
	var salt [16]byte
	rand.Read(salt[:])
	hash, err := services.PasswordHash(password, salt[:])
	if err != nil {
		helper.InternalError(w, "buat sandi sementara guru", err)
		return
	}
	encrypted, err := helper.EncryptTeacherPassword(r.PathValue("kode"), password)
	if err != nil {
		helper.InternalError(w, "amankan password guru", err)
		return
	}
	err = models.SetTeacherTemporaryPassword(r.Context(), c.DB, r.PathValue("kode"), salt[:], hash, encrypted)
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Akun guru aktif tidak ditemukan.")
		return
	}
	if err != nil {
		helper.InternalError(w, "simpan sandi sementara guru", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"password": password})
}

func temporaryTeacherPassword() (string, error) {
	const consonants = "bdfghjklmnprstwyz"
	const vowels = "aeiou"
	const digits = "23456789"
	pattern := [...]string{consonants, vowels, consonants, consonants, vowels, consonants, digits, digits}
	var password [8]byte
	for i, choices := range pattern {
		index, err := rand.Int(rand.Reader, big.NewInt(int64(len(choices))))
		if err != nil {
			return "", err
		}
		password[i] = choices[index.Int64()]
	}
	password[0] -= 'a' - 'A'
	password[3] -= 'a' - 'A'
	return string(password[:]), nil
}
