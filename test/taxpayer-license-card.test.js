const test = require("node:test");
const assert = require("node:assert/strict");
const { createTaxpayerLicenseCard } = require("../taxpayer-license-card");

test("taxpayer license card includes bilingual front, location back, nationality and QR", async () => {
  const html = await createTaxpayerLicenseCard({
    organization_name: "Sample <Business>",
    owner_name: "A. Owner",
    license_number: "LIC-2026-00001",
    tin_number: "1234567890",
    tax_category: "Retail",
    phone: "0911000000",
    nationality: "Ethiopian",
    kebele_name: "Mehal Ketema",
    address: "Main Street",
  });

  assert.match(html, /South Ethiopia Gofa Zone Sawla City Administration/);
  assert.match(html, /የደቡብ ኢትዮጵያ ጎፋ ዞን/);
  assert.match(html, /<strong translate="no">South Ethiopia Gofa Zone/);
  assert.match(html, /FRONT SIDE · የፊት ገጽ · TAXPAYER LICENSE/);
  assert.match(html, /BACK SIDE · የጀርባ ገጽ · LICENSE HOLDER DETAILS/);
  assert.doesNotMatch(html, /class="card-kind"/);
  assert.match(html, /\.cards\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(html, /@page\{size:A4 landscape/);
  assert.match(html, /grid-template-columns:repeat\(2,420px\)/);
  assert.equal((html.match(/<article class="card" aria-label="/g) || []).length, 2);
  assert.match(html, /Kebele \/ Ward/);
  assert.match(html, /Sawla City Administration/);
  assert.match(html, /Gofa Zone/);
  assert.match(html, /Ethiopian/);
  assert.match(html, /data:image\/png;base64,/);
  assert.equal((html.match(/class="qr(?: front-qr)?"/g) || []).length, 2);
  assert.match(html, /Sample &lt;Business&gt;/);
  assert.doesNotMatch(html, /<h1>Sample <Business><\/h1>/);
});

test("taxpayer license card labels missing nationality and address without inventing values", async () => {
  const html = await createTaxpayerLicenseCard({
    organization_name: "Sample Business",
    license_number: "LIC-2026-00002",
    tin_number: "9876543210",
  });

  assert.match(html, /<dt>Nationality<\/dt><dd>Not recorded<\/dd>/);
  assert.match(html, /<dt>Address<\/dt><dd>Not recorded<\/dd>/);
  assert.match(html, /<dt>Kebele \/ Ward<\/dt><dd>Not recorded<\/dd>/);
});
