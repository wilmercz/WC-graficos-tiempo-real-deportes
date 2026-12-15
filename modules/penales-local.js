/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PENALES LOCAL - Tanda de penales con diseño propio (marcador_local.html, OBS sin internet)
 * ═══════════════════════════════════════════════════════════════════════════
 * Lee lo mismo que panel-penales.js de la web (PARTIDOACTUAL, lo manda VB.NET: FrmControl.PenalesTanda.vb):
 *   MARCADOR_PENALES, PENALES1/2, PENALES_SERIE1/2 (1 gol, 0 fallo; se acumula en muerte súbita),
 *   PENALES_TURNO, EQUIPO1/2, MARCADOR_ESCUDO1/2 (+ ESCUDO1/2_URL), MOSTRAR_ESCUDOS_MARCADOR.
 * Lo usan la página local (marcador_local.html) y la web overlay (index.html / app.js), con los datos de VB.NET
 * o de Arki Deportes / Arki Live. En la web no hay MARCADOR_ESCUDO*: usa ESCUDO1/2_URL en círculo claro.
 *
 * Diseño (styles/penales-local.css):
 *  - Cabecera "TANDA DE PENALES" (o "MUERTE SÚBITA" pasados los 5 y 5) con un arco dibujado.
 *  - Por equipo: escudo con aro, nombre, marcador grande y los tiros: balón verde que estalla en GOL,
 *    X roja que tiembla en FALLO, el próximo tiro con un anillo que late en el equipo que patea.
 *  - Cartel "¡GOL!" / "¡FALLÓ!" que salta sobre la fila del tiro nuevo; el marcador da un salto.
 *  - Cuando la tanda ya está decidida, el ganador se ilumina en dorado (GANADOR).
 * Tamaño en OBS: CSS personalizado → :root { --penales-escala: 0.9; }
 */

const PL_RUTA = '/ARKI_DEPORTES/PARTIDOACTUAL';
const PL_TIROS_BASE = 5;
const PL_MAX_VISIBLES = 8;  // en muerte súbita larga se ven los últimos 8
const PL_CARTEL_MS = 2200;

const PL_SVG_BALON = `<svg viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="20" cy="20" r="18" fill="#fff"/>
  <path d="M20 12.5 L27 17.6 L24.4 25.8 H15.6 L13 17.6 Z" fill="#111"/>
  <path d="M20 12.5 V4 M27 17.6 L35 14.5 M24.4 25.8 L29.5 33 M15.6 25.8 L10.5 33 M13 17.6 L5 14.5" stroke="#111" stroke-width="2"/>
  <circle cx="20" cy="20" r="18" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1.5"/></svg>`;
const PL_SVG_X = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M12 12 L28 28 M28 12 L12 28" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>`;
const PL_SVG_ARCO = `<svg class="pl-arco" viewBox="0 0 60 34" aria-hidden="true">
  <path d="M4 32 V4 H56 V32" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>
  <path d="M10 4 V32 M18 4 V32 M26 4 V32 M34 4 V32 M42 4 V32 M50 4 V32 M4 12 H56 M4 20 H56 M4 28 H56" stroke="currentColor" stroke-width="1" opacity=".45"/>
  <circle class="pl-arco-balon" cx="30" cy="22" r="5" fill="#fff"/></svg>`;

export default class PenalesLocal {
    constructor(db) {
        this.db = db;
        this.contenedor = document.getElementById('penales-local');
        this.visible = false;
        this.antes = null;        // { n1, n2, s1, s2 } de la foto anterior (para saber qué tiro es nuevo)
        this.timerCartel = null;
    }

    initialize() {
        this.contenedor.innerHTML = `
            <div class="pl-placa">
                <div class="pl-cabecera">${PL_SVG_ARCO}<span class="pl-titulo">TANDA DE PENALES</span></div>
                <div class="pl-filas">
                    <div class="pl-fila" data-eq="1"></div>
                    <div class="pl-fila" data-eq="2"></div>
                </div>
                <div class="pl-cartel"></div>
            </div>`;
        this.placa = this.contenedor.querySelector('.pl-placa');
        this.filas = { 1: this.contenedor.querySelector('.pl-fila[data-eq="1"]'), 2: this.contenedor.querySelector('.pl-fila[data-eq="2"]') };
        this.titulo = this.contenedor.querySelector('.pl-titulo');
        this.cartel = this.contenedor.querySelector('.pl-cartel');
        this.db.ref(PL_RUTA).on('value', s => this.alLeer(s.val()));
        console.log('✅ PenalesLocal: listo');
    }

