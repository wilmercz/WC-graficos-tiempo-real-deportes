/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CAMBIO VISTA - Placa animada de sustitución (estilos en styles/cambio-local.css)
 * ═══════════════════════════════════════════════════════════════════════════
 * Solo dibuja; de dónde vienen los datos lo decide quien la usa (hoy cambio-local.js, la página de OBS
 * sin internet; mañana puede usarla también panel-cambio.js de la web).
 *
 *   const vista = new CambioVista(contenedor);
 *   vista.mostrar({ equipo, nombreEquipo, escudo, minuto, cambios: [{ entraNumero, entraNombre, saleNumero, saleNombre }] }, ms);
 *   vista.agregar(cambio, ms)   → otro cambio del mismo equipo con la placa al aire (doble / triple cambio)
 *   vista.ocultar()             → sale; onOculta() cuando terminó
 *
 * Animación: la placa entra desde la derecha, el escudo salta con un aro que gira, cae el título,
 * aparece el que SALE (rojo) y después baja el que ENTRA (verde) con un destello; el que sale se apaga
 * un poco. Las flechas laten y una barra dorada abajo marca el tiempo que le queda.
 */

const CL_MAX_PLACA = 3;
const CL_TITULOS = { 1: 'SUSTITUCIÓN', 2: 'DOBLE <b>CAMBIO</b>', 3: 'TRIPLE <b>CAMBIO</b>' };
const CL_SALIDA_MS = 600; // = cl-placa-sale en el CSS

const CL_SVG_CAMISETA = (claro, oscuro, id) => `
<svg viewBox="0 0 100 100" aria-hidden="true">
  <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="${claro}"/><stop offset="1" stop-color="${oscuro}"/></linearGradient></defs>
  <path d="M33 8 L43 4 Q50 13 57 4 L67 8 L94 24 L84 44 L72 37 L72 95 L28 95 L28 37 L16 44 L6 24 Z"
        fill="url(#${id})" stroke="rgba(255,255,255,.55)" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M43 4 Q50 13 57 4" fill="none" stroke="rgba(255,255,255,.8)" stroke-width="3"/>
</svg>`;

const CL_SVG_FLECHA_ARRIBA = '<svg viewBox="0 0 24 24"><path d="M12 4 L21 15 H15 V20 H9 V15 H3 Z" fill="#fff"/></svg>';
const CL_SVG_FLECHA_ABAJO = '<svg viewBox="0 0 24 24"><path d="M12 20 L3 9 H9 V4 H15 V9 H21 Z" fill="#fff"/></svg>';
const CL_SVG_ICONO_CAMBIO = `<svg class="cl-icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
  <path d="M7 4 V18 M7 4 L3 8 M7 4 L11 8"/><path d="M17 20 V6 M17 20 L13 16 M17 20 L21 16"/></svg>`;

let clContadorSvg = 0;

export default class CambioVista {
    constructor(contenedor) {
        this.contenedor = contenedor;
        this.placa = null;
        this.equipo = null;
        this.cantidad = 0;
        this.saliendo = false;
        this.timer = null;
        this.onOculta = null;
    }

    get alAire() { return !!this.placa && !this.saliendo; }

    /** ¿Puede sumarse a la placa que está al aire? (mismo equipo y sin pasar de 3) */
    puedeAgregar(equipo) {
        return this.alAire && this.equipo === equipo && this.cantidad < CL_MAX_PLACA;
    }

