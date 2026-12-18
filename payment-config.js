const crypto = require("node:crypto");

const SUPPORTED_PAYMENT_METHODS = Object.freeze([
  "Telebirr",
  "M-PESA",
  "CBE Birr",
  "Bank of Abyssinia",
  "Awash Bank",
]);

const BANK_ACCOUNT_PROVIDERS = Object.freeze([
  { id: "berhan-bank", name: "Berhan Bank", type: "bank" },
  { id: "awash-bank", name: "Awash Bank", type: "bank" },
  {
    id: "cbe",
    name: "Commercial Bank of Ethiopia (CBE)",
    type: "bank",
  },
  { id: "bank-of-abyssinia", name: "Bank of Abyssinia", type: "bank" },
  { id: "telebirr", name: "Telebirr", type: "wallet" },
  { id: "cbe-birr", name: "CBE Birr", type: "wallet" },
  { id: "mpesa-ethiopia", name: "M-Pesa Ethiopia", type: "wallet" },
].map((provider) => Object.freeze(provider)));

const BANK_ACCOUNT_PROVIDER_BY_ID = new Map(
  BANK_ACCOUNT_PROVIDERS.map((provider) => [provider.id, provider]),
);

function validateBankAccounts(accounts) {
  if (!Array.isArray(accounts) || accounts.length > BANK_ACCOUNT_PROVIDERS.length) {
    throw new TypeError("Submit a valid list of bank and wallet accounts.");
  }

  const submitted = new Map();
  for (const input of accounts) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new TypeError("Submit a valid list of bank and wallet accounts.");
    }
    const providerId = String(input.providerId || "");
    if (!BANK_ACCOUNT_PROVIDER_BY_ID.has(providerId) || submitted.has(providerId)) {
      throw new TypeError("Select each supported bank or wallet only once.");
    }

    if (
      (input.accountName !== undefined &&
        input.accountName !== null &&
        typeof input.accountName !== "string") ||
      (input.accountNumber !== undefined &&
        input.accountNumber !== null &&
        typeof input.accountNumber !== "string")
    ) {
      throw new TypeError("Enter valid bank and wallet account details.");
    }
    const accountName = (input.accountName || "").trim();
    const accountNumber = (input.accountNumber || "")
      .trim()
      .replace(/[\s-]/g, "");
    if (!accountName && !accountNumber) {
      submitted.set(providerId, null);
      continue;
    }
    if (!accountName || !accountNumber) {
      throw new TypeError("Enter both the account holder name and account number.");
    }
    if (
      accountName.length > 120 ||
      /[\u0000-\u001f\u007f]/.test(accountName)
    ) {
      throw new TypeError("Account holder name must be 120 characters or fewer.");
    }
    if (!/^[a-zA-Z0-9+()./]{6,40}$/.test(accountNumber)) {
      throw new TypeError("Enter a valid bank or wallet account number.");
    }
    submitted.set(providerId, { accountName, accountNumber });
  }

  return BANK_ACCOUNT_PROVIDERS.flatMap((provider) => {
    const account = submitted.get(provider.id);
    return account ? [{ ...provider, ...account }] : [];
  });
}

function validateBankTransferSubmission(input, configuredAccounts) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Submit valid bank transfer details.");
  }
  const providerId =
    typeof input.providerId === "string" ? input.providerId : "";
  const account = configuredAccounts.find(
    (configuredAccount) => configuredAccount.id === providerId,
  );
  if (!account) {
    throw new TypeError("Select a bank or wallet configured by Finance.");
  }
  if (!["string", "number"].includes(typeof input.amount)) {
    throw new TypeError("Enter a valid transfer amount.");
  }
  const amount = Math.round((Number(input.amount) + Number.EPSILON) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new TypeError("Enter a valid transfer amount.");
  }
  const transferReference =
    typeof input.transferReference === "string"
      ? input.transferReference.trim()
      : "";
  if (
    !/^[a-zA-Z0-9][a-zA-Z0-9 ._/-]{3,119}$/.test(transferReference)
  ) {
    throw new TypeError("Enter a valid bank or wallet transaction reference.");
  }
  return { account, amount, transferReference };
}

