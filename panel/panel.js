// Panel de la barbería: /panel/
// Ver los turnos de los próximos días (con nombre y WhatsApp del cliente), ver quién canceló
// y cancelar turnos sin plazo. Entra con la clave del panel (secret PANEL_CLAVE en Supabase).
// La clave se guarda solo en este celular/compu; nunca está escrita en la página.
(function () {
  "use strict";
  var D = window.CUTMAN || window.NEGOCIO;
  var main = document.getElementById("panel");
  var API = ((D && D.reservas && D.reservas.funcionesUrl) || "").trim().replace(/\/$/, "");
  var LLAVE = "cutman-panel-clave";
  var DIAS = 14;
  var st = { clave: "", datos: null, dia: null, suc: "todas", cargando: false, abierto: null, recien: {} };

  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var leer = function () { try { return localStorage.getItem(LLAVE) || sessionStorage.getItem(LLAVE) || ""; } catch (_) { return ""; } };
  var guardar = function (clave, recordar) {
    try { localStorage.removeItem(LLAVE); sessionStorage.removeItem(LLAVE); (recordar ? localStorage : sessionStorage).setItem(LLAVE, clave); } catch (_) {}
  };
  var olvidar = function () { try { localStorage.removeItem(LLAVE); sessionStorage.removeItem(LLAVE); } catch (_) {} };
  var sitio = location.href.replace(/\/panel\/.*$/, "/");

  function pedir(cuerpo) {
    return fetch(API + "/panel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ clave: st.clave }, cuerpo)) })
      .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
  }

  /* ------------------------------ entrar ------------------------------ */
  function login(aviso) {
    main.innerHTML =
      '<p class="eyebrow">Barbería</p><h1>Panel de turnos</h1>' +
      '<p class="lead">Acá ves todos los turnos, quién canceló y podés cancelar un turno cuando haga falta.</p>' +
      (aviso ? '<p class="alert" id="login-error">' + esc(aviso) + "</p>" : "") +
      '<form id="login" class="pn-login" novalidate>' +
      '<label class="field"><span>Clave del panel</span><input id="in-clave" type="password" autocomplete="current-password" required></label>' +
      '<label class="check"><input type="checkbox" id="in-recordar" checked><span>Recordar en este celular (no lo marques en una compu compartida)</span></label>' +
      '<div class="actions"><button class="btn btn-gold" id="btn-entrar" type="submit">Entrar</button></div></form>';
    document.getElementById("login").addEventListener("submit", function (e) {
      e.preventDefault();
      var clave = document.getElementById("in-clave").value.trim();
      if (!clave) return login("Escribí la clave.");
      var b = document.getElementById("btn-entrar"); b.disabled = true; b.textContent = "Entrando…";
      st.clave = clave;
      pedir({ accion: "entrar" }).then(function (j) {
        if (!j.ok) { st.clave = ""; return login(j.mensaje || "No se pudo entrar."); }
        guardar(clave, document.getElementById("in-recordar").checked);
        cargar();
      }).catch(function () { st.clave = ""; login("No pudimos conectarnos. Revisá internet y probá de nuevo."); });
    });
  }

  function salir() { olvidar(); st.clave = ""; st.datos = null; login(); }

  /* ------------------------------ cargar ------------------------------ */
  function cargar(silencioso) {
    if (st.cargando) return;
    st.cargando = true;
    var btn = document.getElementById("pn-actualizar");
    if (btn) { btn.disabled = true; btn.textContent = "Actualizando…"; }
    pedir({ accion: "listar", desde: null, dias: DIAS }).then(function (j) {
      st.cargando = false;
      if (j._status === 401) { olvidar(); st.clave = ""; return login("La clave cambió o no es correcta. Volvé a entrar."); }
      if (!j.ok) return silencioso ? pintar() : problema(j.mensaje || "No pudimos traer los turnos.");
      st.datos = j; st.actualizado = new Date();
      if (!st.dia || st.dia < j.hoy) st.dia = j.hoy;
      pintar();
    }).catch(function () {
      st.cargando = false;
      if (silencioso && st.datos) return pintar("Sin conexión: mostrando lo último que se cargó.");
      problema("No pudimos conectarnos. Revisá internet y probá de nuevo.");
    });
  }

  function problema(msg) {
    main.innerHTML = '<p class="eyebrow">Barbería</p><h1>Panel de turnos</h1><p class="alert">' + esc(msg) + "</p>" +
      '<div class="actions"><button class="btn btn-gold" id="pn-reintentar" type="button">Probar de nuevo</button>' +
      '<button class="btn btn-ghost" id="pn-salir" type="button">Salir</button></div>';
    document.getElementById("pn-reintentar").addEventListener("click", function () { cargar(); });
    document.getElementById("pn-salir").addEventListener("click", salir);
  }

  /* ------------------------------ pintar ------------------------------ */
  var DSEM = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  function sumar(fecha, n) { var d = new Date(fecha + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function etiquetaDia(fecha, hoy) {
    if (fecha === hoy) return "Hoy";
    if (fecha === sumar(hoy, 1)) return "Mañana";
    var d = new Date(fecha + "T12:00:00Z");
    return DSEM[d.getUTCDay()] + " " + fecha.slice(8, 10) + "/" + fecha.slice(5, 7);
  }
  function hace(iso) {
    var min = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (min < 1) return "recién";
    if (min < 60) return "hace " + min + " min";
    var h = Math.round(min / 60);
    return h < 24 ? "hace " + h + " h" : "hace " + Math.round(h / 24) + " d";
  }
  var QUIEN = { cliente: "Canceló el cliente", barberia: "Cancelado por la barbería", calendario: "Borrado del Google Calendar" };
  var filtroSuc = function (t) { return st.suc === "todas" || t.sucursalId === st.suc; };

  function waCliente(t) {
    var nombre = String(t.nombre || "").split(" ")[0];
    var msg = "Hola " + nombre + ", te escribimos de " + String(D.nombre).replace(/\.$/, "") + ". Tuvimos que cancelar tu turno del " + t.dia + " a las " + t.hora +
      " hs. Disculpá las molestias. Si querés, podés reservar otro horario acá: " + sitio;
    return "https://wa.me/" + t.whatsapp + "?text=" + encodeURIComponent(msg);
  }

  function tarjeta(t) {
    var ahora = Date.now();
    var paso = Date.parse(t.fecha + "T" + t.horaFin + ":00-03:00") < ahora;
    var cancelado = t.estado === "cancelado";
    var abierto = st.abierto === t.id;
    var acciones = "";
    if (!cancelado && !paso && !abierto) {
      acciones = '<a class="btn btn-ghost btn-sm" href="https://wa.me/' + esc(t.whatsapp) + '" target="_blank" rel="noopener">WhatsApp</a>' +
        '<button class="btn btn-ghost btn-sm pn-cancelar" type="button" data-id="' + esc(t.id) + '">Cancelar</button>';
    } else if (!cancelado && abierto) {
      acciones = '<p class="pn-confirmar">¿Cancelar el turno de ' + esc(t.nombre.split(" ")[0]) + " (" + esc(t.dia) + " " + esc(t.hora) + ")? El horario queda libre en la página.</p>" +
        '<button class="btn btn-gold btn-sm pn-si" type="button" data-id="' + esc(t.id) + '">Sí, cancelar</button>' +
        '<button class="btn btn-ghost btn-sm pn-no" type="button">No</button>';
    } else if (cancelado && t.canceladoPor === "barberia" && !paso) {
      acciones = '<a class="btn ' + (st.recien[t.id] ? "btn-gold" : "btn-ghost") + ' btn-sm" href="' + esc(waCliente(t)) + '" target="_blank" rel="noopener">Avisarle por WhatsApp</a>';
    }
    return '<article class="pn-turno' + (cancelado ? " es-cancelado" : "") + (paso ? " es-pasado" : "") + '" data-codigo="' + esc(t.codigo) + '">' +
      '<div class="pn-hora"><b>' + esc(t.hora) + "</b><span>" + esc(t.horaFin) + "</span></div>" +
      '<div class="pn-info"><h3>' + esc(t.nombre) + "</h3>" +
      "<p>" + esc(t.servicio) + "</p>" +
      '<p class="pn-meta">' + esc(t.barbero) + " · " + esc(t.sucursal) + " · Código " + esc(t.codigo) + "</p>" +
      (t.nota ? '<p class="pn-nota">“' + esc(t.nota) + "”</p>" : "") +
      (cancelado ? '<p class="pn-estado-turno">' + esc(QUIEN[t.canceladoPor] || "Cancelado") + (t.canceladoAt ? " · " + esc(hace(t.canceladoAt)) : "") + "</p>" : "") +
      (paso && !cancelado ? '<p class="pn-estado-turno pn-ok">Ya pasó</p>' : "") +
      "</div>" +
      (acciones ? '<div class="pn-acc">' + acciones + "</div>" : "") +
      "</article>";
  }

  function pintar(aviso) {
    var j = st.datos; if (!j) return;
    var turnos = j.turnos.filter(filtroSuc);
    var delDia = turnos.filter(function (t) { return t.fecha === st.dia; });
    var conf = delDia.filter(function (t) { return t.estado === "confirmado"; });
    var canc = delDia.filter(function (t) { return t.estado === "cancelado"; });
    var recientes = j.cancelaciones.filter(function (t) { return t.canceladoPor !== "barberia" && filtroSuc(t); });

    var dias = "";
    for (var i = 0; i < DIAS; i++) {
      var f = sumar(j.hoy, i);
      var n = turnos.filter(function (t) { return t.fecha === f && t.estado === "confirmado"; }).length;
      dias += '<button class="chip" role="tab" type="button" data-dia="' + f + '" aria-selected="' + (f === st.dia) + '">' +
        esc(etiquetaDia(f, j.hoy)) + (n ? ' <span class="pn-n">' + n + "</span>" : "") + "</button>";
    }
    var sucs = '<button class="chip" type="button" data-suc="todas" aria-selected="' + (st.suc === "todas") + '">Todas</button>' +
      D.sucursales.map(function (s) { return '<button class="chip" type="button" data-suc="' + esc(s.id) + '" aria-selected="' + (st.suc === s.id) + '">' + esc(s.nombre) + "</button>"; }).join("");

    var hora = st.actualizado ? ("0" + st.actualizado.getHours()).slice(-2) + ":" + ("0" + st.actualizado.getMinutes()).slice(-2) : "";
    main.innerHTML =
      '<div class="pn-head"><div><p class="eyebrow">Barbería</p><h1>Turnos</h1></div>' +
      '<div class="pn-tools"><button class="btn btn-ghost btn-sm" id="pn-actualizar" type="button">Actualizar</button>' +
      '<button class="btn btn-ghost btn-sm" id="pn-salir" type="button">Salir</button></div></div>' +
      '<p class="pn-sub">Actualizado ' + esc(hora) + " · se actualiza solo cada minuto" +
      (j.calendario ? "" : ' · <span class="pn-warn">Google Calendar no respondió: se muestran los turnos de la página</span>') + "</p>" +
      (aviso ? '<p class="alert">' + esc(aviso) + "</p>" : "") +
      (recientes.length ?
        '<section class="pn-avisos" aria-label="Cancelaciones recientes"><p class="pn-avisos-title">Cancelaciones de los últimos 3 días</p><ul>' +
        recientes.map(function (t) {
          return "<li><b>" + esc(t.nombre) + "</b> · " + esc(t.dia) + " " + esc(t.hora) + " hs · " + esc(t.barbero) +
            ' <span class="pn-quien">' + esc(QUIEN[t.canceladoPor] || "") + " · " + esc(hace(t.canceladoAt)) + "</span></li>";
        }).join("") + "</ul></section>" : "") +
      '<div class="chips pn-dias" role="tablist" aria-label="Día">' + dias + "</div>" +
      (D.sucursales.length > 1 ? '<div class="chips pn-sucs" aria-label="Sucursal">' + sucs + "</div>" : "") +
      '<p class="pn-resumen">' + esc(etiquetaDia(st.dia, j.hoy)) + ": " + conf.length + (conf.length === 1 ? " turno" : " turnos") +
      (canc.length ? " · " + canc.length + (canc.length === 1 ? " cancelado" : " cancelados") : "") + "</p>" +
      '<div class="pn-lista">' + (delDia.length ? delDia.map(tarjeta).join("") : '<p class="empty">No hay turnos reservados por la página para este día.</p>') + "</div>";

    document.getElementById("pn-actualizar").addEventListener("click", function () { cargar(); });
    document.getElementById("pn-salir").addEventListener("click", salir);
    main.querySelectorAll("[data-dia]").forEach(function (b) { b.addEventListener("click", function () { st.dia = b.getAttribute("data-dia"); st.abierto = null; pintar(); }); });
    main.querySelectorAll("[data-suc]").forEach(function (b) { b.addEventListener("click", function () { st.suc = b.getAttribute("data-suc"); pintar(); }); });
    main.querySelectorAll(".pn-cancelar").forEach(function (b) { b.addEventListener("click", function () { st.abierto = b.getAttribute("data-id"); pintar(); }); });
    main.querySelectorAll(".pn-no").forEach(function (b) { b.addEventListener("click", function () { st.abierto = null; pintar(); }); });
    main.querySelectorAll(".pn-si").forEach(function (b) { b.addEventListener("click", function () { cancelar(b); }); });
    var sel = main.querySelector('.pn-dias [aria-selected="true"]');
    if (sel && sel.scrollIntoView) try { sel.scrollIntoView({ block: "nearest", inline: "center" }); } catch (_) {}
  }

  function cancelar(boton) {
    var id = boton.getAttribute("data-id");
    boton.disabled = true; boton.textContent = "Cancelando…";
    pedir({ accion: "cancelar", id: id }).then(function (j) {
      if (j._status === 401) { olvidar(); st.clave = ""; return login("Volvé a entrar con la clave."); }
      st.abierto = null;
      if (!j.ok) return pintar(j.mensaje || "No se pudo cancelar el turno.");
      st.datos.turnos.forEach(function (t) {
        if (t.id === id && t.estado === "confirmado") { t.estado = "cancelado"; t.canceladoPor = "barberia"; t.canceladoAt = new Date().toISOString(); }
      });
      st.recien[id] = true;
      pintar("Turno cancelado. El horario ya quedó libre en la página. Avisale al cliente con el botón de WhatsApp.");
    }).catch(function () { st.abierto = null; pintar("No pudimos conectarnos. El turno NO se canceló: probá de nuevo."); });
  }

  /* ------------------------------ arranque ------------------------------ */
  if (!D) return;
  if (!API) {
    main.innerHTML = '<p class="eyebrow">Barbería</p><h1>Panel de turnos</h1>' +
      '<p class="lead">El sistema de turnos online todavía no está conectado. Por ahora los pedidos llegan por WhatsApp.</p>';
    return;
  }
  st.clave = leer();
  if (st.clave) cargar(); else login();
  setInterval(function () { if (st.clave && st.datos && !st.abierto && document.visibilityState !== "hidden") cargar(true); }, 60000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && st.clave && st.datos && !st.abierto) cargar(true); });
})();
