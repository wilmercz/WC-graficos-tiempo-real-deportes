/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ALINEACIÓN EN CANCHA — pantalla completa (diseño moderno)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * El MISMO diseño que genera VB.NET para OBS (AlineacionOBS.vb → alineacion_equipo_1/2.html) y que
 * dibuja Arki Live (AlineacionCanchaRenderer.kt), con los mismos valores de alineacion_config.json (v3):
 *
 *   Franja superior   → "ALINEACIÓN" + equipo + escudo + formación (baja desde arriba)
 *   Columna izquierda → titulares (número naranja, nombre, posición, C de capitán; entran en cascada)
 *   Zona derecha      → cancha vertical en perspectiva, arquero ARRIBA; las camisetas caen una a una
 *
 * Datos: Partidos/{p}/ALINEACION_CANCHA (EQUIPO1/2 {numero, nombre, posicion, x, y, capitan}, formacion1/2).
 * Coordenadas del equipo: x 0 = su arco … 1 = medio campo; y 0 = su banda izquierda.
 * Todo con CSS + SVG (sin imágenes, salvo el escudo). Clases con prefijo "ac-" para no chocar con otros paneles.
 */

// alineacion_config.json v3 (AlineacionOBSConfig) — si se cambian allá, cambiarlos aquí también
const CFG = {
    titulo: 'ALINEACIÓN',
    tituloAlto: 13.5,
    nombres: { izq: 5, der: 38, arriba: 18.5, abajo: 93 },
    cancha: { izq: 45, der: 85, arriba: 25, abajo: 80, angostoArriba: 0.08 },
    margenArriba: 0.03,
    margenAbajo: 0.28,
    arqueroProfundidad: 0.04,
    margenLateral: 0.07,
    anchoCamiseta: 5.2,
    tamanoNumero: 2.2,
    escalaArriba: 0.88,
    escalaAbajo: 1.1,
    invertirBandas: true
};

const LARGO = 105;   // medidas reglamentarias para las líneas
const ANCHO = 68;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f = (v) => String(Math.round(v * 1000) / 1000);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** "07" == "7"; "0" se queda como "0". */
function dorsal(v) {
    const t = String(v ?? '').trim();
    return t.replace(/^0+/, '') || (t ? '0' : '');
}

/** Jugadores colocados del equipo (1 o 2) en ALINEACION_CANCHA; [] si no hay. */
export function jugadoresCancha(nodo, indice) {
    const equipo = nodo ? nodo[`EQUIPO${indice}`] : null;
    if (!equipo || typeof equipo !== 'object') return [];
    const vistos = new Set();
    const lista = [];
    Object.values(equipo).forEach(j => {
        if (!j || typeof j !== 'object') return;
        const numero = dorsal(j.numero);
        if (!numero || vistos.has(numero)) return;
        vistos.add(numero);
        const n = (v, d) => { const x = Number(v); return v !== '' && v != null && Number.isFinite(x) ? x : d; };
        lista.push({
            numero,
            nombre: String(j.nombre || '').trim().toUpperCase(),
            posicion: String(j.posicion || '').trim().toUpperCase(),
            x: clamp(n(j.x, 0), 0, 1),
            y: clamp(n(j.y, 0.5), 0, 1),
            capitan: j.capitan === true || j.capitan === 'true'
        });
    });
    return lista;
}

/** 0 arquero, 1 defensa, 2 medio, 3 ataque. */
const linea = (j) => j.posicion === 'GK' ? 0 : j.x < 0.45 ? 1 : j.x < 0.85 ? 2 : 3;

/** La guardada si suma los de campo; si no, la calculada (igual que ZonaCancha.FormacionMostrada). */
export function formacionMostrada(lista, guardada) {
    const campo = lista.filter(j => j.posicion !== 'GK');
    const g = String(guardada || '').trim();
    const lineas = g.split('-').map(t => parseInt(t.trim(), 10));
    if (g && lineas.every(n => n > 0) && lineas.reduce((a, b) => a + b, 0) === campo.length) return g;
    if (!campo.length) return '';
    const defensa = campo.filter(j => j.x < 0.45).length;
    const ataque = campo.filter(j => j.x >= 0.85).length;
    return [defensa, campo.length - defensa - ataque, ataque].filter(n => n > 0).join('-');
}

// ── Geometría (AlineacionOBS.vb: Pto, Profundidad, Pantalla) ────────────────

/** u 0 izq…1 der en pantalla, t 0 arriba…1 abajo → % de la pantalla (trapecio en perspectiva). */
function pto(u, t) {
    const c = CFG.cancha;
    const anchoTotal = c.der - c.izq;
    const angosto = clamp(c.angostoArriba, 0, 0.45) * anchoTotal * (1 - t);
    const izq = c.izq + angosto;
    const der = c.der - angosto;
    return { x: izq + u * (der - izq), y: c.arriba + t * (c.abajo - c.arriba) };
}

