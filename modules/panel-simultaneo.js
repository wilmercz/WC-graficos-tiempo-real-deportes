/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PANEL SIMULTÁNEO — el marcador del OTRO partido de la fecha
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Qué partido y cómo mostrarlo: /ARKI_DEPORTES/PARTIDOACTUAL/SIMULTANEO (lo escriben VB.NET y ArkiLive)
 *   CODIGOCAMPEONATO, CODIGOPARTIDO, EQUIPO1/2, ESCUDO1_URL/ESCUDO2_URL, ESTADIO, LUGAR,
 *   MOSTRAR (bool), AMPLIAR (hora del servidor: pulso), AMPLIAR_SEG, AUTO_GOL (bool)
 * El marcador y el reloj NO se copian: se leen en vivo de la ruta maestra de ese partido
 *   /ARKI_DEPORTES/DatosFutbol/Campeonatos/{camp}/Partidos/{partido}
 * (mismos campos que el principal: GOLES1/2, NumeroDeTiempo, FECHA_PLAY, CRONO_*, TIEMPOJUEGO).
 *
 * Cómo se ve:
 *  - Cancha táctica al aire: tarjeta discreta ARRIBA, sobre la barra de los equipos (la zona del partido
 *    principal no se mueve). AMPLIAR / gol: la franja de abajo pasa a ser una tarjeta grande unos segundos.
 *  - Con cámara (sin cancha táctica): barrita debajo del marcador principal; AMPLIAR / gol: tarjeta abajo al
 *    centro unos segundos.
 *  - Gol en el otro partido: "⚽ GOL DE X" y se resalta su marcador; con AUTO_GOL además se amplía.
 *  - Final: "FINAL" (la tarjeta queda con el resultado hasta que se quite).
 */

function msDe(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return v > 0 ? v : null;
    const n = Number(v);
    if (Number.isFinite(n) && String(v).trim() !== '') return n > 0 ? n : null;
    const ms = new Date(v).getTime();
    return Number.isFinite(ms) ? ms : null;
}

