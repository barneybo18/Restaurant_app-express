const { randomInt, randomUUID } = require("crypto")
const express = require("express")

const { sql } = require("../lib/db")
const { requireAuth } = require("../lib/auth")
const {
  normalizeNigerianPhone,
  priceCartFromDb,
  nairaToKobo,
  canTransitionOrder,
} = require("../lib/pricing")
const flutterwave = require("../lib/flutterwave")

const router = express.Router()

function generateOrderNumber() {
  const now = new Date()
  const yy = String(now.getFullYear()).slice(-2)
  const mm = String(now.getMonth() + 1).padStart(2, "0")
  const dd = String(now.getDate()).padStart(2, "0")
  return `NK-${yy}${mm}${dd}-${randomInt(1000, 10000)}`
}

function generateHandoverCode() {
  return String(randomInt(100000, 1000000))
}

function resolveBaseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "")
  return `${req.protocol}://${req.get("host")}`
}

// Checkout page (login required)
router.get("/checkout", requireAuth, async (req, res, next) => {
  try {
    const cart = Array.isArray(req.session.cart) ? req.session.cart : []
    if (cart.length === 0) {
      req.session.flash = { type: "error", message: "Add dishes before checking out." }
      return res.redirect("/menu")
    }

    const zones = await sql`
      SELECT id, name, fee_kobo, min_order_kobo, eta_minutes
      FROM delivery_zone
      WHERE is_active = true
      ORDER BY fee_kobo ASC
    `

    const priced = await priceCartFromDb(sql, cart, "pickup", null)
    res.render("checkout", {
      title: "Checkout",
      zones,
      priced,
      error: null,
    })
  } catch (err) {
    next(err)
  }
})

// Place order (cart stays intact until payment is confirmed)
router.post("/checkout", requireAuth, async (req, res, next) => {
  try {
    const cart = Array.isArray(req.session.cart) ? req.session.cart : []
    const fulfilment = ["pickup", "delivery", "dine_in"].includes(req.body.fulfilment)
      ? req.body.fulfilment
      : "pickup"
    const deliveryZoneId =
      fulfilment === "delivery" ? String(req.body.deliveryZoneId || "").trim() || null : null
    const tableLabel =
      fulfilment === "dine_in" ? String(req.body.tableLabel || "").trim() || null : null
    const guestName = String(req.body.guestName || req.session.user.name || "").trim()
    const guestEmail = String(req.body.guestEmail || req.session.user.email || "")
      .trim()
      .toLowerCase()
    const phone = normalizeNigerianPhone(req.body.guestPhone || "")
    const note = String(req.body.note || "").trim() || null
    const addressSnapshot =
      fulfilment === "delivery"
        ? {
            line1: String(req.body.line1 || "").trim(),
            area: String(req.body.area || "").trim(),
            landmark: String(req.body.landmark || "").trim(),
          }
        : null

    const zones = await sql`
      SELECT id, name, fee_kobo, min_order_kobo, eta_minutes
      FROM delivery_zone
      WHERE is_active = true
      ORDER BY fee_kobo ASC
    `

    const priced = await priceCartFromDb(sql, cart, fulfilment, deliveryZoneId)
    let validationError = priced.errors[0] || null
    if (!validationError && !guestName) validationError = "Please enter your name."
    if (!validationError && !phone) {
      validationError = "Please enter a valid Nigerian phone number (e.g. 0803 000 0000)."
    }
    if (!validationError && fulfilment === "delivery" && (!addressSnapshot.line1 || !addressSnapshot.area)) {
      validationError = "Please enter your street address and area for delivery."
    }
    if (!validationError && fulfilment === "dine_in" && !tableLabel) {
      validationError = "Please enter your table number for dine-in orders."
    }

    if (validationError) {
      return res.status(400).render("checkout", {
        title: "Checkout",
        zones,
        priced,
        error: validationError,
      })
    }

    const orderNumber = generateOrderNumber()
    const handoverCode = generateHandoverCode()

    await sql.begin(async (tx) => {
      const [created] = await tx`
        INSERT INTO "order" (
          number, user_id, guest_name, guest_email, guest_phone,
          fulfilment, table_label, address_snapshot, delivery_zone_id,
          status, subtotal_kobo, delivery_fee_kobo, discount_kobo, total_kobo,
          note, handover_code, placed_at
        ) VALUES (
          ${orderNumber}, ${req.session.user.id}, ${guestName}, ${guestEmail}, ${phone},
          ${fulfilment}, ${tableLabel}, ${addressSnapshot ? JSON.stringify(addressSnapshot) : null}::jsonb, ${deliveryZoneId}::uuid,
          'pending_payment', ${priced.subtotalKobo}, ${priced.deliveryFeeKobo}, 0, ${priced.totalKobo},
          ${note}, ${handoverCode}, now()
        )
        RETURNING id
      `

      for (const line of priced.lines) {
        const [itemRow] = await tx`
          INSERT INTO order_item (
            order_id, menu_item_id, name_snapshot, unit_price_kobo, quantity, line_total_kobo
          ) VALUES (
            ${created.id}, ${line.menuItemId}::uuid, ${line.name}, ${line.unitPriceKobo}, ${line.quantity}, ${line.lineTotalKobo}
          )
          RETURNING id
        `
        for (const opt of line.options) {
          await tx`
            INSERT INTO order_item_option (
              order_item_id, option_id, name_snapshot, price_delta_kobo
            ) VALUES (
              ${itemRow.id}, ${opt.id}::uuid, ${opt.name}, ${opt.priceDeltaKobo}
            )
          `
        }
      }

      await tx`
        INSERT INTO order_event (order_id, from_status, to_status, actor_id, reason)
        VALUES (${created.id}, null, 'pending_payment', ${req.session.user.id}, 'Order created from Express checkout')
      `
    })

    req.session.flash = {
      type: "success",
      message: "Order ready for payment. Your cart stays saved until payment is confirmed.",
    }
    return res.redirect(`/order/${orderNumber}`)
  } catch (err) {
    return next(err)
  }
})

