/**
 * Hand-written minimal PDFs for the PDF → PPT tests: Letter-size pages with a coloured box and
 * two lines of Helvetica text, a "password-protected" PDF (an /Encrypt dictionary whose user
 * password is not empty) and garbage bytes.
 */
const enc = new TextEncoder();

function build(objects: string[], trailerExtra = ''): Buffer {
  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(enc.encode(out).length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = enc.encode(out).length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${trailerExtra} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(enc.encode(out));
}

export const PAGE_TEXT = (n: number) => `Page ${n} heading`;

/** `pages` Letter pages (612 × 792 pt). */
export function makePdf(pages: number): Buffer {
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  const kids = Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (let i = 1; i <= pages; i++) {
    const content =
      `0.23 0.29 0.86 rg 72 560 300 120 re f ` +
      `BT /F1 36 Tf 0 0 0 rg 72 700 Td (${PAGE_TEXT(i)}) Tj ET ` +
      `BT /F1 18 Tf 72 520 Td (Second line on page ${i}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + (i - 1) * 2} 0 R >>`,
    );
    objects.push(`<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`);
  }
  return build(objects);
}

/** A one-page PDF that asks for a password (its /U entry does not match an empty password). */
export function makeLockedPdf(): Buffer {
  const hex = (n: number) => '<' + 'A5'.repeat(n) + '>';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R >>',
    '<< /Length 0 >>\nstream\n\nendstream',
    `<< /Filter /Standard /V 1 /R 2 /O ${hex(32)} /U ${hex(32)} /P -44 >>`,
  ];
  return build(objects, ` /Encrypt 6 0 R /ID [${hex(16)} ${hex(16)}]`);
}