function esc(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const GOL_AVISO_MS = 15000;

class PanelSimultaneo {
    constructor(db) {
        this.db = db;
        this.nodoRef = db.ref('/ARKI_DEPORTES/PARTIDOACTUAL/SIMULTANEO');
        this.nodo = null;
        this.maestra = null;
        this.maestraRef = null;
        this.rutaMaestra = '';
        this.serverOffset = 0;
        this.ampliadoHasta = 0;
        this.ultimoPulso = null;
        this.golesPrevios = null;
        this.golEquipo = 0;
        this.golHasta = 0;
        this.periodoPrevio = null;
    }

    initialize() {
        this.crearDom();
        this.db.ref('.info/serverTimeOffset').on('value', s => { this.serverOffset = Number(s.val()) || 0; });
        this.nodoRef.on('value', snap => this.alCambiarNodo(snap.val()));
        setInterval(() => this.render(), 1000);
        console.log('✅ PanelSimultaneo: inicializado');
    }

    ahora() { return Date.now() + this.serverOffset; }

    crearDom() {
        // Con cámara: barrita bajo el marcador + tarjeta grande abajo
        this.barra = document.createElement('div');
        this.barra.id = 'sim-barra';
        this.barra.className = 'sim-barra';
        document.body.appendChild(this.barra);

        this.grande = document.createElement('div');
        this.grande.id = 'sim-grande';
        this.grande.className = 'sim-grande';
        document.body.appendChild(this.grande);

        // Cancha táctica: tarjeta arriba y tarjeta grande sobre la franja de abajo (dentro del panel táctico)
        const tactica = document.getElementById('panel-tactica');
        this.tTop = document.createElement('div');
        this.tTop.className = 'sim-tactica-top';
        this.tGrande = document.createElement('div');
        this.tGrande.className = 'sim-tactica-grande';
        if (tactica) {
            tactica.appendChild(this.tTop);
            tactica.appendChild(this.tGrande);
        }
    }

    alCambiarNodo(n) {
        const antes = this.nodo;
        this.nodo = n && n.CODIGOPARTIDO ? n : null;

        // Partido nuevo → escuchar su ruta maestra
        const ruta = this.nodo ? `/ARKI_DEPORTES/DatosFutbol/Campeonatos/${this.nodo.CODIGOCAMPEONATO}/Partidos/${this.nodo.CODIGOPARTIDO}` : '';
        if (ruta !== this.rutaMaestra) {
            if (this.maestraRef) this.maestraRef.off();
            this.maestraRef = null;
            this.maestra = null;
            this.golesPrevios = null;
            this.periodoPrevio = null;
            this.rutaMaestra = ruta;
            if (ruta) {
                this.maestraRef = this.db.ref(ruta);
                this.maestraRef.on('value', s => this.alCambiarMaestra(s.val()));
            }
        }

        // Pulso AMPLIAR: solo si cambió (y es reciente; al abrir la página no se amplía por uno viejo)
        const pulso = this.nodo ? this.nodo.AMPLIAR : null;
        if (pulso && pulso !== this.ultimoPulso && antes !== undefined && antes !== null && Math.abs(this.ahora() - Number(pulso)) < 60000) {
            this.ampliar();
        }
        this.ultimoPulso = pulso;
        this.render();
    }

    alCambiarMaestra(m) {
        this.maestra = m || null;
        if (m) {
            const g = [Number(m.GOLES1) || 0, Number(m.GOLES2) || 0];
            if (this.golesPrevios) {
                const eq = g[0] > this.golesPrevios[0] ? 1 : (g[1] > this.golesPrevios[1] ? 2 : 0);
                if (eq) {
                    this.golEquipo = eq;
                    this.golHasta = this.ahora() + GOL_AVISO_MS;
                    if (this.nodo && this.nodo.AUTO_GOL !== false) this.ampliar();
                }
            }
            this.golesPrevios = g;
            const periodo = String(m.NumeroDeTiempo || '').toUpperCase();
            if (this.periodoPrevio && periodo === '4T' && this.periodoPrevio !== '4T') this.ampliar();
            this.periodoPrevio = periodo;
        }
        this.render();
    }

    ampliar() {
        const seg = Number(this.nodo?.AMPLIAR_SEG) || 12;
        this.ampliadoHasta = this.ahora() + seg * 1000;
        this.render();
    }

    // ── Datos para dibujar ───────────────────────────────────────────────

    datos() {
        const n = this.nodo || {};
        const m = this.maestra || {};
        const nombre1 = (m.EQUIPO1 || n.EQUIPO1 || 'EQUIPO 1').toString().toUpperCase();
        const nombre2 = (m.EQUIPO2 || n.EQUIPO2 || 'EQUIPO 2').toString().toUpperCase();
        // Escudos en NEGATIVO (la tarjeta es oscura); el de color solo si no hay negativo
        const escudo1 = n.ESCUDO1_URL || m.BANDERAEQUIPO1 || m.BANDERAEQUIPO1_COLOR || '';
        const escudo2 = n.ESCUDO2_URL || m.BANDERAEQUIPO2 || m.BANDERAEQUIPO2_COLOR || '';
        const periodo = String(m.NumeroDeTiempo || '0T').toUpperCase();
        return {
            nombre1, nombre2, escudo1, escudo2, periodo,
            g1: Number(m.GOLES1) || 0, g2: Number(m.GOLES2) || 0,
            reloj: this.textoReloj(m, periodo),
            sede: [n.ESTADIO || m.ESTADIO, n.LUGAR || m.LUGAR].filter(Boolean).join(' · '),
            golEquipo: this.ahora() < this.golHasta ? this.golEquipo : 0
        };
    }

    /** Igual que el marcador principal: (ahora o inicio de pausa) − inicio − pausas + ajuste. */
    textoReloj(m, periodo) {
        if (periodo === '0T' || periodo === '') return 'POR JUGARSE';
        if (periodo === '2T') return 'ENTRETIEMPO';
        if (periodo === '4T') return 'FINAL';
        if (periodo !== '1T' && periodo !== '3T') return periodo;
        const inicio = msDe(m.FECHA_PLAY);
        const etiqueta = periodo === '3T' ? '2T' : '1T';
        if (!inicio) return etiqueta;
        const enPausa = m.CRONO_EN_PAUSA === true || m.CRONO_EN_PAUSA === 'true';
        let fin = this.ahora();
        const ip = msDe(m.CRONO_INICIO_PAUSA);
        if (enPausa && ip) fin = ip;
        const seg = Math.max(0, Math.floor((fin - inicio - (Number(m.CRONO_PAUSA_ACUMULADA) || 0) * 1000 + (Number(m.CRONO_OFFSET) || 0) * 1000) / 1000));
        const duracion = (Number(m.TIEMPOJUEGO) || 45) * 60;
        const base = periodo === '3T' ? duracion : 0;
        if (seg < duracion) return `${etiqueta} ${Math.floor((base + seg) / 60) + 1}'`;
        return `${etiqueta} ${(base + duracion) / 60}' +${Math.floor((seg - duracion) / 60) + 1}`;
    }

    // ── Dibujo ───────────────────────────────────────────────────────────

    render() {
        const visible = !!(this.nodo && (this.nodo.MOSTRAR === true || this.nodo.MOSTRAR === 'true'));
        const tacticaAlAire = document.getElementById('panel-tactica')?.classList.contains('visible');
        const ampliado = visible && this.ahora() < this.ampliadoHasta;
        const d = visible ? this.datos() : null;

        // Cancha táctica
        this.pintar(this.tTop, visible && tacticaAlAire, () => this.htmlChico(d, 'sim-tactica'));
        this.pintar(this.tGrande, ampliado && tacticaAlAire, () => this.htmlGrande(d));
        document.getElementById('tactica-sede')?.classList.toggle('sim-oculta', !!(ampliado && tacticaAlAire));

        // Con cámara
        const marcador = document.getElementById('panel-marcador');
        const conCamara = visible && !tacticaAlAire;
        if (conCamara && marcador) {
            const r = marcador.getBoundingClientRect();
            const hayMarcador = r.height > 0 && getComputedStyle(marcador).display !== 'none';
            this.barra.style.top = `${hayMarcador ? r.bottom + 8 : 20}px`;
            this.barra.style.left = `${hayMarcador ? r.left : 20}px`;
        }
        this.pintar(this.barra, conCamara, () => this.htmlChico(d, 'sim-cam'));
        this.pintar(this.grande, ampliado && !tacticaAlAire, () => this.htmlGrande(d));
    }

    pintar(el, mostrar, html) {
        if (!el) return;
        if (mostrar) {
            const h = html();
            if (el.__html !== h) { el.innerHTML = h; el.__html = h; }
        }
        el.classList.toggle('visible', !!mostrar);
    }

    escudo(url, clase) {
        return url ? `<img class="${clase}" src="${esc(url)}" alt="">` : '';
    }

    htmlChico(d, modo) {
        const gol = d.golEquipo ? `<span class="sim-gol-tag">⚽ GOL DE ${esc(d.golEquipo === 1 ? d.nombre1 : d.nombre2)}</span>` : '';
        const fin = d.periodo === '4T' ? ' sim-final' : '';
        return `
            <div class="sim-chico ${modo}${fin}">
                <span class="sim-etiqueta">${gol || 'EN SIMULTÁNEO'}</span>
                <span class="sim-eq">${this.escudo(d.escudo1, 'sim-esc')}<span class="sim-nom">${esc(d.nombre1)}</span></span>
                <span class="sim-score"><b class="${d.golEquipo === 1 ? 'sim-pulso' : ''}">${d.g1}</b><i>-</i><b class="${d.golEquipo === 2 ? 'sim-pulso' : ''}">${d.g2}</b></span>
                <span class="sim-eq sim-eq-der"><span class="sim-nom">${esc(d.nombre2)}</span>${this.escudo(d.escudo2, 'sim-esc')}</span>
                <span class="sim-reloj">${esc(d.reloj)}</span>
            </div>`;
    }

    htmlGrande(d) {
        const titulo = d.golEquipo ? `⚽ GOL DE ${esc(d.golEquipo === 1 ? d.nombre1 : d.nombre2)}`
            : (d.periodo === '4T' ? 'FINAL EN EL OTRO PARTIDO' : 'EN SIMULTÁNEO');
        return `
            <div class="sim-card">
                <div class="sim-card-titulo">${titulo}</div>
                <div class="sim-card-fila">
                    <div class="sim-card-eq">${this.escudo(d.escudo1, 'sim-card-esc')}<span>${esc(d.nombre1)}</span></div>
                    <div class="sim-card-score"><b class="${d.golEquipo === 1 ? 'sim-pulso' : ''}">${d.g1}</b><i>-</i><b class="${d.golEquipo === 2 ? 'sim-pulso' : ''}">${d.g2}</b></div>
                    <div class="sim-card-eq sim-card-eq-der"><span>${esc(d.nombre2)}</span>${this.escudo(d.escudo2, 'sim-card-esc')}</div>
                </div>
                <div class="sim-card-pie"><span class="sim-card-reloj">${esc(d.reloj)}</span>${d.sede ? `<span class="sim-card-sede">📍 ${esc(d.sede)}</span>` : ''}</div>
            </div>`;
    }
}

export default PanelSimultaneo;
