package seed

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"radistes/backend/models"
	"radistes/backend/services"
)

func Superuser(ctx context.Context, db *sql.DB, name, username, password string) (bool, error) {
	exists, err := models.AdminExists(ctx, db)
	if err != nil {
		return false, fmt.Errorf("periksa Admin pertama: %w", err)
	}
	if exists {
		return false, nil
	}
	if name == "" || username == "" || password == "" {
		return false, errors.New("isi RADISTES_ADMIN_NAME, RADISTES_ADMIN_USERNAME, dan RADISTES_ADMIN_PASSWORD")
	}
	admin, err := services.NewFirstAdmin(name, username, password)
	if err != nil {
		return false, err
	}
	err = admin.Create(ctx, db)
	if errors.Is(err, models.ErrAdminExists) {
		return false, nil
	}
	return err == nil, err
}
