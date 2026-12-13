/**
 * PANEL TABLA DE POSICIONES — diseño 2026-12
 * Mismo diseño que la tabla de VB.NET (OBS) y Arki Live, con el branding de siempre.
 *
 * Datos (PARTIDOACTUAL): MOSTRAR_TABLAPOSICIONES, TablaPosiciones {codigo: {EQUIPO_CODIGO, EQUIPO_NOMBRE, PJ...PTS}},
 * CAMPEONATOCODIGO, CAMPEONATOTXT, CODIGOEQUIPO1/2 (los del partido al aire llevan "HOY").
 * Escudos: Campeonatos/{c}/Equipos/{codigo} → ESCUDOLINK_COLOR si hay, si no ESCUDOLINK (se lee una vez por campeonato).
 * Logo del medio: CONFIGURACION/BRANDING_SOCIAL/logoUrl.
 */

const RAIZ = '/ARKI_DEPORTES';
const CORONA = '<svg class="tp-corona" viewBox="0 0 34 22"><defs><linearGradient id="tpG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC56B"/><stop offset="1" stop-color="#FF6B00"/></linearGradient></defs><path d="M2 21 L2 7 L10 14 L17 1 L24 14 L32 7 L32 21 Z" fill="url(#tpG)" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
const DIAS = ['DOMINGO', 'LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

class PanelTablaPosiciones {
    constructor(firebaseDB) {
        this.db = firebaseDB;

        // Crear contenedor dinámicamente si no existe en HTML estático
        let existingPanel = document.getElementById('panel-tabla-posiciones');
        if (!existingPanel) {
            existingPanel = document.createElement('div');
            existingPanel.id = 'panel-tabla-posiciones';
            document.getElementById('overlay-container').appendChild(existingPanel);
        }
        this.container = existingPanel;

        this.partidoRef = this.db.ref(`${RAIZ}/PARTIDOACTUAL`);
        this.isVisible = false;

        this.ultimo = null;               // último PARTIDOACTUAL (para volver a dibujar cuando llegan escudos)
        this.firma = '';                  // evita redibujar (y repetir la animación) si la tabla no cambió
        this.escudos = {};                // codigo → url
        this.escudosCamp = null;          // campeonato de los escudos cargados
        this.nombreCamp = { codigo: null, nombre: '' };
        this.logo = '';

        console.log('📊 PanelTablaPosiciones: Inicializando...');
    }

    initialize() {
        this.renderBase();
        this.escalar();
        window.addEventListener('resize', () => this.escalar());
        this.db.ref(`${RAIZ}/CONFIGURACION/BRANDING_SOCIAL/logoUrl`).on('value', s => {
            this.logo = String(s.val() || '').trim();
            this.pintarLogo();
        });
        this.listenPartido();
    }

    renderBase() {
        this.container.innerHTML = `
            <div class="tp-tarjeta scaled">
                <div class="tp-cab">
                    <img class="tp-logo" id="tp-logo" alt="" hidden>
                    <div class="tp-titulos">
                        <div class="tp-h1">TABLA DE POSICIONES</div>
                        <div class="tp-camp" id="tp-camp"></div>
                    </div>
                    <div class="tp-fecha" id="tp-fecha"></div>
                </div>
                <div class="tp-cuerpo">
                    <div class="tp-fila tp-titcol">
                        <div>#</div><div></div><div class="tp-c-nom">EQUIPO</div>
                        <div>PJ</div><div>PG</div><div>PE</div><div>PP</div><div>GF</div><div>GC</div><div>DG</div>
                        <div class="tp-c-pts">PTS</div>
                    </div>
                    <div id="tp-filas"></div>
                </div>
                <div class="tp-pie">PJ jugados · PG ganados · PE empatados · PP perdidos · GF/GC goles · DG diferencia</div>
            </div>
        `;
        this.tarjeta = this.container.querySelector('.tp-tarjeta');
    }

    /** Diseño en px de 1920×1080: en otra pantalla se escala (además de la escala global --escala). */
    escalar() {
        const k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
        this.tarjeta.style.zoom = k > 0 ? k : 1;
    }

    pintarLogo() {
        const img = document.getElementById('tp-logo');
        if (!img) return;
        if (this.logo) { img.src = this.logo; img.hidden = false; } else { img.hidden = true; }
    }

    listenPartido() {
        this.partidoRef.on('value', snap => {
            const data = snap.val();
            if (!data) return;

            const mostrar = data.MOSTRAR_TABLAPOSICIONES === true || data.MOSTRAR_TABLAPOSICIONES === 'true';

            if (mostrar) {
                this.ultimo = data;
                this.cargarCampeonato(data.CAMPEONATOCODIGO);
                const entra = !this.isVisible;
                this.updateTable(data, entra);

                if (entra) {
                    this.container.style.display = 'flex'; // Flex para centrar en pantalla completa
                    void this.container.offsetWidth; // Forzar reflow para animación
                    this.container.classList.add('visible');
                    this.isVisible = true;

                    // Ocultar marcador de fútbol localmente
                    const marcadorFutbol = document.getElementById('panel-marcador');
                    if (marcadorFutbol) marcadorFutbol.classList.add('oculto-forzado');
                }
            } else {
                if (this.isVisible) {
                    this.container.classList.remove('visible');
                    this.isVisible = false;
                    this.firma = '';

                    // Restaurar marcador de fútbol
                    const marcadorFutbol = document.getElementById('panel-marcador');
                    if (marcadorFutbol) marcadorFutbol.classList.remove('oculto-forzado');

                    // Ocultar del DOM después de la animación de salida
                    setTimeout(() => {
                        if (!this.isVisible) this.container.style.display = 'none';
                    }, 500);
                }
            }
        });
    }

    /** Escudos y nombre del campeonato: una vez por campeonato. */
    cargarCampeonato(codigo) {
        codigo = String(codigo || '').trim();
        if (!codigo || codigo === this.escudosCamp) return;
        this.escudosCamp = codigo;
        const base = `${RAIZ}/DatosFutbol/Campeonatos/${codigo}`;

        this.db.ref(`${base}/Equipos`).once('value').then(s => {
            if (this.escudosCamp !== codigo) return;
            const mapa = {};
            Object.entries(s.val() || {}).forEach(([cod, e]) => {
                if (!e || typeof e !== 'object') return;
                // A color si hay link; si no, el negativo
                const url = String(e.ESCUDOLINK_COLOR || '').trim() || String(e.ESCUDOLINK || '').trim();
                if (/^https?:/i.test(url)) mapa[cod] = url;
            });
            this.escudos = mapa;
            this.redibujar();
        }).catch(err => console.warn('📊 Tabla: no se pudieron leer los escudos', err));

        this.db.ref(`${base}/CAMPEONATO`).once('value').then(s => {
            this.nombreCamp = { codigo, nombre: String(s.val() || '').trim() };
            this.redibujar();
        }).catch(() => { });
    }

    redibujar() {
        if (this.isVisible && this.ultimo) this.updateTable(this.ultimo, false);
    }

    updateTable(data, animar) {
        const cont = document.getElementById('tp-filas');
        if (!cont) return;

        const camp = String(data.CAMPEONATOTXT || '').trim()
            || (this.nombreCamp.codigo === String(data.CAMPEONATOCODIGO || '').trim() ? this.nombreCamp.nombre : '');
        document.getElementById('tp-camp').textContent = camp;
        const hoy = new Date();
        document.getElementById('tp-fecha').textContent = `ACTUALIZADA AL ${DIAS[hoy.getDay()]} ${hoy.getDate()} DE ${MESES[hoy.getMonth()]}`;
        this.pintarLogo();

        const tabla = data.TablaPosiciones;
        let equipos = tabla && typeof tabla === 'object'
            ? Object.entries(tabla).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => ({ ...v, EQUIPO_CODIGO: v.EQUIPO_CODIGO || k }))
            : [];
        equipos.sort((a, b) => (num(b.PTS) - num(a.PTS)) || (num(b.DG) - num(a.DG)) || (num(b.GF) - num(a.GF))
            || String(a.EQUIPO_NOMBRE || '').localeCompare(String(b.EQUIPO_NOMBRE || '')));
        equipos = equipos.slice(0, 14);

        const enVivo = [data.CODIGOEQUIPO1, data.CODIGOEQUIPO2].map(c => String(c || '').trim()).filter(Boolean);

        // Si nada cambió, no se redibuja (si no, la animación de las filas se repetiría con cada cambio del partido)
        const firma = JSON.stringify([equipos, enVivo, camp, Object.keys(this.escudos).length]);
        if (!animar && firma === this.firma) return;
        if (animar) this.entradaMs = Date.now();
        // Al entrar (o si los escudos llegan mientras las filas todavía están subiendo) se anima; después no
        const repetirAnimacion = animar || Date.now() - (this.entradaMs || 0) < 1500;
        this.firma = firma;

        if (!equipos.length) {
            cont.innerHTML = '<div class="tp-vacia">TABLA SIN DATOS TODAVÍA</div>';
            return;
        }

        // Alto de fila: hasta ~7 equipos 86 px; con más se achica para que entre en 1080
        const fila = Math.max(52, Math.min(86, Math.floor((1080 - 360) / equipos.length) - 8));
        this.tarjeta.style.setProperty('--tp-fila', `${fila}px`);

        cont.innerHTML = equipos.map((e, i) => {
            const p = i + 1;
            const dg = num(e.DG ?? (num(e.GF) - num(e.GC)));
            const cod = String(e.EQUIPO_CODIGO || '').trim();
            const nombre = String(e.EQUIPO_NOMBRE || '---').trim();
            const url = this.escudos[cod];
            const escudo = url ? `<img src="${esc(url)}" alt="">` : `<div class="tp-ini">${esc(nombre.charAt(0).toUpperCase() || '?')}</div>`;
            const vivo = enVivo.includes(cod);
            const delay = repetirAnimacion ? (0.25 + i * 0.09).toFixed(2) : '0';
            const estilo = repetirAnimacion ? `animation-delay:${delay}s` : 'animation:none;opacity:1;transform:none';
            return `<div class="tp-fila tp-equipo tp-p${p}${vivo ? ' tp-vivo' : ''}" style="${estilo}">
                <div class="tp-pos"><span>${p}</span></div>
                <div class="tp-esc">${p === 1 && num(e.PTS) > 0 ? CORONA : ''}${escudo}</div>
                <div class="tp-nom"><span class="tp-txt">${esc(nombre)}</span>${vivo ? '<span class="tp-hoy">HOY</span>' : ''}</div>
                <div class="tp-num">${num(e.PJ)}</div><div class="tp-num">${num(e.PG)}</div>
                <div class="tp-num">${num(e.PE)}</div><div class="tp-num">${num(e.PP)}</div>
                <div class="tp-num">${num(e.GF)}</div><div class="tp-num">${num(e.GC)}</div>
                <div class="tp-num ${dg > 0 ? 'mas' : dg < 0 ? 'menos' : ''}">${dg > 0 ? '+' + dg : dg}</div>
                <div class="tp-ptsv"><span>${num(e.PTS)}</span></div>
            </div>`;
        }).join('');
    }
}

export default PanelTablaPosiciones;
