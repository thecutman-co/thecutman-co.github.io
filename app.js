(function () {
  "use strict";
  const D = window.CUTMAN;
  if (!D || !Array.isArray(D.servicios) || !Array.isArray(D.profesionales) || !Array.isArray(D.sucursales)) {
    // data.js no cargó o tiene un error de escritura: mostramos un aviso en lugar de una página rota
    document.body.innerHTML = '<div style="padding:48px 20px;text-align:center;font-family:system-ui,sans-serif;color:#f1e9dc;background:#0c0a08;min-height:100vh">'
      + '<h1 style="font-weight:500">The Cutman Co.</h1><p>Estamos actualizando la página. Volvé a intentar en unos minutos.</p></div>';
    console.error("data.js no se pudo leer. Revisá que no falten comas, comillas o llaves.");
    return;
  }
  // Sistema de turnos (Supabase Edge Functions). Vacío = modo WhatsApp sin sistema.
  const RES = D.reservas || {};
  const API = (RES.funcionesUrl || "").trim().replace(/\/$/, "");
  const $ = (s, el = document) => el.querySelector(s);
  // formato propio (igual en todos los navegadores): 30000 → $30.000
  const money = (n) => "$" + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  const DIAS_LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

  const waLink = (text) => "https://wa.me/" + D.whatsapp + (text ? "?text=" + encodeURIComponent(text) : "");
  const avatar = (p, cls = "avatar") => p.foto
    ? `<span class="${cls}"><img src="${esc(p.foto)}" alt="${esc(p.nombre)}" loading="lazy"></span>`
    : `<span class="${cls}">${esc(p.nombre[0])}</span>`;

  /* ---------------- Landing ---------------- */
  $("#wa-hero").href = waLink();
  if (D.rating) $("#hero-rating").innerHTML = `<span class="stars" aria-hidden="true">★★★★★</span> ${Number(D.rating.estrellas).toFixed(1)} · ${esc(D.rating.resenas)} reseñas`;
  else $("#hero-rating").remove();
  if (D.promo) $("#hero-promo").innerHTML = `<span class="tag">${esc(D.promo)}</span>`;
  else $("#hero-promo").remove();
  $("#sticky-label").textContent = "Reservá tu turno" + (D.promoCorto ? " · " + D.promoCorto : "");
  $("#branches-title").textContent = D.sucursales.length === 2 ? "Dos sucursales en Tigre." : D.sucursales.length === 1 ? "Nuestra sucursal." : "Nuestras sucursales.";

  // Horarios agrupados: "Lunes a viernes 10 a 20 hs", "Sábados 10 a 19 hs", "Domingos Cerrado"
  (function renderHours() {
    const nombres = ["Domingos", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábados"];
    const orden = [1, 2, 3, 4, 5, 6, 0], grupos = [];
    const txt = (h) => h ? `${h[0]} a ${h[1]} hs` : "Cerrado";
    orden.forEach((d) => {
      const t = txt(D.horarios[d]), g = grupos[grupos.length - 1];
      if (g && g.t === t) g.dias.push(d); else grupos.push({ t, dias: [d] });
    });
    $("#hours").innerHTML = grupos.map((g) => {
      const a = nombres[g.dias[0]], b = nombres[g.dias[g.dias.length - 1]];
      const label = g.dias.length === 1 ? a : g.dias.length === 2 ? `${a} y ${b.toLowerCase()}` : `${a} a ${b.toLowerCase()}`;
      return `<div><span>${label}</span><strong>${g.t}</strong></div>`;
    }).join("");
  })();
  $("#wa-footer").href = waLink();
  $("#ig-footer").href = D.instagram;

  $("#branches").innerHTML = D.sucursales.map((s) => `
    <article class="branch">
      <h3>${esc(s.nombre)}</h3>
      <p>${esc(s.direccion)}</p>
      <div class="branch-actions">
        <button class="btn btn-gold btn-sm" data-book-branch="${s.id}">Reservar acá</button>
        <a class="btn btn-ghost btn-sm" href="${s.mapa}" target="_blank" rel="noopener">Cómo llegar</a>
      </div>
    </article>`).join("");

  $("#team").innerHTML = D.profesionales.map((p) => `
    <div class="member">${avatar(p, "avatar avatar-lg")}
      <strong>${esc(p.nombre)}</strong><span>${esc(p.rol)} · ${p.sucursales.map((id) => esc(D.sucursales.find((s) => s.id === id).nombre)).join(", ")}</span>
    </div>`).join("");

  $("#menu-note").textContent = "Mismo precio con cualquier barbero y en las dos sucursales.";

  // Datos de la portada, siempre desde data.js (nada inventado)
  (function renderDatos() {
    const set = (id, v) => { const el = $("#" + id); if (el) el.textContent = v; };
    if (D.rating) { set("stat-rating", Number(D.rating.estrellas).toFixed(1) + " ★"); set("stat-rating-label", D.rating.resenas + " reseñas"); }
    else { const el = $("#stat-rating"); if (el) el.parentElement.remove(); }
    set("stat-sucursales", D.sucursales.length);
    set("stat-equipo", D.profesionales.length);
    set("stat-servicios", D.servicios.length);
    set("hero-sucursales", D.sucursales.map((x) => x.nombre).join(" · "));
    set("anio", new Date().getFullYear());
  })();

  // Animación suave al aparecer cada bloque (se desactiva si el sistema pide menos movimiento)
  (function revelar() {
    const els = document.querySelectorAll("[data-reveal]");
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.documentElement.classList.add("js-reveal");
    const io = new IntersectionObserver((entradas) => entradas.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("visible"); io.unobserve(e.target); }
    }), { rootMargin: "0px 0px -8% 0px" });
    els.forEach((el) => io.observe(el));
  })();

  // Brillo que sigue al cursor sobre las tarjetas (solo con mouse)
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
    document.addEventListener("pointermove", (e) => {
      const card = e.target.closest && e.target.closest(".ritual li, .member, .branch, .stat, .cta-card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", (e.clientX - r.left) + "px");
      card.style.setProperty("--my", (e.clientY - r.top) + "px");
    }, { passive: true });
  }

  let menuCat = D.categorias[0].id;
  function renderMenu() {
    $("#menu-chips").innerHTML = D.categorias.map((c) =>
      `<button class="chip" role="tab" aria-selected="${c.id === menuCat}" data-cat="${c.id}">${esc(c.nombre)}</button>`).join("");
    $("#menu-list").innerHTML = D.servicios.filter((s) => s.cat === menuCat).map((s) => `
      <div class="menu-row">
        <span class="name">${esc(s.nombre)}</span>
        <span class="price">${money(s.precio)}</span>
        <span class="meta">${s.min} min${s.desc ? " · " + esc(s.desc) : ""}</span>
      </div>`).join("");
  }
  $("#menu-chips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (b) { menuCat = b.dataset.cat; renderMenu(); }
  });
  renderMenu();

  /* ---------------- Reserva ----------------
     Pasos: 0 sucursal → 1 servicio → 2 día y hora → 3 barbero → 4 datos → 5 listo */
  const STEPS = [
    { title: "¿En qué sucursal te atendemos?" },
    { title: "Elegí el servicio" },
    { title: "Elegí día y horario" },
    { title: "¿Con quién te querés cortar?" },
    { title: "Tus datos" },
    { title: "¡Turno reservado!" },
  ];
  const ANY = "any";
  const state = { step: 0, sucursal: null, servicio: null, fecha: null, hora: null, pro: null, asignado: null,
    nombre: "", tel: "", nota: "", acepta: false, sending: false, error: "", footError: "", reserva: null };
  // Horarios libres que devuelve el sistema: { status, clave, dias: { "2026-12-15": [{ hora, barberos }] } }
  let agenda = null;

  try {
    const saved = JSON.parse(localStorage.getItem("cutman-cliente") || "{}");
    state.nombre = saved.nombre || ""; state.tel = saved.tel || "";
  } catch (e) { /* sin storage */ }

  const modal = $("#booking"), body = $("#bk-body"), next = $("#bk-next");

  const getSuc = () => D.sucursales.find((s) => s.id === state.sucursal);
  const getSrv = () => D.servicios.find((s) => s.id === state.servicio);
  const proById = (id) => D.profesionales.find((p) => p.id === id);
  // el precio es el mismo con cualquier barbero y en cualquier sucursal
  const priceOf = (srv) => srv.precio;
  // barberos de la sucursal (todos hacen todos los servicios)
  const prosFor = (srv, suc = state.sucursal) => D.profesionales.filter((p) => p.sucursales.includes(suc));
  // barbero final del turno (si eligió "el primero disponible", el asignado)
  const finalPro = () => proById(state.pro === ANY ? state.asignado : state.pro);

  // Con AgendaPro configurado, reservar (y cancelar) se hace en AgendaPro, como siempre.
  const AGENDAPRO = (RES.agendaPro || "").trim();
  const linkAgendaPro = (sucursalId) => {
    const s = D.sucursales.find((x) => x.id === sucursalId);
    return (s && s.agendaPro) || AGENDAPRO || (D.sucursales.length === 1 && D.sucursales[0].agendaPro) || "";
  };
  const usaAgendaPro = !!(AGENDAPRO || D.sucursales.some((s) => s.agendaPro));

  function open(sucursalId) {
    if (usaAgendaPro) {
      const url = linkAgendaPro(sucursalId);
      if (url) { window.open(url, "_blank", "noopener"); return; }
      // cada sucursal tiene su link y no se eligió ninguna: se elige la sucursal primero
      return document.getElementById("sucursales")?.scrollIntoView({ behavior: "smooth" });
    }
    if (state.step === 5) reset();
    if (sucursalId) { reset(); state.sucursal = sucursalId; state.step = 1; }
    else if (state.step === 0 && D.sucursales.length === 1) { state.sucursal = D.sucursales[0].id; state.step = 1; }
    modal.hidden = false; document.body.classList.add("no-scroll");
    render();
  }
  function close() { modal.hidden = true; document.body.classList.remove("no-scroll"); }
  function reset() {
    Object.assign(state, { step: 0, sucursal: null, servicio: null, fecha: null, hora: null, pro: null, asignado: null, nota: "", acepta: false, error: "", footError: "", reserva: null });
  }

  document.querySelectorAll("[data-open-booking]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); open(); }));
  // "Cancelar un turno": con el sistema online va a /cancelar/ (código + número); sin él, por WhatsApp.
  if (usaAgendaPro) {
    const url = linkAgendaPro();
    document.querySelectorAll("[data-cancelar]").forEach((a) => {
      if (url) { a.href = url; a.target = "_blank"; a.rel = "noopener"; }
      else { a.href = waLink("Hola, quiero cancelar mi turno"); a.target = "_blank"; a.rel = "noopener"; }
    });
    // Aviso chico para los clientes de siempre: se reserva igual que antes.
    document.querySelectorAll(".hero-cta, .cta-card").forEach((el) => {
      const p = document.createElement("p"); p.className = "agendapro-nota";
      p.innerHTML = 'Reservás por <b>AgendaPro</b>, como siempre.';
      (el.classList.contains("hero-cta") ? el.parentNode.insertBefore(p, el.nextSibling) : el.insertBefore(p, el.querySelector(".cta-sub")));
    });
  } else if (!API) document.querySelectorAll("[data-cancelar]").forEach((a) => {
    a.href = waLink("Hola, quiero cancelar mi turno"); a.target = "_blank"; a.rel = "noopener";
  });
  $("#branches").addEventListener("click", (e) => {
    const b = e.target.closest("[data-book-branch]"); if (b) open(b.dataset.bookBranch);
  });
  $("#bk-close").addEventListener("click", close);
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) close(); });
  $("#bk-back").addEventListener("click", () => { if (state.step > 0 && !state.sending) { state.step--; state.error = ""; state.footError = ""; render(); } });
  next.addEventListener("click", async () => {
    state.footError = "";
    if (state.step === 4) {
      if (!validate()) return;
      if (API) await confirmBooking();
      else enviarWhatsApp();  // sin servidor: abre WhatsApp con el pedido escrito
      return;
    }
    state.step++; state.error = ""; render();
  });

  function canContinue() {
    switch (state.step) {
      case 0: return !!state.sucursal;
      case 1: return !!state.servicio;
      case 2: return !!(state.fecha && state.hora);
      case 3: return !!state.pro;
      case 4: return !state.sending;
      default: return false;
    }
  }

  function render() {
    const s = state.step;
    $("#bk-title").textContent = s === 5 && !API ? "¡Ya casi!" : STEPS[s].title;
    $("#bk-step-label").textContent = s < 5 ? `Paso ${s + 1} de 5` : "Listo";
    $("#bk-bar").style.width = ((Math.min(s, 5) + 1) / 6 * 100) + "%";
    $("#bk-back").disabled = s === 0 || s === 5;
    $("#bk-foot").hidden = s === 5;
    next.textContent = s === 4 ? (state.sending ? "Reservando…" : "Confirmar turno") : "Continuar";
    [renderSucursal, renderServicio, renderFecha, renderPro, renderDatos, renderDone][s]();
    next.disabled = !canContinue();
    renderSummary();
    body.scrollTop = 0;
  }

  function renderSummary() {
    const srv = getSrv(), pro = state.pro ? finalPro() : null;
    let html = "";
    if (state.sucursal) html = `<strong>${esc(getSuc().nombre)}</strong>`;
    if (srv) html = `<strong>${esc(srv.nombre)}</strong>${money(priceOf(srv))} · ${srv.min} min`;
    if (srv && state.fecha && state.hora) html = `<strong>${esc(srv.nombre)}</strong>${fmtFechaCorta(state.fecha)} · ${state.hora} hs${pro ? " · " + esc(pro.nombre) : ""}`;
    $("#bk-summary").innerHTML = state.footError ? `<span class="bk-err" role="alert">${esc(state.footError)}</span>` : html;
  }

  // Selección genérica: actualiza estado sin re-render completo
  function bindOpts(key, after) {
    body.querySelectorAll("[data-val]").forEach((b) => b.addEventListener("click", () => {
      state[key] = b.dataset.val; state.footError = "";
      body.querySelectorAll("[data-val]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      if (after) after();
      next.disabled = !canContinue();
      renderSummary();
    }));
  }

  /* Paso 0: sucursal */
  function renderSucursal() {
    body.innerHTML = `<div class="opts">${D.sucursales.map((s) => `
      <div class="opt-wrap">
        <button class="opt" data-val="${s.id}" aria-pressed="${state.sucursal === s.id}">
          <span class="pin" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
          </span>
          <span class="opt-main"><span class="opt-title">${esc(s.nombre)}</span><span class="opt-sub">${esc(s.direccion)}</span>
            <span class="opt-desc">${esc(D.profesionales.filter((p) => p.sucursales.includes(s.id)).map((p) => p.nombre).join(" · "))}</span></span>
          <span class="opt-check">✓</span>
        </button>
        <a class="maps-link" href="${s.mapa}" target="_blank" rel="noopener">Ver en Google Maps ↗</a>
      </div>`).join("")}</div>`;
    bindOpts("sucursal", () => {
      agenda = null; state.hora = null; state.pro = null;
      const srv = getSrv();
      if (srv && !prosFor(srv).length) state.servicio = null;
    });
  }

  /* Paso 1: servicio */
  function renderServicio() {
    const disp = D.servicios.filter((s) => prosFor(s).length);
    const cats = D.categorias.filter((c) => disp.some((s) => s.cat === c.id));
    body.innerHTML = `
      <p class="opt-sub" style="margin:0 0 14px"><span class="tag">${esc(D.promo)}</span></p>
      ${cats.map((c) => `
        <p class="group-title">${esc(c.nombre)}</p>
        <div class="opts">${disp.filter((s) => s.cat === c.id).map((s) => `
          <button class="opt" data-val="${s.id}" aria-pressed="${state.servicio === s.id}">
            <span class="opt-main">
              <span class="opt-title">${esc(s.nombre)}${s.destacado ? '<span class="badge">Más pedido</span>' : ""}</span>
              <span class="opt-sub">${s.min} min</span>
              ${s.desc ? `<span class="opt-desc">${esc(s.desc)}</span>` : ""}
            </span>
            <span class="opt-price">${money(priceOf(s))}</span>
          </button>`).join("")}</div>`).join("")}`;
    bindOpts("servicio", () => { state.hora = null; state.pro = null; agenda = null; });
  }

  /* --- Disponibilidad ---
     Con el sistema de turnos (API), los horarios libres los calcula el servidor: descuenta los turnos
     confirmados y lo bloqueado en el Google Calendar de la barbería.
     Sin sistema, se ofrecen todos los horarios del local y el pedido llega por WhatsApp. */

  async function loadAgenda(force) {
    if (!API) return;
    const clave = state.sucursal + "|" + state.servicio;
    if (!force && agenda && agenda.clave === clave && agenda.status !== "error") return;
    agenda = { status: "loading", clave, dias: {} };
    try {
      const q = new URLSearchParams({ sucursal: state.sucursal, servicio: state.servicio, desde: isoDate(new Date()), dias: String(D.diasVisibles) });
      const r = await fetch(`${API}/disponibilidad?${q}`);
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || "error");
      if (agenda.clave === clave) agenda = { status: "ok", clave, dias: j.dias || {} };
    } catch (e) {
      if (agenda.clave === clave) agenda = { status: "error", clave, dias: {} };
    }
    if (state.step === 2 && !modal.hidden) render();
  }

  const isoDate = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const fmtFechaCorta = (iso) => { const d = parseISO(iso); return `${DIAS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`; };
  const fmtFechaLarga = (iso) => { const d = parseISO(iso); return `${DIAS_LARGO[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };
  const toMin = (hora) => { const [h, m] = hora.split(":").map(Number); return h * 60 + m; };
  const slotStart = (iso, hora) => { const d = parseISO(iso); d.setHours(0, toMin(hora), 0, 0); return d; };

  function trabaja(p, iso, hora, dur) {
    const h = (p.horarios || D.horarios)[parseISO(iso).getDay()];
    return !!h && toMin(hora) >= h[0] * 60 && toMin(hora) + dur <= h[1] * 60;
  }
  function libres(iso, hora) {
    const srv = getSrv();
    if (API) {
      const slot = ((agenda && agenda.dias[iso]) || []).find((x) => x.hora === hora);
      return slot ? prosFor(srv).filter((p) => slot.barberos.includes(p.id)) : [];
    }
    return prosFor(srv).filter((p) => trabaja(p, iso, hora, srv.min));
  }

  function slotsFor(iso) {
    const d = parseISO(iso), h = D.horarios[d.getDay()];
    if (!h) return [];
    const srv = getSrv(), out = [], limite = Date.now() + 30 * 60000;
    // los horarios del local, más los de barberos que tengan horario propio
    let apertura = h[0], cierre = h[1];
    prosFor(srv).forEach((p) => { const ph = p.horarios && p.horarios[d.getDay()]; if (ph) { apertura = Math.min(apertura, ph[0]); cierre = Math.max(cierre, ph[1]); } });
    for (let m = apertura * 60; m + srv.min <= cierre * 60; m += D.intervaloMin) {
      const hora = String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
      out.push({ hora, libre: slotStart(iso, hora).getTime() > limite && libres(iso, hora).length > 0 });
    }
    return out;
  }

  /* Paso 2: día y hora */
  function renderFecha() {
    if (API) {
      const clave = state.sucursal + "|" + state.servicio;
      if (!agenda || agenda.clave !== clave || agenda.status === "loading") {
        body.innerHTML = `<p class="empty"><span class="spinner"></span>Buscando horarios disponibles…</p>`;
        if (!agenda || agenda.clave !== clave) loadAgenda();
        return;
      }
      if (agenda.status === "error") {
        body.innerHTML = `<div class="empty">No pudimos cargar la agenda.<div class="actions">
          <button class="btn btn-gold" id="retry">Reintentar</button>
          <a class="btn btn-ghost" href="${waLink("Hola! Quiero sacar un turno.")}" target="_blank" rel="noopener">Pedir turno por WhatsApp</a></div></div>`;
        $("#retry").addEventListener("click", () => { loadAgenda(true); render(); });
        return;
      }
    }
    const days = [], today = new Date(); today.setHours(0, 0, 0, 0);
    for (let i = 0; i < D.diasVisibles; i++) { const d = new Date(today); d.setDate(today.getDate() + i); days.push(d); }
    const hasFree = (iso) => slotsFor(iso).some((s) => s.libre);
    if (!state.fecha || !hasFree(state.fecha)) {
      const first = days.find((d) => hasFree(isoDate(d)));
      state.fecha = first ? isoDate(first) : null; state.hora = null;
    } else if (state.hora && !slotsFor(state.fecha).some((s) => s.hora === state.hora && s.libre)) {
      state.hora = null;
    }
    body.innerHTML = `
      ${state.error ? `<p class="alert">${esc(state.error)}</p>` : ""}
      <div class="month" id="bk-month"></div>
      <div class="days">${days.map((d) => {
        const iso = isoDate(d), ok = hasFree(iso);
        return `<button class="day" data-day="${iso}" aria-pressed="${state.fecha === iso}" ${ok ? "" : "disabled"}>
          <small>${dayLabel(d, today)}</small><b>${d.getDate()}</b></button>`;
      }).join("")}</div>
      <div id="bk-slots"></div>`;
    body.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => {
      state.fecha = b.dataset.day; state.hora = null; state.pro = null;
      body.querySelectorAll("[data-day]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      drawSlots(); next.disabled = !canContinue(); renderSummary();
    }));
    drawSlots();
  }
  function dayLabel(d, today) {
    const diff = Math.round((d - today) / 86400000);
    return diff === 0 ? "Hoy" : diff === 1 ? "Mañana" : DIAS[d.getDay()];
  }
  function drawSlots() {
    const wrap = $("#bk-slots");
    if (!state.fecha) { wrap.innerHTML = `<p class="empty">No hay turnos disponibles en los próximos días. Escribinos por WhatsApp.</p>`; return; }
    const fl = fmtFechaLarga(state.fecha); $("#bk-month").textContent = fl[0].toUpperCase() + fl.slice(1);
    const slots = slotsFor(state.fecha);
    const groups = [["Mañana", (h) => h < "13:00"], ["Tarde", (h) => h >= "13:00" && h < "17:00"], ["Noche", (h) => h >= "17:00"]];
    wrap.innerHTML = groups.map(([name, fn]) => {
      const g = slots.filter((s) => fn(s.hora));
      if (!g.length) return "";
      return `<p class="group-title">${name}</p><div class="slots">${g.map((s) =>
        `<button class="slot" data-hora="${s.hora}" aria-pressed="${state.hora === s.hora}" ${s.libre ? "" : "disabled aria-label='" + s.hora + " ocupado'"}>${s.hora}</button>`).join("")}</div>`;
    }).join("");
    wrap.querySelectorAll("[data-hora]").forEach((b) => b.addEventListener("click", () => {
      state.hora = b.dataset.hora; state.pro = null; state.footError = "";
      wrap.querySelectorAll("[data-hora]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      next.disabled = !canContinue(); renderSummary();
    }));
  }

  /* Paso 3: barbero (según disponibilidad en ese día y hora) */
  function renderPro() {
    const srv = getSrv(), todos = prosFor(srv), free = libres(state.fecha, state.hora);
    // "el primero disponible" → el primero libre de la lista
    const mejor = free[0];
    state.asignado = mejor ? mejor.id : null;
    if (state.pro && state.pro !== ANY && !free.some((p) => p.id === state.pro)) state.pro = null;
    if (state.pro === ANY && !mejor) state.pro = null;
    const fl = fmtFechaLarga(state.fecha);
    body.innerHTML = `
      <p class="opt-sub" style="margin:0 0 14px">${esc(fl[0].toUpperCase() + fl.slice(1))} · ${state.hora} hs</p>
      <div class="opts">
        ${free.length > 1 ? `
        <button class="opt" data-val="${ANY}" aria-pressed="${state.pro === ANY}">
          <span class="avatar">✂</span>
          <span class="opt-main"><span class="opt-title">El primero disponible</span>
          <span class="opt-sub">Te asignamos un barbero libre</span></span>
        </button>` : ""}
        ${todos.map((p) => {
          const ok = free.includes(p);
          return `<button class="opt" data-val="${p.id}" aria-pressed="${state.pro === p.id}" ${ok ? "" : "disabled"}>
            ${avatar(p)}
            <span class="opt-main"><span class="opt-title">${esc(p.nombre)}</span>
            <span class="opt-sub">${ok ? esc(p.rol) : "No disponible a esa hora"}</span></span>
          </button>`;
        }).join("")}
      </div>
      ${free.length < todos.length ? `<p class="note">¿Querés atenderte con alguien en particular que no está libre? Volvé y probá otro horario.</p>` : ""}`;
    bindOpts("pro");
  }

  /* Paso 4: datos */
  function renderDatos() {
    body.innerHTML = `
      ${state.error ? `<p class="alert">${esc(state.error)}</p>` : ""}
      <label class="field" id="f-nombre"><span>Nombre y apellido</span>
        <input id="in-nombre" autocomplete="name" maxlength="80" value="${esc(state.nombre)}" placeholder="Ej: Juan Pérez">
</label>
      <label class="field" id="f-tel"><span>WhatsApp</span>
        <input id="in-tel" type="tel" inputmode="tel" autocomplete="tel" maxlength="25" value="${esc(state.tel)}" placeholder="Ej: 11 6225 8491">
</label>
      <label class="field"><span>Comentario (opcional)</span>
        <textarea id="in-nota" rows="2" maxlength="300" placeholder="Algo que debamos saber">${esc(state.nota)}</textarea></label>
      ${API ? `
      <div class="hp" aria-hidden="true"><label>Empresa <input id="in-empresa" name="empresa" tabindex="-1" autocomplete="off"></label></div>
      <label class="check" id="f-acepta">
        <input type="checkbox" id="in-acepta" ${state.acepta ? "checked" : ""}>
        <span>Acepto la <a href="privacidad/" target="_blank" rel="noopener">política de privacidad</a>: usamos tu nombre y WhatsApp solo para tu turno.</span>
      </label>
      <p class="policy">Podés cancelar online hasta ${esc(String(RES.plazoCancelacionHoras ?? 2))} horas antes. Después, escribinos por WhatsApp.</p>` : `
      <p class="policy">Si no podés venir, avisanos con anticipación así liberamos el turno.</p>`}`;
    ["nombre", "tel", "nota"].forEach((k) => $("#in-" + k).addEventListener("input", (e) => {
      state[k] = e.target.value; const f = $("#f-" + k); if (f) f.classList.remove("invalid");
      if (state.footError) { state.footError = ""; renderSummary(); }
    }));
    const acepta = $("#in-acepta");
    if (acepta) acepta.addEventListener("change", () => {
      state.acepta = acepta.checked; $("#f-acepta").classList.remove("invalid");
      if (state.footError) { state.footError = ""; renderSummary(); }
    });
  }
  // No se abre WhatsApp si falta el horario, el nombre o un teléfono de al menos 8 dígitos.
  function validate() {
    if (!state.fecha || !state.hora || !state.pro) {
      state.footError = "Te falta elegir un horario."; state.step = 2; render();
      const slot = body.querySelector(".slot:not([disabled])"); if (slot) slot.focus();
      return false;
    }
    const okN = state.nombre.trim().length >= 2, okT = state.tel.replace(/\D/g, "").length >= 8;
    $("#f-nombre").classList.toggle("invalid", !okN);
    $("#f-tel").classList.toggle("invalid", !okT);
    const okA = !API || state.acepta;
    if (API) $("#f-acepta").classList.toggle("invalid", !okA);
    if (!okN) { state.footError = "Te falta completar tu nombre."; $("#in-nombre").focus(); }
    else if (!okT) { state.footError = "Revisá tu número de WhatsApp."; $("#in-tel").focus(); }
    else if (!okA) { state.footError = "Tenés que aceptar la política de privacidad."; $("#in-acepta").focus(); }
    renderSummary();
    return okN && okT && okA;
  }

  function guardarCliente() {
    try { localStorage.setItem("cutman-cliente", JSON.stringify({ nombre: state.nombre.trim(), tel: state.tel.trim() })); } catch (e) { /* sin storage */ }
  }

  // Abre WhatsApp (wa.me) con el pedido ya escrito, listo para mandarlo a la barbería.
  function enviarWhatsApp() {
    guardarCliente();
    const url = waLink(mensajeWA());
    state.step = 5; render();
    const w = window.open(url, "_blank");
    if (w) { try { w.opener = null; } catch (e) { /* */ } }
    else location.href = url;  // si el navegador bloqueó la ventana nueva
  }

  async function confirmBooking() {
    guardarCliente();
    state.error = "";
    if (API) {
      const pro = finalPro(), empresa = ($("#in-empresa") || {}).value || "";
      state.sending = true; render();
      try {
        const r = await fetch(`${API}/reservar`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sucursal: state.sucursal, servicio: state.servicio, barbero: pro.id, fecha: state.fecha, hora: state.hora,
            nombre: state.nombre.trim(), telefono: state.tel.trim(), nota: state.nota.trim(), acepta: state.acepta, empresa,
          }),
        });
        const j = await r.json();
        state.sending = false;
        if (!j.ok) {
          state.error = j.mensaje || "No pudimos reservar el turno. Probá de nuevo o escribinos por WhatsApp.";
          if (j.error === "ocupado") {
            // Alguien lo reservó primero: se vuelven a cargar los horarios libres.
            state.hora = null; state.pro = null; state.step = 2; agenda = null;
          }
          render(); return;
        }
        state.reserva = j;
        agenda = null;  // la próxima vez se vuelven a pedir los horarios (este ya no está libre)
      } catch (e) {
        state.sending = false;
        state.error = "No pudimos conectarnos con la agenda. Probá de nuevo o escribinos por WhatsApp.";
        render(); return;
      }
    }
    state.step = 5; render();
  }

  // "Martes 02/12"
  const fmtDia = (iso) => {
    const d = parseISO(iso), dia = DIAS_LARGO[d.getDay()];
    return dia[0].toUpperCase() + dia.slice(1) + " " + String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0");
  };

  // Sin emojis: en algunos celulares y computadoras WhatsApp los muestra rotos (�).
  function mensajeWA() {
    const srv = getSrv(), pro = finalPro(), suc = getSuc(), linea = "────────────";
    return [
      API ? "*TURNO RESERVADO*" : "*NUEVO TURNO*",
      linea,
      `*Servicio:* ${srv.nombre}`,
      `*Día:* ${fmtDia(state.fecha)}`,
      `*Hora:* ${state.hora} h`,
      `*Sucursal:* ${suc.nombre}`,
      `*Barbero:* ${pro.nombre}`,
      linea,
      `*Nombre:* ${state.nombre.trim()}`,
      `*WhatsApp:* ${state.tel.trim()}`,
      state.nota.trim() ? `*Comentario:* ${state.nota.trim()}` : null,
      linea,
      API ? "¡Hola! Reservé este turno desde la página." : "¡Hola! Quiero reservar este turno. ¿Me lo confirman?",
    ].filter((x) => x !== null).join("\n");
  }

  function gcalLink() {
    const srv = getSrv(), suc = getSuc(), start = slotStart(state.fecha, state.hora), end = new Date(start.getTime() + srv.min * 60000);
    const f = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    return "https://calendar.google.com/calendar/render?action=TEMPLATE"
      + "&text=" + encodeURIComponent(D.nombre + " — " + srv.nombre)
      + "&dates=" + f(start) + "/" + f(end)
      + "&location=" + encodeURIComponent(suc.nombre + ", " + suc.direccion);
  }

  // Mensajes de WhatsApp del turno reservado (al número de la barbería).
  const mensajeTurno = (r) => `Hola! Reservé un turno: ${r.turno.servicio} el ${r.turno.dia} a las ${r.turno.hora}. Código ${r.codigo}. Link para cancelar: ${r.cancelarUrl}`;
  const mensajeCancelar = (r) => `Hola, quiero cancelar mi turno ${r.codigo} del ${r.turno.dia} a las ${r.turno.hora}`;

  /* Paso 5: listo */
  function renderDone() {
    const srv = getSrv(), pro = finalPro(), suc = getSuc();
    if (API && state.reserva) return renderReservado(srv, pro, suc, state.reserva);
    body.innerHTML = `
      <div class="done">
        <div class="done-icon">✓</div>
        ${API ? `<h3>Te esperamos, ${esc(state.nombre.trim().split(" ")[0])}.</h3>
        <p>Tu turno ya quedó agendado.</p>` : `<h3>Listo, ${esc(state.nombre.trim())}.</h3>
        <p>Se abrió WhatsApp con tu pedido: tocá Enviar y te confirmamos el turno</p>`}
        <div class="ticket">
          <div class="ticket-head">${avatar(pro)}<div><p class="eyebrow" style="margin-bottom:6px">${esc(suc.nombre)}</p><h3>${esc(srv.nombre)}</h3></div></div>
          <div class="ticket-row"><span>Día</span><b>${fmtFechaLarga(state.fecha)}</b></div>
          <div class="ticket-row"><span>Hora</span><b>${state.hora} hs · ${srv.min} min</b></div>
          <div class="ticket-row"><span>Barbero</span><b>${esc(pro.nombre)}</b></div>
          <div class="ticket-row"><span>Dirección</span><b>${esc(suc.direccion)}</b></div>
          <div class="ticket-row ticket-total"><span>Total</span><b>${money(priceOf(srv))}</b></div>
        </div>
        <div class="actions">${API ? `
          <a class="btn btn-gold" href="${waLink(mensajeWA())}" target="_blank" rel="noopener">Avisar por WhatsApp</a>
          <a class="btn btn-ghost" href="${gcalLink()}" target="_blank" rel="noopener">Agregar a mi Google Calendar</a>
          <a class="btn btn-ghost" href="${suc.mapa}" target="_blank" rel="noopener">Cómo llegar</a>` : `
          <a class="btn btn-gold" id="wa-again" href="${waLink(mensajeWA())}" target="_blank" rel="noopener">Abrir WhatsApp de nuevo</a>
          <button class="btn btn-ghost" id="cambiar">Cambiar algo</button>`}
        </div>
      </div>`;
    // "Cambiar algo": vuelve a la reserva con todo lo elegido, para modificar lo que haga falta
    const cambiar = $("#cambiar");
    if (cambiar) cambiar.addEventListener("click", () => { state.step = 1; render(); });
  }

  // Turno reservado en el sistema: código, link para cancelar y WhatsApp.
  function renderReservado(srv, pro, suc, r) {
    body.innerHTML = `
      <div class="done">
        <div class="done-icon">✓</div>
        <h3>Te esperamos, ${esc(state.nombre.trim().split(" ")[0])}.</h3>
        <p>Tu turno quedó reservado. Guardá el código y el link para cancelar.</p>
        <div class="code-box"><span>Código de turno</span><b id="codigo-turno">${esc(r.codigo)}</b></div>
        <div class="ticket">
          <div class="ticket-head">${avatar(pro)}<div><p class="eyebrow" style="margin-bottom:6px">${esc(suc.nombre)}</p><h3>${esc(srv.nombre)}</h3></div></div>
          <div class="ticket-row"><span>Día</span><b>${fmtFechaLarga(state.fecha)}</b></div>
          <div class="ticket-row"><span>Hora</span><b>${state.hora} hs · ${srv.min} min</b></div>
          <div class="ticket-row"><span>Barbero</span><b>${esc(pro.nombre)}</b></div>
          <div class="ticket-row"><span>Dirección</span><b>${esc(suc.direccion)}</b></div>
          <div class="ticket-row ticket-total"><span>Total</span><b>${money(priceOf(srv))}</b></div>
        </div>
        <div class="cancel-box">
          <span>Link para cancelar (hasta ${esc(String(r.turno.plazoCancelacionHoras))} horas antes)</span>
          <a id="link-cancelar" href="${esc(r.cancelarUrl)}" target="_blank" rel="noopener">${esc(r.cancelarUrl)}</a>
          <button class="btn btn-ghost btn-sm" id="copiar-link" type="button">Copiar link</button>
        </div>
        <div class="actions">
          <a class="btn btn-gold" id="wa-turno" href="${waLink(mensajeTurno(r))}" target="_blank" rel="noopener">Recibir mi turno por WhatsApp</a>
          <a class="btn btn-ghost" href="${gcalLink()}" target="_blank" rel="noopener">Agregar a mi Google Calendar</a>
          <a class="btn btn-ghost" href="${suc.mapa}" target="_blank" rel="noopener">Cómo llegar</a>
        </div>
        <p class="note late-cancel">¿Ya pasó el plazo para cancelar? <a id="wa-cancelar" href="${waLink(mensajeCancelar(r))}" target="_blank" rel="noopener">Cancelar por WhatsApp</a></p>
      </div>`;
    $("#copiar-link").addEventListener("click", async () => {
      const b = $("#copiar-link");
      try { await navigator.clipboard.writeText(r.cancelarUrl); b.textContent = "¡Copiado!"; }
      catch (e) { const sel = getSelection(), rg = document.createRange(); rg.selectNodeContents($("#link-cancelar")); sel.removeAllRanges(); sel.addRange(rg); b.textContent = "Seleccionado: copialo"; }
    });
  }
})();
