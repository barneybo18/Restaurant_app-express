const { randomBytes, scryptSync, timingSafeEqual } = require("crypto")

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex")
  const derived = scryptSync(password, salt, 64).toString("hex")
  return `${salt}:${derived}`
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false
  const [salt, keyHex] = storedHash.split(":")
  if (!salt || !keyHex) return false
  const derived = scryptSync(password, salt, 64)
  const storedBuf = Buffer.from(keyHex, "hex")
  if (derived.length !== storedBuf.length) return false
  return timingSafeEqual(derived, storedBuf)
}

function safeEqualString(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8")
  const bufB = Buffer.from(String(b || ""), "utf8")
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function sanitizeNext(raw, fallback = "/account") {
  if (typeof raw !== "string") return fallback
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback
  return raw
}

function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    const nextUrl = encodeURIComponent(req.originalUrl || "/checkout")
    return res.redirect(`/login?next=${nextUrl}`)
  }
  return next()
}

function requireStaffOrAdmin(req, res, next) {
  if (!req.session || !req.session.user) {
    const nextUrl = encodeURIComponent(req.originalUrl || "/admin/orders")
    return res.redirect(`/login?next=${nextUrl}`)
  }
  const role = req.session.user.role
  if (role !== "staff" && role !== "admin") {
    return res.status(403).render("error", {
      title: "Forbidden",
      statusCode: 403,
      message: "You need staff or admin access to view this page.",
    })
  }
  return next()
}

module.exports = {
  hashPassword,
  verifyPassword,
  safeEqualString,
  sanitizeNext,
  requireAuth,
  requireStaffOrAdmin,
}
