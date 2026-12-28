"use strict";
// =========================================================================
// Menú lateral (se abre con ☰ arriba a la izquierda), con tres secciones:
//   - Presupuestos: los tipos de abertura (abre un presupuesto de ese tipo).
//   - Control de gastos: saldos de caja chica, banco y deudores por ventas.
//   - Control de stock: lo que hay que reponer y acceso al stock.
// =========================================================================

/** "GALA BATIENTE" → "Gala Batiente" (los nombres vienen cargados de distintas formas). */
const lindo = n => String(n).toLowerCase().replace(/(^|\s)\p{L}/gu, c => c.toUpperCase());

const ICONO_VENTANA = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M12 4v16M4 12h16"/></svg>`;

function renderMenuPresupuestos() {
  $("m-presu").innerHTML = `<div class="tipos">` + P.lineas.map(l => `
    <button class="tipo${F && F.linea === l.n ? " actual" : ""}" data-mlin="${esc(l.n)}">
      <span class="tipo-ico">${ICONO_VENTANA}</span><span class="tipo-n">${esc(lindo(l.n))}</span>
    </button>`).join("") + `</div>`;
}

function renderMenuGastos() {
  const ldeu = deudores(), lacr = acreedores(), s = saldos(undefined, ldeu, lacr);
  const fila = (id, nombre, punto, clase = "") => `
    <button class="cuenta ${clase}" data-mgastos="${esc(id)}">
      ${punto ? `<span class="cuenta-punto ${punto}" aria-hidden="true"></span>` : ""}
      <span class="cuenta-n">${esc(nombre)}</span>
      <span class="cuenta-cols">${dosColumnas(s[id])}</span>
    </button>`;
  $("m-gastos").innerHTML = `<div class="cuentas">` +
    `<div class="cuenta titulos" aria-hidden="true"><span class="cuenta-n"></span><span class="cuenta-cols"><span class="mon">Pesos</span><span class="mon">Dólares</span></span></div>` +
    fila("caja", "Caja chica", "caja") + fila("banco", "Banco", "banco") +
    fila(GRUPO_DEUDORES, "Deudores por ventas", "calle") +
    // Cada deudor, debajo del total de deudores (sin los que están en 0, salvo que se pidan)
    deudoresVisibles(ldeu, s).map(d => fila(d.id, d.nombre, "", "sub")).join("") +
    `<div class="cuenta total"><span class="cuenta-n">Total</span><span class="cuenta-cols">${dosColumnas(s.total)}</span></div>` +
    fila(GRUPO_ACREEDORES, "Plata que debo", "debo") +
    cuentasVisibles(lacr, s).map(d => fila(d.id, d.nombre, "", "sub")).join("") + `
  </div>
  <button class="btn cargar-mov" data-mgastos="">＋ Cargar movimiento</button>`;
}

function renderMenuStock() {
  const arts = articulos(), s = existencias();
  const reponer = arts.map(a => ({ a, cant: s[a.id] || 0 })).filter(x => estadoStock(x.a, x.cant) !== "ok")
    .sort((x, y) => x.cant - y.cant || porArticulo(x.a, y.a));
  $("m-stock-sub").textContent = !arts.length ? "Materiales del taller"
    : reponer.length ? `${reponer.length} para reponer` : `${arts.length} ${arts.length === 1 ? "artículo" : "artículos"}, todo en orden`;
  const MAX = 8;
  $("m-stock").innerHTML = (reponer.length ? `<div class="cuentas">` + reponer.slice(0, MAX).map(({ a, cant }) => `
    <button class="cuenta" data-mstock="${esc(a.id)}">
      <span class="cuenta-punto ${estadoStock(a, cant) === "sin" ? "debo" : "calle"}" aria-hidden="true"></span>
      <span class="cuenta-n">${esc(nombreArt(a))}</span>
      <span class="cuenta-v">${cantTxt(cant)} <span class="muted">${esc(a.uni)}</span></span>
    </button>`).join("") +
    (reponer.length > MAX ? `<button class="cuenta sub" data-mstock="">y ${reponer.length - MAX} más…</button>` : "") + `</div>` : "") + `
  <button class="btn cargar-mov" data-mstock="">${arts.length ? "Ver el stock" : "＋ Cargar materiales"}</button>`;
}

const menuAbierto = () => document.body.classList.contains("menu-abierto");

function abrirMenu() {
  renderMenuPresupuestos();
  renderMenuGastos();
  renderMenuStock();
  const p = $("menu-panel");
  p.removeAttribute("inert");
  p.setAttribute("aria-hidden", "false");
  document.body.classList.add("menu-abierto");
  $("menu-btn").setAttribute("aria-expanded", "true");
  $("menu-btn").setAttribute("aria-label", "Cerrar menú");
  // El panel se hace visible al empezar la animación: se enfoca apenas se pinta
  requestAnimationFrame(() => requestAnimationFrame(() => $("menu-cerrar").focus()));
}

function cerrarMenu(devolverFoco) {
  if (!menuAbierto()) return;
  const p = $("menu-panel");
  p.setAttribute("inert", "");
  p.setAttribute("aria-hidden", "true");
  document.body.classList.remove("menu-abierto");
  $("menu-btn").setAttribute("aria-expanded", "false");
  $("menu-btn").setAttribute("aria-label", "Abrir menú");
  if (devolverFoco) $("menu-btn").focus();
}

$("menu-btn").onclick = () => menuAbierto() ? cerrarMenu(false) : abrirMenu();
$("menu-cerrar").onclick = () => cerrarMenu(true);
$("menu-fondo").onclick = () => cerrarMenu(true);
document.addEventListener("keydown", e => { if (e.key === "Escape" && menuAbierto()) cerrarMenu(true); });

$("menu-panel").addEventListener("click", e => {
  // Secciones que se pliegan
  const cab = e.target.closest(".sec-cab");
  if (cab) {
    const abierta = cab.getAttribute("aria-expanded") === "true";
    cab.setAttribute("aria-expanded", String(!abierta));
    $(cab.getAttribute("aria-controls")).hidden = abierta;
    return;
  }

  const tipo = e.target.closest("[data-mlin]");
  if (tipo) {
    cerrarMenu(false);
    show("presu");
    cambiarLinea(tipo.dataset.mlin);
    $("form-ventana").scrollIntoView({ behavior: "smooth", block: "start" });
    $("v-nombre").focus({ preventScroll: true });
    toast(`Ventana ${lindo(tipo.dataset.mlin)}`);
    return;
  }

  const cuenta = e.target.closest("[data-mgastos]");
  if (cuenta) {
    cerrarMenu(false);
    abrirGastos(cuenta.dataset.mgastos);
    if (cuenta.dataset.mgastos === "") $("g-monto").focus(); // "Cargar movimiento" va directo al monto
    return;
  }

  const art = e.target.closest("[data-mstock]");
  if (art) {
    cerrarMenu(false);
    abrirStock(art.dataset.mstock);
  }
});
