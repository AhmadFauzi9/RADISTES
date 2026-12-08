package services

import (
	"encoding/json"
	"testing"
)

func TestReportSupportAttendancePreservesNullAndZero(t *testing.T) {
	var support ReportSupport
	if err := json.Unmarshal([]byte(`{"absensi":{"sakit":0,"izin":null,"alpa":2}}`), &support); err != nil {
		t.Fatal(err)
	}
	if support.Attendance.Sick == nil || *support.Attendance.Sick != 0 || support.Attendance.Permission != nil || support.Attendance.Absent == nil || *support.Attendance.Absent != 2 {
		t.Fatalf("attendance did not preserve zero and null: %+v", support.Attendance)
	}
	encoded, err := json.Marshal(support)
	if err != nil {
		t.Fatal(err)
	}
	var saved map[string]json.RawMessage
	if err = json.Unmarshal(encoded, &saved); err != nil {
		t.Fatal(err)
	}
	var attendance map[string]json.RawMessage
	if err = json.Unmarshal(saved["absensi"], &attendance); err != nil {
		t.Fatal(err)
	}
	if string(attendance["sakit"]) != "0" || string(attendance["izin"]) != "null" || string(attendance["alpa"]) != "2" {
		t.Fatalf("unexpected stored attendance: %s", saved["absensi"])
	}
}
