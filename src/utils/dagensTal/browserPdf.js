// Browser-only PDF reading for Dagens Tal. Files are read into memory and
// parsed locally by PDF.js (worker bundled with the app) — nothing is uploaded.

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { extractPdfPages, MAX_PDF_BYTES } from './pdfText.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export function validatePdfFile(file) {
  if (!file) return 'No file selected.';
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf) return `"${file.name}" is not a PDF file.`;
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_PDF_BYTES) return `"${file.name}" is larger than ${Math.round(MAX_PDF_BYTES / 1024 / 1024)} MB.`;
  return null;
}

export async function readPdfFile(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  const magic = String.fromCharCode(...data.slice(0, 5));
  if (magic !== '%PDF-') throw new Error(`"${file.name}" is not a valid PDF document.`);
  try {
    return await extractPdfPages(data, pdfjs);
  } catch (err) {
    if (err?.name === 'PasswordException') throw new Error('This PDF is password protected. Export it again from Opera Cloud without a password.');
    throw new Error(`The PDF could not be read (${err?.message || 'unknown error'}).`);
  }
}
