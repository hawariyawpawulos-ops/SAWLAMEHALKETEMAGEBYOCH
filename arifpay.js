const ARIFPAY_API_BASE_URLS = Object.freeze({
  sandbox: "https://gateway.arifpay.org/api/sandbox",
  live: "https://gateway.arifpay.net/api",
});
const CHECKOUT_HOSTS = new Set(["arifpay.net", "arifpay.org"]);
const SUCCESS_STATUSES = new Set(["SUCCESS", "SUCCESSFUL"]);
const FAILED_STATUSES = new Set(["FAILED", "CANCELLED", "EXPIRED"]);

function createGatewayError(message, status = 502) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getCheckoutUrl(value) {
  try {
    const url = new URL(value);
    const isArifPayHost = [...CHECKOUT_HOSTS].some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
    );
    if (url.protocol === "https:" && isArifPayHost && !url.username && !url.password) {
      return url.href;
    }
  } catch {
    // A provider response with an invalid URL is handled as a gateway error.
  }
  throw createGatewayError("ArifPay returned an invalid checkout URL.");
}

function getEndpoint(mode, sessionId) {
  const sessionPath = sessionId
    ? `/checkout/session/${encodeURIComponent(sessionId)}`
    : "/checkout/session";
  return `${ARIFPAY_API_BASE_URLS[mode]}${sessionPath}`;
}

async function requestArifPay({ apiKey, mode, sessionId, body }, fetchImpl) {
  if (!apiKey) {
    throw createGatewayError("ArifPay API key is not configured.", 503);
  }
  if (!["sandbox", "live"].includes(mode)) {
    throw new TypeError("Select a valid ArifPay mode.");
  }

  let response;
  try {
    response = await fetchImpl(getEndpoint(mode, sessionId), {
      method: body ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        "x-arifpay-key": apiKey,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw createGatewayError(
      error.name === "TimeoutError"
        ? "ArifPay request timed out."
        : "ArifPay could not be reached. Please try again.",
      503,
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw createGatewayError("ArifPay returned an invalid response.");
  }
  if (
    !response.ok ||
    !payload ||
    typeof payload !== "object" ||
    payload.error === true ||
    !payload.data ||
    typeof payload.data !== "object"
  ) {
    throw createGatewayError(
      typeof payload?.msg === "string" && payload.msg
        ? `ArifPay request failed: ${payload.msg}`
        : "ArifPay did not confirm the request.",
      response.status >= 500 ? 503 : 502,
    );
  }
  return payload.data;
}

async function initializeArifpayCheckout(
  { apiKey, mode, amount, txRef, notifyUrl, successUrl, cancelUrl },
  fetchImpl = globalThis.fetch,
) {
  const expireDate = new Date(Date.now() + 15 * 60 * 1000)
    .toISOString()
    .replace(/\.\d{3}Z$/, "");
  const data = await requestArifPay(
    {
      apiKey,
      mode,
      body: {
        cancelUrl,
        errorUrl: cancelUrl,
        notifyUrl,
        successUrl,
        expireDate,
        nonce: txRef,
        lang: "EN",
        items: [
          {
            name: "Tax payment",
            quantity: 1,
            price: Number(amount),
            description: "Sawla Tax Center tax payment",
          },
        ],
      },
    },
    fetchImpl,
  );
  const sessionId = data.sessionId || data.SessionId || data.uuid;
  if (typeof sessionId !== "string" || !sessionId.trim()) {
    throw createGatewayError("ArifPay did not return a payment session.");
  }
  return {
    sessionId,
    checkoutUrl: getCheckoutUrl(data.paymentUrl || data.approvalUrl),
  };
}

async function fetchArifpayCheckout(
  { apiKey, mode, sessionId },
  fetchImpl = globalThis.fetch,
) {
  if (typeof sessionId !== "string" || !sessionId.trim()) {
    throw new TypeError("A valid ArifPay session ID is required.");
  }
  return requestArifPay({ apiKey, mode, sessionId }, fetchImpl);
}

function validateArifpaySession(session, { sessionId, amount, mode }) {
  const transaction = session?.transaction;
  const status = String(transaction?.transactionStatus || "").toUpperCase();
  const actualSessionId = session?.uuid || session?.sessionId;
  const amountMatches =
    Number.isFinite(Number(session?.totalAmount)) &&
    Math.round(Number(session.totalAmount) * 100) ===
      Math.round(Number(amount) * 100);
  const modeMatches = session?.test === (mode === "sandbox");

  if (
    actualSessionId !== sessionId ||
    !amountMatches ||
    !modeMatches
  ) {
    throw createGatewayError(
      "ArifPay session details do not match the pending payment.",
    );
  }
  if (SUCCESS_STATUSES.has(status)) {
    const reference = transaction?.transactionId;
    if (typeof reference !== "string" || !reference.trim()) {
      throw createGatewayError("ArifPay returned no transaction reference.");
    }
    return { status: "successful", reference };
  }
  if (FAILED_STATUSES.has(status)) {
    return { status: "failed", reference: transaction?.transactionId || null };
  }
  return { status: "pending", reference: transaction?.transactionId || null };
}

module.exports = {
  fetchArifpayCheckout,
  getCheckoutUrl,
  initializeArifpayCheckout,
  validateArifpaySession,
};
