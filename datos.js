"use strict";
// =========================================================================
// Datos de la app: valores por defecto, claves de guardado y estado actual.
// Las claves NO se renombran: así se conservan los datos ya guardados.
// =========================================================================

const CLAVES = {
  lista: "alucast-lista-v5",       // precios, líneas y dólar
  historial: "alucast-hist-v4",    // presupuestos guardados
  numero: "alucast-num",           // último número de presupuesto usado
  borrador: "alucast-borrador-v5", // lo que estás cargando ahora
  empresa: "alucast-empresa",      // tus datos para el PDF
  gastos: "alucast-gastos-v1",     // movimientos de caja chica, banco y deudores por ventas
  deudores: "alucast-deudores-v1", // cada cliente que te debe (una cuenta por deudor)
  stockArt: "alucast-stock-art-v1", // artículos del control de stock
  stockMov: "alucast-stock-mov-v1", // lo que entra y sale de cada artículo
};

// Lista de precios de fábrica: la que cargó el usuario (ver lista-fabrica.js).
// En vidrios, usd = precio por m², salvo los que tienen unidad: true (precio por pieza, como el acrílico).
const DEF = {
  dolar: 41, vidrio: 14,
  barra: LISTA_FABRICA.barra,
  acabados: structuredClone(LISTA_FABRICA.acabados),
  lineas: structuredClone(LISTA_FABRICA.lineas),
  vidrios: structuredClone(LISTA_FABRICA.vidrios),
};

// ---- Acabados ----
// El orden en que se muestran (la nube no guarda el orden). Los que no están acá van al final.
const ORDEN_ACABADOS = ["Negro", "Blanco", "Gris", "Anolok"];
/** Acabados de la lista de precios, en el orden de siempre (el primero es el que arranca elegido). */
function listaAcabados() {
  const pos = a => { const i = ORDEN_ACABADOS.indexOf(a); return i < 0 ? ORDEN_ACABADOS.length : i; };
  return Object.keys(P.acabados).sort((a, b) => pos(a) - pos(b));
}
/** Blanco cuesta igual que Negro: precio general y precios propios de cada perfil. */
function agregarBlanco(lista) {
  if (!lista.acabados || "Blanco" in lista.acabados) return;
  lista.acabados.Blanco = lista.acabados.Negro ?? 0;
  (lista.lineas || []).forEach(l => (l.perfiles || []).forEach(p => {
    if (p.precio && p.precio.Negro !== undefined) p.precio.Blanco = p.precio.Negro;
  }));
}
agregarBlanco(DEF);
const VERSION_LISTA = "alucast-precios-2026-10-24"; // marca de la última lista de fábrica aplicada

const EMPRESA_DEF = { nombre: "Alucast", tel: "098975733", dir: "Bolivia 915", extra: "", validez: "15", condiciones: "" };
const NUMERO_INICIAL = 2345;

// ---- Estado ----
let P = load(CLAVES.lista, structuredClone(DEF)); // lista de precios
let EMP = { ...EMPRESA_DEF, ...load(CLAVES.empresa, {}) };
let items = [];      // ventanas del presupuesto actual
let extras = [];     // extras generales (solo presupuestos de la versión anterior)
let especs = [];     // especificaciones de este presupuesto (salen en el PDF): [{ t: "texto" }]
let monedaPres = "UYU"; // moneda del precio final de este presupuesto: "UYU" (pesos) o "USD" (dólares)
let sinIva = false;    // true si en este presupuesto no se pone "IVA Inc" después del precio final
let numero = load(CLAVES.numero, NUMERO_INICIAL);

