const crypto = require("node:crypto");
const { decryptSecret, encryptSecret } = require("./payment-config");

const CHAPA_API_BASE_URL = "https://api.chapa.co/v1";
const CHAPA_CHECKOUT_HOST = "checkout.chapa.co";
const VALID_STATUSES = new Set(["pending", "successful", "failed"]);

function normalizePaymentStatus(value) {
  const status = String(value || "").toLowerCase();
  return status === "success" ? "successful" : status;
}

function getChapaConfiguration(env = process.env) {
  const mode = String(env.CHAPA_MODE || "sandbox").toLowerCase();
  const publicKey = typeof env.CHAPA_PUBLIC_KEY === "string"
    ? env.CHAPA_PUBLIC_KEY.trim()
    : "";
  const secretKey = typeof env.CHAPA_SECRET_KEY === "string"
    ? env.CHAPA_SECRET_KEY.trim()
    : "";
  const webhookSecret = typeof env.CHAPA_WEBHOOK_SECRET === "string"
    ? env.CHAPA_WEBHOOK_SECRET
    : "";
  const encryptionKey = typeof env.CHAPA_ENCRYPTION_KEY === "string"
    ? env.CHAPA_ENCRYPTION_KEY
    : "";
  const testPublicKey = publicKey.startsWith("CHAPUBK_TEST-");
  const testSecretKey = secretKey.startsWith("CHASECK_TEST-");
  const testKeys = testPublicKey && testSecretKey;
  const liveKeys = Boolean(publicKey && secretKey) &&
    !publicKey.includes("_TEST") &&
    !secretKey.includes("_TEST");
  const modeValid = mode === "sandbox" || mode === "live";
  const credentialsMatchMode =
    mode === "sandbox" ? testKeys : mode === "live" ? liveKeys : false;
  const encryptionKeyConfigured = /^[a-f\d]{64}$/i.test(encryptionKey);
  const webhookSecretConfigured = webhookSecret.length >= 32;
  const livePaymentsApproved =
    String(env.CHAPA_LIVE_PAYMENTS_APPROVED || "").toLowerCase() === "true";
  const liveModeApproved = mode !== "live" || livePaymentsApproved;
  const ready =
    modeValid &&
    credentialsMatchMode &&
    encryptionKeyConfigured &&
    webhookSecretConfigured &&
    liveModeApproved;

  let configurationError = "";
  if (!modeValid) {
    configurationError = "CHAPA_MODE must be sandbox or live.";
  } else if (!credentialsMatchMode) {
    configurationError =
      mode === "sandbox"
        ? "Configure matching Chapa test public and secret keys."
        : "Configure matching non-test Chapa credentials.";
  } else if (!encryptionKeyConfigured) {
    configurationError = "Configure CHAPA_ENCRYPTION_KEY as 64 hexadecimal characters.";
  } else if (!webhookSecretConfigured) {
    configurationError = "Configure a CHAPA_WEBHOOK_SECRET of at least 32 characters.";
  } else if (!liveModeApproved) {
    configurationError =
      "Live payments require approved production credentials and CHAPA_LIVE_PAYMENTS_APPROVED=true.";
  }

  return {
    mode,
    providerMode: mode === "sandbox" ? "test" : "live",
    publicKey,
    secretKey,
    webhookSecret,
    encryptionKey,
    publicKeyConfigured: Boolean(publicKey),
    secretKeyConfigured: Boolean(secretKey),
    credentialsMatchMode,
    encryptionKeyConfigured,
    webhookSecretConfigured,
    livePaymentsApproved,
    ready,
    configurationError,
  };
}

function createGatewayError(message, status = 502) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function readJsonResponse(response, operation) {
  try {
    return await response.json();
  } catch {
    throw createGatewayError(`Chapa returned an invalid ${operation} response.`);
  }
}

