const test = require("node:test");
const assert = require("node:assert/strict");
const {
  fetchArifpayCheckout,
  getCheckoutUrl,
  initializeArifpayCheckout,
  validateArifpaySession,
} = require("../arifpay");

const checkoutUrl = "https://payment.arifpay.org/checkout/session/example";

test("ArifPay creates a sandbox checkout with provider callbacks and validates its URL", async () => {
  let request;
  const result = await initializeArifpayCheckout(
    {
      apiKey: "sandbox-key",
      mode: "sandbox",
      amount: 125.5,
      txRef: "sawla-test-ref",
      notifyUrl: "https://tax.example/api/arifpay/notification?tx_ref=sawla-test-ref",
      successUrl: "https://tax.example/api/arifpay/return?tx_ref=sawla-test-ref",
      cancelUrl: "https://tax.example/api/arifpay/return?tx_ref=sawla-test-ref",
    },
    async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          error: false,
          data: { sessionId: "provider-session", paymentUrl: checkoutUrl },
        }),
      };
    },
  );

  assert.equal(
    request.url,
    "https://gateway.arifpay.org/api/sandbox/checkout/session",
  );
  assert.equal(request.options.headers["x-arifpay-key"], "sandbox-key");
  const payload = JSON.parse(request.options.body);
  assert.equal(payload.nonce, "sawla-test-ref");
  assert.equal(payload.items[0].price, 125.5);
  assert.equal(payload.notifyUrl, "https://tax.example/api/arifpay/notification?tx_ref=sawla-test-ref");
  assert.equal(result.sessionId, "provider-session");
  assert.equal(result.checkoutUrl, checkoutUrl);
});

test("ArifPay retrieves and matches the authoritative checkout session", async () => {
  let requestUrl;
  const session = {
    uuid: "provider-session",
    totalAmount: 125.5,
    test: true,
    transaction: {
      transactionStatus: "SUCCESSFUL",
      transactionId: "provider-transaction",
    },
  };
  const fetched = await fetchArifpayCheckout(
    {
      apiKey: "sandbox-key",
      mode: "sandbox",
      sessionId: "provider-session",
    },
    async (url, options) => {
      requestUrl = url;
      assert.equal(options.method, "GET");
      return {
        ok: true,
        json: async () => ({ error: false, data: session }),
      };
    },
  );

  assert.equal(
    requestUrl,
    "https://gateway.arifpay.org/api/sandbox/checkout/session/provider-session",
  );
  assert.deepEqual(
    validateArifpaySession(fetched, {
      sessionId: "provider-session",
      amount: 125.5,
      mode: "sandbox",
    }),
    { status: "successful", reference: "provider-transaction" },
  );
});

test("ArifPay live sessions use the production checkout API", async () => {
  let requestUrl;
  await initializeArifpayCheckout(
    {
      apiKey: "live-key",
      mode: "live",
      amount: 10,
      txRef: "sawla-live-ref",
      notifyUrl: "https://tax.example/api/arifpay/notification?tx_ref=sawla-live-ref",
      successUrl: "https://tax.example/api/arifpay/return?tx_ref=sawla-live-ref",
      cancelUrl: "https://tax.example/api/arifpay/return?tx_ref=sawla-live-ref",
    },
    async (url) => {
      requestUrl = url;
      return {
        ok: true,
        json: async () => ({
          error: false,
          data: { sessionId: "live-session", paymentUrl: checkoutUrl },
        }),
      };
    },
  );
  assert.equal(
    requestUrl,
    "https://gateway.arifpay.net/api/checkout/session",
  );
});

test("ArifPay never treats mismatched or failed sessions as successful", () => {
  const session = {
    uuid: "provider-session",
    totalAmount: 125.5,
    test: true,
    transaction: { transactionStatus: "PENDING" },
  };
  assert.equal(
    validateArifpaySession(session, {
      sessionId: "provider-session",
      amount: 125.5,
      mode: "sandbox",
    }).status,
    "pending",
  );
  assert.throws(
    () =>
      validateArifpaySession(session, {
        sessionId: "provider-session",
        amount: 125.51,
        mode: "sandbox",
      }),
    /do not match/,
  );
  assert.throws(
    () =>
      validateArifpaySession(
        { ...session, test: false },
        {
          sessionId: "provider-session",
          amount: 125.5,
          mode: "sandbox",
        },
      ),
    /do not match/,
  );
  assert.throws(
    () =>
      validateArifpaySession(session, {
        sessionId: "another-session",
        amount: 125.5,
        mode: "sandbox",
      }),
    /do not match/,
  );
  assert.equal(
    validateArifpaySession(
      { ...session, transaction: { transactionStatus: "FAILED" } },
      {
        sessionId: "provider-session",
        amount: 125.5,
        mode: "sandbox",
      },
    ).status,
    "failed",
  );
});

test("ArifPay checkout URLs must use HTTPS on ArifPay-owned hosts", () => {
  assert.equal(getCheckoutUrl(checkoutUrl), checkoutUrl);
  assert.throws(
    () => getCheckoutUrl("https://malicious.example/checkout"),
    /invalid checkout URL/,
  );
  assert.throws(
    () => getCheckoutUrl("http://payment.arifpay.net/checkout"),
    /invalid checkout URL/,
  );
});
