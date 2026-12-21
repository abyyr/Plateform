import { randomBytes } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';

export async function generateCertificatePdf(input: {
  studentName: string;
  courseTitle: string;
  score: number;
  verificationCode: string;
  verificationUrl: string;
  organism: string;
  subtitle: string;
  signatory: string;
  qrEnabled: boolean;
  logoUrl?: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([842, 595]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  page.drawRectangle({ x: 25, y: 25, width: 792, height: 545, borderWidth: 2, borderColor: rgb(0.1, 0.2, 0.5) });
  page.drawText(input.organism, { x: 421 - (input.organism.length * 5), y: 500, size: 26, font: bold, color: rgb(0.1, 0.2, 0.5) });
  page.drawText(input.subtitle, { x: 421 - (input.subtitle.length * 3), y: 465, size: 14, font });
  page.drawText('CERTIFICAT DE REUSSITE', { x: 260, y: 390, size: 26, font: bold, color: rgb(0.1, 0.2, 0.5) });
  page.drawText(input.studentName, { x: 421 - (input.studentName.length * 5), y: 310, size: 24, font: bold });
  page.drawText(`a complete avec succes : ${input.courseTitle}`, { x: 421 - ((input.courseTitle.length + 26) * 3), y: 270, size: 16, font });
  page.drawText(`Score moyen : ${input.score.toFixed(2)} %`, { x: 340, y: 220, size: 16, font });
  page.drawText(`Code de verification : ${input.verificationCode}`, { x: 270, y: 135, size: 11, font });
  page.drawText(input.signatory, { x: 620, y: 95, size: 12, font: bold });
  page.drawLine({ start: { x: 600, y: 105 }, end: { x: 760, y: 105 }, thickness: 1, color: rgb(0.2, 0.2, 0.2) });

  if (input.qrEnabled) {
    const png = await QRCode.toBuffer(input.verificationUrl, { width: 180, margin: 1 });
    const qr = await pdf.embedPng(png);
    page.drawImage(qr, { x: 70, y: 70, width: 90, height: 90 });
  }

  void input.logoUrl;
  void randomBytes;
  return pdf.save();
}
