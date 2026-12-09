import { RAPORT_PAPER, raportCanvasPlacement, waitForRaportImages } from './raportPrint';

async function createRaportPdf(container) {
  const sheets = container?.querySelectorAll('.print-container');
  if (!sheets?.length) throw new Error('Raport tidak tersedia.');

  const [{ toCanvas }, { jsPDF }] = await Promise.all([
    import('html-to-image'),
    import('jspdf'),
    document.fonts.ready,
    waitForRaportImages(container),
  ]);
  const { width: paperWidth, height: paperHeight } = RAPORT_PAPER;
  const paperSize = [paperWidth, paperHeight];
  const pdf = new jsPDF({ unit: 'mm', format: paperSize, compress: true });

  for (const [index, sheet] of sheets.entries()) {
    const canvas = await toCanvas(sheet, { pixelRatio: 3, skipFonts: true, backgroundColor: '#fff' });
    try {
      const placement = raportCanvasPlacement(canvas.width, canvas.height);
      if (index > 0) pdf.addPage(paperSize);
      pdf.addImage(canvas, 'PNG', placement.x, placement.y, placement.width, placement.height);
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
