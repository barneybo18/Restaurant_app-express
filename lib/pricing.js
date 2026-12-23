const nairaFormatter = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function formatNairaFromKobo(kobo) {
  const numeric = Number(kobo) || 0
  return nairaFormatter.format(numeric / 100)
}

function koboToNaira(kobo) {
  return Number((Number(kobo) / 100).toFixed(2))
}

function nairaToKobo(naira) {
  return Math.round(Number(naira) * 100)
}

function normalizeNigerianPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "")
  if (digits.startsWith("234") && digits.length === 13) return `+${digits}`
  if (digits.startsWith("0") && digits.length === 11) {
    return `+234${digits.slice(1)}`
  }
  if (digits.length === 10 && /^[789]/.test(digits)) {
    return `+234${digits}`
  }
  return null
}

/**
 * Computes authoritative prices from PostgreSQL (never trusts client prices).
 */
async function priceCartFromDb(sql, cartItems, fulfilment, deliveryZoneId) {
  if (!Array.isArray(cartItems) || cartItems.length === 0) {
    return {
      lines: [],
      subtotalKobo: 0,
      deliveryFeeKobo: 0,
      discountKobo: 0,
      totalKobo: 0,
      errors: ["Your cart is empty."],
    }
  }

  const errors = []
  const menuItemIds = [...new Set(cartItems.map((i) => i.menuItemId))]

  const dbItems = await sql`
    SELECT
      m.id,
      m.name,
      m.slug,
      m.price_kobo,
      m.is_available,
      (
        SELECT img.url
        FROM menu_item_image img
        WHERE img.menu_item_id = m.id
        ORDER BY img.sort_order ASC
        LIMIT 1
      ) AS image_url
    FROM menu_item m
    WHERE m.id = ANY(${menuItemIds}::uuid[])
  `
  const itemMap = new Map(dbItems.map((r) => [r.id, r]))

  const groupsRows = await sql`
    SELECT
      iog.menu_item_id,
      og.id AS group_id,
      og.name AS group_name,
      og.min_select,
      og.max_select
    FROM item_option_group iog
    JOIN option_group og ON og.id = iog.option_group_id
    WHERE iog.menu_item_id = ANY(${menuItemIds}::uuid[])
    ORDER BY iog.sort_order ASC
  `

  const groupIds = [...new Set(groupsRows.map((g) => g.group_id))]
  const optionRows =
    groupIds.length > 0
      ? await sql`
          SELECT id, group_id, name, price_delta_kobo, is_available
          FROM option
          WHERE group_id = ANY(${groupIds}::uuid[])
        `
      : []
  const optionMap = new Map(optionRows.map((o) => [o.id, o]))

  const groupsByItem = new Map()
  for (const g of groupsRows) {
    const arr = groupsByItem.get(g.menu_item_id) || []
    arr.push(g)
    groupsByItem.set(g.menu_item_id, arr)
  }

  let subtotalKobo = 0
  const lines = []

  for (const input of cartItems) {
    const item = itemMap.get(input.menuItemId)
    if (!item) {
      errors.push("One of the items in your cart is no longer available.")
      continue
    }
    if (!item.is_available) {
      errors.push(`${item.name} is currently unavailable.`)
    }

    const quantity = Math.min(50, Math.max(1, Number(input.quantity) || 1))
    const selectedIds = [...new Set(Array.isArray(input.optionIds) ? input.optionIds : [])]
    const selectedOptions = []
    let optionsDelta = 0

    for (const optId of selectedIds) {
      const opt = optionMap.get(optId)
      if (!opt || !opt.is_available) continue
      selectedOptions.push({
        id: opt.id,
        name: opt.name,
        groupId: opt.group_id,
        priceDeltaKobo: Number(opt.price_delta_kobo) || 0,
      })
      optionsDelta += Number(opt.price_delta_kobo) || 0
    }

    // Validate required option groups & maxSelect
    const itemGroups = groupsByItem.get(item.id) || []
    for (const grp of itemGroups) {
      const count = selectedOptions.filter((o) => o.groupId === grp.group_id).length
      if (count < grp.min_select) {
        errors.push(`${item.name} requires at least ${grp.min_select} selection(s) for ${grp.group_name}.`)
      }
      if (grp.max_select && count > grp.max_select) {
        errors.push(`${item.name} allows at most ${grp.max_select} selection(s) for ${grp.group_name}.`)
      }
    }

    const unitPriceKobo = Number(item.price_kobo) + optionsDelta
    const lineTotalKobo = unitPriceKobo * quantity
    subtotalKobo += lineTotalKobo

    lines.push({
      lineId: input.lineId,
      menuItemId: item.id,
      slug: item.slug,
      name: item.name,
      imageUrl: item.image_url,
      unitPriceKobo,
      quantity,
      lineTotalKobo,
      options: selectedOptions,
      optionIds: selectedOptions.map((o) => o.id),
      optionLabels: selectedOptions.map((o) => o.name),
    })
  }

  let deliveryFeeKobo = 0
  if (fulfilment === "delivery") {
    if (!deliveryZoneId) {
      errors.push("Please choose a delivery zone.")
    } else {
      const [zone] = await sql`
        SELECT id, name, fee_kobo, min_order_kobo
        FROM delivery_zone
        WHERE id = ${deliveryZoneId}::uuid AND is_active = true
        LIMIT 1
      `
      if (!zone) {
        errors.push("Selected delivery zone is invalid.")
      } else {
        deliveryFeeKobo = Number(zone.fee_kobo) || 0
        if (zone.min_order_kobo > 0 && subtotalKobo < zone.min_order_kobo) {
          errors.push(
            `${zone.name} requires a minimum order of ${formatNairaFromKobo(zone.min_order_kobo)}.`
          )
        }
      }
    }
  }

  const totalKobo = subtotalKobo + deliveryFeeKobo

  return {
    lines,
    subtotalKobo,
    deliveryFeeKobo,
    discountKobo: 0,
    totalKobo,
    errors,
  }
}

const LEGAL_TRANSITIONS = {
  pending_payment: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery", "picked_up"],
  out_for_delivery: ["delivered"],
  delivered: ["refunded"],
  picked_up: ["refunded"],
  cancelled: [],
  refunded: [],
}

function canTransitionOrder(fromStatus, toStatus) {
  const allowed = LEGAL_TRANSITIONS[fromStatus] || []
  return allowed.includes(toStatus)
}

module.exports = {
  formatNairaFromKobo,
  koboToNaira,
  nairaToKobo,
  normalizeNigerianPhone,
  priceCartFromDb,
  canTransitionOrder,
}
