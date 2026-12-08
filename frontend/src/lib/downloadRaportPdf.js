import { RAPORT_PAPER, waitForRaportImages } from './raportPrint';

async function createRaportPdf(container) {
  const sheets = container?.querySelectorAll('.print-container');
  if (!sheets?.length) throw new Error('Raport tidak tersedia.');

  const [{ toCanvas }, { jsPDF }] = await Promise.all([
    import('html-to-image'),
    import('jspdf'),
    document.fonts.ready,
    waitForRaportImages(container),
  ]);
  const { width: paperWidth, height: paperHeight, marginX, marginY } = RAPORT_PAPER;
  const paperSize = [paperWidth, paperHeight];
  const pdf = new jsPDF({ unit: 'mm', format: paperSize, compress: true });
  const availableWidth = paperWidth - marginX * 2;
  const availableHeight = paperHeight - marginY * 2;

  for (const [index, sheet] of sheets.entries()) {
    const canvas = await toCanvas(sheet, { pixelRatio: 3, skipFonts: true, backgroundColor: '#fff' });
    try {
      const scale = Math.min(availableWidth / canvas.width, availableHeight / canvas.height);
      const width = canvas.width * scale;
      if (index > 0) pdf.addPage(paperSize);
      pdf.addImage(canvas, 'PNG', (paperWidth - width) / 2, marginY, width, canvas.height * scale);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  return pdf;
}

// The archive stores exactly one PDF per student.
export async function renderSingleRaportPdf(container) {
  if (container?.querySelectorAll('.print-container').length !== 1) throw new Error('Arsip memerlukan tepat satu Raport per siswa.');
  const pdf = await createRaportPdf(container);
  return new Uint8Array(pdf.output('arraybuffer'));
}

export async function downloadRaportPdf(container, title) {
  const pdf = await createRaportPdf(container);
  const filename = title.replace(/[<>:"/\\|?*]/g, '-').trim().slice(0, 120);
  pdf.save(`${filename}.pdf`);
}
