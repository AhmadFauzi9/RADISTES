package services

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestRequiredReportSupport(t *testing.T) {
	data := reportArchiveSource{
		Settings: ReportSettings{Data: map[string]string{}},
		Students: []archiveSourceStudent{{ID: 1, NIS: "001"}, {ID: 2, NIS: "002"}},
		Support:  []archiveSourceSupport{{StudentID: 1, Data: json.RawMessage(`{"pengembanganDiri":{"jenis":"Pramuka","nilai":"A"},"akhlak":{"kelakuan":{"ket":"Baik"},"kerajinan":{"ket":"Baik"},"kerapian":{"ket":"Baik"}},"absensi":{"sakit":0,"izin":0,"alpa":0},"catatanWali":"Baik"}`)}},
	}
	if err := validateRequiredReportSupport(data); err != nil {
		t.Fatal(err)
	}
	for _, setting := range []string{"wajibPengembanganDiri", "wajibAkhlak", "wajibAbsensi", "wajibCatatanWali"} {
		data.Settings.Data[setting] = "true"
		if err := validateRequiredReportSupport(data); err == nil || !strings.Contains(err.Error(), "002") {
			t.Fatalf("%s: missing second pupil accepted: %v", setting, err)
		}
		data.Students = data.Students[:1]
		if err := validateRequiredReportSupport(data); err != nil {
			t.Fatalf("%s: complete data rejected: %v", setting, err)
		}
		data.Students = append(data.Students, archiveSourceStudent{ID: 2, NIS: "002"})
		delete(data.Settings.Data, setting)
	}
	data.Settings.Data["wajibAbsensi"] = "true"
	data.Students = data.Students[:1]
	data.Support[0].Data = json.RawMessage(`{"absensi":{"sakit":0,"izin":null,"alpa":0}}`)
	if err := validateRequiredReportSupport(data); err == nil || !strings.Contains(err.Error(), "izin") {
		t.Fatalf("null attendance accepted: %v", err)
	}
	data.Support[0].Data = json.RawMessage(`{"absensi":{"sakit":0,"izin":0,"alpa":0}}`)
	if err := validateRequiredReportSupport(data); err != nil {
		t.Fatalf("zero attendance rejected: %v", err)
	}
	data.Support[0].Data = json.RawMessage(`{`)
	if err := validateRequiredReportSupport(data); err == nil {
		t.Fatal("malformed support accepted")
	}
}

func TestReportSupportSettingValidation(t *testing.T) {
	for _, flag := range []string{"wajibPengembanganDiri", "wajibAkhlak", "wajibAbsensi", "wajibCatatanWali"} {
		for _, value := range []string{"", "true", "false"} {
			if err := validateReportSettings(map[string]string{flag: value}); err != nil {
				t.Fatalf("%s=%s: %v", flag, value, err)
			}
		}
		if err := validateReportSettings(map[string]string{flag: "yes"}); err == nil {
			t.Fatalf("%s invalid value accepted", flag)
		}
	}
}
