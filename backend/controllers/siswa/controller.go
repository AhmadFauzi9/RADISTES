package siswa

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strconv"

	"radistes/backend/helper"
	"radistes/backend/models"
)

type Controller struct {
	DB               *sql.DB
	authorizeArchive func(context.Context, models.Account, uint64, uint64) error
}

func (c Controller) List(w http.ResponseWriter, r *http.Request, a models.Account) {
	rombelID, idErr := strconv.ParseUint(r.PathValue("id"), 10, 63)
	periodeID, periodErr := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if idErr != nil || periodErr != nil || rombelID == 0 || periodeID == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID rombel dan periode harus berupa bilangan positif.")
		return
	}

	ctx := r.Context()
	if !a.Admin {
		assigned, err := models.HasWaliAssignment(ctx, c.DB, a.GuruID, rombelID, periodeID)
		if err != nil {
			helper.InternalError(w, "periksa izin rombel", err)
			return
		}
		if !assigned {
			assigned, err = models.HasSubjectAssignment(ctx, c.DB, a.GuruID, rombelID, periodeID)
			if err != nil {
				helper.InternalError(w, "periksa izin mengajar", err)
				return
			}
			if !assigned {
				helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses ke rombel ini.")
				return
			}
		}
	}

	code, err := models.RombelCode(ctx, c.DB, rombelID, periodeID)
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Rombel tidak ditemukan pada periode tersebut.")
		return
	}
	if err != nil {
		helper.InternalError(w, "baca rombel", err)
		return
	}

	students, err := models.Roster(ctx, c.DB, a, rombelID, periodeID)
	if err != nil {
		helper.InternalError(w, "baca siswa", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{
		"rombel_id": rombelID, "periode_id": periodeID, "kode_rombel": code, "siswa": students,
	})
}
