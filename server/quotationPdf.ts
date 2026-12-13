import PDFDocument from 'pdfkit';

export interface PdfQuotationItem {
  name: string;
  description: string | null;
  quantity: number;
  unit_price_minor: number;
  line_total_minor: number;
}

export interface PdfPaymentTerms {
  advancePercent?: number;
  advanceAmountNote?: string;
  remainingTerms?: string;
  milestones?: string;
  paymentInstructions?: string;
  conditions?: string;
}

export interface PdfStudioInfo {
  businessName?: string;
  parentBrand?: string;
  contactEmail?: string;
  contactPhone?: string;
}

export interface PdfQuotationDocument {
  quote_number: string;
  current_version: number;
  status: string;
  created_at: string;
  submitted_at?: string | null;
  valid_until: string | null;
  client_name: string;
  client_company: string | null;
  client_email: string;
  client_phone: string | null;
  enquiry_reference: string | null;
  title: string;
  requested_service: string | null;
  project_description: string | null;
  scope_summary: string;
  expected_timeline: string | null;
  estimated_completion_date: string | null;
  assumptions: string | null;
  exclusions: string | null;
  client_message?: string | null;
  currency: string;
  subtotal_minor: number;
  discount_type: string;
  discount_value: number;
  discount_amount_minor: number;
  tax_rate: number;
  tax_amount_minor: number;
  total_amount_minor: number;
  payment_terms: PdfPaymentTerms;
  items: PdfQuotationItem[];
  studio?: PdfStudioInfo;
}

