const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  decryptCheckoutUrl,
  encryptCheckoutUrl,
  getChapaConfiguration,
  initializeChapaTransaction,
  validateVerifiedTransaction,
  verifyChapaTransaction,
  verifyChapaWebhookSignature,
} = require("../chapa");

const encryptionKey = "a".repeat(64);
const sandboxEnv = {
  CHAPA_MODE: "sandbox",
  CHAPA_PUBLIC_KEY: "CHAPUBK_TEST-example",
  CHAPA_SECRET_KEY: "CHASECK_TEST-example",
  CHAPA_ENCRYPTION_KEY: encryptionKey,
  CHAPA_WEBHOOK_SECRET: "webhook-secret-value-123456789012345",
};

test("Chapa configuration defaults to sandbox and requires matching test credentials", () => {
  const config = getChapaConfiguration(sandboxEnv);
  assert.equal(config.mode, "sandbox");
  assert.equal(config.providerMode, "test");
  assert.equal(config.ready, true);
  assert.equal(getChapaConfiguration({ ...sandboxEnv, CHAPA_MODE: "live" }).ready, false);
  assert.equal(
    getChapaConfiguration({
      ...sandboxEnv,
      CHAPA_MODE: "live",
      CHAPA_PUBLIC_KEY: "CHAPUBK-example",
      CHAPA_SECRET_KEY: "CHASECK-example",
    }).ready,
    false,
  );
  assert.equal(
    getChapaConfiguration({
      ...sandboxEnv,
      CHAPA_MODE: "live",
      CHAPA_PUBLIC_KEY: "CHAPUBK-example",
      CHAPA_SECRET_KEY: "CHASECK-example",
      CHAPA_LIVE_PAYMENTS_APPROVED: "true",
    }).ready,
    true,
  );
});

test("initialization sends documented fields and only accepts Chapa checkout URLs", async () => {
  let request;
  const checkoutUrl = "https://checkout.chapa.co/checkout/payment/example";
  const result = await initializeChapaTransaction(
    {
      secretKey: "test-secret",
      amount: 125.5,
      txRef: "stc-test-ref",
      callbackUrl: "https://tax.example/api/chapa/callback?tx_ref=stc-test-ref",
      returnUrl: "https://tax.example/api/chapa/return?tx_ref=stc-test-ref",
      customerName: "Aster Example",
    },
    async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: "success",
          data: { checkout_url: checkoutUrl },
        }),
      };
    },
  );

  assert.equal(result, checkoutUrl);
  assert.equal(request.url, "https://api.chapa.co/v1/transaction/initialize");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.Authorization, "Bearer test-secret");
  assert.deepEqual(JSON.parse(request.options.body), {
    amount: "125.50",
    currency: "ETB",
    tx_ref: "stc-test-ref",
    callback_url: "https://tax.example/api/chapa/callback?tx_ref=stc-test-ref",
    return_url: "https://tax.example/api/chapa/return?tx_ref=stc-test-ref",
    customization: { title: "Sawla Tax Center", description: "Tax payment" },
    first_name: "Aster",
    last_name: "Example",
  });
  await assert.rejects(
    initializeChapaTransaction(
      { secretKey: "test-secret", amount: 1, txRef: "x" },
      async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          status: "success",
          data: { checkout_url: "https://attacker.example/pay" },
        }),
      }),
    ),
    /could not initialize/,
  );
});

test("verification treats Chapa's documented unpaid response as pending", async () => {
  const result = await verifyChapaTransaction(
    { secretKey: "test-secret", txRef: "stc-pending" },
    async (url, options) => {
      assert.equal(
        url,
        "https://api.chapa.co/v1/transaction/verify/stc-pending",
      );
      assert.equal(options.headers.Authorization, "Bearer test-secret");
      return {
        ok: false,
        status: 404,
        json: async () => ({ message: "Payment not paid yet", data: null }),
      };
    },
  );
  assert.deepEqual(result, { status: "pending", data: null });
});

test("successful verification must match reference, amount, currency and mode", () => {
  const verification = {
    status: "successful",
    data: {
      status: "success",
      tx_ref: "stc-ref",
      amount: "12.50",
      currency: "ETB",
      mode: "test",
      reference: "provider-ref",
    },
  };
  assert.deepEqual(
    validateVerifiedTransaction(verification, {
      txRef: "stc-ref",
      amount: 12.5,
      mode: "sandbox",
    }),
    { status: "successful", reference: "provider-ref" },
  );
  for (const data of [
    { ...verification.data, amount: "12.51" },
    { ...verification.data, tx_ref: "other-ref" },
    { ...verification.data, currency: "USD" },
    { ...verification.data, mode: "live" },
    { ...verification.data, reference: "" },
  ]) {
    assert.throws(
      () =>
        validateVerifiedTransaction(
          { status: "successful", data },
          { txRef: "stc-ref", amount: 12.5, mode: "sandbox" },
        ),
      /do not match/,
    );
  }
});

test("Chapa webhook accepts documented signatures and rejects tampering", () => {
  const secret = "webhook-secret-value";
  const body = { event: "charge.success", tx_ref: "stc-ref" };
  const signature = crypto
    .createHmac("sha256", secret)
    .update(JSON.stringify(body))
    .digest("hex");
  assert.equal(
    verifyChapaWebhookSignature({
      body,
      headers: { "x-chapa-signature": signature },
      secret,
    }),
    true,
  );
  assert.equal(
    verifyChapaWebhookSignature({
      body: { ...body, tx_ref: "tampered" },
      headers: { "x-chapa-signature": signature },
      secret,
    }),
    false,
  );
  const secretHash = crypto
    .createHmac("sha256", secret)
    .update(secret)
    .digest("hex");
  assert.equal(
    verifyChapaWebhookSignature({
      body,
      headers: { "chapa-signature": secretHash },
      secret,
    }),
    true,
  );
});

test("persisted Chapa checkout URLs are encrypted and authenticated", () => {
  const checkoutUrl = "https://checkout.chapa.co/checkout/payment/example";
  const encrypted = encryptCheckoutUrl(checkoutUrl, encryptionKey);
  assert.notEqual(encrypted, checkoutUrl);
  assert.equal(decryptCheckoutUrl(encrypted, encryptionKey), checkoutUrl);
  assert.throws(
    () => decryptCheckoutUrl(encrypted, "b".repeat(64)),
    /could not be decrypted/,
  );
});
