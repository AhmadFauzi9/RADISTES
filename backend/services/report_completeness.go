package services

import (
	"encoding/json"
	"regexp"
	"strings"
)

var reportDevelopmentPredicate = regexp.MustCompile(`^[A-Z][+-]?($|[[:space:](])`)

// missingReportSupport checks only data actually shown on the report. A nil
// attendance count is missing; an explicit zero is a complete value.
func missingReportSupport(data ReportSupport) map[string][]string {
	result := make(map[string][]string)
	add := func(group, label string, missing bool) {
		if missing {
			result[group] = append(result[group], label)
		}
	}
	add("wajibPengembanganDiri", "jenis pengembangan diri", strings.TrimSpace(data.Development.Kind) == "")
	add("wajibPengembanganDiri", "predikat pengembangan diri", !reportDevelopmentPredicate.MatchString(strings.ToUpper(strings.TrimSpace(data.Development.Value))))
	add("wajibAkhlak", "kelakuan", strings.TrimSpace(data.Character.Conduct.Note) == "")
	add("wajibAkhlak", "kerajinan", strings.TrimSpace(data.Character.Diligence.Note) == "")
	add("wajibAkhlak", "kerapian", strings.TrimSpace(data.Character.Neatness.Note) == "")
	add("wajibAbsensi", "sakit", data.Attendance.Sick == nil)
	add("wajibAbsensi", "izin", data.Attendance.Permission == nil)
	add("wajibAbsensi", "tanpa keterangan", data.Attendance.Absent == nil)
	add("wajibCatatanWali", "catatan wali", strings.TrimSpace(data.Note) == "")
	return result
}

func validateRequiredReportSupport(source reportArchiveSource) error {
	groups := []string{"wajibPengembanganDiri", "wajibAkhlak", "wajibAbsensi", "wajibCatatanWali"}
	support := make(map[uint64]json.RawMessage, len(source.Support))
	for _, item := range source.Support {
		support[item.StudentID] = item.Data
	}
	for _, student := range source.Students {
		var data ReportSupport
		if raw := support[student.ID]; len(raw) != 0 {
			if err := json.Unmarshal(raw, &data); err != nil {
				return studentInputError("Data pendukung NIS " + student.NIS + " tidak dapat dibaca.")
			}
		}
		missing := missingReportSupport(data)
		for _, group := range groups {
			if source.Settings.Data[group] == "true" && len(missing[group]) != 0 {
				return studentInputError("Data pendukung NIS " + student.NIS + " belum lengkap: " + strings.Join(missing[group], ", ") + ".")
			}
		}
	}
	return nil
}