function profundidad(j) {
    if (j.posicion === 'GK') return clamp(CFG.arqueroProfundidad, 0, 0.3);
    const arriba = clamp(CFG.margenArriba, 0, 0.45);
    const abajo = clamp(CFG.margenAbajo, 0, 0.45);
    return arriba + clamp(j.x, 0, 1) * (1 - arriba - abajo);
}

function pantalla(j) {
    let u = clamp(j.y, 0, 1);
    if (CFG.invertirBandas) u = 1 - u;
    const m = clamp(CFG.margenLateral, 0, 0.45);
    return pto(m + u * (1 - 2 * m), profundidad(j));
}

const poligono = (puntos) => puntos.map(([u, t]) => { const q = pto(u, t); return `${f(q.x)},${f(q.y)}`; }).join(' ');

function canchaSvg() {
    let s = '<svg class="ac-cancha" viewBox="0 0 100 100" preserveAspectRatio="none">';
    s += '<defs><linearGradient id="ac-cesped" x1="0" y1="0" x2="0" y2="1">'
        + '<stop offset="0" stop-color="#123a8f" stop-opacity=".55"/><stop offset="1" stop-color="#1d4fb8" stop-opacity=".8"/></linearGradient></defs>';
    s += `<polygon points="${poligono([[0, 0], [1, 0], [1, 1], [0, 1]])}" fill="url(#ac-cesped)"/>`;
    const FRANJAS = 10;
    for (let k = 0; k < FRANJAS; k += 2) {
        const a = k / FRANJAS, b = (k + 1) / FRANJAS;
        s += `<polygon points="${poligono([[0, a], [1, a], [1, b], [0, b]])}" fill="rgba(255,255,255,.045)"/>`;
    }
    const areaU = (ANCHO - 40.32) / 2 / ANCHO, areaT = 16.5 / LARGO;
    const chicaU = (ANCHO - 18.32) / 2 / ANCHO, chicaT = 5.5 / LARGO;
    const arcoU = (ANCHO - 7.32) / 2 / ANCHO, arcoT = 2.0 / LARGO;
    s += `<polygon class="ac-lin" points="${poligono([[0, 0], [1, 0], [1, 1], [0, 1]])}"/>`;
    s += `<polyline class="ac-lin" points="${poligono([[0, 0.5], [1, 0.5]])}"/>`;
    [true, false].forEach(arriba => {
        const t = (v) => arriba ? v : 1 - v;
        s += `<polyline class="ac-lin" points="${poligono([[areaU, t(0)], [areaU, t(areaT)], [1 - areaU, t(areaT)], [1 - areaU, t(0)]])}"/>`;
        s += `<polyline class="ac-lin" points="${poligono([[chicaU, t(0)], [chicaU, t(chicaT)], [1 - chicaU, t(chicaT)], [1 - chicaU, t(0)]])}"/>`;
        s += `<polyline class="ac-lin" points="${poligono([[arcoU, t(0)], [arcoU, t(-arcoT)], [1 - arcoU, t(-arcoT)], [1 - arcoU, t(0)]])}"/>`;
        const arco = [];
        for (let g = 0; g <= 40; g++) {
            const ang = Math.PI * g / 40;
            const u = 0.5 + Math.cos(ang) * 9.15 / ANCHO;
            const tt = (11 + Math.sin(ang) * 9.15) / LARGO;
            if (tt >= areaT) arco.push([u, t(tt)]);
        }
        if (arco.length > 1) s += `<polyline class="ac-lin" points="${poligono(arco)}"/>`;
        const pen = pto(0.5, t(11 / LARGO));
        s += `<circle cx="${f(pen.x)}" cy="${f(pen.y)}" r=".18" fill="rgba(190,212,255,.8)"/>`;
    });
    const circulo = [];
    for (let g = 0; g <= 72; g++) {
        const ang = 2 * Math.PI * g / 72;
        circulo.push([0.5 + Math.cos(ang) * 9.15 / ANCHO, 0.5 + Math.sin(ang) * 9.15 / LARGO]);
    }
    s += `<polyline class="ac-lin" points="${poligono(circulo)}"/>`;
    const centro = pto(0.5, 0.5);
    s += `<circle cx="${f(centro.x)}" cy="${f(centro.y)}" r=".2" fill="rgba(190,212,255,.8)"/>`;
    return s + '</svg>';
}

/** Debajo de la camiseta va la primera palabra del nombre (en la base: apellidos primero). */
const nombreCancha = (j) => (j.nombre.split(' ').find(p => p) || `#${j.numero}`);

