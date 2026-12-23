const { randomUUID } = require("crypto")
const express = require("express")

const { sql } = require("../lib/db")
const { hashPassword, verifyPassword, sanitizeNext } = require("../lib/auth")

const router = express.Router()

router.get("/login", (req, res) => {
  if (req.session.user) {
    return res.redirect("/account")
  }
  res.render("login", {
    title: "Sign In",
    next: sanitizeNext(req.query.next, "/account"),
    error: null,
  })
})

router.post("/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase()
    const password = String(req.body.password || "")
    const nextUrl = sanitizeNext(req.body.next, "/account")

    if (!email || !password) {
      return res.status(400).render("login", {
        title: "Sign In",
        next: nextUrl,
        error: "Please enter both your email and password.",
      })
    }

    const [foundUser] = await sql`
      SELECT id, name, email, role, phone
      FROM "user"
      WHERE lower(email) = ${email}
      LIMIT 1
    `

    if (!foundUser) {
      return res.status(401).render("login", {
        title: "Sign In",
        next: nextUrl,
        error: "Invalid email or password.",
      })
    }

    const [cred] = await sql`
      SELECT password
      FROM account
      WHERE user_id = ${foundUser.id} AND provider_id = 'credential'
      LIMIT 1
    `

    if (!cred || !cred.password || !verifyPassword(password, cred.password)) {
      return res.status(401).render("login", {
        title: "Sign In",
        next: nextUrl,
        error: "Invalid email or password.",
      })
    }

    req.session.user = {
      id: foundUser.id,
      name: foundUser.name,
      email: foundUser.email,
      role: foundUser.role,
      phone: foundUser.phone,
    }

    req.session.flash = { type: "success", message: `Welcome back, ${foundUser.name}!` }
    return res.redirect(nextUrl)
  } catch (err) {
    return next(err)
  }
})

router.get("/register", (req, res) => {
  if (req.session.user) {
    return res.redirect("/account")
  }
  res.render("register", {
    title: "Create Account",
    next: sanitizeNext(req.query.next, "/account"),
    error: null,
  })
})

router.post("/register", async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim()
    const email = String(req.body.email || "").trim().toLowerCase()
    const phone = String(req.body.phone || "").trim()
    const password = String(req.body.password || "")
    const nextUrl = sanitizeNext(req.body.next, "/account")

    if (name.length < 2) {
      return res.status(400).render("register", {
        title: "Create Account",
        next: nextUrl,
        error: "Please enter your full name.",
      })
    }
    if (!email.includes("@")) {
      return res.status(400).render("register", {
        title: "Create Account",
        next: nextUrl,
        error: "Please enter a valid email address.",
      })
    }
    if (password.length < 6) {
      return res.status(400).render("register", {
        title: "Create Account",
        next: nextUrl,
        error: "Password must be at least 6 characters.",
      })
    }

    const [existing] = await sql`
      SELECT id FROM "user" WHERE lower(email) = ${email} LIMIT 1
    `
    if (existing) {
      return res.status(409).render("register", {
        title: "Create Account",
        next: nextUrl,
        error: "An account with this email already exists. Please sign in.",
      })
    }

    const userId = randomUUID()
    const accountId = randomUUID()
    const passwordHash = hashPassword(password)

    await sql.begin(async (tx) => {
      await tx`
        INSERT INTO "user" (id, name, email, email_verified, role, phone)
        VALUES (${userId}, ${name}, ${email}, false, 'customer', ${phone || null})
      `
      await tx`
        INSERT INTO account (id, account_id, provider_id, user_id, password)
        VALUES (${accountId}, ${userId}, 'credential', ${userId}, ${passwordHash})
      `
    })

    req.session.user = {
      id: userId,
      name,
      email,
      role: "customer",
      phone: phone || null,
    }

    req.session.flash = { type: "success", message: "Account created! You can now place orders." }
    return res.redirect(nextUrl)
  } catch (err) {
    return next(err)
  }
})

router.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("fub_express_sid")
    res.redirect("/")
  })
})

module.exports = router
