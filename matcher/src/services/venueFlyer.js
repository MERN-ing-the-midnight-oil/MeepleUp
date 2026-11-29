import { jsPDF } from "jspdf";
import QRCode from "qrcode";

const INK = [43, 43, 43];
const RED = [192, 57, 43];
const WOOD = [212, 184, 150];
const CREAM = [255, 253, 249];
const MUTED = [111, 111, 111];

const PAGE_W = 8.5;
const HALF = 5.5;

function pdfText(value) {
  return String(value || "").replace(/[^\u0000-\u00FF]/g, "").trim();
}

function drawHalf(doc, top, { venueName, url, qr }) {
  doc.setFillColor(...WOOD);
  doc.rect(0, top, PAGE_W, HALF, "F");

  const cardX = 0.32;
  const cardY = top + 0.28;
  const cardW = PAGE_W - 0.64;
  const cardH = HALF - 0.56;
  doc.setFillColor(...CREAM);
  doc.roundedRect(cardX, cardY, cardW, cardH, 0.12, 0.12, "F");

  const textX = cardX + 0.32;
  const textW = 4.15;
  let y = cardY + 0.5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.setTextColor(...RED);
  doc.text("Meeple Matcher", textX, y);

  y += 0.42;
  doc.setFontSize(16);
  doc.setTextColor(...INK);
  const nameLines = doc.splitTextToSize(pdfText(venueName) || "Game cafe", textW).slice(0, 2);
  doc.text(nameLines, textX, y);
  y += 0.32 * nameLines.length + 0.2;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  const blurb = doc.splitTextToSize(
    "This shelf is already photographed. Scan to start from our games.",
    textW,
  );
  doc.text(blurb, textX, y);

  const steps = [
    "1  Confirm the games",
    "2  Take the survey",
    "3  Play one the table would enjoy",
  ];
  doc.setFontSize(11);
  let stepY = cardY + cardH - 1.28;
  for (const step of steps) {
    doc.text(step, textX, stepY);
    stepY += 0.28;
  }

  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  const urlLines = doc.splitTextToSize(url, textW).slice(0, 2);
  doc.text(urlLines, textX, cardY + cardH - 0.28);

  const qrSize = 2.15;
  const qrX = cardX + cardW - qrSize - 0.28;
  const qrY = cardY + (cardH - qrSize) / 2;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(qrX - 0.08, qrY - 0.08, qrSize + 0.16, qrSize + 0.16, 0.06, 0.06, "F");
  doc.addImage(qr, "PNG", qrX, qrY, qrSize, qrSize);
}

export async function buildVenueFlyer({ venueName, url }) {
  if (!url) throw new Error("A flyer needs a link.");
  const qr = await QRCode.toDataURL(url, {
    margin: 0,
    width: 512,
    errorCorrectionLevel: "M",
    color: { dark: "#2b2b2b", light: "#ffffff" },
  });
  const doc = new jsPDF({ unit: "in", format: "letter", orientation: "portrait" });
  drawHalf(doc, 0, { venueName, url, qr });
  drawHalf(doc, HALF, { venueName, url, qr });

  doc.setDrawColor(...INK);
  doc.setLineDashPattern([0.08, 0.06], 0);
  doc.setLineWidth(0.012);
  doc.line(0.45, HALF, PAGE_W - 0.45, HALF);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text("cut", PAGE_W / 2, HALF - 0.08, { align: "center" });

  return new Uint8Array(doc.output("arraybuffer"));
}

export async function downloadVenueFlyer({ venueName, url }) {
  const bytes = await buildVenueFlyer({ venueName, url });
  const blob = new Blob([bytes], { type: "application/pdf" });
  const href = URL.createObjectURL(blob);
  const slug = pdfText(venueName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "cafe";
  const link = document.createElement("a");
  link.href = href;
  link.download = `${slug}-meeple-matcher-flyer.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(href);
}
