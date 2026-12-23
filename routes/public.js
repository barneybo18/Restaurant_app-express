const express = require("express")
const { sql } = require("../lib/db")

const router = express.Router()

const HERO_SLIDES = [
  {
    src: "/hero/01-the-spread.webp",
    kicker: "Welcome",
    headlineBefore: "Real Nigerian food, ",
    scriptWord: "delivered",
    headlineAfter: " fresh",
    subtitle: "Party jollof, smoky suya, slow-simmered soups, and warm small chops",
    ctaLabel: "Order now",
    ctaHref: "/menu",
  },
  {
    src: "/hero/02-rice-and-grains.webp",
    kicker: "Rice and grains",
    headlineBefore: "Smoky jollof, ",
    scriptWord: "party-style",
    headlineAfter: "",
    subtitle: "Long-grain jollof, fried rice, plantain rice, and ofada ayamase",
    ctaLabel: "Order rice",
    ctaHref: "/menu?category=staples",
  },
  {
    src: "/hero/03-swallows-and-soups.webp",
    kicker: "Swallows and soups",
    headlineBefore: "Soups made ",
    scriptWord: "slow",
    headlineAfter: "",
    subtitle: "Pounded yam, eba, and amala with egusi, ogbono, okro, and efo riro",
    ctaLabel: "Order soups",
    ctaHref: "/menu?category=soups",
  },
  {
    src: "/hero/04-grills-and-suya.webp",
    kicker: "Grills and suya",
    headlineBefore: "Fire, pepper and ",
    scriptWord: "yaji",
    headlineAfter: "",
    subtitle: "Char-grilled beef suya, nkwobi, kilishi, roasted yam, and bole",
    ctaLabel: "Order grills",
    ctaHref: "/menu?category=grills",
  },
  {
    src: "/hero/05-small-chops.webp",
    kicker: "Small chops",
    headlineBefore: "Little bites, ",
    scriptWord: "big",
    headlineAfter: " flavor",
    subtitle: "Golden puff puff, crisp akara, meat pies, samosas, and moi moi",
    ctaLabel: "Order snacks",
    ctaHref: "/menu?category=snacks",
  },
  {
    src: "/hero/06-drinks-and-sweets.webp",
    kicker: "Drinks and sweets",
    headlineBefore: "Cool drinks, ",
    scriptWord: "sweet",
    headlineAfter: " endings",
    subtitle: "Chilled zobo, citrus chapman, kunu, palm wine, and fruit salad",
    ctaLabel: "Order drinks",
    ctaHref: "/menu?category=drinks",
  },
]

async function getDefaultCombos(itemIds) {
  const map = new Map()
  if (!itemIds || itemIds.length === 0) return map

  const groups = await sql`
    SELECT
      iog.menu_item_id,
      og.id AS group_id,
      og.name AS group_name,
      og.min_select
    FROM item_option_group iog
    JOIN option_group og ON og.id = iog.option_group_id
    WHERE iog.menu_item_id = ANY(${itemIds}::uuid[])
      AND og.min_select > 0
    ORDER BY iog.sort_order ASC
  `
  const groupIds = [...new Set(groups.map((g) => g.group_id))]
  if (groupIds.length === 0) return map

  const options = await sql`
    SELECT id, group_id, name, price_delta_kobo
    FROM option
    WHERE group_id = ANY(${groupIds}::uuid[]) AND is_available = true
    ORDER BY price_delta_kobo ASC, name ASC
  `

  for (const g of groups) {
    const picks = options.filter((o) => o.group_id === g.group_id).slice(0, g.min_select)
    if (picks.length === 0) continue
    const cur = map.get(g.menu_item_id) || { optionIds: [], labels: [], extraKobo: 0 }
    for (const p of picks) {
      cur.optionIds.push(p.id)
      cur.labels.push(p.name)
      cur.extraKobo += Number(p.price_delta_kobo) || 0
    }
    map.set(g.menu_item_id, cur)
  }

  return map
}

// Home page (mirrors apps/web/app/page.tsx exactly)
const CATEGORY_PREVIEW_DISH = {
  staples: "/dishes/topdown/jollof-rice.webp",
  swallows: "/dishes/topdown/pounded-yam-egusi.webp",
  soups: "/dishes/topdown/efo-riro.webp",
  grills: "/dishes/topdown/suya.webp",
  snacks: "/dishes/topdown/puff-puff.webp",
  sides: "/dishes/topdown/fried-plantain.webp",
  drinks: "/dishes/topdown/zobo.webp",
  desserts: "/dishes/topdown/banana-cake.webp",
}