    alLeer(d) {
        if (!d) return;
        const mostrar = d.MARCADOR_PENALES === true || d.MARCADOR_PENALES === 'true';
        if (!mostrar) {
            if (this.visible) {
                this.visible = false;
                this.placa.classList.remove('pl-visible');
            }
            this.antes = null;
            return;
        }

        const s1 = plSerie(d.PENALES_SERIE1), s2 = plSerie(d.PENALES_SERIE2);
        const g1 = Number(d.PENALES1 ?? plGoles(s1)) || 0, g2 = Number(d.PENALES2 ?? plGoles(s2)) || 0;
        const turno = Number(d.PENALES_TURNO || d.PENALES_INICIA || 1) === 2 ? 2 : 1;
        const ganador = plGanador(s1, s2);
        const muerteSubita = s1.length > PL_TIROS_BASE || s2.length > PL_TIROS_BASE
            || (s1.length === PL_TIROS_BASE && s2.length === PL_TIROS_BASE && !ganador);

        // Tiro nuevo: la serie de un equipo creció en uno (no al abrir la página ni en una corrección)
        let nuevo = null;
        if (this.antes) {
            if (s1.length === this.antes.n1 + 1 && s2.length === this.antes.n2) nuevo = { eq: 1, gol: s1[s1.length - 1] === 1 };
            else if (s2.length === this.antes.n2 + 1 && s1.length === this.antes.n1) nuevo = { eq: 2, gol: s2[s2.length - 1] === 1 };
        }
        const subio1 = this.antes && g1 > this.antes.g1, subio2 = this.antes && g2 > this.antes.g2;
        this.antes = { n1: s1.length, n2: s2.length, g1, g2 };

        // Mismas casillas para los dos equipos: 5, o más en muerte súbita (+1 para el próximo tiro)
        let total = Math.max(PL_TIROS_BASE, s1.length, s2.length);
        if (!ganador && Math.max(s1.length, s2.length) >= PL_TIROS_BASE && s1.length === s2.length) total = s1.length + 1;
        const desde = Math.max(0, total - PL_MAX_VISIBLES);

        // A color → círculo claro. Sin la marca (web: escudos de la nube, casi siempre a color) también claro.
        const aColor = (eq) => d[`MARCADOR_ESCUDO${eq}`] ? d[`MARCADOR_ESCUDO${eq}_COLOR`] === true : true;
        const escudoColor = [aColor(1), aColor(2)];
        const sinEscudos = d.MOSTRAR_ESCUDOS_MARCADOR === false || (d.MOSTRAR_ESCUDOS_MARCADOR === undefined && d.MOSTRAR_ESCUDOS === false);
        const escudos = sinEscudos ? ['', ''] : [
            d.MARCADOR_ESCUDO1 || d.ESCUDO1_URL || '', d.MARCADOR_ESCUDO2 || d.ESCUDO2_URL || ''];

        this.titulo.textContent = ganador ? '¡TANDA DEFINIDA!' : (muerteSubita ? 'MUERTE SÚBITA' : 'TANDA DE PENALES');
        this.placa.classList.toggle('pl-muerte', muerteSubita && !ganador);
        this.placa.classList.toggle('pl-definida', !!ganador);

        [1, 2].forEach(eq => {
            this.pintarFila(eq, {
                nombre: String((eq === 1 ? d.EQUIPO1 : d.EQUIPO2) || `EQUIPO ${eq}`).toUpperCase(),
                escudo: escudos[eq - 1],
                escudoColor: escudoColor[eq - 1],
                goles: eq === 1 ? g1 : g2,
                serie: eq === 1 ? s1 : s2,
                total, desde,
                patea: !ganador && turno === eq,
                ganador: ganador === eq,
                perdedor: ganador && ganador !== eq,
                nuevo: nuevo && nuevo.eq === eq,
                salto: eq === 1 ? subio1 : subio2
            });
        });

        if (!this.visible) {
            this.visible = true;
            void this.placa.offsetWidth;
            this.placa.classList.add('pl-visible');
        }
        if (nuevo) this.mostrarCartel(nuevo);
    }

