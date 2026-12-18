const ISSUER =
  "South Ethiopia Gofa Zone Sawla City Administration Mehal Ketema Kebele Tax Center";
const ISSUER_AMHARIC =
  "የደቡብ ኢትዮጵያ ጎፋ ዞን ሳውላ ከተማ አስተዳደር መሀል ከተማ ቀበሌ የግብር ማዕከል";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Shared, print-ready card design. Front and back render side by side on the
// same page. Header languages (English + Amharic) are hard-coded and marked
// translate="no" so they are never replaced by the document-language translator.
const CARD_CSS = `*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#edf3ef;color:#17231c;font-family:Segoe UI,Arial,sans-serif}
.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:min(858px,100%);gap:18px}
.card{width:100%;min-width:0;min-height:260px;overflow:hidden;border:1px solid #d5e0d8;border-radius:16px;background:#fff;box-shadow:0 12px 30px #10251c30}
.head{min-height:68px;padding:10px 16px;background:#14532d;color:#fff;text-align:center}
.head strong{display:block;font-size:12px;line-height:1.35}
.head .amharic{display:block;margin-top:3px;font-size:10px;line-height:1.4}
.front-body{display:grid;grid-template-columns:104px minmax(0,1fr);gap:14px;padding:16px}
.front-body.with-qr{grid-template-columns:88px minmax(0,1fr) 84px;align-items:center}
.photo{height:132px;overflow:hidden;border:2px solid #edf3ef;border-radius:9px}
.photo img{width:100%;height:100%;object-fit:cover}
.placeholder{height:100%;display:grid;place-items:center;background:#edf3ef;color:#64736a}
.details{min-width:0}
.details h1{margin:0 0 7px;font-size:17px;overflow-wrap:anywhere}
.details p{margin:5px 0;font-size:10px;overflow-wrap:anywhere}
.details b{color:#64736a}
.back-body{display:grid;grid-template-columns:minmax(0,1fr) 108px;align-items:center;gap:12px;padding:16px}
.address-details{display:grid;gap:0;margin:0}
.address-details div{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid #e3ebe5;font-size:10px}
.address-details div:last-child{border-bottom:0}
.address-details dt{color:#64736a}
.address-details dd{margin:0;font-weight:700;text-align:right;overflow-wrap:anywhere}
.qr{width:108px;text-align:center}
.qr img{display:block;width:96px;height:96px;margin:0 auto 4px}
.qr span{font-size:8px;color:#64736a}
.front-qr{width:84px}
.front-qr img{width:76px;height:76px}
.issuer-note{grid-column:1/-1;margin:0 16px 14px;padding-top:8px;border-top:1px solid #e3ebe5;font-size:9px;color:#64736a}
@media(max-width:640px){body{padding:12px}.cards{gap:8px}.head{padding:8px 6px}.head strong{font-size:9px}.head .amharic{font-size:8px}.front-body,.front-body.with-qr{grid-template-columns:1fr;gap:8px;padding:8px}.photo{width:64px;height:72px;margin:0 auto}.details h1{font-size:12px}.details p{font-size:8px}.front-qr{grid-column:1/-1;display:flex;width:100%;align-items:center;justify-content:center;gap:6px}.front-qr img{width:56px;height:56px;margin:0}.back-body{grid-template-columns:1fr;gap:8px;padding:8px}.address-details div{display:grid;grid-template-columns:1fr;gap:2px;padding:4px 0;font-size:8px}.address-details dd{text-align:left}.qr{width:auto}.qr img{width:64px;height:64px}.issuer-note{margin:0 8px 8px;padding-top:5px;font-size:8px}}
@page{size:A4 landscape;margin:10mm}
@media print{html,body{width:100%;min-height:0}body{display:block;padding:0;background:#fff}.cards{width:100%;grid-template-columns:repeat(2,420px);justify-content:center;gap:8mm;break-inside:avoid;page-break-inside:avoid}.card{width:420px;box-shadow:none;break-inside:avoid;page-break-inside:avoid}}
@media print and (max-width:900px){.cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:4mm}.card{width:100%}}`;

function renderStandaloneCard({
  title,
  mainAriaLabel,
  frontAriaLabel,
  backAriaLabel,
  frontKind,
  backKind,
  frontBody,
  backBody,
  frontQr,
  frontQrLabel = "Card identity QR",
  backQr,
  backQrLabel = "Card record QR",
  issuerNote,
}) {
  const note = issuerNote
    ? `<p class="issuer-note">${escapeHtml(issuerNote)}</p>`
    : "";
  const frontQrMarkup = frontQr
    ? `<div class="qr front-qr"><img src="${escapeHtml(frontQr)}" alt="Front ${escapeHtml(
        frontQrLabel,
      )}"><span>${escapeHtml(frontQrLabel)}</span></div>`
    : "";
  const backQrMarkup = backQr
    ? `<div class="qr"><img src="${escapeHtml(backQr)}" alt="Back ${escapeHtml(
        backQrLabel,
      )}"><span>${escapeHtml(backQrLabel)}</span></div>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>${CARD_CSS}</style></head><body><main class="cards" aria-label="${escapeHtml(mainAriaLabel)}">
<article class="card" aria-label="${escapeHtml(frontAriaLabel)}; ${escapeHtml(frontKind)}">
<header class="head"><strong translate="no">${ISSUER}</strong><span class="amharic" lang="am" dir="ltr" translate="no">${ISSUER_AMHARIC}</span></header>
<section class="front-body${frontQrMarkup ? " with-qr" : ""}">${frontBody}${frontQrMarkup}</section></article>
<article class="card" aria-label="${escapeHtml(backAriaLabel)}; ${escapeHtml(backKind)}">
<header class="head"><strong translate="no">${ISSUER}</strong><span class="amharic" lang="am" dir="ltr" translate="no">${ISSUER_AMHARIC}</span></header>
<section class="back-body">${backBody}${backQrMarkup}</section></article>
${note}</main></body></html>`;
}

module.exports = {
  ISSUER,
  ISSUER_AMHARIC,
  escapeHtml,
  CARD_CSS,
  renderStandaloneCard,
};
