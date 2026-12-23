const { randomUUID } = require("crypto")
const express = require("express")

const { sql } = require("../lib/db")
const { priceCartFromDb } = require("../lib/pricing")

const router = express.Router()

function getCart(req) {
  if (!Array.isArray(req.session.cart)) {
    req.session.cart = []
  }
  return req.session.cart
}

router.get("/", async (req, res, next) => {
  try {
    const cart = getCart(req)
    const priced = await priceCartFromDb(sql, cart, "pickup", null)
    res.render("cart", {
      title: "Your Cart",
      priced,
    })
  } catch (err) {
    next(err)
  }
})

router.post("/add", async (req, res, next) => {
  try {
    const menuItemId = String(req.body.menuItemId || "").trim()
    const quantity = Math.min(50, Math.max(1, Number(req.body.quantity) || 1))
    const rawOptions = req.body.optionIds
    const optionIds = []
    if (Array.isArray(rawOptions)) {
      optionIds.push(...rawOptions.filter(Boolean).map(String))
    } else if (rawOptions) {
      optionIds.push(String(rawOptions))
    }
    for (const [key, val] of Object.entries(req.body)) {
      if (key.startsWith("radio_") && val) {
        optionIds.push(String(val))
      }
    }

    if (!menuItemId) {
      req.session.flash = { type: "error", message: "Invalid dish selected." }
      return res.redirect("/menu")
    }

    const cart = getCart(req)
    const key = [...optionIds].sort().join(",")
    const existing = cart.find(
      (i) => i.menuItemId === menuItemId && [...i.optionIds].sort().join(",") === key
    )

    if (existing) {
      existing.quantity = Math.min(50, existing.quantity + quantity)
    } else {
      cart.push({
        lineId: randomUUID(),
        menuItemId,
        optionIds,
        quantity,
      })
    }

    req.session.flash = { type: "success", message: "Added to your cart." }
    const back = req.get("referer") || "/cart"
    return res.redirect(back.includes("/dish/") || back.includes("/menu") ? "/cart" : back)
  } catch (err) {
    return next(err)
  }
})

router.post("/update", (req, res) => {
  const lineId = String(req.body.lineId || "")
  const delta = Number(req.body.delta) || 0
  const cart = getCart(req)
  const item = cart.find((i) => i.lineId === lineId)

  if (item) {
    item.quantity += delta
    if (item.quantity <= 0) {
      req.session.cart = cart.filter((i) => i.lineId !== lineId)
    } else if (item.quantity > 50) {
      item.quantity = 50
    }
  }
  res.redirect("/cart")
})

router.post("/remove", (req, res) => {
  const lineId = String(req.body.lineId || "")
  const cart = getCart(req)
  req.session.cart = cart.filter((i) => i.lineId !== lineId)
  res.redirect("/cart")
})

module.exports = router
