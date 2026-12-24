import { resolvePublicVerificationUrl } from './crypto.js';

function sanitizePdfText(value) {
  return String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\u2022/g, '*')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfLiteral(text) {
  return sanitizePdfText(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text, maxChars) {
  const clean = sanitizePdfText(text) || 'N/A';
  if (clean.length <= maxChars) return [clean];

  const words = clean.split(' ');
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
    if (current.length > maxChars) {
      while (current.length > maxChars) {
        lines.push(current.slice(0, maxChars));
        current = current.slice(maxChars);
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatDateDisplay(val) {
  if (!val) return '-';
  const d = val instanceof Date ? val : new Date(String(val));
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toISOString().slice(0, 10);
}

function formatDateTimeDisplay(val) {
  if (!val) return '-';
  const d = val instanceof Date ? val : new Date(String(val));
  if (Number.isNaN(d.getTime())) return String(val);
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function formatMoney(val, currency) {
  if (val === null || val === undefined) return '-';
  const num = Number(val);
  if (!Number.isFinite(num)) return `${currency || ''} ${String(val)}`.trim();
  return `${currency || ''} ${num.toFixed(2)}`.trim();
}

function drawText(ops, { text, x, y, font = 'F1', size = 10, color = '0.07 0.13 0.10' }) {
  ops.push(`BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${escapePdfLiteral(text)}) Tj ET`);
}

function fillRect(ops, x, y, w, h, color) {
  ops.push(`${color} rg ${x} ${y} ${w} ${h} re f`);
}

function strokeRect(ops, x, y, w, h, color, lineWidth = 0.75) {
  ops.push(`${lineWidth} w ${color} RG ${x} ${y} ${w} ${h} re S`);
}

function drawLine(ops, x1, y1, x2, y2, color = '0.84 0.90 0.86', lineWidth = 0.6) {
  ops.push(`${lineWidth} w ${color} RG ${x1} ${y1} m ${x2} ${y2} l S`);
}

function drawFieldPair(ops, topY, leftLabel, leftValue, rightLabel, rightValue) {
  drawText(ops, {
    text: String(leftLabel).toUpperCase(),
    x: 48,
    y: topY - 11,
    font: 'F2',
    size: 7.5,
    color: '0.35 0.45 0.39',
  });
  drawText(ops, {
    text: wrapText(leftValue || '-', 42)[0],
    x: 48,
    y: topY - 24,
    font: 'F1',
    size: 10,
    color: '0.06 0.14 0.10',
  });

  if (rightLabel) {
    drawText(ops, {
      text: String(rightLabel).toUpperCase(),
      x: 310,
      y: topY - 11,
      font: 'F2',
      size: 7.5,
      color: '0.35 0.45 0.39',
    });
    drawText(ops, {
      text: wrapText(rightValue || '-', 42)[0],
      x: 310,
      y: topY - 24,
      font: 'F1',
      size: 10,
      color: '0.06 0.14 0.10',
    });
  }

  drawLine(ops, 44, topY - 33, 551, topY - 33);
}

export function buildVerifiedStatementPdf({ statement, qr, issuer }) {
  const bankName = issuer?.displayName || 'Islami Bank Bangladesh PLC';
  const verificationRef = qr?.verificationRef || statement.statementRefId;
  const publicUrl = resolvePublicVerificationUrl(qr?.publicUrl, statement.statementRefId);
  const customer = statement.customer || {};

  const ops = [];

  // Header Banner
  fillRect(ops, 40, 738, 515, 66, '0.078 0.325 0.176');
  drawText(ops, {
    text: bankName,
    x: 54,
    y: 778,
    font: 'F2',
    size: 16,
    color: '1 1 1',
  });
  drawText(ops, {
    text: 'Verified Bank Statement Summary Certificate',
    x: 54,
    y: 757,
    font: 'F1',
    size: 10,
    color: '0.86 0.96 0.89',
  });

  // VALID Pill
  fillRect(ops, 456, 758, 84, 24, '0.94 0.99 0.96');
  drawText(ops, {
    text: 'STATUS: VALID',
    x: 465,
    y: 766,
    font: 'F2',
    size: 8.5,
    color: '0.078 0.325 0.176',
  });

  // Meta Summary Bar
  fillRect(ops, 40, 700, 515, 28, '0.94 0.99 0.96');
  strokeRect(ops, 40, 700, 515, 28, '0.73 0.92 0.80');
  drawText(ops, {
    text: `Statement Ref: ${statement.statementRefId}`,
    x: 50,
    y: 710,
    font: 'F2',
    size: 9,
    color: '0.078 0.325 0.176',
  });
  drawText(ops, {
    text: `Verification Ref: ${verificationRef}`,
    x: 285,
    y: 710,
    font: 'F1',
    size: 9,
    color: '0.18 0.30 0.23',
  });

  // Section 1: Verified Statement Details
  drawText(ops, {
    text: 'VERIFIED STATEMENT DETAILS',
    x: 44,
    y: 675,
    font: 'F2',
    size: 11,
    color: '0.078 0.325 0.176',
  });
  drawLine(ops, 44, 668, 551, 668, '0.078 0.325 0.176', 1.1);

  drawFieldPair(
    ops,
    664,
    'Statement Reference',
    statement.statementRefId,
    'Account Number (Masked)',
    statement.accountNumberMasked
  );
  drawFieldPair(
    ops,
    628,
    'Account Name',
    statement.accountName,
    'Account Currency',
    statement.currency
  );
  drawFieldPair(
    ops,
    592,
    'Opening Balance',
    formatMoney(statement.openingBalance, statement.currency),
    'Closing Balance',
    formatMoney(statement.closingBalance, statement.currency)
  );
  drawFieldPair(
    ops,
    556,
    'Statement Generation Date',
    formatDateDisplay(statement.generationDate),
    'Valid Until',
    formatDateDisplay(statement.validUntil)
  );
  drawFieldPair(
    ops,
    520,
    'Statement Period',
    statement.statementPeriod,
    'Issued At',
    formatDateTimeDisplay(statement.issuedAt)
  );

  // Section 2: Customer and Account Information
  drawText(ops, {
    text: 'CUSTOMER AND ACCOUNT INFORMATION',
    x: 44,
    y: 458,
    font: 'F2',
    size: 11,
    color: '0.078 0.325 0.176',
  });
  drawLine(ops, 44, 451, 551, 451, '0.078 0.325 0.176', 1.1);

  drawFieldPair(
    ops,
    447,
    'Customer ID',
    customer.customerCode || '-',
    'Account Type',
    customer.accountType || '-'
  );
  drawFieldPair(
    ops,
    411,
    'Father Name',
    customer.fatherName || '-',
    'Mother Name',
    customer.motherName || '-'
  );
  drawFieldPair(
    ops,
    375,
    'Spouse',
    customer.spouse || 'N/A',
    'Mobile / Phone',
    customer.mobile || '-'
  );
  drawFieldPair(
    ops,
    339,
    'Account Opening Date',
    formatDateDisplay(customer.openingDate),
    'Last Transaction Date',
    formatDateDisplay(customer.lastTransactionDate)
  );

  // Address (Full Width, up to 2 lines)
  drawText(ops, {
    text: 'REGISTERED ADDRESS',
    x: 48,
    y: 292,
    font: 'F2',
    size: 7.5,
    color: '0.35 0.45 0.39',
  });
  const addressLines = wrapText(customer.address || '-', 92).slice(0, 2);
  addressLines.forEach((line, idx) => {
    drawText(ops, {
      text: line,
      x: 48,
      y: 279 - idx * 13,
      font: 'F1',
      size: 10,
      color: '0.06 0.14 0.10',
    });
  });
  drawLine(ops, 44, 256, 551, 256);

  // Verification Notice Box
  fillRect(ops, 40, 152, 515, 86, '0.96 0.99 0.97');
  strokeRect(ops, 40, 152, 515, 86, '0.76 0.88 0.80');
  drawText(ops, {
    text: 'PUBLIC VERIFICATION RECORD DETAILS',
    x: 52,
    y: 220,
    font: 'F2',
    size: 9,
    color: '0.078 0.325 0.176',
  });
  const urlLines = wrapText(publicUrl ? `Verification URL: ${publicUrl}` : `Reference ID: ${statement.statementRefId}`, 88).slice(0, 2);
  urlLines.forEach((line, idx) => {
    drawText(ops, {
      text: line,
      x: 52,
      y: 204 - idx * 12,
      font: 'F1',
      size: 8.8,
      color: '0.18 0.28 0.22',
    });
  });
  drawText(ops, {
    text: `Downloaded: ${formatDateTimeDisplay(new Date())} | Account numbers remain masked for privacy.`,
    x: 52,
    y: 168,
    font: 'F1',
    size: 8.5,
    color: '0.35 0.45 0.39',
  });

  // Footer
  drawLine(ops, 40, 74, 555, 74, '0.80 0.88 0.83', 0.75);
  drawText(ops, {
    text: `(c) ${new Date().getUTCFullYear()} ${bankName}`,
    x: 40,
    y: 56,
    font: 'F1',
    size: 8.5,
    color: '0.40 0.48 0.43',
  });
  drawText(ops, {
    text: 'Secure Bank Statement Verification System',
    x: 368,
    y: 56,
    font: 'F1',
    size: 8.5,
    color: '0.40 0.48 0.43',
  });

  const contentStream = `${ops.join('\n')}\n`;
  const contentByteLen = Buffer.byteLength(contentStream, 'latin1');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `6 0 obj\n<< /Length ${contentByteLen} >>\nstream\n${contentStream}endstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  let currentOffset = Buffer.byteLength(header, 'latin1');
  const offsets = [0];

  for (const obj of objects) {
    offsets.push(currentOffset);
    currentOffset += Buffer.byteLength(obj, 'latin1');
  }

  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i < offsets.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${currentOffset}\n%%EOF\n`;
  const fullPdf = `${header}${objects.join('')}${xrefLines.join('')}${trailer}`;
  return Buffer.from(fullPdf, 'latin1');
}
