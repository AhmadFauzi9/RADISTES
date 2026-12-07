package services

import (
	"encoding/base64"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestSplitReportTextPreservesUTF8(t *testing.T) {
	value := strings.Repeat("a", 32767) + "世" + strings.Repeat("b", 33000)
	parts := splitReportText(value)
	if strings.Join(parts, "") != value {
		t.Fatal("split changed the text")
	}
	for _, part := range parts {
		if !utf8.ValidString(part) || len(part) > 32768 {
			t.Fatal("invalid chunk")
		}
	}
}

func TestValidateReportImage(t *testing.T) {
	png := []byte{137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0}
	if err := ValidateReportImage("data:image/png;base64," + base64.StdEncoding.EncodeToString(png)); err != nil {
		t.Fatal(err)
	}
	for _, input := range []string{"data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(png), "data:image/png;base64,!!!"} {
		if ValidateReportImage(input) == nil {
			t.Fatalf("invalid image accepted: %q", input)
		}
	}
}