// Customer account / My Orders (hides unpaid pending_payment orders)
router.get("/account", requireAuth, async (req, res, next) => {
  try {
    const orders = await sql`
      SELECT id, number, status, fulfilment, total_kobo, placed_at, handover_code, handover_verified_at
      FROM "order"
      WHERE user_id = ${req.session.user.id}
        AND status <> 'pending_payment'
      ORDER BY placed_at DESC
    `

    res.render("account", {
      title: "My Orders",
      orders,
    })
  } catch (err) {
    next(err)
  }
})

// Initiate Flutterwave payment
router.post("/orders/:number/pay", requireAuth, async (req, res, next) => {
  try {
    const [order] = await sql`
      SELECT id, number, user_id, guest_name, guest_email, guest_phone, status, total_kobo
      FROM "order"
      WHERE number = ${req.params.number}
      LIMIT 1
    `
    if (!order) {
      return res.status(404).render("error", {
        title: "Order Not Found",
        statusCode: 404,
        message: "We could not find that order.",
      })
    }

    const isOwner = order.user_id === req.session.user.id
    const isStaff = req.session.user.role === "staff" || req.session.user.role === "admin"
    if (!isOwner && !isStaff) {
      return res.status(403).render("error", {
        title: "Forbidden",
        statusCode: 403,
        message: "You do not have permission to pay for this order.",
      })
    }

    if (order.status !== "pending_payment") {
      req.session.flash = { type: "error", message: `Order is already ${order.status.replaceAll("_", " ")}.` }
      return res.redirect(`/order/${order.number}`)
    }

    const txRef = `${order.number}-${randomUUID().split("-")[0].toUpperCase()}`
    await sql`
      INSERT INTO payment (order_id, provider, reference, amount_kobo, currency, status, idempotency_key)
      VALUES (${order.id}, 'flutterwave', ${txRef}, ${order.total_kobo}, 'NGN', 'initiated', ${`pay-${txRef}`})
    `

    const redirectUrl = `${resolveBaseUrl(req)}/order/${order.number}`
    const paymentUrl = await flutterwave.createPaymentLink({
      txRef,
      amountKobo: order.total_kobo,
      email: order.guest_email,
      name: order.guest_name,
      phone: order.guest_phone,
      redirectUrl,
      orderId: order.id,
    })

    return res.redirect(paymentUrl)
  } catch (err) {
    req.session.flash = { type: "error", message: err.message || "Could not start payment." }
    return res.redirect(`/order/${req.params.number}`)
  }
})

