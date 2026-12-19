'use strict';
/**
 * Shared clinic letterhead (header, center building watermark, and services footer)
 * for A4 PDF documents generated with ./pdf.js (diagnostic reports, clinic
 * invoices, and pharmacy GST invoices).
 */
const fs = require('fs');
const path = require('path');
const config = require('../config');

const SUBTLE = '#78909C';
const ASSETS_DIR = path.join(config.root, 'public', 'assets');

const LETTERHEAD_MARGINS = {
  size: 'A4',
  margin: 36,
  marginTop: 164,
  marginBottom: 138,
};

let cachedAssets = null;

function loadLetterheadAssets() {
  if (cachedAssets) return cachedAssets;
  cachedAssets = {
    header: fs.readFileSync(path.join(ASSETS_DIR, 'letterhead-header.jpg')),
    footer: fs.readFileSync(path.join(ASSETS_DIR, 'letterhead-footer.jpg')),
    watermark: fs.readFileSync(path.join(ASSETS_DIR, 'letterhead-watermark.jpg')),
  };
  return cachedAssets;
}

/** Register the three letterhead JPEGs once per Document instance. */
function registerLetterheadImages(doc) {
  const assets = loadLetterheadAssets();
  return {
    header: doc.registerJpeg(assets.header),
    footer: doc.registerJpeg(assets.footer),
    watermark: doc.registerJpeg(assets.watermark),
  };
}

/** Paint the watermark, top header, and bottom footer onto the active page. */
function drawLetterheadPage(doc, imgs) {
  // 1. Watermark first so all content paints cleanly on top of it.
  const wmW = 489.6;
  const wmH = wmW * (imgs.watermark.height / imgs.watermark.width);
  const wmX = (doc.width - wmW) / 2;
  const wmY = 252;
  doc.image(imgs.watermark, wmX, wmY, wmW, wmH);

  // 2. Top letterhead header (full A4 width).
  const hdrH = doc.width * (imgs.header.height / imgs.header.width);
  doc.image(imgs.header, 0, 0, doc.width, hdrH);

  // 3. Bottom letterhead footer (full A4 width).
  const ftrH = doc.width * (imgs.footer.height / imgs.footer.width);
  doc.image(imgs.footer, 0, doc.height - ftrH, doc.width, ftrH);
}

/** Stamp "DOC_NO · Page X of Y" above the footer on every page. */
function stampPageNumbers(doc, docNo) {
  const totalPages = doc.pages.length;
  for (let p = 0; p < totalPages; p += 1) {
    doc.onPageAt(p, (d) => {
      const label = docNo ? `${docNo}  ·  Page ${p + 1} of ${totalPages}` : `Page ${p + 1} of ${totalPages}`;
      d.text(label, d.right, d.height - 130, {
        font: 'regular', size: 7, color: SUBTLE, align: 'right',
      });
    });
  }
}

module.exports = {
  LETTERHEAD_MARGINS,
  registerLetterheadImages,
  drawLetterheadPage,
  stampPageNumbers,
};
