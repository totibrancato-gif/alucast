"use strict";
// =========================================================================
// Control de stock (se abre desde el menú): los materiales del taller
// (perfiles, vidrios, burletes, herrajes…) y lo que entra y sale de cada uno.
//
// El stock de cada artículo no se guarda: sale de sumar sus movimientos en
// orden de fecha. "Entra" suma, "Sale" resta y "Conteo" deja la cantidad que
// se contó a mano (así se corrige el stock sin tener que hacer cuentas).
// Artículos y movimientos se sincronizan uno por uno, igual que los gastos.
// =========================================================================

// Categorías, con la unidad en la que se suele contar cada una
const CATEGORIAS_STOCK = [
  { id: "perfiles", n: "Perfiles", uni: "barras" },
  { id: "vidrios", n: "Vidrios", uni: "planchas" },
  { id: "ruedas", n: "Ruedas", uni: "unidades" },
  { id: "manijas", n: "Manijas", uni: "unidades" },
  { id: "burletes", n: "Burletes", uni: "metros" },
  { id: "dispositivos", n: "Dispositivos", uni: "unidades" },
  { id: "tapones", n: "Tapones", uni: "unidades" },
  { id: "silicona", n: "Silicona", uni: "pomos" },
  { id: "tornillos", n: "Tornillos", uni: "unidades" },
  { id: "cubetas", n: "Cubetas", uni: "unidades" },
  { id: "cierres", n: "Cierres", uni: "unidades" },
  { id: "bipunto", n: "Bipunto", uni: "unidades" },
  { id: "media-vuelta", n: "Media vuelta", uni: "unidades" },
  { id: "bisagra-2", n: "Bisagras dos alas", uni: "unidades" },
  { id: "bisagra-3", n: "Bisagras tres alas", uni: "unidades" },
  { id: "bisagra-mecal", n: "Bisagras Mecal 30", uni: "unidades" },
  { id: "cubre-desague", n: "Cubre desagüe", uni: "unidades" },
  { id: "otros", n: "Otros", uni: "unidades" },
];
const UNIDADES_STOCK = ["unidades", "barras", "metros", "m²", "planchas", "pomos", "cajas", "rollos", "pares", "kg"];
const TIPOS_STOCK = ["entrada", "salida", "conteo"];
const CLAVE_STOCK_BAJO = "alucast-stock-solo-bajo"; // "Solo los que hay que reponer" (queda en cada equipo)

const catStock = id => CATEGORIAS_STOCK.find(c => c.id === id) || CATEGORIAS_STOCK[CATEGORIAS_STOCK.length - 1];
/** Cantidad para mostrar: "12", "3,5" (sin ceros de más). */
const cantTxt = n => (Math.round((+n || 0) * 1000) / 1000).toLocaleString("es-UY", { maximumFractionDigits: 3 });
/** Cantidad escrita (la coma ya llega como punto): número, o NaN si no lo es. */
const leerCant = v => { const s = String(v ?? "").trim(); return s === "" ? NaN : +s; };

// ---- Datos ----
function normalizarArticulos(lista) {
  return (Array.isArray(lista) ? lista : [])
    .filter(a => a && typeof a === "object" && a.id)
    .map(a => {
      const cat = catStock(a.cat).id;
      return {
        id: String(a.id), cat,
        n: String(a.n ?? "").trim() || "Sin nombre",
        det: String(a.det ?? "").trim(),
        uni: UNIDADES_STOCK.includes(a.uni) ? a.uni : catStock(cat).uni,
        min: Math.max(0, +a.min || 0),
      };
    });
}
function normalizarMovsStock(lista, idsArt) {
  return (Array.isArray(lista) ? lista : [])
    .filter(m => m && typeof m === "object" && m.id && (!idsArt || idsArt.has(String(m.art))))
    .map(m => ({
      id: String(m.id), art: String(m.art),
      fecha: esFecha(m.fecha) ? m.fecha : hoy(),
      tipo: TIPOS_STOCK.includes(m.tipo) ? m.tipo : "entrada",
      cant: Math.max(0, +m.cant || 0),
      nota: String(m.nota ?? "").trim(),
    }));
}
const articulos = () => normalizarArticulos(load(CLAVES.stockArt, []));
const movsStock = () => normalizarMovsStock(load(CLAVES.stockMov, []));

