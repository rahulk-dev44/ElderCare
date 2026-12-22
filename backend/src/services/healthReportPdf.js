const PDFDocument = require('pdfkit');

const COLORS = {
  teal: '#0f766e',
  tealDark: '#0b4f4a',
  tealLight: '#e6f4f2',
  ink: '#1f2937',
  muted: '#6b7280',
  line: '#d1d5db',
  surfaceAlt: '#f8fafc',
  bad: '#b91c1c',
  badLight: '#fee2e2',
  good: '#15803d',
  goodLight: '#dcfce7',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDate(val) {
  if (!val) return '-';
  const s = val instanceof Date ? val.toISOString().slice(0, 10) : String(val).slice(0, 10);
  const parts = s.split('-');
  if (parts.length !== 3) return s;
  const [y, m, d] = parts;
  const month = MONTHS[Number(m) - 1];
  if (!month) return s;
  return `${Number(d)} ${month} ${y}`;
}

function formatDateTime(val) {
  if (!val) return '-';
  const s = val instanceof Date ? val.toISOString().replace('T', ' ').slice(0, 19) : String(val);
  const datePart = formatDate(s.slice(0, 10));
  const timePart = s.length >= 16 ? s.slice(11, 16) : '';
  return timePart ? `${datePart}, ${timePart}` : datePart;
}

function formatTime(val) {
  if (!val) return '-';
  const s = String(val);
  return s.length >= 16 ? s.slice(11, 16) : s.slice(0, 5);
}

function medLabel(item) {
  if (!item.dosage) return item.medicine_name;
  return item.medicine_name.includes(item.dosage)
    ? item.medicine_name
    : `${item.medicine_name} (${item.dosage})`;
}

/**
 * Generates a Resident Health Report PDF as a Buffer.
 * Includes resident details (name, age, assigned caregiver) at the top,
 * previously taken medications with dates, prescription history, and doctor notes.
 */
function buildHealthReportPdf({ resident, takenDoses, prescriptions, reports, vitals = [], generatedBy }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 45,
      bufferPages: true,
      info: {
        Title: `Health Report - ${resident.name}`,
        Author: generatedBy || 'ElderCare Doctor',
        Subject: 'Resident Health Report',
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageLeft = doc.page.margins.left;
    const pageRight = doc.page.width - doc.page.margins.right;
    const contentWidth = pageRight - pageLeft;
    const pageBottom = doc.page.height - doc.page.margins.bottom - 24;

    const ensureSpace = (neededHeight, onNewPage) => {
      if (doc.y + neededHeight > pageBottom) {
        doc.addPage();
        if (onNewPage) onNewPage();
      }
    };

    const drawSectionHeader = (title, subtitle) => {
      ensureSpace(46);
      doc.moveDown(0.4);
      const y = doc.y;
      doc
        .fillColor(COLORS.tealDark)
        .font('Helvetica-Bold')
        .fontSize(12.5)
        .text(title, pageLeft, y, { width: contentWidth });
      if (subtitle) {
        doc
          .fillColor(COLORS.muted)
          .font('Helvetica')
          .fontSize(8.5)
          .text(subtitle, pageLeft, doc.y + 1, { width: contentWidth });
      }
      const lineY = doc.y + 4;
      doc
        .strokeColor(COLORS.teal)
        .lineWidth(1.2)
        .moveTo(pageLeft, lineY)
        .lineTo(pageRight, lineY)
        .stroke();
      doc.y = lineY + 8;
    };

    // ---- Top Banner ----
    const generatedAt = new Date().toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const bannerTop = doc.y;
    doc.save();
    doc.roundedRect(pageLeft, bannerTop, contentWidth, 56, 6).fill(COLORS.teal);
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(17)
      .text('ElderCare — Resident Health Report', pageLeft + 14, bannerTop + 11, {
        width: contentWidth - 28,
      });
    doc
      .fillColor('#d1fae5')
      .font('Helvetica')
      .fontSize(9)
      .text(
        `Generated on ${generatedAt}${generatedBy ? `  |  Prepared by ${generatedBy}` : ''}`,
        pageLeft + 14,
        bannerTop + 34,
        { width: contentWidth - 28 }
      );
    doc.restore();
    doc.y = bannerTop + 68;

    // ---- Resident Summary Box (Name, Age, Assigned Caregiver, Allergies, Details) ----
    const summaryLeft = pageLeft;
    const padX = 14;
    const padY = 12;
    const colGap = 16;
    const colWidth = (contentWidth - padX * 2 - colGap) / 2;

    const infoStartY = doc.y;
    // Measure height dynamically before drawing the card border
    const detailsText = resident.details || 'None recorded';
    const allergiesText = resident.allergies || 'None recorded';

    doc.font('Helvetica').fontSize(9.5);
    const detailsHeight = doc.heightOfString(detailsText, { width: contentWidth - padX * 2 });
    const allergiesHeight = doc.heightOfString(allergiesText, { width: colWidth });
    const cardHeight = padY * 2 + 24 + 28 + Math.max(26, allergiesHeight + 14) + detailsHeight + 18;

    doc.save();
    doc
      .roundedRect(summaryLeft, infoStartY, contentWidth, cardHeight, 6)
      .fillAndStroke(COLORS.surfaceAlt, COLORS.line);
    doc.restore();

    // Name + Status
    doc
      .fillColor(COLORS.ink)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(resident.name, summaryLeft + padX, infoStartY + padY, {
        width: contentWidth - padX * 2 - 70,
      });

    if (!resident.is_active) {
      doc
        .fillColor(COLORS.bad)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text('INACTIVE', pageRight - padX - 60, infoStartY + padY + 3, {
          width: 60,
          align: 'right',
        });
    }

    const row1Y = infoStartY + padY + 24;
    // Left col: Age
    doc.fillColor(COLORS.muted).font('Helvetica-Bold').fontSize(8).text('AGE', summaryLeft + padX, row1Y);
    doc
      .fillColor(COLORS.ink)
      .font('Helvetica')
      .fontSize(10.5)
      .text(`${resident.age} years`, summaryLeft + padX, row1Y + 11, { width: colWidth });

    // Right col: Assigned Caregiver
    const col2X = summaryLeft + padX + colWidth + colGap;
    doc.fillColor(COLORS.muted).font('Helvetica-Bold').fontSize(8).text('ASSIGNED CAREGIVER', col2X, row1Y);
    doc
      .fillColor(COLORS.ink)
      .font('Helvetica')
      .fontSize(10.5)
      .text(resident.caregiver_name || 'Not assigned', col2X, row1Y + 11, { width: colWidth });

    const row2Y = row1Y + 32;
    // Allergies
    doc.fillColor(COLORS.muted).font('Helvetica-Bold').fontSize(8).text('ALLERGIES', summaryLeft + padX, row2Y);
    doc
      .fillColor(resident.allergies ? COLORS.bad : COLORS.ink)
      .font(resident.allergies ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(10)
      .text(allergiesText, summaryLeft + padX, row2Y + 11, { width: contentWidth - padX * 2 });

    const row3Y = row2Y + Math.max(26, allergiesHeight + 14);
    // Care / Room Details
    doc.fillColor(COLORS.muted).font('Helvetica-Bold').fontSize(8).text('RESIDENT DETAILS', summaryLeft + padX, row3Y);
    doc
      .fillColor(COLORS.ink)
      .font('Helvetica')
      .fontSize(9.5)
      .text(detailsText, summaryLeft + padX, row3Y + 11, { width: contentWidth - padX * 2 });

    doc.y = infoStartY + cardHeight + 10;

    // ---- Section 1: Previously Taken Medications (with dates) ----
    drawSectionHeader(
      'Previously Taken Medications',
      takenDoses.length
        ? `${takenDoses.length} recorded taken ${takenDoses.length === 1 ? 'dose' : 'doses'} (newest first)`
        : 'Recorded doses administered to the resident'
    );

    if (takenDoses.length === 0) {
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica-Oblique')
        .fontSize(9.5)
        .text('No previously taken medication doses recorded yet.', pageLeft, doc.y);
      doc.moveDown(0.8);
    } else {
      const cols = [
        { label: 'Date & Time Taken', width: 112 },
        { label: 'Medication', width: 173 },
        { label: 'Qty', width: 45 },
        { label: 'Scheduled', width: 65 },
        { label: 'Given By', width: 110 },
      ];

      const drawTableHeader = () => {
        const headerY = doc.y;
        doc.save();
        doc.rect(pageLeft, headerY, contentWidth, 20).fill(COLORS.tealLight);
        doc.restore();

        let x = pageLeft + 6;
        doc.fillColor(COLORS.tealDark).font('Helvetica-Bold').fontSize(8.5);
        for (const col of cols) {
          doc.text(col.label, x, headerY + 6, { width: col.width - 8, lineBreak: false });
          x += col.width;
        }
        doc.y = headerY + 22;
      };

      drawTableHeader();

      takenDoses.forEach((dose, idx) => {
        const cells = [
          formatDateTime(dose.given_at || dose.scheduled_at),
          medLabel(dose),
          `${dose.quantity_per_dose || 1}`,
          formatTime(dose.scheduled_at),
          dose.given_by_name || '-',
        ];

        doc.font('Helvetica').fontSize(8.5);
        const rowHeight = Math.max(
          18,
          ...cells.map((val, i) => doc.heightOfString(val, { width: cols[i].width - 8 }) + 8)
        );

        ensureSpace(rowHeight + 4, drawTableHeader);

        const rowY = doc.y;
        if (idx % 2 === 1) {
          doc.save();
          doc.rect(pageLeft, rowY, contentWidth, rowHeight).fill(COLORS.surfaceAlt);
          doc.restore();
        }

        let x = pageLeft + 6;
        doc.fillColor(COLORS.ink).font('Helvetica').fontSize(8.5);
        cells.forEach((val, i) => {
          doc.text(val, x, rowY + 4, { width: cols[i].width - 8 });
          x += cols[i].width;
        });

        doc
          .strokeColor(COLORS.line)
          .lineWidth(0.5)
          .moveTo(pageLeft, rowY + rowHeight)
          .lineTo(pageRight, rowY + rowHeight)
          .stroke();

        doc.y = rowY + rowHeight;
      });
      doc.moveDown(0.6);
    }

    // ---- Section 2: Prescription History (Active & Past) ----
    drawSectionHeader(
      'Prescription History',
      'Current and previously prescribed medications'
    );

    if (prescriptions.length === 0) {
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica-Oblique')
        .fontSize(9.5)
        .text('No prescriptions recorded for this resident.', pageLeft, doc.y);
      doc.moveDown(0.8);
    } else {
      for (const p of prescriptions) {
        const medTitle = medLabel(p);
        const period = `${formatDate(p.start_date)} to ${p.end_date ? formatDate(p.end_date) : 'Ongoing'}`;
        const times = p.is_prn
          ? `As needed (max ${p.max_daily_doses || '-'}/day)`
          : (p.times && p.times.length ? p.times.join(', ') : '-');
        const metaLine = `Period: ${period}  |  ${p.is_prn ? 'Schedule' : 'Times'}: ${times}  |  Qty/dose: ${p.quantity_per_dose || 1}`;
        const instrLine = p.instructions ? `Instructions: ${p.instructions}` : null;
        const docLine = p.doctor_name ? `Prescribed by: ${p.doctor_name}` : null;

        doc.font('Helvetica').fontSize(8.5);
        const extraHeight =
          doc.heightOfString(metaLine, { width: contentWidth - 20 }) +
          (instrLine ? doc.heightOfString(instrLine, { width: contentWidth - 20 }) + 2 : 0) +
          (docLine ? 13 : 0);
        const boxHeight = 24 + extraHeight + 10;

        ensureSpace(boxHeight + 6);

        const y = doc.y;
        doc.save();
        doc
          .roundedRect(pageLeft, y, contentWidth, boxHeight, 4)
          .fillAndStroke('#ffffff', COLORS.line);
        doc.restore();

        doc
          .fillColor(COLORS.ink)
          .font('Helvetica-Bold')
          .fontSize(10)
          .text(medTitle, pageLeft + 10, y + 7, { width: contentWidth - 85 });

        const statusText = p.is_active ? 'Active' : 'Stopped';
        doc
          .fillColor(p.is_active ? COLORS.good : COLORS.muted)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text(statusText, pageRight - 75, y + 8, { width: 65, align: 'right' });

        let curY = y + 22;
        doc
          .fillColor(COLORS.muted)
          .font('Helvetica')
          .fontSize(8.5)
          .text(metaLine, pageLeft + 10, curY, { width: contentWidth - 20 });
        curY = doc.y + 2;

        if (instrLine) {
          doc
            .fillColor(COLORS.ink)
            .font('Helvetica')
            .fontSize(8.5)
            .text(instrLine, pageLeft + 10, curY, { width: contentWidth - 20 });
          curY = doc.y + 2;
        }
        if (docLine) {
          doc
            .fillColor(COLORS.muted)
            .font('Helvetica')
            .fontSize(8)
            .text(docLine, pageLeft + 10, curY, { width: contentWidth - 20 });
        }

        doc.y = y + boxHeight + 6;
      }
      doc.moveDown(0.3);
    }

    // ---- Section 3: Recent Vitals ----
    drawSectionHeader(
      'Recent Vitals',
      vitals.length ? `Latest ${vitals.length} recorded vital sign checks (newest first)` : 'Daily vital sign readings'
    );

    if (vitals.length === 0) {
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica-Oblique')
        .fontSize(9.5)
        .text('No vital signs recorded yet.', pageLeft, doc.y);
      doc.moveDown(0.8);
    } else {
      const vCols = [
        { label: 'Date & Time', width: 105 },
        { label: 'BP', width: 62 },
        { label: 'Sugar', width: 58 },
        { label: 'Temp', width: 52 },
        { label: 'Pulse', width: 52 },
        { label: 'SpO2', width: 46 },
        { label: 'Recorded By', width: 130 },
      ];
      const drawVitalsHeader = () => {
        const hy = doc.y;
        doc.save();
        doc.rect(pageLeft, hy, contentWidth, 20).fill(COLORS.tealLight);
        doc.restore();
        let x = pageLeft + 6;
        doc.fillColor(COLORS.tealDark).font('Helvetica-Bold').fontSize(8.5);
        for (const col of vCols) {
          doc.text(col.label, x, hy + 6, { width: col.width - 8, lineBreak: false });
          x += col.width;
        }
        doc.y = hy + 22;
      };
      drawVitalsHeader();
      vitals.forEach((v, idx) => {
        const cells = [
          formatDateTime(v.recorded_at),
          v.systolic_bp ? `${v.systolic_bp}/${v.diastolic_bp}` : '-',
          v.blood_sugar ? `${v.blood_sugar}` : '-',
          v.temperature_c !== null && v.temperature_c !== undefined ? `${v.temperature_c} C` : '-',
          v.pulse_bpm ? `${v.pulse_bpm}` : '-',
          v.spo2_pct ? `${v.spo2_pct}%` : '-',
          v.recorded_by_name || '-',
        ];
        doc.font('Helvetica').fontSize(8.5);
        const rh = Math.max(18, ...cells.map((val, i) => doc.heightOfString(val, { width: vCols[i].width - 8 }) + 8));
        ensureSpace(rh + 4, drawVitalsHeader);
        const ry = doc.y;
        if (idx % 2 === 1) {
          doc.save();
          doc.rect(pageLeft, ry, contentWidth, rh).fill(COLORS.surfaceAlt);
          doc.restore();
        }
        let x = pageLeft + 6;
        doc.fillColor(COLORS.ink).font('Helvetica').fontSize(8.5);
        cells.forEach((val, i) => {
          doc.text(val, x, ry + 4, { width: vCols[i].width - 8 });
          x += vCols[i].width;
        });
        doc.strokeColor(COLORS.line).lineWidth(0.5).moveTo(pageLeft, ry + rh).lineTo(pageRight, ry + rh).stroke();
        doc.y = ry + rh;
      });
      doc.moveDown(0.6);
    }

    // ---- Section 4: Doctor's Notes & Health Reports ----
    drawSectionHeader(
      "Doctor's Notes & Clinical Updates",
      reports.length
        ? `${reports.length} clinical ${reports.length === 1 ? 'note' : 'notes'} (newest first)`
        : 'Notes updated by the doctor'
    );

    if (reports.length === 0) {
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica-Oblique')
        .fontSize(9.5)
        .text('No doctor notes recorded yet.', pageLeft, doc.y);
    } else {
      for (const report of reports) {
        doc.font('Helvetica').fontSize(9.5);
        const notesText = report.notes || '';
        const notesHeight = doc.heightOfString(notesText, { width: contentWidth - 24 });
        const cardH = 26 + notesHeight + 12;
        const maxSinglePageHeight = pageBottom - doc.page.margins.top;

        if (cardH <= maxSinglePageHeight) {
          ensureSpace(cardH + 6);

          const y = doc.y;
          doc.save();
          doc
            .roundedRect(pageLeft, y, contentWidth, cardH, 4)
            .fillAndStroke(COLORS.surfaceAlt, COLORS.line);
          doc
            .rect(pageLeft, y, 4, cardH)
            .fill(COLORS.teal);
          doc.restore();

          doc
            .fillColor(COLORS.tealDark)
            .font('Helvetica-Bold')
            .fontSize(9.5)
            .text(formatDate(report.report_date), pageLeft + 12, y + 8, { width: 140 });

          doc
            .fillColor(COLORS.muted)
            .font('Helvetica')
            .fontSize(8.5)
            .text(`Updated by ${report.doctor_name || 'Doctor'}`, pageLeft + 150, y + 9, {
              width: contentWidth - 162,
              align: 'right',
            });

          doc
            .fillColor(COLORS.ink)
            .font('Helvetica')
            .fontSize(9.5)
            .text(notesText, pageLeft + 12, y + 25, { width: contentWidth - 24 });

          doc.y = y + cardH + 7;
        } else {
          // Very long note: draw header bar and let body flow cleanly across pages
          ensureSpace(48);
          const y = doc.y;
          doc
            .fillColor(COLORS.tealDark)
            .font('Helvetica-Bold')
            .fontSize(9.5)
            .text(formatDate(report.report_date), pageLeft + 6, y, { width: 140 });
          doc
            .fillColor(COLORS.muted)
            .font('Helvetica')
            .fontSize(8.5)
            .text(`Updated by ${report.doctor_name || 'Doctor'}`, pageLeft + 150, y + 1, {
              width: contentWidth - 156,
              align: 'right',
            });
          doc.y = y + 18;
          doc
            .fillColor(COLORS.ink)
            .font('Helvetica')
            .fontSize(9.5)
            .text(notesText, pageLeft + 6, doc.y, { width: contentWidth - 12 });
          doc.moveDown(0.6);
        }
      }
    }

    // ---- Page Footers ----
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const footerY = doc.page.height - doc.page.margins.bottom + 4;
      doc
        .strokeColor(COLORS.line)
        .lineWidth(0.5)
        .moveTo(pageLeft, footerY - 4)
        .lineTo(pageRight, footerY - 4)
        .stroke();
      doc
        .fillColor(COLORS.muted)
        .font('Helvetica')
        .fontSize(8)
        .text(`ElderCare  |  Health Report: ${resident.name}`, pageLeft, footerY, {
          width: contentWidth / 2,
          lineBreak: false,
        });
      doc.text(`Page ${i + 1} of ${range.count}`, pageLeft + contentWidth / 2, footerY, {
        width: contentWidth / 2,
        align: 'right',
        lineBreak: false,
      });
    }

    doc.end();
  });
}

module.exports = { buildHealthReportPdf };