/**
 * HTML del escenario (16:9) para un equipo.
 * @param equipo { nombre, escudoUrl, jugadores (de jugadoresCancha), formacionGuardada }
 */
export function htmlAlineacionCancha(equipo) {
    // Arquero, defensas, medios, delanteros; en cada línea de izquierda a derecha en pantalla
    const orden = equipo.jugadores.slice().sort((a, b) => (linea(a) - linea(b)) || (pantalla(a).x - pantalla(b).x));
    const formacion = formacionMostrada(equipo.jugadores, equipo.formacionGuardada);
    const n = CFG.nombres;

    let h = '<svg width="0" height="0" style="position:absolute"><defs><symbol id="ac-cam" viewBox="0 0 100 100">'
        + '<path class="ac-tela" d="M32 7 L42 3 Q50 11 58 3 L68 7 L95 22 L86 41 L76 36 L76 95 Q50 99 24 95 L24 36 L14 41 L5 22 Z"/>'
        + '<path class="ac-cuello" d="M42 4 Q50 12 58 4"/></symbol></defs></svg>';
    h += '<div class="ac-stage" id="ac-stage">';
    h += canchaSvg();

    // Franja superior
    h += `<div class="ac-zona ac-cab" style="left:0;top:0;width:100%;height:${f(CFG.tituloAlto)}%">`;
    h += equipo.escudoUrl ? `<img class="ac-esc" src="${esc(equipo.escudoUrl)}" alt="">` : '<div class="ac-barra"></div>';
    h += `<div class="ac-txt"><span class="ac-sub">${esc(CFG.titulo)}</span><span class="ac-eq">${esc(equipo.nombre)}</span></div>`;
    if (formacion) h += `<div class="ac-form"><small>FORMACIÓN</small><b>${esc(formacion)}</b></div>`;
    h += '</div>';

    // Titulares
    h += `<div class="ac-zona ac-lista" style="left:${f(n.izq)}%;top:${f(n.arriba)}%;width:${f(n.der - n.izq)}%;height:${f(n.abajo - n.arriba)}%">`;
    h += `<div class="ac-tit">TITULARES<span>${orden.length}</span></div><div class="ac-filas">`;
    orden.forEach((j, i) => {
        h += `<div class="ac-fila" style="animation-delay:${f(0.45 + i * 0.08)}s">`
            + `<span class="ac-num">${esc(j.numero)}</span>`
            + `<span class="ac-nom">${esc(j.nombre || '#' + j.numero)}${j.capitan ? '<span class="ac-capi">C</span>' : ''}</span>`
            + `<span class="ac-pos">${esc(j.posicion)}</span></div>`;
    });
    h += '</div></div>';

    // Camisetas
    const escala = (j) => CFG.escalaArriba + profundidad(j) * (CFG.escalaAbajo - CFG.escalaArriba);
    orden.forEach((j, i) => {
        const p = pantalla(j);
        h += `<div class="ac-jug${j.posicion === 'GK' ? ' ac-gk' : ''}" style="left:${f(p.x)}%;top:${f(p.y)}%;--s:${f(escala(j))};animation-delay:${f(1.0 + i * 0.09)}s">`
            + '<svg viewBox="0 0 100 100"><use href="#ac-cam"/></svg>'
            + `<span class="ac-n">${esc(j.numero)}</span>`
            + (j.capitan ? '<span class="ac-c">C</span>' : '') + '</div>';
    });
    // Nombres en una capa aparte, por encima de todas las camisetas
    orden.forEach((j, i) => {
        const p = pantalla(j);
        const mitadAlto = CFG.anchoCamiseta * 16 / 9 * escala(j) * 0.46;
        h += `<div class="ac-lbl" style="left:${f(p.x)}%;top:${f(p.y + mitadAlto)}%;animation-delay:${f(1.15 + i * 0.09)}s">${esc(nombreCancha(j))}</div>`;
    });
    return h + '</div>';
}

/** Escenario 16:9 lo más grande que entre; 1 em = 1 % del ancho (como el HTML de OBS). */
export function ajustarEscenario(contenedor) {
    const s = contenedor.querySelector('.ac-stage');
    if (!s) return;
    const W = contenedor.clientWidth || window.innerWidth;
    const H = contenedor.clientHeight || window.innerHeight;
    const w = Math.min(W, H * 16 / 9);
    s.style.width = `${w}px`;
    s.style.height = `${w * 9 / 16}px`;
    s.style.fontSize = `${w / 100}px`;
}

export const ANCHO_CAMISETA = CFG.anchoCamiseta;
export const TAMANO_NUMERO = CFG.tamanoNumero;