    pintarFila(eq, f) {
        const fila = this.filas[eq];
        fila.className = 'pl-fila' + (f.patea ? ' pl-patea' : '') + (f.ganador ? ' pl-ganador' : '') + (f.perdedor ? ' pl-perdedor' : '');
        const inicial = plEsc(f.nombre.charAt(0) || '?');
        let tiros = '';
        if (f.desde > 0) tiros += `<span class="pl-mas">+${f.desde}</span>`;
        for (let i = f.desde; i < f.total; i++) {
            const v = f.serie[i];
            const ultimo = i === f.serie.length - 1;
            const extra = i >= PL_TIROS_BASE && i === Math.max(PL_TIROS_BASE, f.desde) ? ' pl-corte' : '';
            if (v === 1) tiros += `<span class="pl-tiro pl-gol${f.nuevo && ultimo ? ' pl-nuevo' : ''}${extra}">${PL_SVG_BALON}</span>`;
            else if (v === 0) tiros += `<span class="pl-tiro pl-fallo${f.nuevo && ultimo ? ' pl-nuevo' : ''}${extra}">${PL_SVG_X}</span>`;
            else {
                const proximo = f.patea && i === f.serie.length;
                tiros += `<span class="pl-tiro pl-pendiente${proximo ? ' pl-proximo' : ''}${extra}"><i>${i + 1}</i></span>`;
            }
        }
        fila.innerHTML = `
            <div class="pl-escudo${f.escudoColor ? ' pl-escudo-color' : ''}"><span class="pl-aro"></span>${f.escudo
                ? `<img src="${plEsc(f.escudo)}" alt="" onerror="this.outerHTML='<b>${inicial}</b>'">` : `<b>${inicial}</b>`}</div>
            <div class="pl-nombre">${plEsc(f.nombre)}${f.ganador ? '<em class="pl-chip">GANADOR</em>' : ''}</div>
            <div class="pl-goles${f.salto ? ' pl-salto' : ''}">${f.goles}</div>
            <div class="pl-tiros">${tiros}</div>
            <div class="pl-turno">${f.patea ? '<span>PATEA</span>' : ''}</div>`;
    }

    mostrarCartel({ eq, gol }) {
        clearTimeout(this.timerCartel);
        this.cartel.className = 'pl-cartel';
        void this.cartel.offsetWidth;
        this.cartel.textContent = gol ? '¡GOL!' : '¡FALLÓ!';
        this.cartel.className = `pl-cartel pl-cartel-${gol ? 'gol' : 'fallo'} pl-cartel-eq${eq} pl-cartel-ver`;
        this.timerCartel = setTimeout(() => { this.cartel.className = 'pl-cartel'; }, PL_CARTEL_MS);
    }
}

/** Serie como lista de 1/0 (Firebase a veces la guarda como objeto {0:1,1:0}). */
function plSerie(s) {
    if (!s) return [];
    const lista = Array.isArray(s) ? s : Object.keys(s).sort((a, b) => a - b).map(k => s[k]);
    return lista.map(v => (v === 1 || v === '1' || v === true) ? 1 : 0);
}

function plGoles(s) { return s.reduce((a, v) => a + v, 0); }

/** 1 o 2 si la tanda ya no se puede empatar; 0 si sigue. */
function plGanador(s1, s2) {
    const g1 = plGoles(s1), g2 = plGoles(s2), n1 = s1.length, n2 = s2.length;
    if (n1 <= PL_TIROS_BASE && n2 <= PL_TIROS_BASE) {
        const quedan1 = PL_TIROS_BASE - n1, quedan2 = PL_TIROS_BASE - n2;
        if (g1 > g2 + quedan2) return 1;
        if (g2 > g1 + quedan1) return 2;
        if (n1 < PL_TIROS_BASE || n2 < PL_TIROS_BASE) return 0;
    }
    if (n1 === n2 && g1 !== g2) return g1 > g2 ? 1 : 2; // muerte súbita: mismos tiros y uno arriba
    return 0;
}

function plEsc(t) {
    return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