    mostrar(datos, duracionMs) {
        clearTimeout(this.timer);
        this.equipo = datos.equipo;
        this.cantidad = 0;
        this.saliendo = false;

        const escudo = (datos.escudo || '').trim();
        const inicial = clEsc((datos.nombreEquipo || '?').trim().charAt(0));
        const minuto = String(datos.minuto || '').trim();

        this.contenedor.innerHTML = `
            <div class="cl-placa">
                <div class="cl-cabecera">
                    <div class="cl-escudo${datos.escudoColor ? ' cl-escudo-color' : ''}"><span class="cl-aro"></span>
                        ${escudo ? `<img src="${clEsc(escudo)}" alt="">` : `<span class="cl-escudo-inicial">${inicial}</span>`}
                    </div>
                    <div class="cl-titulos">
                        <div class="cl-titulo">${CL_SVG_ICONO_CAMBIO}<span class="cl-titulo-texto">${CL_TITULOS[1]}</span></div>
                        <div class="cl-equipo">${clEsc(datos.nombreEquipo || '')}</div>
                    </div>
                    ${minuto ? `<div class="cl-minuto">${clEsc(minuto)}'</div>` : ''}
                </div>
                <div class="cl-lista"><div class="cl-tiempo"></div></div>
            </div>`;
        this.placa = this.contenedor.querySelector('.cl-placa');
        const img = this.placa.querySelector('.cl-escudo img');
        if (img) img.onerror = () => { img.outerHTML = `<span class="cl-escudo-inicial">${inicial}</span>`; };

        (datos.cambios || []).slice(0, CL_MAX_PLACA).forEach((c, i) => this.ponerPar(c, false, i));
        this.ponerTitulo();

        void this.placa.offsetWidth; // reflow: que la entrada corra
        this.placa.classList.add('cl-entrar');
        this.programarSalida(duracionMs);
    }

    /** Suma un cambio a la placa al aire y le da más tiempo. */
    agregar(cambio, duracionMs) {
        if (!this.puedeAgregar(this.equipo)) return false;
        this.ponerPar(cambio, true, 0);
        this.ponerTitulo();
        this.programarSalida(duracionMs);
        return true;
    }

    ocultar() {
        clearTimeout(this.timer);
        if (!this.placa || this.saliendo) return;
        this.saliendo = true;
        this.placa.classList.remove('cl-entrar');
        this.placa.classList.add('cl-salir');
        this.timer = setTimeout(() => {
            this.contenedor.innerHTML = '';
            this.placa = null;
            this.equipo = null;
            this.cantidad = 0;
            this.saliendo = false;
            if (this.onOculta) this.onOculta();
        }, CL_SALIDA_MS);
    }

    // ── internos ───────────────────────────────────────────────────────────

    ponerPar(c, conPlacaAlAire, indice) {
        // Tiempos: con la placa entrando, cada pareja ~0.9 s después de la anterior; si llega con la placa al aire, ya
        const base = conPlacaAlAire ? 0.35 : 0.9 + indice * 0.9;
        const par = document.createElement('div');
        par.className = 'cl-par' + (conPlacaAlAire ? ' cl-nuevo' : '');
        par.style.setProperty('--cl-d-sale', `${base}s`);
        par.style.setProperty('--cl-d-entra', `${base + 0.6}s`);
        par.style.setProperty('--cl-d-apaga', `${base + 1.2}s`);
        par.innerHTML = `
            <div class="cl-fila cl-entra">
                ${clCamiseta(c.entraNumero, '#3BE27B', '#0E7A3A')}
                <span class="cl-etiqueta">ENTRA</span>
                <span class="cl-nombre">${clEsc(c.entraNombre || '')}</span>
                <span class="cl-flecha">${CL_SVG_FLECHA_ARRIBA}</span>
            </div>
            <div class="cl-fila cl-sale">
                ${clCamiseta(c.saleNumero, '#FF6A6A', '#9E1616')}
                <span class="cl-etiqueta">SALE</span>
                <span class="cl-nombre">${clEsc(c.saleNombre || '')}</span>
                <span class="cl-flecha">${CL_SVG_FLECHA_ABAJO}</span>
            </div>`;
        const lista = this.placa.querySelector('.cl-lista');
        lista.insertBefore(par, lista.querySelector('.cl-tiempo'));
        this.cantidad++;
    }

    ponerTitulo() {
        const t = this.placa && this.placa.querySelector('.cl-titulo-texto');
        if (t) t.innerHTML = CL_TITULOS[Math.min(this.cantidad, 3)] || CL_TITULOS[1];
        if (this.placa) this.placa.classList.toggle('cl-multiple', this.cantidad > 1);
    }

    programarSalida(duracionMs) {
        clearTimeout(this.timer);
        const ms = Math.max(4000, Number(duracionMs) || 10000);
        // Barra dorada: llena y se vacía en lo que dura
        const barra = this.placa.querySelector('.cl-tiempo');
        if (barra) {
            barra.style.transition = 'none';
            barra.style.transform = 'scaleX(1)';
            void barra.offsetWidth;
            barra.style.transition = `transform ${ms}ms linear`;
            barra.style.transform = 'scaleX(0)';
        }
        this.timer = setTimeout(() => this.ocultar(), ms);
    }
}

function clCamiseta(numero, claro, oscuro) {
    const n = String(numero || '').trim();
    const id = `cl-g${++clContadorSvg}`;
    return `<div class="cl-camiseta">${CL_SVG_CAMISETA(claro, oscuro, id)}<span class="${n.length > 2 ? 'cl-num-largo' : ''}">${clEsc(n)}</span></div>`;
}

function clEsc(t) {
    return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
