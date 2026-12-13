import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { jsPDF } from 'jspdf';
import { createRaportVectorRenderer } from '../src/lib/raportVectorPdf.mjs';
import { validateRaportPdf } from '../src/lib/raportPdfValidation.mjs';

test('renderer menulis teks sebagai teks PDF pada halaman A4 sintetis', async t => {
  const old = { fetch:globalThis.fetch, document:globalThis.document, getComputedStyle:globalThis.getComputedStyle, NodeFilter:globalThis.NodeFilter };
  t.after(() => Object.assign(globalThis, old));
  globalThis.fetch = async url => new Response(await readFile(new URL(`../public${url}`, import.meta.url)));
  const rect = { left:0, top:0, right:800, bottom:1100, width:800, height:1100 };
  const textRect = { left:30, top:30, right:150, bottom:50, width:120, height:20 };
  const style = { visibility:'visible', display:'block', color:'rgb(185, 28, 28)', backgroundColor:'rgba(0, 0, 0, 0)', fontFamily:'sans-serif', fontWeight:'400', fontStyle:'normal', fontSize:'16px', textTransform:'none', textDecorationLine:'none', borderTopWidth:'0', borderRightWidth:'0', borderBottomWidth:'0', borderLeftWidth:'0' };
  const root = { getBoundingClientRect:() => rect, querySelectorAll:() => [] };
  const node = { data:'Siswa Uji 69', parentElement:{} };
  let index = 0;
  globalThis.NodeFilter = { SHOW_TEXT:4 };
  globalThis.getComputedStyle = () => style;
  globalThis.document = {
    createRange:() => ({ setStart(){}, setEnd(){}, getClientRects:() => [textRect], getBoundingClientRect:() => textRect }),
    createTreeWalker:() => ({ nextNode:() => index++ === 0 ? node : null, get currentNode() { return node; } }),
  };
  const pdf = new jsPDF({ unit:'mm', format:'a4', compress:false });
  const renderedText = [];
  const originalText = pdf.text.bind(pdf);
  pdf.text = (value, ...args) => { renderedText.push(value); return originalText(value, ...args); };
  await createRaportVectorRenderer(pdf)(root);
  assert.deepEqual(renderedText, ['Siswa', 'Uji', '69']);
  const bytes = new Uint8Array(pdf.output('arraybuffer'));
  assert.equal(validateRaportPdf(bytes, 1, 1), bytes);
  assert.ok(bytes.byteLength > 0);
});