function detectReceiptImageContentType(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }
  const gifHeader = buffer.toString("ascii", 0, 6);
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return "image/gif";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  if (buffer.toString("ascii", 0, 2) === "BM") return "image/bmp";
  if (
    buffer.subarray(0, 4).equals(Buffer.from([0x49, 0x49, 0x2a, 0x00])) ||
    buffer.subarray(0, 4).equals(Buffer.from([0x4d, 0x4d, 0x00, 0x2a])) ||
    buffer.subarray(0, 4).equals(Buffer.from([0x49, 0x49, 0x2b, 0x00])) ||
    buffer.subarray(0, 4).equals(Buffer.from([0x4d, 0x4d, 0x00, 0x2b]))
  ) {
    return "image/tiff";
  }
  if (
    buffer.subarray(0, 4).equals(Buffer.from([0x00, 0x00, 0x01, 0x00]))
  ) {
    return "image/vnd.microsoft.icon";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 4, 8) === "ftyp"
  ) {
    const brand = buffer.toString("ascii", 8, 12);
    if (["avif", "avis"].includes(brand)) return "image/avif";
    if (["heic", "heix", "hevc", "hevx"].includes(brand)) {
      return "image/heic";
    }
    if (["mif1", "msf1"].includes(brand)) return "image/heif";
  }
  if (
    buffer.subarray(0, 12).equals(
      Buffer.from([0x00, 0x00, 0x00, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a]),
    ) ||
    (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0x0a)
  ) {
    return "image/jxl";
  }
  return null;
}

function getEncryptionKey(value) {
  if (typeof value !== "string" || !/^[a-f\d]{64}$/i.test(value)) {
    const error = new Error(
      "Configure a valid 64-character hexadecimal encryption key.",
    );
    error.status = 503;
    throw error;
  }
  return Buffer.from(value, "hex");
}

function encryptSecret(secret, encryptionKey) {
  if (typeof secret !== "string" || !secret) {
    throw new TypeError("An API secret is required.");
  }
  const key = getEncryptionKey(encryptionKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(secret, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    ciphertext.toString("hex"),
  ].join(":");
}

function decryptSecret(encrypted, encryptionKey) {
  const parts = typeof encrypted === "string" ? encrypted.split(":") : [];
  if (
    parts.length !== 4 ||
    parts[0] !== "v1" ||
    !/^[a-f\d]{24}$/i.test(parts[1]) ||
    !/^[a-f\d]{32}$/i.test(parts[2]) ||
    !/^(?:[a-f\d]{2})+$/i.test(parts[3])
  ) {
    throw new TypeError("The saved payment API credential is invalid.");
  }

  const key = getEncryptionKey(encryptionKey);
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(parts[1], "hex"),
    );
    decipher.setAuthTag(Buffer.from(parts[2], "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], "hex")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    const error = new Error(
      "The saved payment credential could not be decrypted. Check the configured encryption key.",
    );
    error.status = 503;
    throw error;
  }
}

function validatePaymentMethods(methods) {
  if (!Array.isArray(methods)) {
    throw new TypeError("Select valid payment methods.");
  }
  const selected = new Set(methods);
  if (
    selected.size !== methods.length ||
    methods.some((method) => !SUPPORTED_PAYMENT_METHODS.includes(method))
  ) {
    throw new TypeError("Select valid payment methods.");
  }
  return [...selected];
}

function validateDepositAccount(input) {
  const accountNumber = String(input.accountNumber || "")
    .trim()
    .replace(/[\s-]/g, "");
  const accountName = String(input.accountName || "").trim();

  if (!accountNumber && !accountName) {
    return { accountNumber: "", accountName: "" };
  }
  if (!/^\d{6,32}$/.test(accountNumber)) {
    throw new TypeError("Enter a valid CBE account number.");
  }
  if (accountName.length > 120) {
    throw new TypeError("Account name must be 120 characters or fewer.");
  }
  return { accountNumber, accountName };
}

module.exports = {
  BANK_ACCOUNT_PROVIDERS,
  SUPPORTED_PAYMENT_METHODS,
  decryptSecret,
  detectReceiptImageContentType,
  encryptSecret,
  getEncryptionKey,
  validateBankAccounts,
  validateBankTransferSubmission,
  validateDepositAccount,
  validatePaymentMethods,
};
