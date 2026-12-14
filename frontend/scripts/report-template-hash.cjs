const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// This explicit scope describes what the comparison covers; it cannot prove
// that an arbitrary PDF reflects its data or that every dependency is listed.
const files = [
  "src/components/raport/PrintableRaport.jsx",
  "src/lib/archiveReportView.js",
  "src/lib/downloadRaportPdf.js",
  "src/lib/masterData.js",
  "src/lib/raportPdfValidation.mjs",
  "src/lib/raportPrint.js",
  "src/lib/raportVectorPdf.mjs",
  "src/lib/reportGradeColor.mjs",
  "src/lib/subjectCatalog.js",
  "src/lib/terbilang.js",
  "src/lib/waliReportSettings.js",
  "src/app/globals.css",
  "tailwind.config.js",
  "package.json",
  "pnpm-lock.yaml",
  ...[
    "arabic-Bold",
    "arabic-Regular",
    "mono-Bold",
    "mono-Regular",
    "sans-Bold",
    "sans-BoldItalic",
    "sans-Italic",
    "sans-Regular",
    "serif-Bold",
    "serif-BoldItalic",
    "serif-Italic",
    "serif-Regular",
  ].map((name) => `public/raport-fonts/${name}.ttf`),
];

function fingerprint(entries) {
  const hash = crypto.createHash("sha256");
  hash.update("radister-raport-template-v1\0");
  for (const [name, raw] of entries) {
    const content = name.endsWith(".ttf")
      ? Buffer.from(raw)
      : Buffer.from(Buffer.from(raw).toString("utf8").replace(/\r\n/g, "\n"));
    const size = Buffer.alloc(8);
    size.writeBigUInt64BE(BigInt(content.length));
    hash.update(name + "\0");
    hash.update(size);
    hash.update(content);
  }
  return hash.digest("hex");
}

function readTemplate(root = path.resolve(__dirname, "..")) {
  return files.map((name) => [name, fs.readFileSync(path.join(root, name))]);
}

if (require.main === module) console.log(fingerprint(readTemplate()));
module.exports = { files, fingerprint, readTemplate };