// ---- Actualizaciones de datos (cada una corre una sola vez, igual que en la web) ----
(function migrar() {
  // Lista de precios con la forma mínima esperada (por si una copia importada vino incompleta)
  if (!P || typeof P !== "object") P = structuredClone(DEF);
  if (!Array.isArray(P.lineas) || !P.lineas.length) P.lineas = structuredClone(DEF.lineas);
  P.lineas = P.lineas.filter(l => l && typeof l === "object").map(l => ({
    ...l, n: String(l.n ?? ""),
    perfiles: (Array.isArray(l.perfiles) ? l.perfiles : []).filter(p => p && typeof p === "object"),
    accesorios: (Array.isArray(l.accesorios) ? l.accesorios : []).filter(a => a && typeof a === "object"),
  }));
  if (!P.acabados || typeof P.acabados !== "object" || !Object.keys(P.acabados).length) P.acabados = { ...DEF.acabados };
  if (!(+P.barra >= 1)) P.barra = DEF.barra;
  if (!(+P.dolar > 0)) P.dolar = DEF.dolar;
  numero = parseInt(numero) || NUMERO_INICIAL;
  // Tipos de vidrio: se crean con el precio único de vidrio que había
  if (!Array.isArray(P.vidrios)) {
    const base = +P.vidrio || 10;
    P.vidrios = DEF.vidrios.map(g => ({ n: g.n, usd: base }));
  }
  // Las barras miden 6,80 m (antes se usaba 3 m)
  if (!P.barra68) { if (+P.barra === 3) P.barra = 6.8; P.barra68 = true; }
  // Lista de precios de fábrica del 12/10/2026 (se conserva el dólar y cómo se cobra el aluminio)
  if (!load("alucast-precios-2026-10-12", false)) {
    const conservar = { dolar: P.dolar, cobrarBarra: P.cobrarBarra };
    P = Object.assign(structuredClone(DEF), conservar, { barra68: true });
    if (P.dolar == null) P.dolar = DEF.dolar;
    save("alucast-precios-2026-10-12", true);
  }
  // Descuentos del vidrio en metros (si alguno quedó cargado en cm, se pasa a metros)
  if (!P.descEnM) {
    (P.lineas || []).forEach(l => ["descA", "descH"].forEach(k => { if (+l[k] >= 1) l[k] = Math.round(l[k] / 100 * 1000) / 1000; }));
    P.descEnM = true;
  }
  // El dólar deja de ser automático: queda fijo en 41 y se cambia con las flechas
  if (!load("alucast-dolar-fijo", false)) {
    P.dolar = DEF.dolar;
    delete P.compra; delete P.venta; delete P.dolarFecha;
    try { localStorage.removeItem("alucast-dolar-auto"); } catch (e) { /* sin acceso */ }
    save("alucast-dolar-fijo", true);
  }
  // "Probba 2": copia exacta de Probba (perfiles, accesorios, precios y descuentos de vidrio), una sola vez
  if (!load("alucast-probba2", false)) {
    const i = P.lineas.findIndex(l => l.n === "Probba");
    if (i >= 0 && !P.lineas.some(l => l.n === "Probba 2")) {
      P.lineas.splice(i + 1, 0, { ...structuredClone(P.lineas[i]), n: "Probba 2" });
    }
    save("alucast-probba2", true);
  }
  // Acrílico para la mampara, cobrado por unidad (si ya existía uno con ese nombre, pasa a ser por unidad)
  if (!load("alucast-acrilico", false)) {
    const sinTilde = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    let acr = P.vidrios.find(g => sinTilde(g.n) === "acrilico");
    if (acr) acr.unidad = true;
    else { acr = { n: "Acrílico", usd: 0, unidad: true }; P.vidrios.push(acr); }
    const mampara = P.lineas.find(l => sinTilde(l.n) === "mampara");
    if (mampara && !mampara.vidrioDef) mampara.vidrioDef = acr.n;
    save("alucast-acrilico", true);
  }
  // Lista de precios del usuario (24/10/2026): reemplaza tipos de ventana, perfiles, accesorios,
  // vidrios y precios por kg. Se conservan el dólar y cómo se cobra el aluminio. Una sola vez.
  if (!load(VERSION_LISTA, false)) {
    Object.assign(P, { barra: DEF.barra, acabados: structuredClone(DEF.acabados),
      lineas: structuredClone(DEF.lineas), vidrios: structuredClone(DEF.vidrios), barra68: true, descEnM: true });
    save(VERSION_LISTA, true);
  }
  // Acrílico por unidad para la mampara, también en compus que ya tenían la lista del 24/10 (una sola vez).
  // Si ya existe un vidrio "acrílico" se respeta su precio y solo pasa a cobrarse por unidad.
  if (!load("alucast-acrilico-v2", false)) {
    const sinTilde = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    let acr = P.vidrios.find(g => sinTilde(g.n) === "acrilico");
    if (acr) acr.unidad = true;
    else { acr = { n: "Acrílico", usd: 0, unidad: true }; P.vidrios.push(acr); }
    const mampara = P.lineas.find(l => sinTilde(l.n) === "mampara");
    if (mampara) mampara.vidrioDef = acr.n;
    save("alucast-acrilico-v2", true);
  }
  // Acabado Blanco, con los mismos precios que Negro (una sola vez)
  if (!load("alucast-blanco", false)) {
    agregarBlanco(P);
    save("alucast-blanco", true);
  }
  save(CLAVES.lista, P);
  // La numeración arranca en 2345
  if (!load("alucast-num-2345", false)) {
    if (numero < NUMERO_INICIAL) numero = NUMERO_INICIAL;
    save(CLAVES.numero, numero);
    save("alucast-num-2345", true);
  }
  // Teléfono y dirección del negocio para el PDF (solo si estaban vacíos)
  if (!load("alucast-empresa-contacto", false)) {
    if (!String(EMP.tel || "").trim()) EMP.tel = EMPRESA_DEF.tel;
    if (!String(EMP.dir || "").trim()) EMP.dir = EMPRESA_DEF.dir;
    save(CLAVES.empresa, EMP);
    save("alucast-empresa-contacto", true);
  }
  // Presupuestos numerados desde 1 por la versión anterior de la app: pasan a 2345 en adelante
  if (!load("alucast-num-2345-v2", false)) {
    renumerarViejos();
    save("alucast-num-2345-v2", true);
  }
})();

