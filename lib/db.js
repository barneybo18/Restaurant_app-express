const postgres = require("postgres")

if (!process.env.DATABASE_URL) {
  console.warn(
    "[db] DATABASE_URL is not set. Copy .env.example to .env and add your Neon connection string."
  )
}

const sql = postgres(process.env.DATABASE_URL || "", {
  ssl:
    process.env.DATABASE_URL && process.env.DATABASE_URL.includes("localhost")
      ? false
      : "require",
  max: 10,
  idle_timeout: 20,
})

module.exports = { sql }
