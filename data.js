/* =========================================================
   DATOS DE LA BARBERÍA — editar acá precios, servicios,
   profesionales, sucursales y horarios.
   Precios en pesos, sin puntos (26000, no 26.000).
   El precio es el mismo con cualquier barbero y en cualquier sucursal.
   ========================================================= */
window.CUTMAN = {
  nombre: "The Cutman Co.",
  bajada: "Barber & Outfitters",
  whatsapp: "5491162258491",          // formato internacional, sin + ni espacios
  instagram: "https://instagram.com/cutmanco.ar",
  rating: { estrellas: 5, resenas: 220 },
  promo: "10% OFF reservando online",   // dejar "" si no hay promoción
  promoCorto: "10% OFF",                // versión corta para el botón del celular

  /* Sistema de turnos (Supabase). Ver CONFIGURAR-RESERVAS.md.
     funcionesUrl vacío = sin sistema: se ofrecen todos los horarios y el pedido llega por WhatsApp. */
  reservas: {
    /* AgendaPro: si se pega acá el link de reservas de AgendaPro (el mismo que usan hoy),
       todos los botones "Reservá tu turno" abren AgendaPro y los turnos siguen entrando ahí.
       Si cada sucursal tiene su propio link, se pone en la sucursal como  agendaPro: "https://..."
       Vacío = se reserva con el sistema propio de la página. */
    agendaPro: "",
    funcionesUrl: "https://pqiauhkrbezemytjblru.supabase.co/functions/v1", // ej: "https://abcdefgh.supabase.co/functions/v1"
    plazoCancelacionHoras: 2,    // se puede cancelar online hasta esta cantidad de horas antes
    anticipacionMinutos: 30,     // no se ofrecen turnos que empiecen antes de esto
    maxReservasPorTelefonoDia: 3,
  },

  horarios: {
    // 0 = domingo ... 6 = sábado. [apertura, cierre] en horas
    1: [10, 20], 2: [10, 20], 3: [10, 20], 4: [10, 20], 5: [10, 20],
    6: [10, 19],
    0: null,
  },
  intervaloMin: 30,   // cada cuántos minutos se ofrecen turnos
  diasVisibles: 14,   // cuántos días hacia adelante se puede reservar

  sucursales: [
    {
      id: "ven",
      nombre: "VEN Street Center",
      direccion: "Av. Italia 4950, Local 33 — Benavídez, Tigre",
      mapa: "https://maps.google.com/?q=Avenida+Italia+4950+Benavidez+Tigre",
    },
    {
      id: "vila",
      nombre: "Vila Terra",
      direccion: "Boulevard de Todos los Santos 100, Local 25 — Tigre",
      mapa: "https://maps.google.com/?q=Boulevard+de+Todos+los+Santos+100+Tigre",
    },
  ],

  profesionales: [
    // id: identificador interno (sin espacios ni acentos). No cambiarlo una vez que se usa.
    // sucursales: en qué sucursal atiende (ids de arriba: "ven" o "vila").
    // foto: imagen cuadrada dentro de la carpeta img. null = muestra la inicial del nombre.
    // horarios (opcional): si no trabaja todo el horario del local, se le pone el suyo.
    //   Ej: horarios: { 1: [10, 16], 3: [14, 20], 6: [10, 19] }  → lunes, miércoles y sábado.
    { id: "javier",   nombre: "Javier",   rol: "Master Barber", sucursales: ["ven"],  foto: "img/javier.jpg" },
    { id: "diego",    nombre: "Diego",    rol: "Barber",         sucursales: ["ven"],  foto: "img/diego.jpg" },
    { id: "tadeo",    nombre: "Tadeo",    rol: "Barber",         sucursales: ["vila"], foto: "img/tadeo.jpg" },
    { id: "emiliano", nombre: "Emiliano", rol: "Barber",         sucursales: ["vila"], foto: "img/emiliano.jpg" },
  ],

  categorias: [
    { id: "corte", nombre: "Cortes" },
    { id: "combo", nombre: "Corte + Barba" },
    { id: "barba", nombre: "Barba y afeitado" },
    { id: "ninos", nombre: "Niños" },
  ],

  servicios: [
    { id: "corte-diseno", cat: "corte", nombre: "Corte + Diseño + Lavado", min: 30, precio: 30000 },
    { id: "corte-limpieza", cat: "corte", nombre: "Corte de Adulto + Limpieza Facial + Lavado", min: 30, precio: 26000 },

    { id: "shaver", cat: "combo", nombre: "Corte & Barba Shaver (express) + Limpieza Facial", min: 30, precio: 27000 },
    { id: "cb-limpieza", cat: "combo", nombre: "Corte & Barba c/ Toalla Caliente + Limpieza Facial + Lavado", min: 45, precio: 30000, destacado: true },
    { id: "cb-color", cat: "combo", nombre: "Corte & Barba c/ Toalla Caliente + Color p/ Barba", min: 45, precio: 50000 },

    { id: "barba-toalla", cat: "barba", nombre: "Barba c/ Toalla Caliente", min: 30, precio: 21000,
      desc: "Hasta las barbas más completas pueden arruinarse por una mala definición de la línea del cuello." },
    { id: "afeitado", cat: "barba", nombre: "Afeitado Tradicional (toalla caliente a navaja)", min: 30, precio: 21000 },
    { id: "rasurado", cat: "barba", nombre: "Rasurado Completo", min: 30, precio: 26000 },

    { id: "nino", cat: "ninos", nombre: "Corte de Niño (-14) + Lavado", min: 30, precio: 24000,
      desc: "La mejor atención también para los más chicos." },
    { id: "dos-ninos", cat: "ninos", nombre: "2 Cortes Niños + Lavado", min: 45, precio: 43000 },
    { id: "adulto-nino", cat: "ninos", nombre: "Corte Adulto & Niño + Lavado", min: 45, precio: 45000,
      desc: "Incluye jugo, café, agua o cerveza." },
  ],
};
