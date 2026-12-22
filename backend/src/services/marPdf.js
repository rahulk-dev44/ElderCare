const PDFDocument = require('pdfkit');

const COLORS = {
  teal: '#0f766e',
  tealDark: '#0b4f4a',
  tealLight: '#e6f4f2',
  ink: '#1f2937',
  muted: '#6b7280',
  line: '#d1d5db',
  good: '#15803d',
  goodBg: '#dcfce7',
  bad: '#b91c1c',
  badBg: '#fee2e2',
  held: '#b45309',
  heldBg: '#fef3c7',
  surfaceAlt: '#f8fafc',
};

function buildMarPdf({ resident, month, daysInMonth, rows, generatedBy }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 30,
      bufferPages: true,
      info: {
        Title: `MAR ${month} - ${resident.name}`,
        Author: generatedBy || 'ElderCare Manager',
        Subject: 'Monthly Medication Administration Record',
      },
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageLeft = doc.page.margins.left;
    const pageRight = doc.page.width - doc.page.margins.right;
    const contentWidth = pageRight - pageLeft;

    // Header banner
    const bannerY = doc.y;
    doc.save();
    doc.roundedRect(pageLeft, bannerY, contentWidth, 44, 5).fill(COLORS.teal);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(14)
      .text(`Medication Administration Record (MAR) — ${month}`, pageLeft + 12, bannerY + 8, { width: contentWidth - 24 });
    doc.fillColor('#d1fae5').font('Helvetica').fontSize(8.5)
      .text(
        `Resident: ${resident.name} (Age ${resident.age})  |  Allergies: ${resident.allergies || 'None'}  |  Caregiver: ${resident.caregiver_name || 'Unassigned'}`,
        pageLeft + 12, bannerY + 27, { width: contentWidth - 24 },
      );
    doc.restore();
    doc.y = bannerY + 52;

    // Group rows by (medicine_name, dosage, scheduled_time)
    const grid = new Map();
    let totalGiven = 0;
    let totalMissed = 0;
    let totalHeld = 0;
    for (const r of rows) {
      const time = r.scheduled_at.slice(11, 16);
      const medLabel = r.dosage && !r.medicine_name.includes(r.dosage)
        ? `${r.medicine_name} (${r.dosage})`
        : r.medicine_name;
      const key = `${medLabel}__${r.is_prn ? 'PRN' : time}`;
      if (!grid.has(key)) {
        grid.set(key, {
          medLabel,
          timeLabel: r.is_prn ? 'PRN' : time,
          byDay: {},
        });
      }
      const day = Number(r.scheduled_at.slice(8, 10));
      const entry = grid.get(key);
      const code = r.status === 'given' ? 'G' : r.status === 'missed' ? 'M' : r.status === 'held' ? 'H' : 'P';
      if (r.status === 'given') totalGiven += 1;
      if (r.status === 'missed') totalMissed += 1;
      if (r.status === 'held') totalHeld += 1;
      entry.byDay[day] = entry.byDay[day] ? `${entry.byDay[day]}+` : code;
    }

    const decided = totalGiven + totalMissed;
    const adhPct = decided > 0 ? `${Math.round((totalGiven * 100) / decided)}%` : 'N/A';

    doc.fillColor(COLORS.ink).font('Helvetica').fontSize(9)
      .text(
        `Legend: G = Given, M = Missed, H = Held, P = Pending     |     Month totals: ${totalGiven} given, ${totalMissed} missed, ${totalHeld} held (${adhPct} adherence)`,
        pageLeft, doc.y,
      );
    doc.moveDown(0.5);

    const medColW = 175;
    const timeColW = 38;
    const dayColW = (contentWidth - medColW - timeColW) / daysInMonth;

    const drawTableHeader = () => {
      const hy = doc.y;
      doc.save();
      doc.rect(pageLeft, hy, contentWidth, 18).fill(COLORS.tealLight);
      doc.restore();
      doc.fillColor(COLORS.tealDark).font('Helvetica-Bold').fontSize(7.5);
      doc.text('Medicine', pageLeft + 4, hy + 5, { width: medColW - 6, lineBreak: false });
      doc.text('Time', pageLeft + medColW + 2, hy + 5, { width: timeColW - 4, lineBreak: false });
      for (let d = 1; d <= daysInMonth; d += 1) {
        const x = pageLeft + medColW + timeColW + (d - 1) * dayColW;
        doc.text(String(d), x, hy + 5, { width: dayColW, align: 'center', lineBreak: false });
      }
      doc.y = hy + 18;
    };

    if (grid.size === 0) {
      doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(10)
        .text('No dose records found for this month.', pageLeft, doc.y + 8);
    } else {
      drawTableHeader();
      const entries = [...grid.values()];
      entries.forEach((entry, idx) => {
        if (doc.y + 20 > doc.page.height - doc.page.margins.bottom - 18) {
          doc.addPage();
          drawTableHeader();
        }
        const ry = doc.y;
        const rowH = 18;
        if (idx % 2 === 1) {
          doc.save();
          doc.rect(pageLeft, ry, contentWidth, rowH).fill(COLORS.surfaceAlt);
          doc.restore();
        }
        doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(7.5)
          .text(entry.medLabel, pageLeft + 4, ry + 5, { width: medColW - 6, ellipsis: true, lineBreak: false });
        doc.font('Helvetica').fontSize(7.5)
          .text(entry.timeLabel, pageLeft + medColW + 2, ry + 5, { width: timeColW - 4, lineBreak: false });

        for (let d = 1; d <= daysInMonth; d += 1) {
          const x = pageLeft + medColW + timeColW + (d - 1) * dayColW;
          const code = entry.byDay[d] || '';
          if (code.startsWith('G')) {
            doc.save(); doc.rect(x + 0.5, ry + 1, dayColW - 1, rowH - 2).fill(COLORS.goodBg); doc.restore();
            doc.fillColor(COLORS.good).font('Helvetica-Bold');
          } else if (code.startsWith('M')) {
            doc.save(); doc.rect(x + 0.5, ry + 1, dayColW - 1, rowH - 2).fill(COLORS.badBg); doc.restore();
            doc.fillColor(COLORS.bad).font('Helvetica-Bold');
          } else if (code.startsWith('H')) {
            doc.save(); doc.rect(x + 0.5, ry + 1, dayColW - 1, rowH - 2).fill(COLORS.heldBg); doc.restore();
            doc.fillColor(COLORS.held).font('Helvetica-Bold');
          } else {
            doc.fillColor(COLORS.muted).font('Helvetica');
          }
          doc.fontSize(7.5).text(code || '-', x, ry + 5, { width: dayColW, align: 'center', lineBreak: false });
        }
        doc.strokeColor(COLORS.line).lineWidth(0.4)
          .moveTo(pageLeft, ry + rowH).lineTo(pageRight, ry + rowH).stroke();
        doc.y = ry + rowH;
      });
    }

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const fy = doc.page.height - doc.page.margins.bottom + 4;
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5)
        .text(`ElderCare MAR  |  ${resident.name}  |  ${month}`, pageLeft, fy, { width: contentWidth / 2, lineBreak: false });
      doc.text(`Page ${i + 1} of ${range.count}`, pageLeft + contentWidth / 2, fy, {
        width: contentWidth / 2, align: 'right', lineBreak: false,
      });
    }

    doc.end();
  });
}

module.exports = { buildMarPdf };
