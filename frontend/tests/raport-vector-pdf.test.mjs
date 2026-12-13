import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { jsPDF } from 'jspdf';
import { createRaportVectorRenderer, raportImageRasterSize, raportRowBorderSegments } from '../src/lib/raportVectorPdf.mjs';
import { validateRaportPdf } from '../src/lib/raportPdfValidation.mjs';

test('garis tengah header hanya melewati Nilai dan tidak memotong sel dua baris', () => {
  const spans = [[0,30],[30,440],[440,500],[680,800]].map(([left,right]) => ({left,right,top:0,bottom:60}));
  assert.deepEqual(raportRowBorderSegments({left:0,right:800,top:0,bottom:30},'Bottom',spans),[[500,30,680,30]]);
  assert.deepEqual(raportRowBorderSegments({left:0,right:800,top:30,bottom:60},'Bottom',spans),[[0,60,800,60]]);
  assert.deepEqual(raportRowBorderSegments({left:0,right:800,top:0,bottom:30},'Top',spans),[[0,0,800,0]]);
});

test('gambar besar disesuaikan dengan ukuran cetak 300 dpi tanpa memperbesar sumber kecil', () => {
  const signature = raportImageRasterSize(1800,650,50,650/1800*50);
  assert.equal(signature.width,591);
  assert.equal(signature.height,213);
  assert.deepEqual(raportImageRasterSize(32,16,40,20),{width:32,height:16});
  assert.deepEqual(raportImageRasterSize(6000,6000,500,500),{width:1600,height:1600});
  assert.throws(() => raportImageRasterSize(0,100,25,25), /tidak valid/);
});

test('renderer menulis teks sebagai teks PDF pada halaman A4 sintetis', async t => {
  const old = { fetch:globalThis.fetch, document:globalThis.document, getComputedStyle:globalThis.getComputedStyle, NodeFilter:globalThis.NodeFilter };
  t.after(() => Object.assign(globalThis, old));
  globalThis.fetch = async url => new Response(await readFile(new URL(`../public${url}`, import.meta.url)));
  const rect = { left:0, top:0, right:800, bottom:1100, width:800, height:1100 };
  const textRect = { left:30, top:30, right:150, bottom:50, width:120, height:20 };
  const style = { visibility:'visible', display:'block', color:'rgb(185, 28, 28)', backgroundColor:'rgba(0, 0, 0, 0)', fontFamily:'sans-serif', fontWeight:'400', fontStyle:'normal', fontSize:'16px', textTransform:'none', textDecorationLine:'none', borderTopWidth:'0', borderRightWidth:'0', borderBottomWidth:'0', borderLeftWidth:'0' };
  const child = { getBoundingClientRect:() => textRect };
  const root = { getBoundingClientRect:() => rect, querySelectorAll:selector => selector === '*' ? [child] : [] };
  const node = { data:'Siswa Uji 69', parentElement:{} };
  let index = 0;
  globalThis.NodeFilter = { SHOW_TEXT:4 };
  globalThis.getComputedStyle = element => element === root
    ? {...style,borderRightWidth:'1',borderRightStyle:'solid',borderRightColor:'rgb(0, 0, 0)'}
    : element === child ? {...style,backgroundColor:'rgb(249, 250, 251)'} : style;
  globalThis.document = {
    createRange:() => ({ setStart(){}, setEnd(){}, getClientRects:() => [textRect], getBoundingClientRect:() => textRect }),
    createTreeWalker:() => ({ nextNode:() => index++ === 0 ? node : null, get currentNode() { return node; } }),
  };
  const pdf = new jsPDF({ unit:'mm', format:'a4', compress:false });
  const renderedText = [];
  const painting = [];
  const originalRect = pdf.rect.bind(pdf), originalLine = pdf.line.bind(pdf);
  pdf.rect = (...args) => {painting.push('background');return originalRect(...args);};
  pdf.line = (...args) => {painting.push('border');return originalLine(...args);};
  const originalText = pdf.text.bind(pdf);
  pdf.text = (value, ...args) => { renderedText.push(value); return originalText(value, ...args); };
  await createRaportVectorRenderer(pdf)(root);
  assert.deepEqual(renderedText, ['Siswa', 'Uji', '69']);
  assert.deepEqual(painting,['background','border'],'latar anak tidak boleh menimpa garis induk');
  const bytes = new Uint8Array(pdf.output('arraybuffer'));
  assert.equal(validateRaportPdf(bytes, 1, 1), bytes);
  assert.ok(bytes.byteLength > 0);
});