async function fetchChapa(url, options, fetchImpl, operation) {
  let response;
  try {
    response = await fetchImpl(url, {
      ...options,
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw createGatewayError(
      error.name === "TimeoutError"
        ? `Chapa ${operation} timed out.`
        : `Chapa ${operation} could not be reached.`,
      503,
    );
  }
  return { response, payload: await readJsonResponse(response, operation) };
}

function buildCustomerFields(customerName) {
  const words = String(customerName || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return {};
  return {
    first_name: words[0].slice(0, 60),
    ...(words.length > 1 ? { last_name: words.slice(1).join(" ").slice(0, 60) } : {}),
  };
}

function isChapaCheckoutUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === CHAPA_CHECKOUT_HOST;
  } catch {
    return false;
  }
}

async function initializeChapaTransaction(
  {
    secretKey,
    amount,
    txRef,
    callbackUrl,
    returnUrl,
    customerName,
  },
  fetchImpl = globalThis.fetch,
) {
  if (!secretKey) {
    throw createGatewayError("Chapa secret key is not configured.", 503);
  }
  const body = {
    amount: Number(amount).toFixed(2),
    currency: "ETB",
    tx_ref: txRef,
    callback_url: callbackUrl,
    return_url: returnUrl,
    customization: {
      title: "Sawla Tax Center",
      description: "Tax payment",
    },
    ...buildCustomerFields(customerName),
  };
  const { response, payload } = await fetchChapa(
    `${CHAPA_API_BASE_URL}/transaction/initialize`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    fetchImpl,
    "initialization",
  );
  const checkoutUrl = payload?.data?.checkout_url;
  if (
    !response.ok ||
    payload?.status !== "success" ||
    typeof checkoutUrl !== "string" ||
    !isChapaCheckoutUrl(checkoutUrl)
  ) {
    throw createGatewayError(
      typeof payload?.message === "string"
        ? `Chapa could not initialize the payment: ${payload.message}`
        : "Chapa could not initialize the payment.",
      response.status >= 500 ? 503 : 502,
    );
  }
  return checkoutUrl;
}

async function verifyChapaTransaction(
  { secretKey, txRef },
  fetchImpl = globalThis.fetch,
) {
  if (!secretKey) {
    throw createGatewayError("Chapa secret key is not configured.", 503);
  }
  const { response, payload } = await fetchChapa(
    `${CHAPA_API_BASE_URL}/transaction/verify/${encodeURIComponent(txRef)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${secretKey}` },
    },
    fetchImpl,
    "verification",
  );
  if (
    response.status === 404 &&
    payload?.message === "Payment not paid yet"
  ) {
    return { status: "pending", data: null };
  }
  const data = payload?.data;
  const status = normalizePaymentStatus(data?.status);
  if (!response.ok || !VALID_STATUSES.has(status) || !data) {
    throw createGatewayError(
      typeof payload?.message === "string"
        ? `Chapa could not verify the payment: ${payload.message}`
        : "Chapa returned an invalid payment verification response.",
      response.status >= 500 ? 503 : 502,
    );
  }
  return { status, data };
}

function amountInCents(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round((amount + Number.EPSILON) * 100);
}

function validateVerifiedTransaction(verification, expected) {
  const status = normalizePaymentStatus(verification?.status);
  if (!VALID_STATUSES.has(status)) {
    throw createGatewayError("Chapa returned an unsupported payment status.");
  }
  if (status !== "successful") {
    return { status, reference: null };
  }

  const data = verification.data;
  const expectedMode =
    expected.mode === "sandbox" || expected.mode === "test" ? "test" : "live";
  if (
    !data ||
    data.tx_ref !== expected.txRef ||
    amountInCents(data.amount) !== amountInCents(expected.amount) ||
    String(data.currency || "").toUpperCase() !== "ETB" ||
    String(data.mode || "").toLowerCase() !== expectedMode ||
    typeof data.reference !== "string" ||
    !data.reference.trim()
  ) {
    throw createGatewayError(
      "Chapa verification details do not match this tax payment.",
    );
  }
  return { status, reference: data.reference.trim() };
}

function signatureMatches(provided, expectedHex) {
  if (
    typeof provided !== "string" ||
    !/^[a-f\d]{64}$/i.test(provided) ||
    !/^[a-f\d]{64}$/i.test(expectedHex)
  ) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(provided, "hex"),
    Buffer.from(expectedHex, "hex"),
  );
}

function verifyChapaWebhookSignature({ body, headers, secret }) {
  if (!secret || !body || typeof body !== "object") return false;
  const normalizedHeaders = Object.fromEntries(
    Object.entries(headers || {}).map(([key, value]) => [
      key.toLowerCase(),
      value,
    ]),
  );
  const bodySignature = crypto
    .createHmac("sha256", secret)
    .update(JSON.stringify(body))
    .digest("hex");
  const secretSignature = crypto
    .createHmac("sha256", secret)
    .update(secret)
    .digest("hex");
  return (
    signatureMatches(normalizedHeaders["x-chapa-signature"], bodySignature) ||
    signatureMatches(normalizedHeaders["chapa-signature"], secretSignature)
  );
}

function encryptCheckoutUrl(checkoutUrl, encryptionKey) {
  return encryptSecret(checkoutUrl, encryptionKey);
}

function decryptCheckoutUrl(encryptedCheckoutUrl, encryptionKey) {
  return decryptSecret(encryptedCheckoutUrl, encryptionKey);
}

module.exports = {
  CHAPA_API_BASE_URL,
  decryptCheckoutUrl,
  encryptCheckoutUrl,
  getChapaConfiguration,
  initializeChapaTransaction,
  validateVerifiedTransaction,
  verifyChapaTransaction,
  verifyChapaWebhookSignature,
};