const TESTIMONIALS = [
  {
    quote: "Amazing food, beautiful ambience and top notch service. Truly a favourite spot.",
    name: "Tunde A.",
    note: "(Sample Review)",
  },
  {
    quote: "Great place to unwind with friends. The food, drinks and atmosphere are always on point.",
    name: "Ini E.",
    note: "(Sample Review)",
  },
  {
    quote: "Fresh dishes, generous portions and fast service every single time.",
    name: "Kemi R.",
    note: "(Sample Review)",
  },
]

router.get("/", async (_req, res, next) => {
  try {
    const categories = await sql`
      SELECT
        c.id,
        c.slug,
        c.name,
        c.sort_order,
        COUNT(m.id)::int AS item_count
      FROM category c
      LEFT JOIN menu_item m
        ON m.category_id = c.id
        AND m.is_available = true
        AND m.archived_at IS NULL
      WHERE c.is_active = true
      GROUP BY c.id
      ORDER BY c.sort_order ASC
    `

    const rawItems = await sql`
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
      WHERE m.is_available = true AND m.archived_at IS NULL
      ORDER BY m.is_featured DESC, m.sort_order ASC
    `

    const combos = await getDefaultCombos(rawItems.map((d) => d.id))
    const enriched = rawItems.map((d) => {
      const c = combos.get(d.id) || { optionIds: [], labels: [], extraKobo: 0 }
      return {
        ...d,
        comboOptionIds: c.optionIds,
        comboLabels: c.labels,
        comboPriceKobo: Number(d.price_kobo) + c.extraKobo,
      }
    })

    const TOP_PICK_SLUGS = [
      "jollof-rice",
      "suya",
      "pounded-yam",
      "ofada-rice-with-ayamase",
      "nkwobi",
    ]
    const PICK_CUTOUT_MAP = {
      "jollof-rice": "/dishes/topdown/top-pick-jollof-chicken.webp",
      suya: "/dishes/topdown/suya.webp",
      "pounded-yam": "/dishes/topdown/pounded-yam-egusi.webp",
      "ofada-rice-with-ayamase": "/dishes/topdown/ofada-ayamase.webp",
      nkwobi: "/dishes/topdown/nkwobi.webp",
    }
    const topPicks = TOP_PICK_SLUGS.map((slug) => {
      const found = enriched.find((item) => item.slug === slug)
      if (!found) return null
      return {
        ...found,
        image_url: PICK_CUTOUT_MAP[slug] || found.image_url,
      }
    }).filter(Boolean)

    const enrichedCategories = categories.map((cat) => ({
      ...cat,
      previewImg: CATEGORY_PREVIEW_DISH[cat.slug] || "/dishes/topdown/jollof-rice.webp",
    }))

    res.render("index", {
      title: "Authentic Nigerian Food",
      heroSlides: HERO_SLIDES,
      categories: enrichedCategories,
      topPicks: topPicks.length > 0 ? topPicks : enriched.slice(0, 5),
      featured: enriched.slice(0, 12),
      allItems: enriched,
      testimonials: TESTIMONIALS,
    })
  } catch (err) {
    next(err)
  }
})

// Menu listing with Promo Banners, category sidebar, search, and pagination
router.get("/menu", async (req, res, next) => {
  try {
    const categorySlug = String(req.query.category || "").trim()
    const q = String(req.query.q || "").trim()
    const page = Math.max(1, Number(req.query.page) || 1)
    const pageSize = 30
    const offset = (page - 1) * pageSize

    const [categories, promos] = await Promise.all([
      sql`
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
      `,
      sql`
        SELECT id, badge, title, subtitle, cta_label, cta_href, image_url
        FROM promo_banner
        WHERE is_active = true
        ORDER BY sort_order ASC
      `.catch(() => []),
    ])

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

    const rawItems = await sql`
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

    const combos = await getDefaultCombos(rawItems.map((d) => d.id))
    const items = rawItems.map((d) => {
      const c = combos.get(d.id) || { optionIds: [], labels: [], extraKobo: 0 }
      return {
        ...d,
        comboOptionIds: c.optionIds,
        comboLabels: c.labels,
        comboPriceKobo: Number(d.price_kobo) + c.extraKobo,
      }
    })

    res.render("menu", {
      title: "Menu",
      categories,
      promos,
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
