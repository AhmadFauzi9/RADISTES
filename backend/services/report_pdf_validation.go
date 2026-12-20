package services

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"math"

	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
)

func reportPDFProblem(err error) string {
	switch {
	case errors.Is(err, pdfcpu.ErrWrongPassword):
		return "berkas dilindungi password atau dienkripsi. Gunakan PDF yang dibuat aplikasi tanpa password."
	case errors.Is(err, pdfcpu.ErrCorruptHeader):
		return "header PDF rusak atau tidak dikenali. Siapkan ulang penerbitan."
	case errors.Is(err, pdfcpu.ErrReferenceDoesNotExist):
		return "rujukan objek PDF mengarah ke bagian yang tidak tersedia. Siapkan ulang penerbitan."
	case errors.Is(err, io.EOF), errors.Is(err, io.ErrUnexpectedEOF):
		return "data PDF berakhir sebelum pembacaan selesai. Siapkan ulang penerbitan."
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return "pemeriksaan PDF terhenti sebelum selesai. Periksa koneksi dan ulangi proses yang sama."
	default:
		return "pemeriksaan struktur PDF gagal; penyebab rinci tidak dapat dipastikan. Siapkan ulang penerbitan."
	}
}

func validateArchiveStudentPDF(ctx context.Context, raw []byte, student archiveSourceStudent) (err error) {
	prefix := fmt.Sprintf("PDF raport %s (NIS %s): ", student.Name, student.NIS)
	fail := func(message string) error { return studentInputError(prefix + message) }
	defer func() {
		if recover() != nil {
			err = fail("pemeriksaan struktur PDF gagal secara internal; penyebab kerusakan tidak dapat dipastikan. Siapkan ulang penerbitan.")
		}
	}()
	if len(raw) == 0 {
		return fail("berkas kosong. Siapkan ulang penerbitan.")
	}
	if len(raw) > maxArchivePDFBytes {
		return fail("ukuran melebihi batas 20 MiB per siswa.")
	}
	if !bytes.HasPrefix(raw, []byte("%PDF-")) {
		return fail("header berkas bukan PDF. Siapkan ulang penerbitan.")
	}
	if !bytes.HasSuffix(bytes.TrimSpace(raw), []byte("%%EOF")) {
		return fail("penanda akhir PDF (%%EOF) tidak ditemukan; berkas mungkin terpotong. Siapkan ulang penerbitan.")
	}
	conf := &model.Configuration{Reader15: true, ValidationMode: model.ValidationStrict, Cmd: model.VALIDATE, Offline: true, ValidateLinks: false}
	document, e := pdfcpu.ReadWithContext(ctx, bytes.NewReader(raw), conf)
	if e != nil {
		return fail(reportPDFProblem(e))
	}
	if document.E != nil {
		return fail("berkas dienkripsi. Gunakan PDF yang dibuat aplikasi tanpa enkripsi.")
	}
	if e = api.ValidateContext(document); e != nil {
		return fail(reportPDFProblem(e))
	}
	dims, e := document.PageDims()
	if e != nil {
		return fail("struktur ukuran halaman tidak dapat diperiksa. Siapkan ulang penerbitan.")
	}
	if len(dims) != 1 {
		return fail(fmt.Sprintf("terdapat %d halaman; template raport saat ini memerlukan 1 halaman A4 per siswa.", len(dims)))
	}
	for i, d := range dims {
		if math.Abs(d.Width-595.28) > 2 || math.Abs(d.Height-841.89) > 2 {
			return fail(fmt.Sprintf("halaman %d berukuran %.1f × %.1f mm; diperlukan A4 tegak (210 × 297 mm).", i+1, d.Width*25.4/72, d.Height*25.4/72))
		}
	}
	if e = ctx.Err(); e != nil {
		return fail(reportPDFProblem(e))
	}
	return nil
}