// Single order status page (+ server-side Flutterwave verification fallback)
router.get("/order/:number", requireAuth, async (req, res, next) => {
  try {
    let [order] = await sql`
      SELECT *
      FROM "order"
      WHERE number = ${req.params.number}
      LIMIT 1
    `
    if (!order) {
      return res.status(404).render("error", {
        title: "Order Not Found",
        statusCode: 404,
        message: "Order not found.",
      })
    }

    const isOwner = order.user_id === req.session.user.id
    const isStaff = req.session.user.role === "staff" || req.session.user.role === "admin"
    if (!isOwner && !isStaff) {
      return res.status(404).render("error", {
        title: "Order Not Found",
        statusCode: 404,
        message: "Order not found.",
      })
    }

    // Fallback server-side Flutterwave verification when returning from payment
    if (order.status === "pending_payment" && flutterwave.isConfigured()) {
      const txId = req.query.transaction_id
      const txRef = req.query.tx_ref
      if (txId || txRef) {
        try {
          const verified = txId
            ? await flutterwave.verifyTransaction(txId)
            : await flutterwave.verifyByReference(txRef)

          const paidKobo = nairaToKobo(verified.amount)
          if (
            String(verified.status).toLowerCase() === "successful" &&
            String(verified.currency).toUpperCase() === "NGN" &&
            paidKobo >= order.total_kobo &&
            canTransitionOrder(order.status, "confirmed")
          ) {
            await sql.begin(async (tx) => {
              await tx`
                UPDATE payment
                SET status = 'succeeded',
                    provider_transaction_id = ${String(verified.id)},
                    paid_at = now(),
                    updated_at = now()
                WHERE reference = ${verified.tx_ref}
              `
              await tx`
                UPDATE "order"
                SET status = 'confirmed', updated_at = now()
                WHERE id = ${order.id}
              `
              await tx`
                INSERT INTO order_event (order_id, from_status, to_status, reason)
                VALUES (${order.id}, ${order.status}, 'confirmed', ${`Flutterwave payment ${verified.tx_ref} verified`})
              `
            })
            order.status = "confirmed"
            // Clear cart only after confirmed payment
            req.session.cart = []
          }
        } catch {
          // Leave pending if verification is still settling or fails
        }
      }
    } else if (
      [
        "confirmed",
        "preparing",
        "ready",
        "out_for_delivery",
        "delivered",
        "picked_up",
      ].includes(order.status) &&
      Array.isArray(req.session.cart) &&
      req.session.cart.length > 0 &&
      isOwner
    ) {
      req.session.cart = []
    }

    const items = await sql`
      SELECT id, name_snapshot, unit_price_kobo, quantity, line_total_kobo
      FROM order_item
      WHERE order_id = ${order.id}
    `
    const itemIds = items.map((i) => i.id)
    const options =
      itemIds.length > 0
        ? await sql`
            SELECT order_item_id, name_snapshot
            FROM order_item_option
            WHERE order_item_id = ANY(${itemIds}::uuid[])
          `
        : []

    const orderItems = items.map((i) => ({
      ...i,
      options: options
        .filter((o) => o.order_item_id === i.id)
        .map((o) => o.name_snapshot),
    }))

    res.render("order", {
      title: `Order ${order.number}`,
      order,
      orderItems,
      isOwner,
    })
  } catch (err) {
    next(err)
  }
})

module.exports = router