/** Stock de cada artículo: { idArtículo: cantidad }. */
function existencias(movs = movsStock()) {
  const s = {};
  [...movs].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id)).forEach(m => {
    const v = s[m.art] || 0;
    s[m.art] = m.tipo === "entrada" ? v + m.cant : m.tipo === "salida" ? v - m.cant : m.cant;
  });
  return s;
}
/** "ok", "bajo" (en el mínimo o menos) o "sin" (no queda nada). */
function estadoStock(a, cant) {
  if (cant <= 0) return "sin";
  return a.min > 0 && cant <= a.min ? "bajo" : "ok";
}
const porArticulo = (a, b) => a.n.localeCompare(b.n, "es", { numeric: true }) || a.det.localeCompare(b.det, "es", { numeric: true });
const nombreArt = a => a ? a.n + (a.det ? " · " + a.det : "") : "Artículo borrado";

// ---- Estado de la pantalla ----
let tipoStock = "entrada";
let artElegido = "";   // artículo elegido en el formulario (también filtra los movimientos)
let borrandoArt = null, borrandoMovStock = null;
let soloBajo = load(CLAVE_STOCK_BAJO, false) === true;

function renderStock() {
  const arts = articulos(), movs = movsStock(), s = existencias(movs);
  const ids = new Set(arts.map(a => a.id));
  if (artElegido && !ids.has(artElegido)) artElegido = "";

  // Resumen arriba
  const bajos = arts.filter(a => estadoStock(a, s[a.id] || 0) === "bajo").length;
  const sin = arts.filter(a => estadoStock(a, s[a.id] || 0) === "sin").length;
  const tarjeta = (n, t, clase = "") => `<div class="s-tarjeta ${clase}"><span class="s-tarjeta-v">${n}</span><span class="s-tarjeta-n">${t}</span></div>`;
  $("s-resumen").innerHTML = tarjeta(arts.length, arts.length === 1 ? "artículo" : "artículos") +
    tarjeta(bajos, "para reponer", bajos ? "bajo" : "") + tarjeta(sin, "sin stock", sin ? "sin" : "");

  // Formulario: artículos agrupados por categoría
  const opt = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(t)}</option>`;
  const grupos = sel => CATEGORIAS_STOCK.map(c => {
    const l = arts.filter(a => a.cat === c.id).sort(porArticulo);
    return l.length ? `<optgroup label="${esc(c.n)}">${l.map(a => opt(a.id, `${nombreArt(a)} (hay ${cantTxt(s[a.id] || 0)} ${a.uni})`, sel)).join("")}</optgroup>` : "";
  }).join("");
  $("s-art").innerHTML = arts.length ? opt("", "Elegí un artículo…", artElegido) + grupos(artElegido) : opt("", "Primero agregá un artículo (abajo)", "");
  pintarTipoStock();

  // Lista de artículos
  const q = sinTildes($("s-q").value), catF = $("s-cat-f").value;
  $("s-bajo").checked = soloBajo;
  const visibles = arts.filter(a => (!catF || a.cat === catF)
    && (!q || sinTildes(nombreArt(a) + " " + catStock(a.cat).n).includes(q))
    && (!soloBajo || estadoStock(a, s[a.id] || 0) !== "ok"));
  $("s-lista").innerHTML = !arts.length ? `<p class="empty">Todavía no hay artículos. Agregalos abajo, en "Agregar artículo", con lo que tenés hoy en el taller.</p>`
    : !visibles.length ? `<p class="empty">${soloBajo && !q && !catF ? "No hay nada para reponer." : "Ningún artículo coincide con la búsqueda."}</p>`
    : CATEGORIAS_STOCK.map(c => {
      const l = visibles.filter(a => a.cat === c.id).sort(porArticulo);
      if (!l.length) return "";
      return `<h3>${esc(c.n)} <small>(${l.length})</small></h3><div class="s-arts">` + l.map(a => {
        const cant = s[a.id] || 0, est = estadoStock(a, cant);
        const fila = `<div class="s-art ${est}${artElegido === a.id ? " activo" : ""}">
          <span class="s-punto ${est}" aria-hidden="true"></span>
          <span class="s-art-nd">
            <input class="s-art-n" data-sedit="n" data-art="${esc(a.id)}" value="${esc(a.n)}" aria-label="Nombre de ${esc(nombreArt(a))}">
            <input class="s-art-d" data-sedit="det" data-art="${esc(a.id)}" value="${esc(a.det)}" placeholder="Detalle (color, medida…)" aria-label="Detalle de ${esc(a.n)}">
          </span>
          <label class="s-art-min">Mínimo<input data-sedit="min" data-art="${esc(a.id)}" value="${a.min ? cantTxt(a.min).replace(",", ".") : ""}" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Mínimo de ${esc(nombreArt(a))}"></label>
          <button class="s-art-v" data-elegirart="${esc(a.id)}" title="Cargar un movimiento de este artículo" aria-label="${esc(nombreArt(a))}: hay ${cantTxt(cant)} ${esc(a.uni)}${est === "bajo" ? ", hay que reponer" : est === "sin" ? ", sin stock" : ""}. Cargar movimiento">
            <span class="s-cant">${cantTxt(cant)}</span><span class="s-uni">${esc(a.uni)}</span>
          </button>
          <button class="x" data-borrarart="${esc(a.id)}" aria-label="Borrar ${esc(nombreArt(a))}">×</button>
        </div>`;
        const n = movs.filter(m => m.art === a.id).length;
        const conf = borrandoArt !== a.id ? "" : `<div class="acept" role="alertdialog" aria-labelledby="ba-txt">
          <span id="ba-txt">¿Borrar ${esc(nombreArt(a))}${n ? ` y sus ${n} movimiento(s)` : ""}?</span>
          <button class="btn warn sm" data-borrarartok="${esc(a.id)}">Sí, borrar</button>
          <button class="btn ghost sm" data-cancelart="1">Cancelar</button></div>`;
        return fila + conf;
      }).join("") + `</div>`;
    }).join("");

  // Movimientos (los del artículo elegido, o todos)
  const elegido = arts.find(a => a.id === artElegido);
  $("s-movs-h").textContent = elegido ? `Movimientos de ${nombreArt(elegido)}` : "Movimientos";
  $("s-ver-todos").hidden = !elegido;
  const porId = new Map(arts.map(a => [a.id, a]));
  const lista = movs.filter(m => !elegido || m.art === elegido.id)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id.localeCompare(a.id));
  $("s-movs").innerHTML = lista.length ? lista.map(m => {
    const a = porId.get(m.art);
    const signo = { entrada: "+", salida: "−", conteo: "=" }[m.tipo];
    const clase = { entrada: "mas", salida: "menos", conteo: "" }[m.tipo];
    const fila = `<tr>
      <td>${dmy(m.fecha)}</td>
      <td>${esc(nombreArt(a))}</td>
      <td class="n ${clase}">${signo} ${cantTxt(m.cant)} <span class="muted">${esc(a?.uni || "")}</span></td>
      <td>${esc(m.nota) || `<span class="muted">${m.tipo === "conteo" ? "Conteo" : "Sin nota"}</span>`}</td>
      <td><button class="x" data-borrarmovs="${esc(m.id)}" aria-label="Borrar movimiento de ${esc(nombreArt(a))}">×</button></td>
    </tr>`;
    const conf = borrandoMovStock !== m.id ? "" : `<tr><td colspan="5"><div class="acept" role="alertdialog" aria-labelledby="bms-txt">
      <span id="bms-txt">¿Borrar este movimiento? El stock se recalcula.</span>
      <button class="btn warn sm" data-borrarmovsok="${esc(m.id)}">Sí, borrar</button>
      <button class="btn ghost sm" data-cancelmovs="1">Cancelar</button></div></td></tr>`;
    return fila + conf;
  }).join("") : `<tr><td colspan="5" class="empty">${movs.length ? "Este artículo no tiene movimientos." : "Todavía no hay movimientos. Cada compra, cada salida para una obra y cada conteo queda acá."}</td></tr>`;

  if (typeof renderMenuStock === "function") renderMenuStock();
}

/** Botones de tipo, ayuda y lo que dice el campo de cantidad. */
function pintarTipoStock() {
  document.querySelectorAll("#s-tipo [data-stipo]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.stipo === tipoStock)));
  const a = articulos().find(x => x.id === $("s-art").value);
  const uni = a ? ` (${a.uni})` : "";
  $("s-cant-et").textContent = (tipoStock === "conteo" ? "Cantidad que hay" : "Cantidad") + uni;
  $("s-ayuda").textContent = {
    entrada: "Lo que llega al taller: compras a proveedores, devoluciones de obra.",
    salida: "Lo que se usa: material que sale para una obra o se descarta.",
    conteo: "Contaste lo que hay: el stock queda en esa cantidad (sirve para corregirlo).",
  }[tipoStock];
}

function errorStock(id, msg) {
  $(id).textContent = msg;
  $(id).hidden = !msg;
}

function abrirStock(art) {
  artElegido = art || "";
  borrandoArt = borrandoMovStock = null;
  show("stock");
  if (art) { $("s-form").scrollIntoView({ behavior: "smooth", block: "start" }); $("s-cant").focus({ preventScroll: true }); }
  else $("s-h").focus();
}

/** Elige un artículo en el formulario (y filtra sus movimientos). */
function elegirArticulo(id) {
  artElegido = id;
  renderStock();
  $("s-form").scrollIntoView({ behavior: "smooth", block: "start" });
  $("s-cant").focus({ preventScroll: true });
}

// ---- Formulario de movimiento ----
$("s-tipo").addEventListener("click", e => {
  const b = e.target.closest("[data-stipo]");
  if (!b) return;
  tipoStock = b.dataset.stipo;
  pintarTipoStock();
});
$("s-art").onchange = e => { artElegido = e.target.value; renderStock(); };

$("s-guardar").onclick = () => {
  const a = articulos().find(x => x.id === $("s-art").value), cant = leerCant($("s-cant").value);
  if (!a) { errorStock("s-error", "Elegí el artículo."); $("s-art").focus(); return; }
  if (!(cant >= 0) || (cant === 0 && tipoStock !== "conteo")) { errorStock("s-error", tipoStock === "conteo" ? "Poné la cantidad que hay (puede ser 0)." : "Poné una cantidad mayor a cero."); $("s-cant").focus(); return; }
  const actuales = movsStock(), antes = existencias(actuales)[a.id] || 0;
  if (tipoStock === "salida" && cant > antes) {
    // Se deja guardar (puede que el stock no esté al día), pero se avisa
    toast(`Ojo: había ${cantTxt(antes)} ${a.uni} y salen ${cantTxt(cant)}. Hacé un conteo para corregirlo.`);
  }
  const m = { id: nuevoIdUnico(new Set(actuales.map(x => x.id))), art: a.id, fecha: esFecha($("s-fecha").value) ? $("s-fecha").value : hoy(), tipo: tipoStock, cant, nota: $("s-nota").value.trim() };
  errorStock("s-error", "");
  save(CLAVES.stockMov, [...actuales, m]);
  $("s-cant").value = "";
  $("s-nota").value = "";
  $("s-cant").removeAttribute("aria-invalid");
  renderStock();
  const ahora = existencias()[a.id] || 0;
  if (tipoStock !== "salida" || cant <= antes) {
    toast(`${nombreArt(a)}: ${tipoStock === "conteo" ? "quedan" : "ahora hay"} ${cantTxt(ahora)} ${a.uni}${estadoStock(a, ahora) === "bajo" ? " (hay que reponer)" : ""}`);
  }
  $("s-cant").focus();
};
["s-cant", "s-nota"].forEach(id => $(id).addEventListener("keydown", e => { if (e.key === "Enter") $("s-guardar").click(); }));

// ---- Alta de artículos ----
/** Nombres que se sugieren al escribir: los perfiles y accesorios de la lista de precios y los vidrios. */
function pintarSugerencias() {
  const cat = $("s-n-cat").value, nombres = new Set();
  if (cat === "perfiles") P.lineas.forEach(l => l.perfiles.forEach(p => p.n && nombres.add(lindo(p.n))));
  else if (cat === "vidrios") (P.vidrios || []).forEach(v => v.n && nombres.add(v.n));
  else P.lineas.forEach(l => l.accesorios.forEach(x => x.n && nombres.add(lindo(x.n))));
  $("s-sugerencias").innerHTML = [...nombres].sort((a, b) => a.localeCompare(b, "es")).map(n => `<option value="${esc(n)}">`).join("");
}
function pintarAlta() {
  if (!$("s-n-cat").options.length) {
    $("s-n-cat").innerHTML = CATEGORIAS_STOCK.map(c => `<option value="${c.id}">${esc(c.n)}</option>`).join("");
    $("s-n-uni").innerHTML = UNIDADES_STOCK.map(u => `<option>${esc(u)}</option>`).join("");
    $("s-cat-f").innerHTML = `<option value="">Todas</option>` + CATEGORIAS_STOCK.map(c => `<option value="${c.id}">${esc(c.n)}</option>`).join("");
  }
  $("s-n-uni").value = catStock($("s-n-cat").value).uni;
  pintarSugerencias();
}
$("s-n-cat").onchange = pintarAlta;

$("s-agregar").onclick = () => {
  const n = $("s-n-nombre").value.trim(), det = $("s-n-det").value.trim();
  const ini = $("s-n-ini").value.trim(), min = $("s-n-min").value.trim();
  if (!n) { errorStock("s-n-error", "Escribí el nombre del artículo."); $("s-n-nombre").focus(); return; }
  if (ini && !(leerCant(ini) >= 0)) { errorStock("s-n-error", "El stock inicial tiene que ser un número."); $("s-n-ini").focus(); return; }
  if (min && !(leerCant(min) >= 0)) { errorStock("s-n-error", "El mínimo tiene que ser un número."); $("s-n-min").focus(); return; }
  const arts = articulos(), cat = $("s-n-cat").value;
  if (arts.some(a => a.cat === cat && sinTildes(a.n) === sinTildes(n) && sinTildes(a.det) === sinTildes(det))) {
    errorStock("s-n-error", "Ese artículo ya está en la lista. Si es otro color o medida, ponelo en \"Detalle\".");
    $("s-n-det").focus();
    return;
  }
  errorStock("s-n-error", "");
  const a = normalizarArticulos([{ id: "s-" + nuevoIdUnico(new Set(arts.map(x => x.id))), cat, n, det, uni: $("s-n-uni").value, min: leerCant(min) || 0 }])[0];
  save(CLAVES.stockArt, [...arts, a]);
  // El stock inicial queda como un conteo (así se ve en los movimientos de dónde salió)
  if (ini) {
    const movs = movsStock();
    save(CLAVES.stockMov, [...movs, { id: nuevoIdUnico(new Set(movs.map(x => x.id))), art: a.id, fecha: hoy(), tipo: "conteo", cant: leerCant(ini), nota: "Stock inicial" }]);
  }
  ["s-n-nombre", "s-n-det", "s-n-ini", "s-n-min"].forEach(id => { $(id).value = ""; $(id).removeAttribute("aria-invalid"); });
  renderStock();
  toast(`Agregado: ${nombreArt(a)}${ini ? ` (${cantTxt(leerCant(ini))} ${a.uni})` : ""}`);
  $("s-n-nombre").focus();
};
["s-n-nombre", "s-n-det", "s-n-ini", "s-n-min"].forEach(id => $(id).addEventListener("keydown", e => { if (e.key === "Enter") $("s-agregar").click(); }));

// ---- Lista de artículos: buscar, filtrar, editar, borrar ----
$("s-q").addEventListener("input", renderStock);
$("s-cat-f").onchange = renderStock;
$("s-bajo").onchange = e => { soloBajo = e.target.checked; save(CLAVE_STOCK_BAJO, soloBajo); renderStock(); };

// Nombre, detalle y mínimo se editan en la misma lista (se guarda al salir del campo)
$("s-lista").addEventListener("change", e => {
  const el = e.target, campo = el.dataset.sedit;
  if (!campo) return;
  const arts = articulos(), a = arts.find(x => x.id === el.dataset.art);
  if (!a) return;
  if (campo === "min") {
    const v = el.value.trim() === "" ? 0 : leerCant(el.value);
    if (!(v >= 0)) { toast("El mínimo tiene que ser un número"); el.focus(); return; }
    a.min = v;
  } else {
    const v = el.value.trim();
    if (campo === "n" && !v) { el.value = a.n; return; }
    a[campo] = v;
  }
  save(CLAVES.stockArt, arts);
  renderStock();
});
$("s-lista").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.dataset.sedit) e.target.blur(); });

$("s-lista").addEventListener("click", e => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.elegirart) { elegirArticulo(t.dataset.elegirart); return; }
  if (t.dataset.borrarart) {
    borrandoArt = t.dataset.borrarart;
    renderStock();
    $("s-lista").querySelector("[data-cancelart]")?.focus();
    return;
  }
  if (t.dataset.cancelart) { const id = borrandoArt; borrandoArt = null; renderStock(); $("s-lista").querySelector(`[data-borrarart="${CSS.escape(id)}"]`)?.focus(); return; }
  if (t.dataset.borrarartok) {
    const id = t.dataset.borrarartok;
    borrandoArt = null;
    save(CLAVES.stockMov, movsStock().filter(m => m.art !== id));
    save(CLAVES.stockArt, articulos().filter(a => a.id !== id));
    renderStock();
    toast("Artículo borrado");
    $("s-q").focus();
  }
});

$("s-ver-todos").onclick = () => { artElegido = ""; renderStock(); $("s-movs-h").focus(); };
$("s-movs").addEventListener("click", e => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.borrarmovs) { borrandoMovStock = t.dataset.borrarmovs; renderStock(); $("s-movs").querySelector("[data-cancelmovs]")?.focus(); return; }
  if (t.dataset.cancelmovs) { borrandoMovStock = null; renderStock(); return; }
  if (t.dataset.borrarmovsok) {
    save(CLAVES.stockMov, movsStock().filter(m => m.id !== t.dataset.borrarmovsok));
    borrandoMovStock = null;
    renderStock();
    toast("Movimiento borrado: el stock se recalculó");
  }
});

$("s-fecha").value = hoy();
pintarAlta();
