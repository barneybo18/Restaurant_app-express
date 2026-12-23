const express = require("express")

const { sql } = require("../lib/db")
const { safeEqualString } = require("../lib/auth")
const { nairaToKobo, canTransitionOrder } = require("../lib/pricing")
const flutterwave = require("../lib/flutterwave")

const router = express.Router()

router.post("/", async (req, res) => {
  const secretHash = process.env.FLW_SECRET_HASH || ""
  const sigHeader = req.get("verif-hash") || ""
  if (!secretHash || !safeEqualString(sigHeader, secretHash)) {
    return res.status(401).json({ error: "Unauthorized" })
  }

  try {
    const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body || "{}")
    const payload = JSON.parse(raw)
    if (payload.event !== "charge.completed") {
      return res.json({ received: true, ignored: true })
    }

    const txId = payload.data && payload.data.id
    const txRef = payload.data && payload.data.tx_ref
    const verified = txId
      ? await flutterwave.verifyTransaction(txId)
      : await flutterwave.verifyByReference(txRef)

    const [payRow] = await sql`
      SELECT id, order_id, status FROM payment WHERE reference = ${verified.tx_ref} LIMIT 1
    `
    if (!payRow || payRow.status === "succeeded") {
      return res.json({ received: true })
    }

    const [ord] = await sql`
      SELECT id, status, total_kobo FROM "order" WHERE id = ${payRow.order_id} LIMIT 1
    `
    const paidKobo = nairaToKobo(verified.amount)
    if (
      ord &&
      String(verified.status).toLowerCase() === "successful" &&
      String(verified.currency).toUpperCase() === "NGN" &&
      paidKobo >= ord.total_kobo &&
      canTransitionOrder(ord.status, "confirmed")
    ) {
      await sql.begin(async (tx) => {
        await tx`
          UPDATE payment
          SET status = 'succeeded', provider_transaction_id = ${String(verified.id)}, paid_at = now(), updated_at = now()
          WHERE id = ${payRow.id}
        `
        await tx`
          UPDATE "order" SET status = 'confirmed', updated_at = now() WHERE id = ${ord.id}
        `
        await tx`
          INSERT INTO order_event (order_id, from_status, to_status, reason)
          VALUES (${ord.id}, ${ord.status}, 'confirmed', ${`Webhook verified ${verified.tx_ref}`})
        `
      })
    }

    return res.json({ received: true })
  } catch (err) {
    return res.status(502).json({ error: err.message || "Webhook verification failed." })
  }
})

module.exports = router
