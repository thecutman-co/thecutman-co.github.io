// Página de cancelación: /cancelar/?t=TOKEN (el link que recibe el cliente)
// o /cancelar/ a secas: el cliente busca su turno con el código + su número de WhatsApp.
// Muestra el turno, pide confirmación y cancela. Si ya pasó el plazo, ofrece cancelar por WhatsApp.
(function () {
  "use strict";
  var D = window.CUTMAN || window.NEGOCIO;
  var main = document.getElementById("contenido");
  var API = ((D && D.reservas && D.reservas.funcionesUrl) || "").trim().replace(/\/$/, "");
  var token = new URLSearchParams(location.search).get("t") || "";
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var wa = function (texto) { return "https://wa.me/" + D.whatsapp + (texto ? "?text=" + encodeURIComponent(texto) : ""); };
  var plazo = (D && D.reservas && D.reservas.plazoCancelacionHoras) || 2;

  function pintar(titulo, contenido) {
    main.innerHTML = '<p class="eyebrow">Tu turno</p><h1>' + esc(titulo) + "</h1>" + contenido;
  }
  function ticket(t) {
    return '<div class="ticket">' +
      '<div class="ticket-head"><div><p class="eyebrow" style="margin-bottom:6px">' + esc(t.sucursal) + "</p><h3>" + esc(t.servicio) + "</h3></div></div>" +
      '<div class="ticket-row"><span>Día</span><b>' + esc(t.dia) + "</b></div>" +
      '<div class="ticket-row"><span>Hora</span><b>' + esc(t.hora) + " hs</b></div>" +
      '<div class="ticket-row"><span>Barbero</span><b>' + esc(t.barbero) + "</b></div>" +
      '<div class="ticket-row"><span>Código</span><b>' + esc(t.codigo) + "</b></div></div>";
  }
  function botonReservar() { return '<div class="actions"><a class="btn btn-gold" href="../">Reservar otro turno</a></div>'; }
  function botonWhatsApp(t) {
    var msg = "Hola, quiero cancelar mi turno " + t.codigo + " del " + t.dia + " a las " + t.hora;
    return '<div class="actions"><a class="btn btn-gold" id="wa-cancelar" href="' + esc(wa(msg)) + '" target="_blank" rel="noopener">Cancelar por WhatsApp</a></div>';
  }
  function error(msg) {
    pintar("Cancelar turno", '<p class="alert">' + esc(msg) + "</p>" +
      '<div class="actions"><a class="btn btn-gold" href="' + esc(wa()) + '" target="_blank" rel="noopener">Escribinos por WhatsApp</a>' +
      '<a class="btn btn-ghost" href="../">Ir a la página</a></div>');
  }

  if (!D) return;
  if (!API) return error("La cancelación online todavía no está activa. Escribinos por WhatsApp.");
  if (!token) return buscador();
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(token)) return error("El link para cancelar no es válido. Revisá que esté completo o escribinos por WhatsApp.");

  // Sin link: buscar el turno con el código (está en el mensaje de WhatsApp del turno) + el número.
  function buscador(aviso) {
    pintar("Cancelar turno",
      '<p class="lead">Ingresá el código de tu turno (6 letras y números, figura en el mensaje de tu reserva) y tu número de WhatsApp.</p>' +
      (aviso ? '<p class="alert" id="buscar-error">' + esc(aviso) + "</p>" : "") +
      '<form id="buscar" novalidate>' +
      '<label class="field"><span>Código del turno</span><input id="in-codigo" name="codigo" autocomplete="off" autocapitalize="characters" maxlength="6" placeholder="Ej: K7M2QX" required></label>' +
      '<label class="field"><span>Tu WhatsApp</span><input id="in-tel" name="telefono" type="tel" inputmode="tel" autocomplete="tel" placeholder="Ej: 11 2345 6789" required></label>' +
      '<div class="actions"><button class="btn btn-gold" id="btn-buscar" type="submit">Buscar mi turno</button>' +
      '<a class="btn btn-ghost" href="' + esc(wa()) + '" target="_blank" rel="noopener">No tengo el código</a></div></form>' +
      '<p class="nota-plazo">Se puede cancelar online hasta ' + esc(plazo) + " horas antes. Después, escribinos por WhatsApp.</p>");
    var f = document.getElementById("buscar");
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var codigo = document.getElementById("in-codigo").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      var tel = document.getElementById("in-tel").value.replace(/\D/g, "");
      if (codigo.length !== 6) return buscador("El código tiene 6 letras y números.");
      if (tel.length < 8) return buscador("Revisá tu número de WhatsApp.");
      var b = document.getElementById("btn-buscar"); b.disabled = true; b.textContent = "Buscando…";
      fetch(API + "/cancelar?codigo=" + encodeURIComponent(codigo) + "&telefono=" + encodeURIComponent(tel))
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j.ok) return buscador(j.mensaje || "No encontramos ese turno.");
          token = j.t;
          try { history.replaceState(null, "", "?t=" + encodeURIComponent(token)); } catch (_) {}
          mostrar(j);
        })
        .catch(function () { buscador("No pudimos conectarnos. Probá de nuevo en un momento."); });
    });
  }

  function fueraDePlazo(t) {
    pintar("Ya no se puede cancelar online",
      '<p class="lead">Se puede cancelar online hasta ' + esc(plazo) + " horas antes del turno. Escribinos por WhatsApp y lo resolvemos.</p>" +
      ticket(t) + botonWhatsApp(t));
  }

  function mostrar(j) {
    var t = j.turno; plazo = j.plazoCancelacionHoras;
    if (j.estado === "cancelado") return pintar("Este turno ya está cancelado", ticket(t) + botonReservar());
    if (!j.puedeCancelar) return fueraDePlazo(t);
    pintar("Cancelar turno",
      '<p class="lead">Hola ' + esc(t.nombre) + ", este es tu turno. Si lo cancelás, el horario queda libre para otra persona.</p>" +
      ticket(t) +
      '<div class="actions" id="acciones">' +
      '<button class="btn btn-ghost" id="btn-cancelar" type="button">Cancelar turno</button>' +
      '<a class="btn btn-gold" href="../">Mantener mi turno</a></div>');
    document.getElementById("btn-cancelar").addEventListener("click", function () {
      document.getElementById("acciones").innerHTML =
        '<p class="alert" style="margin:0">¿Seguro que querés cancelar el turno del ' + esc(t.dia) + " a las " + esc(t.hora) + "?</p>" +
        '<button class="btn btn-gold" id="btn-confirmar" type="button">Sí, cancelar</button>' +
        '<a class="btn btn-ghost" href="../">No, mantener mi turno</a>';
      document.getElementById("btn-confirmar").addEventListener("click", function () { cancelar(t); });
    });
  }

  function cancelar(t) {
    var b = document.getElementById("btn-confirmar");
    b.disabled = true; b.textContent = "Cancelando…";
    fetch(API + "/cancelar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: token }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.resultado === "cancelado") return pintar("Turno cancelado", '<p class="lead">' + esc(j.mensaje) + "</p>" + ticket(j.turno) + botonReservar());
        if (j.resultado === "fuera_de_plazo") return fueraDePlazo(j.turno || t);
        if (j.resultado === "ya_cancelado") return pintar("Este turno ya está cancelado", ticket(j.turno || t) + botonReservar());
        error(j.mensaje || "No pudimos cancelar el turno.");
      })
      .catch(function () { b.disabled = false; b.textContent = "Sí, cancelar"; error("No pudimos conectarnos. Probá de nuevo o escribinos por WhatsApp."); });
  }

  fetch(API + "/cancelar?t=" + encodeURIComponent(token))
    .then(function (r) { return r.json(); })
    .then(function (j) { if (j.ok) mostrar(j); else error(j.mensaje || "No encontramos ese turno."); })
    .catch(function () { error("No pudimos conectarnos. Probá de nuevo en un momento o escribinos por WhatsApp."); });
})();