/** Da números nuevos (después del más alto) a los presupuestos con número menor a 2345. */
function renumerarViejos() {
  const h = load(CLAVES.historial, []);
  const borrador = load(CLAVES.borrador, null);
  let siguiente = Math.max(NUMERO_INICIAL - 1, +numero || 0, ...h.map(q => +q.num || 0).filter(n => n >= NUMERO_INICIAL)) + 1;
  const cambio = {};
  h.filter(q => q.num < NUMERO_INICIAL).sort((a, b) => a.num - b.num).forEach(q => { cambio[q.num] = q.num = siguiente++; });

  if (borrador && borrador.numero < NUMERO_INICIAL) {
    // Si lo que estabas cargando ya estaba guardado, sigue con su número nuevo; si no, toma el siguiente libre.
    borrador.numero = cambio[borrador.numero] || siguiente++;
    save(CLAVES.borrador, borrador);
  }
  numero = Math.max(numero, siguiente - 1);
  save(CLAVES.historial, h);
  save(CLAVES.numero, numero);
}
let F;               // ventana que se está cargando en el formulario
let editIdx = -1;    // índice de la ventana que se está editando (-1 = nueva)

/** Busca una línea (tipo de ventana) por nombre. */
const L = n => P.lineas.find(x => x.n === n) || { n, perfiles: [], accesorios: [] };

/** Formulario de ventana vacío para la línea indicada. */
function blank(linea) {
  const l = L(linea || P.lineas[0]?.n);
  return {
    linea: l.n, nombre: "", obs: "", cant: "1", ancho: "", alto: "",
    acabado: listaAcabados()[0],
    alu: l.perfiles.map(p => ({ n: p.n, m: "" })),
    acc: l.accesorios.map(a => ({ n: a.n, q: "" })),
    vid: { cant: "", ancho: "", alto: "", tipo: vidrioPorDefecto(l.n) },
    mo: "", exs: [], // mano de obra (por ventana) y extras (total) de esta ventana, en pesos
  };
}

/**
 * El vidrio que se elige al empezar una ventana: el que tenga configurado ese tipo
 * de ventana (ej.: Mampara → Acrílico); si no, 4 mm o el primero de la lista.
 */
