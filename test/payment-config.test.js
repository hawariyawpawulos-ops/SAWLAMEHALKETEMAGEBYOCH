const test = require("node:test");
const assert = require("node:assert/strict");
const {
  BANK_ACCOUNT_PROVIDERS,
  detectReceiptImageContentType,
  decryptSecret,
  encryptSecret,
  validateBankAccounts,
  validateBankTransferSubmission,
  validateDepositAccount,
  validatePaymentMethods,
} = require("../payment-config");

const encryptionKey = "a".repeat(64);

test("payment API credentials are encrypted and authenticated", () => {
  const encrypted = encryptSecret("merchant-secret", encryptionKey);

  assert.notEqual(encrypted, "merchant-secret");
  assert.equal(decryptSecret(encrypted, encryptionKey), "merchant-secret");
  assert.throws(
    () => decryptSecret(encrypted, "b".repeat(64)),
    /could not be decrypted/,
  );
});

test("deposit account accepts normalized numeric CBE account numbers", () => {
  assert.deepEqual(
    validateDepositAccount({
      accountNumber: " 1234-5678-90 ",
      accountName: " Sawla Tax Center ",
    }),
    { accountNumber: "1234567890", accountName: "Sawla Tax Center" },
  );
  assert.throws(
    () => validateDepositAccount({ accountNumber: "12abc" }),
    /valid CBE account number/,
  );
});

test("payment method settings reject unsupported and duplicate channels", () => {
  assert.deepEqual(
    validatePaymentMethods(["Telebirr", "M-PESA"]),
    ["Telebirr", "M-PESA"],
  );
  assert.throws(
    () => validatePaymentMethods(["Telebirr", "Telebirr"]),
    /valid payment methods/,
  );
  assert.throws(
    () => validatePaymentMethods(["Unknown Bank"]),
    /valid payment methods/,
  );
});

test("bank and wallet account settings normalize values and reject duplicates", () => {
  assert.deepEqual(
    BANK_ACCOUNT_PROVIDERS.map(({ name }) => name),
    [
      "Berhan Bank",
      "Awash Bank",
      "Commercial Bank of Ethiopia (CBE)",
      "Bank of Abyssinia",
      "Telebirr",
      "CBE Birr",
      "M-Pesa Ethiopia",
    ],
  );
  assert.deepEqual(
    validateBankAccounts([
      {
        providerId: "cbe",
        accountName: " Sawla Tax Center ",
        accountNumber: " 1234-5678-90 ",
      },
      {
        providerId: "bank-of-abyssinia",
        accountName: " Sawla Tax Center ",
        accountNumber: " 0987-6543-21 ",
      },
      { providerId: "telebirr", accountName: "", accountNumber: "" },
    ]),
    [
      {
        id: "cbe",
        name: "Commercial Bank of Ethiopia (CBE)",
        type: "bank",
        accountName: "Sawla Tax Center",
        accountNumber: "1234567890",
      },
      {
        id: "bank-of-abyssinia",
        name: "Bank of Abyssinia",
        type: "bank",
        accountName: "Sawla Tax Center",
        accountNumber: "0987654321",
      },
    ],
  );
  assert.throws(
    () =>
      validateBankAccounts([
        { providerId: "cbe", accountName: "", accountNumber: "" },
        { providerId: "cbe", accountName: "", accountNumber: "" },
      ]),
    /only once/,
  );
  assert.throws(
    () =>
      validateBankAccounts([
        { providerId: "cbe", accountName: "Sawla Tax Center", accountNumber: "" },
      ]),
    /both the account holder name and account number/,
  );
  assert.throws(
    () =>
      validateBankAccounts([
        {
          providerId: "dashen-bank",
          accountName: "Sawla Tax Center",
          accountNumber: "123456789",
        },
      ]),
    /supported bank or wallet/,
  );
});

test("manual transfer details require a configured account, amount, and reference", () => {
  const [account] = validateBankAccounts([
    {
      providerId: "telebirr",
      accountName: "Sawla Tax Center",
      accountNumber: "+251-911-234-567",
    },
  ]);
  assert.deepEqual(
    validateBankTransferSubmission(
      { providerId: "telebirr", amount: "12.345", transferReference: "TX-1234" },
      [account],
    ),
    { account, amount: 12.35, transferReference: "TX-1234" },
  );
  assert.throws(
    () =>
      validateBankTransferSubmission(
        { providerId: "cbe", amount: 10, transferReference: "TX-1234" },
        [account],
      ),
    /configured by Finance/,
  );
  assert.throws(
    () =>
      validateBankTransferSubmission(
        { providerId: "telebirr", amount: 10, transferReference: "x" },
        [account],
      ),
    /transaction reference/,
  );
});

test("transfer proof accepts common image signatures and rejects non-image content", () => {
  assert.equal(
    detectReceiptImageContentType(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    ),
    "image/png",
  );
  assert.equal(
    detectReceiptImageContentType(Buffer.from("GIF89a", "ascii")),
    "image/gif",
  );
  assert.equal(
    detectReceiptImageContentType(
      Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]),
    ),
    "image/avif",
  );
  assert.equal(
    detectReceiptImageContentType(Buffer.from("%PDF-1.7", "ascii")),
    null,
  );
  assert.equal(
    detectReceiptImageContentType(
      Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>", "ascii"),
    ),
    null,
  );
});
