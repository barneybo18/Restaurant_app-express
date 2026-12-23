const path = require("path")
const fs = require("fs")
const dotenv = require("dotenv")

// Load local .env first, or fall back to monorepo root .env.local for convenience
dotenv.config({ path: path.join(__dirname, ".env") })
const rootEnvLocal = path.join(__dirname, "..", "..", ".env.local")
if (!process.env.DATABASE_URL && fs.existsSync(rootEnvLocal)) {
  dotenv.config({ path: rootEnvLocal })
}

const express = require("express")
const session = require("express-session")

const { formatNairaFromKobo } = require("./lib/pricing")
const publicRoutes = require("./routes/public")
const authRoutes = require("./routes/auth")
const cartRoutes = require("./routes/cart")
const orderRoutes = require("./routes/orders")
const adminRoutes = require("./routes/admin")
const webhookRoutes = require("./routes/webhooks")

const app = express()
const PORT = Number(process.env.PORT) || 4000

// View engine setup (EJS)
app.set("view engine", "ejs")
app.set("views", path.join(__dirname, "views"))

// Webhook route needs raw body BEFORE express.json()
app.use(
  "/webhooks/flutterwave",
  express.raw({ type: "application/json" }),
  webhookRoutes
)

// Body parsers & static files
app.use(express.urlencoded({ extended: true }))
app.use(express.json())
app.use(express.static(path.join(__dirname, "public")))

// Reuse shared dish/hero assets from apps/web/public when running in the monorepo
const sharedPublic = path.join(__dirname, "..", "web", "public")
if (fs.existsSync(sharedPublic)) {
  app.use(express.static(sharedPublic))
}

// Express session (stores logged-in user + cart)
app.set("trust proxy", 1)
app.use(
  session({
    name: "fub_express_sid",
    secret:
      process.env.SESSION_SECRET ||
      process.env.BETTER_AUTH_SECRET ||
      "fill-ur-belly-dev-session-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
    },
  })
)

// Template locals available in every EJS view
app.use((req, res, next) => {
  const cart = Array.isArray(req.session.cart) ? req.session.cart : []
  res.locals.user = req.session.user || null
  res.locals.cartCount = cart.reduce((sum, item) => sum + item.quantity, 0)
  res.locals.formatNaira = formatNairaFromKobo
  res.locals.brandName = "Fill ur belly"
  res.locals.currentPath = req.path
  res.locals.flash = req.session.flash || null
  delete req.session.flash
  next()
})

// Mount routers
app.use("/", publicRoutes)
app.use("/", authRoutes)
app.use("/cart", cartRoutes)
app.use("/", orderRoutes)
app.use("/admin", adminRoutes)

// 404 handler
app.use((req, res) => {
  res.status(404).render("error", {
    title: "Page Not Found",
    statusCode: 404,
    message: `We could not find "${req.path}".`,
  })
})

// Global error handler
app.use((err, _req, res, _next) => {
  console.error("[express-ejs error]", err)
  res.status(500).render("error", {
    title: "Server Error",
    statusCode: 500,
    message:
      process.env.NODE_ENV === "production"
        ? "Something went wrong on our side. Please try again."
        : err.message || "Unexpected server error.",
  })
})

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Fill ur belly (Express + EJS) running at http://localhost:${PORT}`)
  })
}

module.exports = app
