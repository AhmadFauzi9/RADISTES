const path = require('node:path');
const { files, fingerprint, readTemplate } = require('./report-template-hash.cjs');

module.exports = function reportTemplateLoader() {
  const root = path.resolve(__dirname, '..');
  for (const file of files) this.addDependency(path.join(root, file));
  this.addDependency(path.join(__dirname, 'report-template-hash.cjs'));
  return `export const reportTemplateFingerprint = ${JSON.stringify(fingerprint(readTemplate(root)))};`;
};
