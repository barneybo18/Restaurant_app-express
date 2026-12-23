const express = require("express")
const { sql } = require("../lib/db")

const router = express.Router()

// Home page
router.get("/", async (_req, res, next) => {
  try {
    const categories = await sql`
      SELECT id, slug, name, sort_order
      FROM category
      WHERE is_active = true
      ORDER BY sort_order ASC
    `

    const featured = await sql`
      SELECT
        m.id,
        m.slug,
        m.name,
        m.description,
        m.price_kobo,
        m.spice_level,
        c.name AS category_name,
        (
          SELECT img.url
          FROM menu_item_image img
          WHERE img.menu_item_id = m.id
          ORDER BY img.sort_order ASC
          LIMIT 1
        ) AS image_url
      FROM menu_item m
      JOIN category c ON c.id = m.category_id
      WHERE m.is_available = true AND m.archived_at IS NULL
      ORDER BY m.is_featured DESC, m.sort_order ASC
      LIMIT 8
    `

    res.render("index", {
      title: "Authentic Nigerian Food",
      categories,
      featured,
    })
  } catch (err) {
    next(err)
  }
})

// Menu listing with category filter, search, and pagination
router.get("/menu", async (req, res, next) => {
  try {
    const categorySlug = String(req.query.category || "").trim()
    const q = String(req.query.q || "").trim()
    const page = Math.max(1, Number(req.query.page) || 1)
    const pageSize = 24
    const offset = (page - 1) * pageSize

    const categories = await sql`
      SELECT
        c.id,
        c.slug,
        c.name,
        COUNT(m.id)::int AS dish_count
      FROM category c
      LEFT JOIN menu_item m
        ON m.category_id = c.id
        AND m.is_available = true
        AND m.archived_at IS NULL
      WHERE c.is_active = true
      GROUP BY c.id
      ORDER BY c.sort_order ASC
    `

    const searchPattern = q ? `%${q}%` : null

    const [{ total }] = await sql`
      SELECT COUNT(*)::int AS total
      FROM menu_item m
      JOIN category c ON c.id = m.category_id
      WHERE m.is_available = true
        AND m.archived_at IS NULL
        AND (${categorySlug || null}::text IS NULL OR c.slug = ${categorySlug || null})
        AND (
          ${searchPattern}::text IS NULL
          OR m.name ILIKE ${searchPattern}
          OR m.description ILIKE ${searchPattern}
        )
    `

    const items = await sql`
      SELECT
        m.id,
        m.slug,
        m.name,
        m.description,
        m.price_kobo,
        m.spice_level,
        c.name AS category_name,
        c.slug AS category_slug,
        (
          SELECT img.url
          FROM menu_item_image img
          WHERE img.menu_item_id = m.id
          ORDER BY img.sort_order ASC
          LIMIT 1
        ) AS image_url
      FROM menu_item m
      JOIN category c ON c.id = m.category_id
      WHERE m.is_available = true
        AND m.archived_at IS NULL
        AND (${categorySlug || null}::text IS NULL OR c.slug = ${categorySlug || null})
        AND (
          ${searchPattern}::text IS NULL
          OR m.name ILIKE ${searchPattern}
          OR m.description ILIKE ${searchPattern}
        )
      ORDER BY m.sort_order ASC, m.name ASC
      LIMIT ${pageSize}
      OFFSET ${offset}
    `

    res.render("menu", {
      title: "Menu",
      categories,
      items,
      activeCategory: categorySlug,
      q,
      page,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    })
  } catch (err) {
    next(err)
  }
})

// Single dish detail page with customization options
router.get("/dish/:slug", async (req, res, next) => {
  try {
    const [dish] = await sql`
      SELECT
        m.id,
        m.slug,
        m.name,
        m.description,
        m.price_kobo,
        m.prep_minutes,
        m.spice_level,
        m.is_available,
        c.name AS category_name,
        c.slug AS category_slug,
        (
          SELECT img.url
          FROM menu_item_image img
          WHERE img.menu_item_id = m.id
          ORDER BY img.sort_order ASC
          LIMIT 1
        ) AS image_url
      FROM menu_item m
      JOIN category c ON c.id = m.category_id
      WHERE m.slug = ${req.params.slug} AND m.archived_at IS NULL
      LIMIT 1
    `

    if (!dish) {
      return res.status(404).render("error", {
        title: "Dish Not Found",
        statusCode: 404,
        message: "Sorry, we could not find that dish on our menu.",
      })
    }

    const groups = await sql`
      SELECT
        og.id,
        og.name,
        og.min_select,
        og.max_select
      FROM item_option_group iog
      JOIN option_group og ON og.id = iog.option_group_id
      WHERE iog.menu_item_id = ${dish.id}::uuid
      ORDER BY iog.sort_order ASC
    `

    const groupIds = groups.map((g) => g.id)
    const options =
      groupIds.length > 0
        ? await sql`
            SELECT id, group_id, name, price_delta_kobo, is_available
            FROM option
            WHERE group_id = ANY(${groupIds}::uuid[]) AND is_available = true
            ORDER BY price_delta_kobo ASC, name ASC
          `
        : []

    const optionGroups = groups.map((g) => ({
      ...g,
      options: options.filter((o) => o.group_id === g.id),
    }))

    res.render("dish", {
      title: dish.name,
      dish,
      optionGroups,
    })
  } catch (err) {
    next(err)
  }
})

module.exports = router