export function formatCurrencyMinor(minor: number, currency: string): string {
  const code = (currency || 'INR').toUpperCase();
  const value = minor / 100;
  try {
    return new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}

function formatDateDisplay(iso: string | null | undefined): string {
  if (!iso) return 'Not specified';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function drawBrandEmblem(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  size: number,
  goldHex: string
) {
  const half = size / 2;
  doc.save();
  doc
    .moveTo(cx, cy - half)
    .lineTo(cx + half, cy)
    .lineTo(cx, cy + half)
    .lineTo(cx - half, cy)
    .closePath()
    .lineWidth(1.5)
    .strokeColor(goldHex)
    .stroke();
  const inner = half * 0.52;
  doc
    .moveTo(cx, cy - inner)
    .lineTo(cx + inner, cy)
    .lineTo(cx, cy + inner)
    .lineTo(cx - inner, cy)
    .closePath()
    .fill(goldHex);
  doc.restore();
}

export function generateQuotationPdfBuffer(
  q: PdfQuotationDocument
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 48,
      info: {
        Title: `Quotation ${q.quote_number} v${q.current_version} - ${q.studio?.businessName || 'Nexora Labs Creation'}`,
        Author: `${q.studio?.businessName || 'Nexora Labs Creation'} · ${q.studio?.parentBrand || 'D Hub Studios'}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 96; // 48px margins each side
    const obsidian = '#121313';
    const gold = '#9A783F';
    const brightGold = '#D7BD8A';
    const charcoal = '#2A2B29';
    const muted = '#55544E';
    const hairline = '#D6D3C9';

    const businessName = (q.studio?.businessName || 'NEXORA LABS CREATION').toUpperCase();
    const parentBrand = (q.studio?.parentBrand || 'D HUB STUDIOS').toUpperCase();
    const contactEmail = q.studio?.contactEmail || 'devanathdevanath36@gmail.com';
    const contactPhone = q.studio?.contactPhone || '';
    const contactLine = [
      'Design. Develop. Deliver.',
      contactEmail,
      contactPhone,
    ]
      .filter(Boolean)
      .join('  ·  ');

    // Brand Header Band with Vector Emblem & Gold Accent Rule
    doc.rect(48, 44, pageWidth, 80).fill(obsidian);
    doc.rect(48, 122, pageWidth, 2).fill(gold);
    drawBrandEmblem(doc, 76, 84, 24, brightGold);

    doc
      .fillColor(brightGold)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(`${parentBrand}  |  ${businessName}`, 98, 56);
    doc
      .fillColor('#F5F3EF')
      .font('Helvetica-Bold')
      .fontSize(18)
      .text('PROJECT QUOTATION', 98, 71);
    doc
      .fillColor('#AAA9A3')
      .font('Helvetica')
      .fontSize(8.5)
      .text(contactLine, 98, 97, {width: 245});

    // Reference Block on Right inside Header
    doc
      .fillColor(brightGold)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(`${q.quote_number} (v${q.current_version})`, 320, 58, {
        width: pageWidth - 286,
        align: 'right',
      });
    doc
      .fillColor('#F5F3EF')
      .font('Helvetica')
      .fontSize(9)
      .text(`Status: ${q.status}`, 320, 76, {
        width: pageWidth - 286,
        align: 'right',
      });
    doc
      .fillColor('#AAA9A3')
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `Issued: ${formatDateDisplay(q.submitted_at || q.created_at)}  ·  Valid Until: ${formatDateDisplay(q.valid_until)}`,
        290,
        94,
        {width: pageWidth - 256, align: 'right'}
      );

    let y = 142;

    // Two-column Client & Project Metadata
    const colW = (pageWidth - 20) / 2;
    doc
      .fillColor(gold)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('PREPARED FOR', 48, y);
    doc
      .fillColor(gold)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('PROJECT OVERVIEW', 48 + colW + 20, y);

    y += 14;
    const leftStart = y;
    doc
      .fillColor(obsidian)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(q.client_name || 'Client', 48, y, {width: colW});
    y = doc.y + 2;
    if (q.client_company) {
      doc
        .fillColor(charcoal)
        .font('Helvetica')
        .fontSize(9.5)
        .text(q.client_company, 48, y, {width: colW});
      y = doc.y + 2;
    }
    doc
      .fillColor(muted)
      .font('Helvetica')
      .fontSize(9)
      .text(q.client_email, 48, y, {width: colW});
    y = doc.y + 2;
    if (q.client_phone) {
      doc.text(`Phone: ${q.client_phone}`, 48, y, {width: colW});
      y = doc.y + 2;
    }
    if (q.enquiry_reference) {
      doc.text(`Enquiry Ref: ${q.enquiry_reference}`, 48, y, {width: colW});
      y = doc.y + 2;
    }
    const leftEnd = y;

    let ry = leftStart;
    doc
      .fillColor(obsidian)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(q.title, 48 + colW + 20, ry, {width: colW});
    ry = doc.y + 2;
    if (q.requested_service) {
      doc
        .fillColor(charcoal)
        .font('Helvetica')
        .fontSize(9.5)
        .text(`Service: ${q.requested_service}`, 48 + colW + 20, ry, {
          width: colW,
        });
      ry = doc.y + 2;
    }
    if (q.expected_timeline) {
      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(9)
        .text(`Timeline: ${q.expected_timeline}`, 48 + colW + 20, ry, {
          width: colW,
        });
      ry = doc.y + 2;
    }
    if (q.estimated_completion_date) {
      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(9)
        .text(
          `Est. Completion: ${formatDateDisplay(q.estimated_completion_date)}`,
          48 + colW + 20,
          ry,
          {width: colW}
        );
      ry = doc.y + 2;
    }

    y = Math.max(leftEnd, ry) + 14;
    doc.moveTo(48, y).lineTo(48 + pageWidth, y).strokeColor(hairline).stroke();
    y += 14;

    // Project Description & Scope
    if (q.project_description) {
      doc
        .fillColor(gold)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('PROJECT DESCRIPTION', 48, y);
      y = doc.y + 4;
      doc
        .fillColor(charcoal)
        .font('Helvetica')
        .fontSize(9.5)
        .text(q.project_description, 48, y, {width: pageWidth, lineGap: 2});
      y = doc.y + 12;
    }

    doc
      .fillColor(gold)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('SCOPE OF WORK', 48, y);
    y = doc.y + 4;
    doc
      .fillColor(charcoal)
      .font('Helvetica')
      .fontSize(9.5)
      .text(q.scope_summary, 48, y, {width: pageWidth, lineGap: 2});
    y = doc.y + 16;

    // Deliverables Table
    const ensureSpace = (needed: number) => {
      if (y + needed > doc.page.height - 64) {
        doc.addPage();
        y = 52;
      }
    };

    ensureSpace(80);
    doc
      .fillColor(gold)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('DELIVERABLES & PRICING', 48, y);
    y = doc.y + 6;

    // Table Header
    doc.rect(48, y, pageWidth, 22).fill('#F4F2EC');
    doc
      .fillColor(obsidian)
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('Deliverable', 56, y + 7, {width: 245})
      .text('Qty', 305, y + 7, {width: 45, align: 'right'})
      .text('Unit Price', 356, y + 7, {width: 90, align: 'right'})
      .text('Line Total', 452, y + 7, {width: pageWidth - 412, align: 'right'});
    y += 26;

    if (q.items.length === 0) {
      ensureSpace(34);
      doc
        .fillColor(charcoal)
        .font('Helvetica')
        .fontSize(9)
        .text('Project Quotation Summary', 56, y, {width: 245})
        .text('1', 305, y, {width: 45, align: 'right'})
        .text(formatCurrencyMinor(q.total_amount_minor, q.currency), 356, y, {
          width: 90,
          align: 'right',
        })
        .text(formatCurrencyMinor(q.total_amount_minor, q.currency), 452, y, {
          width: pageWidth - 412,
          align: 'right',
        });
      y += 26;
    } else {
      for (const item of q.items) {
        ensureSpace(46);
        const startRowY = y;
        doc
          .fillColor(obsidian)
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(item.name, 56, startRowY, {width: 245});
        let textBottom = doc.y;
        if (item.description) {
          doc
            .fillColor(muted)
            .font('Helvetica')
            .fontSize(8.5)
            .text(item.description, 56, textBottom + 2, {width: 245});
          textBottom = doc.y;
        }

        doc
          .fillColor(charcoal)
          .font('Helvetica')
          .fontSize(9)
          .text(String(item.quantity), 305, startRowY, {
            width: 45,
            align: 'right',
          })
          .text(
            formatCurrencyMinor(item.unit_price_minor, q.currency),
            356,
            startRowY,
            {width: 90, align: 'right'}
          );
        doc
          .fillColor(obsidian)
          .font('Helvetica-Bold')
          .fontSize(9)
          .text(
            formatCurrencyMinor(item.line_total_minor, q.currency),
            452,
            startRowY,
            {width: pageWidth - 412, align: 'right'}
          );

        y = Math.max(textBottom, startRowY + 18) + 8;
        doc
          .moveTo(48, y)
          .lineTo(48 + pageWidth, y)
          .strokeColor('#ECEAE2')
          .stroke();
        y += 6;
      }
    }

    // Pricing Breakdown
    ensureSpace(120);
    y += 6;
    const summaryLeft = 320;
    const summaryValLeft = 440;
    const summaryValWidth = pageWidth - (summaryValLeft - 48) - 8;

    const addTotalRow = (label: string, val: string, bold = false) => {
      doc
        .fillColor(bold ? obsidian : muted)
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(bold ? 10.5 : 9)
        .text(label, summaryLeft, y, {width: 115, align: 'right'})
        .text(val, summaryValLeft, y, {width: summaryValWidth, align: 'right'});
      y += bold ? 20 : 16;
    };

    addTotalRow('Subtotal', formatCurrencyMinor(q.subtotal_minor, q.currency));
    if (q.discount_amount_minor > 0) {
      const discLabel =
        q.discount_type === 'PERCENT'
          ? `Discount (${q.discount_value}%)`
          : 'Discount';
      addTotalRow(
        discLabel,
        `- ${formatCurrencyMinor(q.discount_amount_minor, q.currency)}`
      );
    }
    if (q.tax_rate > 0 || q.tax_amount_minor > 0) {
      addTotalRow(
        `Tax / GST (${q.tax_rate}%)`,
        formatCurrencyMinor(q.tax_amount_minor, q.currency)
      );
    }

    doc
      .moveTo(summaryLeft, y)
      .lineTo(48 + pageWidth, y)
      .strokeColor(gold)
      .stroke();
    y += 8;
    addTotalRow(
      `Total (${q.currency})`,
      formatCurrencyMinor(q.total_amount_minor, q.currency),
      true
    );

    // Assumptions, Exclusions, Payment Terms & Acceptance Instructions
    const addSection = (heading: string, body: string | null | undefined) => {
      if (!body || !body.trim()) return;
      ensureSpace(56);
      y += 6;
      doc
        .fillColor(gold)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(heading, 48, y);
      y = doc.y + 4;
      doc
        .fillColor(charcoal)
        .font('Helvetica')
        .fontSize(9)
        .text(body.trim(), 48, y, {width: pageWidth, lineGap: 2});
      y = doc.y + 8;
    };

    addSection('ASSUMPTIONS', q.assumptions);
    addSection('EXCLUSIONS', q.exclusions);

    const pt = q.payment_terms || {};
    const ptLines = [
      pt.advancePercent !== undefined
        ? `Advance Payment: ${pt.advancePercent}%${pt.advanceAmountNote ? ` (${pt.advanceAmountNote})` : ''}`
        : pt.advanceAmountNote
          ? `Advance Payment: ${pt.advanceAmountNote}`
          : '',
      pt.remainingTerms ? `Remaining Terms: ${pt.remainingTerms}` : '',
      pt.milestones ? `Payment Milestones: ${pt.milestones}` : '',
      pt.paymentInstructions
        ? `Payment Instructions: ${pt.paymentInstructions}`
        : '',
      pt.conditions ? `Terms & Conditions: ${pt.conditions}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    addSection('PAYMENT TERMS & CONDITIONS', ptLines);
    addSection('NOTES FOR CLIENT', q.client_message);

    addSection(
      'ACCEPTANCE & PORTAL INSTRUCTIONS',
      `Review, discuss, and respond to this quotation directly inside your Client Portal (My Quotations). Please quote ${q.quote_number} (v${q.current_version}) on all correspondence.`
    );

    // Approval & Authorization Signature Block
    ensureSpace(105);
    y += 10;
    doc.moveTo(48, y).lineTo(48 + pageWidth, y).strokeColor(hairline).stroke();
    y += 12;

    doc
      .fillColor(gold)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('AUTHORIZATION & APPROVAL', 48, y);
    y += 16;

    const sigBoxW = (pageWidth - 28) / 2;
    const rightSigX = 48 + sigBoxW + 28;

    doc
      .fillColor(muted)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(`ISSUED BY ${businessName}`, 48, y)
      .text('CLIENT ACCEPTANCE', rightSigX, y);
    y += 28;

    doc
      .moveTo(48, y)
      .lineTo(48 + sigBoxW, y)
      .strokeColor(charcoal)
      .stroke();
    doc
      .moveTo(rightSigX, y)
      .lineTo(rightSigX + sigBoxW, y)
      .strokeColor(charcoal)
      .stroke();
    y += 5;

    doc
      .fillColor(charcoal)
      .font('Helvetica')
      .fontSize(8.5)
      .text(`Authorized Signatory · ${q.studio?.parentBrand || 'D Hub Studios'}`, 48, y, {
        width: sigBoxW,
      })
      .text(`Signature / Name & Date · ${q.client_name}`, rightSigX, y, {
        width: sigBoxW,
      });

    doc.end();
  });
}
