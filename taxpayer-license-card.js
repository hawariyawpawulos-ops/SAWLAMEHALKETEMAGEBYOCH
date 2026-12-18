const QRCode = require("qrcode");
const {
  escapeHtml,
  renderStandaloneCard,
} = require("./card-templates");

function displayValue(value) {
  return escapeHtml(value || "Not recorded");
}

async function createTaxpayerLicenseCard(taxpayer) {
  const qrCode = await QRCode.toDataURL(
    JSON.stringify({
      type: "Taxpayer License",
      licenseNumber: taxpayer.license_number || "",
      tinNumber: taxpayer.tin_number || "",
      organization: taxpayer.organization_name || "",
      issuer: "Sawla City Administration, Gofa Zone",
    }),
    {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 120,
      color: { dark: "#19352a", light: "#ffffff" },
    },
  );
  const photo = taxpayer.photo_path
    ? `<img src="${escapeHtml(taxpayer.photo_path)}" alt="Taxpayer photo">`
    : `<div class="placeholder">Photo</div>`;

  const frontBody = `<div class="photo">${photo}</div><div class="details">
<h1>${displayValue(taxpayer.organization_name)}</h1>
<p><b>Owner</b> ${displayValue(taxpayer.owner_name)}</p>
<p><b>License</b> ${displayValue(taxpayer.license_number)}</p>
<p><b>TIN</b> ${displayValue(taxpayer.tin_number)}</p>
<p><b>Category</b> ${displayValue(taxpayer.tax_category)}</p>
<p><b>Phone</b> ${displayValue(taxpayer.phone)}</p>
</div>`;

  const backBody = `<dl class="address-details">
<div><dt>Kebele / Ward</dt><dd>${displayValue(
    taxpayer.kebele_name || taxpayer.kebele,
  )}</dd></div>
<div><dt>Woreda / City</dt><dd>Sawla City Administration</dd></div>
<div><dt>Zone</dt><dd>Gofa Zone</dd></div>
<div><dt>Nationality</dt><dd>${displayValue(taxpayer.nationality)}</dd></div>
<div><dt>Address</dt><dd>${displayValue(taxpayer.address)}</dd></div>
</dl>`;

  return renderStandaloneCard({
    title: "Taxpayer License",
    mainAriaLabel: "Taxpayer license card front and back",
    frontAriaLabel: "Front of taxpayer license",
    backAriaLabel: "Back of taxpayer license",
    frontKind: "FRONT SIDE · የፊት ገጽ · TAXPAYER LICENSE",
    backKind: "BACK SIDE · የጀርባ ገጽ · LICENSE HOLDER DETAILS",
    frontBody,
    backBody,
    frontQr: qrCode,
    frontQrLabel: "License QR",
    backQr: qrCode,
    backQrLabel: "License details QR",
    issuerNote:
      "Issued by Sawla City Administration · Mehal Ketema Kebele Tax Center",
  });
}

module.exports = { createTaxpayerLicenseCard };
