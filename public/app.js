// Fill ur belly — Vanilla JS Header Scroll, Carousels, Dish Kinds Scroller, Tabs & Scroll Reveals
(function () {
  // 0. Header transparent -> cream on scroll (matches SiteHeader.tsx)
  const siteHeader = document.querySelector("[data-site-header]")
  if (siteHeader && siteHeader.classList.contains("over-hero")) {
    const syncHeader = () => siteHeader.classList.toggle("scrolled", window.scrollY > 40)
    syncHeader()
    window.addEventListener("scroll", syncHeader, { passive: true })
  }

  // 1. Hero Carousel (dots, pause-on-hover, touch swipe)
  const heroRoot = document.querySelector("[data-hero-carousel]")
  const heroSlides = Array.from(document.querySelectorAll("[data-hero-slide]"))
  if (heroSlides.length > 1) {
    let heroIdx = 0
    let heroPaused = false
    function showHero(n) {
      heroIdx = (n + heroSlides.length) % heroSlides.length
      heroSlides.forEach((s, i) => {
        s.classList.toggle("active", i === heroIdx)
        s.querySelectorAll(".hero-dot-bar").forEach((bar, bIdx) => {
          bar.classList.toggle("active", bIdx === heroIdx)
        })
      })
    }
    document.querySelectorAll("[data-hero-dot]").forEach((btn) => {
      btn.addEventListener("click", () => {
        showHero(Number(btn.dataset.heroDot) || 0)
      })
    })
    if (heroRoot) {
      heroRoot.addEventListener("mouseenter", () => { heroPaused = true })
      heroRoot.addEventListener("mouseleave", () => { heroPaused = false })
      let startX = 0
      heroRoot.addEventListener("touchstart", (e) => { startX = e.changedTouches[0].screenX }, { passive: true })
      heroRoot.addEventListener("touchend", (e) => {
        const diff = e.changedTouches[0].screenX - startX
        if (Math.abs(diff) > 45) showHero(diff < 0 ? heroIdx + 1 : heroIdx - 1)
      }, { passive: true })
    }
    setInterval(() => {
      if (!heroPaused) showHero(heroIdx + 1)
    }, 6500)
  }

  // 2. Dish Kinds Horizontal Scroller
  const kindsScroller = document.querySelector("[data-kinds-scroller]")
  const kindsPrev = document.querySelector("[data-kinds-prev]")
  const kindsNext = document.querySelector("[data-kinds-next]")
  if (kindsScroller && kindsPrev && kindsNext) {
    kindsPrev.addEventListener("click", () => {
      kindsScroller.scrollBy({ left: -280, behavior: "smooth" })
    })
    kindsNext.addEventListener("click", () => {
      kindsScroller.scrollBy({ left: 280, behavior: "smooth" })
    })
  }

  // 3. Top Pick Carousel (arrows, dots, touch swipe)
  const tpContainer = document.querySelector("[data-top-pick]")
  if (tpContainer) {
    const slides = Array.from(tpContainer.querySelectorAll(".top-pick-slide"))
    const dots = Array.from(tpContainer.querySelectorAll("[data-tp-dot]"))
    const titleEl = tpContainer.querySelector("[data-tp-title]")
    const descEl = tpContainer.querySelector("[data-tp-desc]")
    const comboEl = tpContainer.querySelector("[data-tp-combo]")
    const priceEl = tpContainer.querySelector("[data-tp-price]")
    const detailLink = tpContainer.querySelector("[data-tp-details]")
    const itemIdInput = tpContainer.querySelector("[data-tp-item-id]")
    const optsContainer = tpContainer.querySelector("[data-tp-options]")
    const prevBtn = tpContainer.querySelector("[data-tp-prev]")
    const nextBtn = tpContainer.querySelector("[data-tp-next]")

    let idx = 0
    function show(n) {
      idx = (n + slides.length) % slides.length
      slides.forEach((s, i) => s.classList.toggle("active", i === idx))
      dots.forEach((d, i) => d.classList.toggle("active", i === idx))
      const active = slides[idx]
      if (!active) return
      if (titleEl) titleEl.textContent = active.dataset.name || ""
      if (descEl) descEl.textContent = active.dataset.desc || ""
      if (comboEl) comboEl.textContent = active.dataset.combo ? `Combo: ${active.dataset.combo}` : ""
      if (priceEl) priceEl.textContent = active.dataset.price || ""
      if (detailLink) detailLink.setAttribute("href", `/dish/${active.dataset.slug || ""}`)
      if (itemIdInput) itemIdInput.value = active.dataset.id || ""
      if (optsContainer) {
        optsContainer.innerHTML = ""
        const optIds = (active.dataset.optIds || "").split(",").filter(Boolean)
        optIds.forEach((oid) => {
          const inp = document.createElement("input")
          inp.type = "hidden"
          inp.name = "optionIds"
          inp.value = oid
          optsContainer.appendChild(inp)
        })
      }
    }

    if (prevBtn) prevBtn.addEventListener("click", () => show(idx - 1))
    if (nextBtn) nextBtn.addEventListener("click", () => show(idx + 1))
    dots.forEach((d, i) => d.addEventListener("click", () => show(i)))

    let touchStartX = 0
    tpContainer.addEventListener("touchstart", (e) => {
      touchStartX = e.changedTouches[0].screenX
    }, { passive: true })
    tpContainer.addEventListener("touchend", (e) => {
      const diff = e.changedTouches[0].screenX - touchStartX
      if (Math.abs(diff) > 45) show(diff < 0 ? idx + 1 : idx - 1)
    }, { passive: true })

    if (slides.length > 0) show(0)
  }

  // 4. Menu Preview Category Filter Tabs
  const tabBtns = Array.from(document.querySelectorAll("[data-cat-tab]"))
  const previewCards = Array.from(document.querySelectorAll("[data-dish-cat]"))
  if (tabBtns.length > 0 && previewCards.length > 0) {
    tabBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.catTab
        tabBtns.forEach((b) => b.classList.toggle("active", b === btn))
        previewCards.forEach((card) => {
          const showCard = target === "all" || card.dataset.dishCat === target
          card.style.display = showCard ? "" : "none"
        })
      })
    })
  }

  // 5. Promo Banner Carousel
  const promoSlides = Array.from(document.querySelectorAll(".promo-slide"))
  const promoDots = Array.from(document.querySelectorAll("[data-promo-dot]"))
  if (promoSlides.length > 1) {
    let pIdx = 0
    function showPromo(n) {
      pIdx = (n + promoSlides.length) % promoSlides.length
      promoSlides.forEach((s, i) => s.classList.toggle("active", i === pIdx))
      promoDots.forEach((d, i) => d.classList.toggle("active", i === pIdx))
    }
    promoDots.forEach((d, i) => d.addEventListener("click", () => showPromo(i)))
    setInterval(() => showPromo(pIdx + 1), 5000)
  }

  // 6. One-shot IntersectionObserver scroll reveals
  const reveals = Array.from(document.querySelectorAll(".reveal"))
  if ("IntersectionObserver" in window && reveals.length > 0) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view")
            io.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.1 }
    )
    reveals.forEach((el) => io.observe(el))
  } else {
    reveals.forEach((el) => el.classList.add("in-view"))
  }
})()
