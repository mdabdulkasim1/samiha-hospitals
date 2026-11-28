const path = require('path');
const { db } = require(path.resolve(__dirname, '../src/db'));
const invoicePdf = require(path.resolve(__dirname, '../src/lib/invoicePdf'));
const billShare = require(path.resolve(__dirname, '../src/services/billShare'));
const fs = require('fs');

try {
  const doc = billShare.build('pharmacy_sale', 1);
  console.log('Pharmacy PDF built successfully! Size:', doc.content.length);
  fs.writeFileSync('C:/Users/madha/.gemini/antigravity/brain/62d696ed-9da0-4fb2-89f3-652863793ac9/test_pharmacy_invoice.pdf', doc.content);
  console.log('Saved test PDF to artifacts directory.');
} catch (err) {
  console.error('Error building pharmacy PDF:', err);
  process.exit(1);
}
