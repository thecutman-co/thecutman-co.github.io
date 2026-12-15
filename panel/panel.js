// Panel de la barbería: /panel/
// Agenda del día dividida por barbero, cargar turnos y sobreturnos (por ejemplo los que llegan
// por teléfono o en persona), bloquear horarios, ver quién canceló y cancelar turnos sin plazo. Entra con la clave del panel (secret PANEL_CLAVE en Supabase).
// La clave se guarda solo en este celular/compu; nunca está escrita en la página.
(function () {
  "use strict";
  var D = window.CUTMAN || window.NEGOCIO;
  var main = document.getElementById("panel");
  var API = ((D && D.reservas && D.reservas.funcionesUrl) || "").trim().replace(/\/$/, "");
  var LLAVE = "cutman-panel-clave";
  var DIAS = 14;
  var st = { clave: "", datos: null, dia: null, suc: "todas", cargando: false, abierto: null, recien: {}, vista: "agenda", hoja: null };
  try { st.vista = { lista: "lista", numeros: "numeros" }[localStorage.getItem("cutman-panel-vista")] || "agenda"; } catch (_) {}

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
      '<p class="lead">Acá ves la agenda de cada barbero, cargás turnos y sobreturnos, bloqueás horarios y cancelás cuando haga falta.</p>' +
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
      if (!silencioso) st.stats = null;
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
      acciones = (t.whatsapp ? '<a class="btn btn-ghost btn-sm" href="https://wa.me/' + esc(t.whatsapp) + '" target="_blank" rel="noopener">WhatsApp</a>' : "") +
        '<button class="btn btn-ghost btn-sm pn-cancelar" type="button" data-id="' + esc(t.id) + '">Cancelar</button>';
    } else if (!cancelado && abierto) {
      acciones = '<p class="pn-confirmar">¿Cancelar el turno de ' + esc(t.nombre.split(" ")[0]) + " (" + esc(t.dia) + " " + esc(t.hora) + ")? El horario queda libre en la página.</p>" +
        '<button class="btn btn-gold btn-sm pn-si" type="button" data-id="' + esc(t.id) + '">Sí, cancelar</button>' +
        '<button class="btn btn-ghost btn-sm pn-no" type="button">No</button>';
    } else if (cancelado && t.canceladoPor === "barberia" && !paso && t.whatsapp) {
      acciones = '<a class="btn ' + (st.recien[t.id] ? "btn-gold" : "btn-ghost") + ' btn-sm" href="' + esc(waCliente(t)) + '" target="_blank" rel="noopener">Avisarle por WhatsApp</a>';
    }
    return '<article class="pn-turno' + (cancelado ? " es-cancelado" : "") + (paso ? " es-pasado" : "") + '" data-codigo="' + esc(t.codigo) + '">' +
      '<div class="pn-hora"><b>' + esc(t.hora) + "</b><span>" + esc(t.horaFin) + "</span></div>" +
      '<div class="pn-info"><h3>' + esc(t.nombre) + "</h3>" +
      "<p>" + esc(t.servicio) + "</p>" +
      '<p class="pn-meta">' + esc(t.barbero) + " · " + esc(t.sucursal) + " · Código " + esc(t.codigo) +
      (t.sobreturno ? ' · <span class="pn-tag">Sobreturno</span>' : "") + (t.origen === "panel" ? " · Cargado en el panel" : "") + "</p>" +
      (t.nota ? '<p class="pn-nota">“' + esc(t.nota) + "”</p>" : "") +
      (cancelado ? '<p class="pn-estado-turno">' + esc(QUIEN[t.canceladoPor] || "Cancelado") + (t.canceladoAt ? " · " + esc(hace(t.canceladoAt)) : "") + "</p>" : "") +
      (paso && !cancelado ? '<p class="pn-estado-turno pn-ok">Ya pasó</p>' : "") +
      "</div>" +
      (acciones ? '<div class="pn-acc">' + acciones + "</div>" : "") +
      "</article>";
  }

  function pintar(aviso) {
    var j = st.datos; if (!j) return;
    main.classList.toggle("es-agenda", st.vista === "agenda");
    main.classList.toggle("es-numeros", st.vista === "numeros");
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
      '<p class="pn-sub">Actualizado ' + esc(hora) + " · se actualiza solo cada 30 segundos" +
      (j.calendario ? "" : ' · <span class="pn-warn">Google Calendar no respondió: se muestran los turnos de la página</span>') + "</p>" +
      (aviso ? '<p class="alert">' + esc(aviso) + "</p>" : "") +
      (recientes.length ?
        '<section class="pn-avisos' + (st.verCanc ? " es-abierto" : "") + '" aria-label="Cancelaciones recientes"><p class="pn-avisos-title">Cancelaciones de los últimos 3 días · ' + recientes.length + "</p><ul>" +
        recientes.slice(0, st.verCanc ? 300 : 3).map(function (t) {
          return "<li><b>" + esc(t.nombre) + "</b> · " + esc(t.dia) + " " + esc(t.hora) + " hs · " + esc(t.barbero) +
            ' <span class="pn-quien">' + esc(QUIEN[t.canceladoPor] || "") + " · " + esc(hace(t.canceladoAt)) + "</span></li>";
        }).join("") + "</ul>" +
        (recientes.length > 3 ? '<button class="pn-mas" type="button" id="pn-ver-canc">' + (st.verCanc ? "Ver menos" : "Ver las " + recientes.length) + "</button>" : "") +
        "</section>" : "") +
      '<div class="pn-barra"><div class="pn-vistas" role="tablist" aria-label="Vista">' +
      '<button type="button" role="tab" data-vista="agenda" aria-selected="' + (st.vista === "agenda") + '">Agenda</button>' +
      '<button type="button" role="tab" data-vista="lista" aria-selected="' + (st.vista === "lista") + '">Lista</button>' +
      '<button type="button" role="tab" data-vista="numeros" aria-selected="' + (st.vista === "numeros") + '">Números</button></div>' +
      '<div class="pn-crear"><button class="btn btn-gold btn-sm" id="pn-nuevo" type="button">+ Turno</button>' +
      '<button class="btn btn-ghost btn-sm" id="pn-bloquear" type="button">Bloquear horario</button></div></div>' +
      (st.vista === "numeros" ? numeros() :
      '<div class="chips pn-dias" role="tablist" aria-label="Día">' + dias + "</div>" +
      (D.sucursales.length > 1 ? '<div class="chips pn-sucs" aria-label="Sucursal">' + sucs + "</div>" : "") +
      (st.vista === "agenda" ? agenda(delDia) : '<p class="pn-resumen">' + esc(etiquetaDia(st.dia, j.hoy)) + ": " + conf.length + (conf.length === 1 ? " turno" : " turnos") +
      (canc.length ? " · " + canc.length + (canc.length === 1 ? " cancelado" : " cancelados") : "") + "</p>" +
      '<div class="pn-lista">' + (delDia.length ? delDia.map(tarjeta).join("") : '<p class="empty">No hay turnos para este día.</p>') + "</div>"));

    document.getElementById("pn-actualizar").addEventListener("click", function () { cargar(); });
    document.getElementById("pn-salir").addEventListener("click", salir);
    main.querySelectorAll("[data-dia]").forEach(function (b) { b.addEventListener("click", function () { st.dia = b.getAttribute("data-dia"); st.abierto = null; pintar(); }); });
    main.querySelectorAll("[data-suc]").forEach(function (b) { b.addEventListener("click", function () { st.suc = b.getAttribute("data-suc"); pintar(); }); });
    main.querySelectorAll(".pn-cancelar").forEach(function (b) { b.addEventListener("click", function () { st.abierto = b.getAttribute("data-id"); pintar(); }); });
    main.querySelectorAll(".pn-no").forEach(function (b) { b.addEventListener("click", function () { st.abierto = null; pintar(); }); });
    main.querySelectorAll(".pn-si").forEach(function (b) { b.addEventListener("click", function () { cancelar(b); }); });
    main.querySelectorAll("[data-vista]").forEach(function (b) {
      b.addEventListener("click", function () {
        st.vista = b.getAttribute("data-vista"); st.abierto = null;
        try { localStorage.setItem("cutman-panel-vista", st.vista); } catch (_) {}
        pintar();
      });
    });
    var vc = document.getElementById("pn-ver-canc");
    if (vc) vc.addEventListener("click", function () { st.verCanc = !st.verCanc; pintar(); });
    document.getElementById("pn-nuevo").addEventListener("click", function () { hojaTurno({}); });
    document.getElementById("pn-bloquear").addEventListener("click", function () { hojaBloqueo({}); });
    if (st.vista === "agenda") eventosAgenda();
    if (st.vista === "numeros" && !st.stats && !st.cargandoStats) cargarNumeros();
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
      if (j.resultado !== "ya_cancelado") st.recien[id] = true;
      sincronizar();
      if (j.resultado === "ya_cancelado") return pintar("Ese turno ya lo había cancelado otra persona. El horario está libre.");
      var tc = st.datos.turnos.filter(function (t) { return t.id === id; })[0];
      pintar("Turno cancelado. El horario ya quedó libre en la página." + (tc && tc.whatsapp ? " Avisale al cliente con el botón de WhatsApp." : ""));
    }).catch(function () { st.abierto = null; pintar("No pudimos conectarnos. El turno NO se canceló: probá de nuevo."); });
  }

  /* ------------------------------ agenda ------------------------------ */
  // Vista tipo grilla: una columna por barbero y una fila cada media hora. Diseño y código propios.
  var PX = 56;          // alto de cada media hora, en píxeles
  var aMin = function (hhmm) { var p = String(hhmm).split(":"); return (+p[0]) * 60 + (+p[1] || 0); };
  var aHora = function (m) { m = Math.max(0, Math.min(1439, m)); return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + (m % 60)).slice(-2); };
  // Argentina no tiene horario de verano: siempre UTC−3.
  var enAR = function (iso) { var d = new Date(Date.parse(iso) - 3 * 3600000).toISOString(); return { fecha: d.slice(0, 10), min: aMin(d.slice(11, 16)) }; };
  var dow = function (fecha) { return new Date(fecha + "T12:00:00Z").getUTCDay(); };
  var horarioPro = function (p, fecha) { var h = (p.horarios || D.horarios)[dow(fecha)]; return h || null; };
  var nombrePro = function (id) { var p = D.profesionales.filter(function (x) { return x.id === id; })[0]; return p ? p.nombre : id; };
  var nombreSuc = function (id) { var x = D.sucursales.filter(function (y) { return y.id === id; })[0]; return x ? x.nombre : id; };

  function columnas() {
    return D.profesionales.filter(function (p) { return st.suc === "todas" || p.sucursales.indexOf(st.suc) >= 0; });
  }

  /** Lo que ocupa a un barbero en el día: turnos, bloqueos y eventos de Google, en minutos desde 00:00. */
  function itemsDe(p, delDia) {
    var dia = st.dia, j = st.datos, it = [];
    delDia.forEach(function (t) {
      if (t.estado !== "confirmado" || t.barberoId !== p.id) return;
      it.push({ tipo: "turno", ini: aMin(t.hora), fin: aMin(t.horaFin) || 1440, t: t });
    });
    (j.bloqueos || []).forEach(function (b) {
      if (b.barberoId ? b.barberoId !== p.id : p.sucursales.indexOf(b.sucursalId) < 0) return;
      var a = enAR(b.inicio), z = enAR(b.fin);
      if (a.fecha > dia || z.fecha < dia || (z.fecha === dia && z.min === 0)) return;
      it.push({ tipo: "bloqueo", ini: a.fecha < dia ? 0 : a.min, fin: z.fecha > dia ? 1440 : z.min, b: b });
    });
    (j.eventosGoogle || []).forEach(function (e) {
      if (e.barberos.length && e.barberos.indexOf(p.id) < 0) return;
      var a = enAR(e.inicio), z = enAR(e.fin);
      if (a.fecha > dia || z.fecha < dia || (z.fecha === dia && z.min === 0)) return;
      it.push({ tipo: "google", ini: a.fecha < dia ? 0 : a.min, fin: z.fecha > dia ? 1440 : z.min, e: e });
    });
    it.sort(function (x, y) { return x.ini - y.ini || y.fin - x.fin; });
    // Carriles: si dos cosas se pisan (sobreturno), se muestran una al lado de la otra.
    var grupo = [], finGrupo = -1;
    var cerrar = function () { grupo.forEach(function (x) { x.carriles = grupo.carriles; }); };
    it.forEach(function (x) {
      if (x.ini >= finGrupo) { if (grupo.length) cerrar(); grupo = []; grupo.carriles = 0; finGrupo = -1; }
      var usados = grupo.filter(function (y) { return y.fin > x.ini; }).map(function (y) { return y.carril; });
      var c = 0; while (usados.indexOf(c) >= 0) c++;
      x.carril = c; grupo.push(x); grupo.carriles = Math.max(grupo.carriles, c + 1); finGrupo = Math.max(finGrupo, x.fin);
    });
    if (grupo.length) cerrar();
    return it;
  }

  function agenda(delDia) {
    var pros = columnas(), dia = st.dia;
    if (!pros.length) return '<p class="empty">No hay barberos en esta sucursal.</p>';
    var cols = pros.map(function (p) { return { p: p, h: horarioPro(p, dia), it: itemsDe(p, delDia) }; });
    // Rango de horas a mostrar: el horario del local ese día, estirado si hay algo antes o después.
    var desde = 24 * 60, hasta = 0;
    cols.forEach(function (c) {
      if (c.h) { desde = Math.min(desde, c.h[0] * 60); hasta = Math.max(hasta, c.h[1] * 60); }
      c.it.forEach(function (x) { if (x.fin - x.ini < 1440) { desde = Math.min(desde, x.ini); hasta = Math.max(hasta, x.fin); } });
    });
    var cerrado = hasta === 0;
    if (cerrado) { desde = 10 * 60; hasta = 20 * 60; }
    desde = Math.floor(desde / 60) * 60; hasta = Math.ceil(hasta / 60) * 60;
    var alto = (hasta - desde) / 30 * PX, y = function (m) { return (Math.max(desde, Math.min(hasta, m)) - desde) / 30 * PX; };

    var horas = "";
    for (var m = desde; m < hasta; m += 30) horas += '<div class="ag-h' + (m % 60 ? " ag-h-media" : "") + '" style="height:' + PX + 'px"><span>' + aHora(m) + "</span></div>";

    var ahora = null;
    if (dia === st.datos.hoy) { var n = enAR(new Date().toISOString()); if (n.min >= desde && n.min <= hasta) ahora = y(n.min); }

    var cuerpo = cols.map(function (c) {
      var fuera = "";
      if (!c.h) fuera = '<div class="ag-fuera" style="top:0;height:' + alto + 'px"></div>';
      else {
        if (c.h[0] * 60 > desde) fuera += '<div class="ag-fuera" style="top:0;height:' + y(c.h[0] * 60) + 'px"></div>';
        if (c.h[1] * 60 < hasta) fuera += '<div class="ag-fuera" style="top:' + y(c.h[1] * 60) + "px;height:" + (alto - y(c.h[1] * 60)) + 'px"></div>';
      }
      var bloques = c.it.map(function (x) {
        var top = y(x.ini), h = Math.max(y(x.fin) - top, 22), ancho = 100 / x.carriles;
        var pos = 'style="top:' + top + "px;height:" + (h - 2) + "px;left:calc(" + (x.carril * ancho) + "% + 3px);width:calc(" + ancho + '% - 6px)"';
        var chico = h < 50 ? " es-chico" : "";
        if (x.tipo === "turno") {
          var t = x.t, paso = Date.parse(t.fecha + "T" + t.horaFin + ":00-03:00") < Date.now();
          return '<button type="button" class="ag-item ag-turno' + (t.sobreturno ? " es-sobre" : "") + (paso ? " es-pasado" : "") + chico + '" data-turno="' + esc(t.id) + '" ' + pos +
            ' aria-label="' + esc(t.hora + " " + t.nombre + " con " + t.barbero) + '">' +
            "<b>" + esc(t.hora) + " " + esc(t.nombre) + "</b><span>" + (t.sobreturno ? "Sobreturno · " : "") + esc(t.servicio) + "</span></button>";
        }
        if (x.tipo === "bloqueo") {
          return '<button type="button" class="ag-item ag-bloqueo' + chico + '" data-bloqueo="' + esc(x.b.id) + '" ' + pos + ">" +
            "<b>Bloqueado</b><span>" + esc(x.b.motivo || (x.b.barberoId ? "" : "Toda la sucursal")) + "</span></button>";
        }
        return '<button type="button" class="ag-item ag-google' + chico + '" data-google="' + esc(x.e.inicio + "|" + x.e.titulo) + '" ' + pos + ">" +
          "<b>" + esc(x.e.titulo) + "</b><span>Google Calendar</span></button>";
      }).join("");
      return '<div class="ag-col" data-barbero="' + esc(c.p.id) + '" data-desde="' + desde + '" style="height:' + alto + 'px;background-size:100% ' + (PX * 2) + 'px">' +
        fuera + (ahora != null ? '<div class="ag-ahora" style="top:' + ahora + 'px"></div>' : "") + bloques + "</div>";
    }).join("");

    var cabeza = cols.map(function (c) {
      var n = c.it.filter(function (x) { return x.tipo === "turno"; }).length;
      return '<div class="ag-pro">' + (c.p.foto ? '<img src="../' + esc(c.p.foto) + '" alt="" loading="lazy">' : "") +
        "<div><b>" + esc(c.p.nombre) + "</b><span>" + (D.sucursales.length > 1 && st.suc === "todas" ? esc(nombreSuc(c.p.sucursales[0])) + " · " : "") +
        n + (n === 1 ? " turno" : " turnos") + (c.h ? "" : " · no trabaja") + "</span></div></div>";
    }).join("");

    var total = cols.reduce(function (a, c) { return a + c.it.filter(function (x) { return x.tipo === "turno"; }).length; }, 0);
    return '<p class="pn-resumen">' + esc(etiquetaDia(dia, st.datos.hoy)) + ": " + total + (total === 1 ? " turno" : " turnos") +
      (cerrado ? " · el local está cerrado este día" : "") + ' · <span class="pn-ayuda">Tocá un horario libre para cargar un turno.</span></p>' +
      '<div class="ag" style="--cols:' + cols.length + '">' +
      '<div class="ag-grid">' +
      '<div class="ag-esq"></div>' + cabeza +
      '<div class="ag-horas">' + horas + "</div>" + cuerpo +
      "</div></div>" +
      '<p class="ag-ref"><span class="ag-ref-turno"></span>Turno <span class="ag-ref-sobre"></span>Sobreturno <span class="ag-ref-bloqueo"></span>Bloqueado <span class="ag-ref-google"></span>Google Calendar <span class="ag-ref-fuera"></span>Fuera de horario</p>';
  }

  function eventosAgenda() {
    main.querySelectorAll(".ag-col").forEach(function (col) {
      col.addEventListener("click", function (e) {
        if (e.target !== col && !e.target.classList.contains("ag-fuera")) return;
        var r = col.getBoundingClientRect();
        var m = +col.getAttribute("data-desde") + Math.floor((e.clientY - r.top) / PX) * 30;
        var p = D.profesionales.filter(function (x) { return x.id === col.getAttribute("data-barbero"); })[0];
        hojaTurno({ barbero: p.id, sucursal: st.suc !== "todas" ? st.suc : p.sucursales[0], fecha: st.dia, hora: aHora(m) });
      });
    });
    main.querySelectorAll("[data-turno]").forEach(function (b) { b.addEventListener("click", function () { hojaDetalle(b.getAttribute("data-turno")); }); });
    main.querySelectorAll("[data-bloqueo]").forEach(function (b) { b.addEventListener("click", function () { hojaBloqueoDetalle(b.getAttribute("data-bloqueo")); }); });
    main.querySelectorAll("[data-google]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-google");
        var ev = st.datos.eventosGoogle.filter(function (e) { return e.inicio + "|" + e.titulo === k; })[0];
        if (!ev) return;
        var a = enAR(ev.inicio), z = enAR(ev.fin);
        abrirHoja("Evento de Google Calendar",
          '<p class="hj-grande">' + esc(ev.titulo) + "</p>" +
          "<p>" + (ev.todoElDia ? "Todo el día" : esc(aHora(a.min) + " a " + aHora(z.min))) + " · " +
          (ev.barberos.length ? esc(ev.barberos.map(nombrePro).join(", ")) : "Bloquea a todos los barberos") + "</p>" +
          '<p class="hj-nota">Se cargó directo en Google Calendar. Para cambiarlo o borrarlo, hacelo desde Google Calendar.</p>' +
          '<div class="hj-acc"><button class="btn btn-ghost" type="button" data-cerrar>Cerrar</button></div>');
      });
    });
    // Al volver a pintar se mantiene donde estaba; la primera vez muestra la hora actual.
    var g = main.querySelector(".ag");
    if (!g) return;
    var clave = st.dia + st.suc;
    if (st.scrollAgenda && st.scrollAgenda.k === clave) { g.scrollLeft = st.scrollAgenda.x; g.scrollTop = st.scrollAgenda.y; }
    else {
      var ahora = g.querySelector(".ag-ahora");
      g.scrollTop = ahora ? Math.max(0, parseFloat(ahora.style.top) - PX) : 0;
    }
    g.addEventListener("scroll", function () { st.scrollAgenda = { k: clave, x: g.scrollLeft, y: g.scrollTop }; }, { passive: true });
  }

  /** Después de un cambio, trae lo que hicieron las otras compus/celus (sin mostrar "Actualizando…"). */
  function sincronizar() { setTimeout(function () { cargar(true); }, 300); }
  function errorConfirmar(h, msg) {
    var c = h.querySelector(".hj-confirmar"); if (!c) return;
    var p = c.querySelector(".alert") || c.insertBefore(document.createElement("p"), c.firstChild);
    p.className = "alert"; p.textContent = msg;
  }

  /* ------------------------------ números ------------------------------ */
  var miles = function (n) { return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); };
  var MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  var DIAS_LARGOS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

  function cargarNumeros() {
    st.cargandoStats = true;
    pedir({ accion: "estadisticas" }).then(function (j) {
      st.cargandoStats = false;
      if (j._status === 401) { olvidar(); st.clave = ""; return login("Volvé a entrar con la clave."); }
      st.stats = j.ok ? j : { error: j.mensaje || "No pudimos traer los números." };
      if (st.vista === "numeros" && !st.hoja) pintar();
    }).catch(function () {
      st.cargandoStats = false; st.stats = { error: "No pudimos conectarnos. Tocá Actualizar para probar de nuevo." };
      if (st.vista === "numeros" && !st.hoja) pintar();
    });
  }

  /** Barras horizontales simples: [{ nombre, n }]. */
  function barras(filas, total) {
    var max = filas.reduce(function (m, f) { return Math.max(m, f.n); }, 0) || 1;
    return '<ul class="nm-barras">' + filas.map(function (f) {
      return '<li><span class="nm-et">' + esc(f.nombre) + '</span><span class="nm-pista"><span style="width:' + (f.n / max * 100).toFixed(1) + '%"></span></span>' +
        '<b>' + miles(f.n) + (total ? ' <small>' + Math.round(f.n / total * 100) + "%</small>" : "") + "</b></li>";
    }).join("") + "</ul>";
  }

  function numeros() {
    var e = st.stats;
    if (!e) return '<p class="empty"><span class="spinner"></span>Calculando…</p>';
    if (e.error) return '<p class="alert">' + esc(e.error) + "</p>";
    var total = e.turnosAnio || 0;
    var compara = "";
    if (e.turnosAnioPasadoHastaHoy) {
      var dif = Math.round(((e.turnosAnio - e.turnosAnioPasadoHastaHoy) / e.turnosAnioPasadoHastaHoy) * 100);
      compara = '<p class="nm-compara ' + (dif >= 0 ? "es-mas" : "es-menos") + '">' + (dif >= 0 ? "▲ " : "▼ ") + Math.abs(dif) + "% contra el mismo día de " + (e.anio - 1) + "</p>";
    }
    var mesActual = +e.hoy.slice(5, 7);
    var maxMes = Math.max.apply(null, e.porMes.concat([1]));
    var meses = '<div class="nm-meses" role="img" aria-label="Turnos por mes">' + e.porMes.map(function (n, i) {
      return '<div class="nm-mes' + (i + 1 === mesActual ? " es-actual" : "") + (i + 1 > mesActual ? " es-futuro" : "") + '">' +
        '<span class="nm-n">' + (n ? miles(n) : "") + '</span><span class="nm-col" style="height:' + (n / maxMes * 100).toFixed(1) + '%"></span>' +
        '<span class="nm-m">' + MESES[i] + "</span></div>";
    }).join("") + "</div>";
    var semana = [1, 2, 3, 4, 5, 6, 0].map(function (d) { return { nombre: DIAS_LARGOS[d], n: e.porDiaSemana[d] || 0 }; }).filter(function (x) { return x.n || x.nombre !== "Domingo"; });
    var horas = Object.keys(e.porHora || {}).map(Number).sort(function (a, b) { return a - b; }).map(function (h) { return { nombre: ("0" + h).slice(-2) + " hs", n: e.porHora[h] }; });
    var web = (e.porOrigen && e.porOrigen.web) || 0, panel = (e.porOrigen && e.porOrigen.panel) || 0;
    var dato = function (n, et) { return '<div class="nm-dato"><b>' + miles(n) + "</b><span>" + et + "</span></div>"; };

    return '<section class="nm">' +
      '<div class="nm-hero"><p class="eyebrow">Turnos en ' + e.anio + "</p>" +
      '<p class="nm-grande">' + miles(total) + "</p>" + compara +
      '<p class="nm-sub">' + miles(e.atendidosHastaHoy) + " ya atendidos · " + miles(total - e.atendidosHastaHoy) + " por venir" +
      (e.turnosAnioPasado ? " · " + (e.anio - 1) + ": " + miles(e.turnosAnioPasado) + " en todo el año" : "") + "</p></div>" +
      '<div class="nm-datos">' + dato(e.turnosHoy, "hoy") + dato(e.semana, "esta semana") + dato(e.mes, "este mes") +
      dato(e.clientes, "clientes distintos") + dato(e.clientesQueVolvieron, "volvieron más de una vez") + dato(e.cancelados, "cancelados") + "</div>" +
      '<div class="nm-card"><h2>Por mes</h2>' + meses + "</div>" +
      '<div class="nm-grilla">' +
      '<div class="nm-card"><h2>Por barbero</h2>' + barras(e.porBarbero, total) + "</div>" +
      (e.porSucursal.length > 1 ? '<div class="nm-card"><h2>Por sucursal</h2>' + barras(e.porSucursal, total) + "</div>" : "") +
      '<div class="nm-card"><h2>Servicios más pedidos</h2>' + barras(e.porServicio.slice(0, 6), total) + "</div>" +
      '<div class="nm-card"><h2>Días con más turnos</h2>' + barras(semana) + "</div>" +
      (horas.length ? '<div class="nm-card"><h2>Horarios con más turnos</h2>' + barras(horas) + "</div>" : "") +
      '<div class="nm-card"><h2>Cómo se reservaron</h2>' + barras([{ nombre: "Desde la página", n: web }, { nombre: "Cargados en el panel", n: panel }], total) +
      (e.sobreturnos ? '<p class="nm-nota">' + miles(e.sobreturnos) + (e.sobreturnos === 1 ? " sobreturno" : " sobreturnos") + " en el año.</p>" : "") + "</div>" +
      "</div>" +
      '<p class="nm-nota">Cuenta los turnos de este sistema (no incluye los de AgendaPro). Los cancelados no se suman al total. Se actualiza con el botón Actualizar.</p>' +
      "</section>";
  }

  /* --------------------------- hojas (ventanas) --------------------------- */
  var foco = null;
  function abrirHoja(titulo, html) {
    cerrarHoja(true);
    foco = document.activeElement;
    var h = document.createElement("div");
    h.className = "hj-fondo"; h.id = "hoja";
    h.innerHTML = '<div class="hj" role="dialog" aria-modal="true" aria-labelledby="hj-titulo">' +
      '<div class="hj-cab"><h2 id="hj-titulo">' + esc(titulo) + '</h2><button class="hj-x" type="button" data-cerrar aria-label="Cerrar">×</button></div>' +
      '<div class="hj-cuerpo">' + html + "</div></div>";
    document.body.appendChild(h);
    document.body.classList.add("con-hoja");
    st.hoja = true;
    h.addEventListener("click", function (e) { if (e.target === h || e.target.hasAttribute("data-cerrar")) cerrarHoja(); });
    var primero = h.querySelector("input, select, textarea, .hj-acc .btn");
    try { (primero || h.querySelector(".hj-x")).focus({ preventScroll: true }); } catch (_) {}
    return h;
  }
  function cerrarHoja(sinFoco) {
    var h = document.getElementById("hoja");
    if (!h) return;
    h.parentNode.removeChild(h);
    document.body.classList.remove("con-hoja");
    st.hoja = null;
    if (!sinFoco && foco && foco.focus) try { foco.focus({ preventScroll: true }); } catch (_) {}
  }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && st.hoja) cerrarHoja(); });

  var opciones = function (lista, valor) {
    return lista.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === valor ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("");
  };
  var campo = function (etq, control, extra) { return '<label class="field' + (extra || "") + '"><span>' + etq + "</span>" + control + "</label>"; };
  var errorHoja = function (h, msg) {
    var p = h.querySelector(".hj-error"); p.textContent = msg; p.hidden = !msg;
    if (msg && p.scrollIntoView) try { p.scrollIntoView({ block: "nearest" }); } catch (_) {}
  };
  function prosDe(suc) { return D.profesionales.filter(function (p) { return p.sucursales.indexOf(suc) >= 0; }); }

  function selectorSucursal(valor) {
    return D.sucursales.length > 1
      ? campo("Sucursal", '<select name="sucursal">' + opciones(D.sucursales.map(function (x) { return [x.id, x.nombre]; }), valor) + "</select>")
      : '<input type="hidden" name="sucursal" value="' + esc(D.sucursales[0].id) + '">';
  }

  /* ---- cargar un turno ---- */
  function hojaTurno(v) {
    var suc = v.sucursal || (st.suc !== "todas" ? st.suc : D.sucursales[0].id);
    var servicios = (D.categorias || []).map(function (c) {
      var hs = D.servicios.filter(function (x) { return x.cat === c.id; });
      return hs.length ? '<optgroup label="' + esc(c.nombre) + '">' + opciones(hs.map(function (x) { return [x.id, x.nombre + " (" + x.min + " min)"]; }), v.servicio) + "</optgroup>" : "";
    }).join("") || opciones(D.servicios.map(function (x) { return [x.id, x.nombre]; }), v.servicio);
    var h = abrirHoja("Cargar turno",
      '<form id="f-turno" novalidate>' +
      selectorSucursal(suc) +
      '<div class="hj-fila">' + campo("Barbero", '<select name="barbero"></select>') +
      campo("Servicio", '<select name="servicio">' + servicios + "</select>") + "</div>" +
      '<div class="hj-fila">' + campo("Día", '<input name="fecha" type="date" required value="' + esc(v.fecha || st.dia) + '">') +
      campo("Hora", '<input name="hora" type="time" step="300" required value="' + esc(v.hora || "") + '">') + "</div>" +
      campo("Nombre del cliente", '<input name="nombre" type="text" autocomplete="off" maxlength="80" required>') +
      campo("WhatsApp <em>(opcional)</em>", '<input name="telefono" type="tel" inputmode="tel" autocomplete="off" placeholder="11 2345 6789">') +
      campo("Comentario <em>(opcional)</em>", '<input name="nota" type="text" maxlength="300" autocomplete="off">') +
      '<p class="alert hj-error" hidden></p>' +
      '<div class="hj-sobre" hidden></div>' +
      '<div class="hj-acc"><button class="btn btn-gold" type="submit">Guardar turno</button>' +
      '<button class="btn btn-ghost" type="button" data-cerrar>Cancelar</button></div></form>');
    var f = h.querySelector("#f-turno");
    var llenarBarberos = function () {
      var s = f.sucursal.value, actual = f.barbero.value || v.barbero;
      f.barbero.innerHTML = opciones(prosDe(s).map(function (p) { return [p.id, p.nombre]; }), actual);
    };
    llenarBarberos();
    if (f.sucursal.tagName === "SELECT") f.sucursal.addEventListener("change", llenarBarberos);
    f.addEventListener("input", function () { errorHoja(h, ""); h.querySelector(".hj-sobre").hidden = true; });
    if (v.hora) try { f.nombre.focus({ preventScroll: true }); } catch (_) {}
    var enviar = function (sobreturno) {
      var datos = {
        accion: "crear", sucursal: f.sucursal.value, barbero: f.barbero.value, servicio: f.servicio.value,
        fecha: f.fecha.value, hora: f.hora.value, nombre: f.nombre.value.trim(), telefono: f.telefono.value.trim(), nota: f.nota.value.trim(), sobreturno: !!sobreturno,
      };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha) || !/^\d{2}:\d{2}$/.test(datos.hora)) return errorHoja(h, "Elegí el día y la hora.");
      if (datos.nombre.length < 2) { errorHoja(h, "Escribí el nombre del cliente."); return f.nombre.focus(); }
      var tel = datos.telefono.replace(/\D/g, "");
      if (tel && (tel.length < 8 || tel.length > 15)) { errorHoja(h, "Revisá el WhatsApp (o dejalo vacío)."); return f.telefono.focus(); }
      var botones = f.querySelectorAll("button"); botones.forEach(function (b) { b.disabled = true; });
      var principal = f.querySelector('[type="submit"]'); var txt = principal.textContent; principal.textContent = "Guardando…";
      pedir(datos).then(function (j) {
        botones.forEach(function (b) { b.disabled = false; }); principal.textContent = txt;
        if (j._status === 401) { cerrarHoja(true); olvidar(); st.clave = ""; return login("Volvé a entrar con la clave."); }
        if (j.error === "superpuesto") {
          var caja = h.querySelector(".hj-sobre");
          caja.innerHTML = "<p><b>" + esc(j.mensaje) + "</b> ¿Lo cargás igual como sobreturno? Va a quedar registrado al lado del otro turno.</p>" +
            '<button class="btn btn-gold btn-sm" type="button" id="hj-sobreturno">Cargar como sobreturno</button>';
          caja.hidden = false;
          caja.querySelector("#hj-sobreturno").addEventListener("click", function () { enviar(true); });
          try { caja.scrollIntoView({ block: "nearest" }); } catch (_) {}
          return;
        }
        if (!j.ok) return errorHoja(h, j.mensaje || "No se pudo guardar el turno.");
        st.datos.turnos.push(j.turno);
        st.datos.turnos.sort(function (a, b) { return (a.fecha + a.hora).localeCompare(b.fecha + b.hora); });
        st.dia = j.turno.fecha;
        listo(j);
        sincronizar();
      }).catch(function () {
        botones.forEach(function (b) { b.disabled = false; }); principal.textContent = txt;
        errorHoja(h, "No pudimos conectarnos. El turno NO se guardó: probá de nuevo.");
      });
    };
    f.addEventListener("submit", function (e) { e.preventDefault(); enviar(false); });
  }

  function listo(j) {
    var t = j.turno;
    var msg = "Hola " + t.nombre.split(" ")[0] + ", te confirmamos tu turno en " + String(D.nombre).replace(/\.$/, "") + ": " + t.dia + " a las " + t.hora +
      " hs con " + t.barbero + " (" + t.sucursal + "). Código: " + t.codigo + "." + (j.cancelarUrl ? " Si no podés venir, cancelalo acá: " + j.cancelarUrl : "");
    pintar();
    abrirHoja(t.sobreturno ? "Sobreturno cargado" : "Turno cargado",
      '<p class="hj-grande">' + esc(t.hora) + " · " + esc(t.nombre) + "</p>" +
      "<p>" + esc(t.dia) + " · " + esc(t.barbero) + " · " + esc(t.servicio) + "</p>" +
      '<p class="hj-nota">Código ' + esc(t.codigo) + ". " + (j.enCalendario ? "Ya está en Google Calendar." : "") +
      (t.whatsapp ? "" : " Como no tiene WhatsApp cargado, solo la barbería lo puede cancelar.") + "</p>" +
      '<div class="hj-acc">' + (t.whatsapp ? '<a class="btn btn-gold" href="https://wa.me/' + esc(t.whatsapp) + "?text=" + encodeURIComponent(msg) + '" target="_blank" rel="noopener">Mandarle la confirmación</a>' : "") +
      '<button class="btn btn-ghost" type="button" data-cerrar>Listo</button></div>');
  }

  /* ---- ver un turno ---- */
  function hojaDetalle(id) {
    var t = st.datos.turnos.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    var paso = Date.parse(t.fecha + "T" + t.horaFin + ":00-03:00") < Date.now();
    var h = abrirHoja(t.sobreturno ? "Sobreturno" : "Turno",
      '<p class="hj-grande">' + esc(t.hora) + "–" + esc(t.horaFin) + " · " + esc(t.nombre) + "</p>" +
      "<p>" + esc(t.servicio) + "</p>" +
      '<p class="hj-nota">' + esc(t.dia) + " · " + esc(t.barbero) + " · " + esc(t.sucursal) + " · Código " + esc(t.codigo) +
      (t.telefono ? " · WhatsApp " + esc(t.telefono) : " · Sin WhatsApp") + "<br>" +
      (t.origen === "panel" ? "Cargado desde el panel" : "Reservado desde la página") + "</p>" +
      (t.nota ? '<p class="pn-nota">“' + esc(t.nota) + "”</p>" : "") +
      '<div class="hj-acc">' +
      (t.whatsapp ? '<a class="btn btn-ghost" href="https://wa.me/' + esc(t.whatsapp) + '" target="_blank" rel="noopener">WhatsApp</a>' : "") +
      (!paso ? '<button class="btn btn-ghost" type="button" id="hj-cancelar">Cancelar turno</button>' : "") +
      "</div>" + '<div class="hj-confirmar" hidden></div>');
    var b = h.querySelector("#hj-cancelar");
    if (!b) return;
    b.addEventListener("click", function () {
      var c = h.querySelector(".hj-confirmar");
      c.innerHTML = '<p class="pn-confirmar">¿Cancelar el turno de ' + esc(t.nombre.split(" ")[0]) + "? El horario queda libre en la página.</p>" +
        '<div class="hj-acc"><button class="btn btn-gold" type="button" id="hj-si">Sí, cancelar</button><button class="btn btn-ghost" type="button" data-cerrar>No</button></div>';
      c.hidden = false; h.querySelector(".hj-cuerpo > .hj-acc").hidden = true;
      var si = c.querySelector("#hj-si"); si.focus();
      si.addEventListener("click", function () {
        si.disabled = true; si.textContent = "Cancelando…";
        pedir({ accion: "cancelar", id: id }).then(function (j) {
          if (j._status === 401) { cerrarHoja(true); olvidar(); st.clave = ""; return login("Volvé a entrar con la clave."); }
          if (!j.ok) {
            cerrarHoja(true); sincronizar();
            return pintar(j._status === 404 ? "Ese turno ya no existe. Se actualizó la agenda." : j.mensaje || "No se pudo cancelar el turno.");
          }
          var ya = j.resultado === "ya_cancelado";
          t.estado = "cancelado"; t.canceladoPor = t.canceladoPor || "barberia"; t.canceladoAt = t.canceladoAt || new Date().toISOString(); if (!ya) st.recien[id] = true;
          pintar(); sincronizar();
          abrirHoja(ya ? "Ya estaba cancelado" : "Turno cancelado",
            (ya ? "<p>Este turno ya lo había cancelado otra persona (desde otra compu o el cliente). El horario está libre.</p>" :
            "<p>El horario de las " + esc(t.hora) + " con " + esc(t.barbero) + " ya quedó libre en la página.</p>") +
            '<div class="hj-acc">' + (t.whatsapp ? '<a class="btn btn-gold" href="' + esc(waCliente(t)) + '" target="_blank" rel="noopener">Avisarle por WhatsApp</a>' : "") +
            '<button class="btn btn-ghost" type="button" data-cerrar>Listo</button></div>');
        }).catch(function () { si.disabled = false; si.textContent = "Sí, cancelar"; errorConfirmar(h, "No pudimos conectarnos. El turno NO se canceló: probá de nuevo."); });
      });
    });
  }

  /* ---- bloquear horarios ---- */
  function hojaBloqueo(v) {
    var suc = v.sucursal || (st.suc !== "todas" ? st.suc : D.sucursales[0].id);
    var h = abrirHoja("Bloquear horario",
      '<p class="hj-nota">Ese horario deja de ofrecerse en la página (por ejemplo: médico, trámite, día libre).</p>' +
      '<form id="f-bloqueo" novalidate>' + selectorSucursal(suc) +
      campo("Quién", '<select name="barbero"></select>') +
      campo("Día", '<input name="fecha" type="date" required value="' + esc(v.fecha || st.dia) + '">') +
      '<label class="check"><input type="checkbox" name="todo"><span>Todo el día</span></label>' +
      '<div class="hj-fila hj-horas">' + campo("Desde", '<input name="desde" type="time" step="300" value="' + esc(v.desde || "") + '">') +
      campo("Hasta", '<input name="hasta" type="time" step="300" value="' + esc(v.hasta || "") + '">') + "</div>" +
      campo("Motivo <em>(opcional)</em>", '<input name="motivo" type="text" maxlength="80" autocomplete="off" placeholder="Ej: médico">') +
      '<p class="alert hj-error" hidden></p>' +
      '<div class="hj-acc"><button class="btn btn-gold" type="submit">Bloquear</button><button class="btn btn-ghost" type="button" data-cerrar>Cancelar</button></div></form>');
    var f = h.querySelector("#f-bloqueo");
    var llenar = function () {
      var s = f.sucursal.value, actual = f.barbero.value || v.barbero || "";
      f.barbero.innerHTML = opciones([["", "Toda la sucursal"]].concat(prosDe(s).map(function (p) { return [p.id, p.nombre]; })), actual);
    };
    llenar();
    if (f.sucursal.tagName === "SELECT") f.sucursal.addEventListener("change", llenar);
    f.todo.addEventListener("change", function () { h.querySelector(".hj-horas").hidden = f.todo.checked; });
    f.addEventListener("input", function () { errorHoja(h, ""); });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var datos = { accion: "bloquear", sucursal: f.sucursal.value, barbero: f.barbero.value || null, fecha: f.fecha.value, todoElDia: f.todo.checked,
        desde: f.desde.value, hasta: f.hasta.value, motivo: f.motivo.value.trim() };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(datos.fecha)) return errorHoja(h, "Elegí el día.");
      if (!datos.todoElDia && (!datos.desde || !datos.hasta || datos.hasta <= datos.desde)) return errorHoja(h, "Revisá el horario: \"hasta\" tiene que ser después de \"desde\".");
      var b = f.querySelector('[type="submit"]'); b.disabled = true; b.textContent = "Bloqueando…";
      pedir(datos).then(function (j) {
        b.disabled = false; b.textContent = "Bloquear";
        if (j._status === 401) { cerrarHoja(true); olvidar(); st.clave = ""; return login("Volvé a entrar con la clave."); }
        if (!j.ok) return errorHoja(h, j.mensaje || "No se pudo bloquear.");
        (st.datos.bloqueos = st.datos.bloqueos || []).push(j.bloqueo);
        st.dia = j.bloqueo.fecha;
        cerrarHoja(true);
        pintar("Listo: ese horario ya no se ofrece en la página.");
        sincronizar();
      }).catch(function () { b.disabled = false; b.textContent = "Bloquear"; errorHoja(h, "No pudimos conectarnos. Probá de nuevo."); });
    });
  }

  function hojaBloqueoDetalle(id) {
    var x = (st.datos.bloqueos || []).filter(function (y) { return y.id === id; })[0];
    if (!x) return;
    var h = abrirHoja("Horario bloqueado",
      '<p class="hj-grande">' + (x.todoElDia ? "Todo el día" : esc(x.desde + " a " + x.hasta)) + "</p>" +
      "<p>" + esc(x.barbero || "Toda la sucursal " + nombreSuc(x.sucursalId)) + (x.motivo ? " · " + esc(x.motivo) : "") + "</p>" +
      '<p class="alert hj-error" hidden></p>' +
      '<div class="hj-acc"><button class="btn btn-gold" type="button" id="hj-quitar">Quitar bloqueo</button><button class="btn btn-ghost" type="button" data-cerrar>Cerrar</button></div>');
    var b = h.querySelector("#hj-quitar");
    b.addEventListener("click", function () {
      b.disabled = true; b.textContent = "Quitando…";
      pedir({ accion: "desbloquear", id: id }).then(function (j) {
        if (j._status === 401) { cerrarHoja(true); olvidar(); st.clave = ""; return login("Volvé a entrar con la clave."); }
        if (!j.ok && j._status !== 404) { b.disabled = false; b.textContent = "Quitar bloqueo"; return errorHoja(h, j.mensaje || "No se pudo quitar."); }
        st.datos.bloqueos = st.datos.bloqueos.filter(function (y) { return y.id !== id; });
        cerrarHoja(true);
        pintar(j._status === 404 ? "Ese bloqueo ya lo había quitado otra persona." : "Listo: ese horario vuelve a estar disponible en la página.");
        sincronizar();
      }).catch(function () { b.disabled = false; b.textContent = "Quitar bloqueo"; errorHoja(h, "No pudimos conectarnos. Probá de nuevo."); });
    });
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
  setInterval(function () { if (st.clave && st.datos && !st.abierto && !st.hoja && document.visibilityState !== "hidden") cargar(true); }, 30000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && st.clave && st.datos && !st.abierto && !st.hoja) cargar(true); });
})();
