package services

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"testing"

	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu"
)

// Synthetic PDF with accurate object offsets; no school data is used.
func archiveTestPDF(pages int, width, height int, label string) []byte {
	var b bytes.Buffer
	b.WriteString("%PDF-1.4\n")
	offsets := []int{0}
	object := func(body string) {
		offsets = append(offsets, b.Len())
		fmt.Fprintf(&b, "%d 0 obj\n%s\nendobj\n", len(offsets)-1, body)
	}
	object("<< /Type /Catalog /Pages 2 0 R >>")
	var kids strings.Builder
	for i := 0; i < pages; i++ {
		fmt.Fprintf(&kids, "%d 0 R ", 3+i*2)
	}
	object(fmt.Sprintf("<< /Type /Pages /Kids [%s] /Count %d >>", kids.String(), pages))
	for i := 0; i < pages; i++ {
		object(fmt.Sprintf("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d %d] /Resources << >> /Contents %d 0 R >>", width, height, 4+i*2))
		content := "% " + label + "\n0 0 m 10 10 l S\n"
		object(fmt.Sprintf("<< /Length %d >>\nstream\n%sendstream", len(content), content))
	}
	xref := b.Len()
	fmt.Fprintf(&b, "xref\n0 %d\n0000000000 65535 f \n", len(offsets))
	for _, offset := range offsets[1:] {
		fmt.Fprintf(&b, "%010d 00000 n \n", offset)
	}
	fmt.Fprintf(&b, "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(offsets), xref)
	return b.Bytes()
}

func TestArchivePDFStructure(t *testing.T) {
	student := archiveSourceStudent{Name: "Siswa Fiktif", NIS: "UJI001"}
	valid := archiveTestPDF(1, 595, 842, "nilai sintetis")
	cases := []struct {
		name string
		pdf  []byte
		want string
	}{
		{"valid", valid, ""},
		{"empty", nil, "berkas kosong"},
		{"header", []byte("not PDF"), "header berkas bukan PDF"},
		{"truncated", bytes.TrimSuffix(valid, []byte("%%EOF\n")), "penanda akhir PDF"},
		{"fake markers", []byte("%PDF-1.4\nbukan struktur PDF\n%%EOF"), "pemeriksaan struktur PDF gagal"},
		{"two pages", archiveTestPDF(2, 595, 842, "uji"), "terdapat 2 halaman"},
		{"landscape", archiveTestPDF(1, 842, 595, "uji"), "diperlukan A4 tegak"},
		{"letter", archiveTestPDF(1, 612, 792, "uji"), "diperlukan A4 tegak"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := validateArchiveStudentPDF(context.Background(), tc.pdf, student)
			if tc.want == "" {
				if err != nil {
					t.Fatal(err)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), tc.want) || !strings.Contains(err.Error(), "Siswa Fiktif (NIS UJI001)") {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := validateArchiveStudentPDF(ctx, valid, student); err == nil || !strings.Contains(err.Error(), "terhenti") {
		t.Fatalf("canceled: %v", err)
	}
}

func TestArchivePDFParserMessages(t *testing.T) {
	for _, tc := range []struct {
		err  error
		want string
	}{
		{pdfcpu.ErrWrongPassword, "password"}, {pdfcpu.ErrCorruptHeader, "header"},
		{pdfcpu.ErrReferenceDoesNotExist, "rujukan objek"}, {io.ErrUnexpectedEOF, "berakhir"},
		{errors.New("internal detail"), "penyebab rinci tidak dapat dipastikan"},
	} {
		if got := reportPDFProblem(fmt.Errorf("wrapped: %w", tc.err)); !strings.Contains(got, tc.want) || strings.Contains(got, "internal detail") {
			t.Fatal(got)
		}
	}
}

func TestArchivePDFJsPDF(t *testing.T) {
	for _, tc := range []struct {
		file string
		want string
	}{
		{"jspdf-a4.pdf", ""}, {"jspdf-encrypted.pdf", "password"},
	} {
		raw, err := os.ReadFile("testdata/" + tc.file)
		if err != nil {
			t.Fatal(err)
		}
		err = validateArchiveStudentPDF(context.Background(), raw, archiveSourceStudent{Name: "Siswa Fiktif", NIS: "UJI001"})
		if tc.want == "" {
			if err != nil {
				t.Fatal(err)
			}
		} else if err == nil || !strings.Contains(err.Error(), tc.want) {
			t.Fatalf("%s: %v", tc.file, err)
		}
	}
}
