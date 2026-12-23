const express = require("express")

const { sql } = require("../lib/db")
const { requireStaffOrAdmin, safeEqualString } = require("../lib/auth")
const { canTransitionOrder } = require("../lib/pricing")

const router = express.Router()

router.use(requireStaffOrAdmin)

router.get("/", (_req, res) => {
  res.redirect("/admin/orders")
})

// Kitchen Board
router.get("/orders", async (_req, res, next) => {
  try {
    const orders = await sql`
      SELECT id, number, status, fulfilment, table_label, guest_name, guest_phone, total_kobo, placed_at
      FROM "order"
      WHERE status IN ('confirmed', 'preparing', 'ready', 'out_for_delivery')
      ORDER BY placed_at DESC
    `

    res.render("admin/orders", {
      title: "Kitchen Board",
      orders,
    })
  } catch (err) {
    next(err)
  }
})

// Update order status (enforces state machine)
router.post("/orders/:id/transition", async (req, res, next) => {
  try {
    const toStatus = String(req.body.toStatus || "").trim()
    const [order] = await sql`
      SELECT id, number, status FROM "order" WHERE id = ${req.params.id}::uuid LIMIT 1
    `
    if (!order) {
      req.session.flash = { type: "error", message: "Order not found." }
      return res.redirect("/admin/orders")
    }

    if (!canTransitionOrder(order.status, toStatus)) {
      req.session.flash = {
        type: "error",
        message: `Illegal transition from ${order.status} to ${toStatus}. Cancelled/refunded orders cannot progress.`,
      }
      return res.redirect("/admin/orders")
    }

    await sql.begin(async (tx) => {
      await tx`
        UPDATE "order" SET status = ${toStatus}, updated_at = now() WHERE id = ${order.id}
      `
      await tx`
        INSERT INTO order_event (order_id, from_status, to_status, actor_id, reason)
        VALUES (${order.id}, ${order.status}, ${toStatus}, ${req.session.user.id}, 'Kitchen Board status update')
      `
    })

    req.session.flash = {
      type: "success",
      message: `Order ${order.number} moved to ${toStatus.replaceAll("_", " ")}.`,
    }
    return res.redirect("/admin/orders")
  } catch (err) {
    return next(err)
  }
})

// Worker Handover OTP tab (handover_code is NEVER sent to staff!)
router.get("/handover", async (_req, res, next) => {
  try {
    const orders = await sql`
      SELECT id, number, status, fulfilment, table_label, guest_name, guest_phone, total_kobo, placed_at
      FROM "order"
      WHERE status IN ('confirmed', 'preparing', 'ready', 'out_for_delivery')
      ORDER BY placed_at DESC
    `

    res.render("admin/handover", {
      title: "Worker Handover Verification",
      orders,
    })
  } catch (err) {
    next(err)
  }
})

// Verify 6-digit OTP and mark delivered / picked_up
router.post("/handover/verify", async (req, res, next) => {
  try {
    const orderNumber = String(req.body.orderNumber || "").trim().toUpperCase()
    const code = String(req.body.code || "").trim()

    if (!orderNumber || !/^\d{6}$/.test(code)) {
      req.session.flash = {
        type: "error",
        message: "Enter a valid order number and the customer's 6-digit OTP code.",
      }
      return res.redirect("/admin/handover")
    }

    const [order] = await sql`
      SELECT id, number, status, fulfilment, guest_name, handover_code, handover_verified_at
      FROM "order"
      WHERE upper(number) = ${orderNumber}
      LIMIT 1
    `

    if (!order) {
      req.session.flash = { type: "error", message: `Order ${orderNumber} not found.` }
      return res.redirect("/admin/handover")
    }
    if (order.status === "cancelled" || order.status === "refunded") {
      req.session.flash = {
        type: "error",
        message: `Order ${order.number} is ${order.status} and cannot be handed over.`,
      }
      return res.redirect("/admin/handover")
    }
    if (order.status === "pending_payment") {
      req.session.flash = {
        type: "error",
        message: `Order ${order.number} has not been paid yet.`,
      }
      return res.redirect("/admin/handover")
    }
    if (order.handover_verified_at || order.status === "delivered" || order.status === "picked_up") {
      req.session.flash = {
        type: "error",
        message: `Order ${order.number} has already been handed over.`,
      }
      return res.redirect("/admin/handover")
    }
    if (!order.handover_code || !safeEqualString(order.handover_code, code)) {
      req.session.flash = {
        type: "error",
        message: "Invalid OTP code. Please double-check with the customer.",
      }
      return res.redirect("/admin/handover")
    }

    const nextStatus = order.fulfilment === "delivery" ? "delivered" : "picked_up"
    await sql.begin(async (tx) => {
      await tx`
        UPDATE "order"
        SET status = ${nextStatus}, handover_verified_at = now(), updated_at = now()
        WHERE id = ${order.id}
      `
      await tx`
        INSERT INTO order_event (order_id, from_status, to_status, actor_id, reason)
        VALUES (${order.id}, ${order.status}, ${nextStatus}, ${req.session.user.id}, 'Handover OTP verified by worker')
      `
    })

    req.session.flash = {
      type: "success",
      message: `Order ${order.number} (${order.guest_name}) verified and marked ${nextStatus.replace("_", " ")}!`,
    }
    return res.redirect("/admin/handover")
  } catch (err) {
    return next(err)
  }
})

module.exports = router