function vidrioPorDefecto(linea) {
  const v = P.vidrios || [];
  const propio = linea && L(linea).vidrioDef;
  const es4mm = g => String(g.n).replace(/\s/g, "").toLowerCase() === "4mm"; // "4 mm" o "4mm"
  return (v.find(g => g.n === propio) || v.find(es4mm) || v[0] || {}).n || "";
}

/**
 * Completa una ventana guardada con los campos que le falten (datos viejos,
 * importados o de la web) para que nunca rompa la pantalla. No cambia precios.
 */
function normalizarItem(it) {
  const v = (it && typeof it === "object") ? it : {};
  const lista = x => Array.isArray(x) ? x.filter(o => o && typeof o === "object") : [];
  const vid = (v.vid && typeof v.vid === "object") ? v.vid : {};
  return {
    ...v,
    linea: String(v.linea ?? "Probba"),
    nombre: String(v.nombre ?? ""),
    obs: String(v.obs ?? ""),
    cant: String(v.cant ?? "1"),
    acabado: String(v.acabado ?? listaAcabados()[0] ?? ""),
    alu: lista(v.alu).map(l => ({ ...l, n: String(l.n ?? ""), m: String(l.m ?? "") })),
    acc: lista(v.acc).map(l => ({ ...l, n: String(l.n ?? ""), q: String(l.q ?? "") })),
    vid: { ...vid, cant: String(vid.cant ?? ""), ancho: String(vid.ancho ?? ""), alto: String(vid.alto ?? ""), tipo: String(vid.tipo ?? "") },
    mo: String(v.mo ?? ""),    exs: lista(v.exs).map(x => ({ c: String(x.c ?? ""), monto: String(x.monto ?? "") })),
  };
}

/** Especificaciones como lista de textos: [{ t }]. */
const normalizarEspecs = l => (Array.isArray(l) ? l : []).filter(e => e && typeof e === "object").map(e => ({ t: String(e.t ?? "") }));

/** Un presupuesto guardado con número entero, fechas válidas y ventanas completas. */
function normalizarPresupuesto(q) {
  const fecha = k => esFecha(q[k]) ? q[k] : undefined;
  return {
    ...q,
    num: parseInt(q.num) || 0,
    cli: String(q.cli ?? ""), tel: String(q.tel ?? ""),
    fecha: fecha("fecha"), fechaTxt: dmy(q.fecha),
    entrega: fecha("entrega"), aceptadoEl: fecha("aceptadoEl"), entregadoEl: fecha("entregadoEl"),
    estado: ["aceptado", "entregado"].includes(q.estado) ? q.estado : undefined,
    items: (Array.isArray(q.items) ? q.items : []).map(normalizarItem),
    extras: (Array.isArray(q.extras) ? q.extras : []).filter(x => x && typeof x === "object")
      .map(x => ({ c: String(x.c ?? ""), monto: String(x.monto ?? "") })),
    especs: normalizarEspecs(q.especs),
    moneda: q.moneda === "USD" ? "USD" : "UYU",  // en qué moneda se le pasó el precio al cliente
    sinIva: q.sinIva === true || undefined,      // sin "IVA Inc" en el precio final (si no está, lo lleva)
    dolar: +q.dolar || 0,                          // dólar del día en que se guardó (para mostrarlo en U$S)
    total: +q.total || 0,
  };
}

// ---- Historial de presupuestos ----
// Se limpia al leerlo: así ningún dato raro (de una copia importada) llega a la pantalla.
const historial = () => {
  const h = load(CLAVES.historial, []);
  return (Array.isArray(h) ? h : []).filter(q => q && typeof q === "object").map(normalizarPresupuesto).filter(q => q.num > 0);
};

/** Modifica el historial y lo guarda. */
function updHist(fn) {
  const h = historial();
  fn(h);
  save(CLAVES.historial, h);
  updBadge();
}

/**
 * Próximo número libre. Nunca repite uno ya usado, aunque se haya abierto un
 * presupuesto viejo (antes eso podía pisar un presupuesto guardado).
 */
function siguienteNumero() {
  const maxGuardado = historial().reduce((m, q) => Math.max(m, +q.num || 0), 0);
  return Math.max(+load(CLAVES.numero, 0) || 0, maxGuardado, numero) + 1;
}
