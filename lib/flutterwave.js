const { koboToNaira } = require("./pricing")

const FLW_BASE = "https://api.flutterwave.com/v3"

function isConfigured() {
  return Boolean(process.env.FLW_SECRET_KEY)
}

async function createPaymentLink({
  txRef,
  amountKobo,
  email,
  name,
  phone,
  redirectUrl,
  orderId,
}) {
  if (!isConfigured()) {
    throw new Error("FLW_SECRET_KEY is not configured in .env.")
  }

  const res = await fetch(`${FLW_BASE}/payments`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.FLW_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      tx_ref: txRef,
      amount: koboToNaira(amountKobo),
      currency: "NGN",
      redirect_url: redirectUrl,
      payment_options: "card,banktransfer,ussd",
      customer: { email, name, phonenumber: phone },
      meta: { orderId },
    }),
  })

  const json = await res.json()
  if (!res.ok || json.status !== "success" || !json.data || !json.data.link) {
    throw new Error(json.message || "Could not initialize Flutterwave payment.")
  }
  return json.data.link
}

async function verifyTransaction(transactionId) {
  const res = await fetch(
    `${FLW_BASE}/transactions/${encodeURIComponent(String(transactionId))}/verify`,
    {
      headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` },
    }
  )
  const json = await res.json()
  if (!res.ok || json.status !== "success" || !json.data) {
    throw new Error(json.message || "Could not verify Flutterwave transaction.")
  }
  return json.data
}

async function verifyByReference(txRef) {
  const res = await fetch(
    `${FLW_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`,
    {
      headers: { Authorization: `Bearer ${process.env.FLW_SECRET_KEY}` },
    }
  )
  const json = await res.json()
  if (!res.ok || json.status !== "success" || !json.data) {
    throw new Error(json.message || "Could not verify Flutterwave reference.")
  }
  return json.data
}

module.exports = {
  isConfigured,
  createPaymentLink,
  verifyTransaction,
  verifyByReference,
}
