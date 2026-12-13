import { clasificarAlineacion, LOGO_MEDIO_URL } from './alineacion-utils.js';
import { jugadoresCancha, htmlAlineacionCancha, ajustarEscenario } from './alineacion-cancha.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PANEL ALINEACIÓN
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Pantalla completa (estilo panel-resumen-final): fondo negro semitransparente
 * cubriendo la cámara, con una tarjeta centrada por equipo mostrando escudo,
 * nombre, titulares, suplentes y cuerpo técnico.
 *
 * Se activa de forma independiente por equipo con:
 *   MOSTRAR_ALINEACION1  -> muestra la tarjeta del equipo1 (local)
 *   MOSTRAR_ALINEACION2  -> muestra la tarjeta del equipo2 (visitante)
 *
 * Si ambos están en true al mismo tiempo, se muestran las dos tarjetas lado
 * a lado (útil para un "alineaciones confirmadas" de ambos equipos a la vez).
 *
 * Fuente de datos: /ARKI_DEPORTES/PARTIDOACTUAL/alineaciones/local y
 * .../visitante (mismo nodo que ya consume panel-tactica.js).
 *
 * DISEÑO MODERNO (2026-12): si el equipo tiene la alineación armada EN LA CANCHA
 * (Partidos/{p}/ALINEACION_CANCHA, la que arman ArkiDeportes y VB.NET), se muestra a pantalla
 * completa el mismo diseño de OBS y de Arki Live (alineacion-cancha.js): franja con escudo y
 * formación, titulares a la izquierda y cancha en perspectiva con las camisetas. Como en OBS y
 * Arki Live, UN equipo a la vez: el último que se encendió. Sin alineación en la cancha queda
 * la tarjeta de siempre (abajo), con sus mismas reglas.
 */
class PanelAlineacion {
    constructor(firebaseDB) {
        this.db = firebaseDB;

        // Inyección dinámica al DOM (mismo patrón que panel-resumen-final / panel-comparativa)
        let existingPanel = document.getElementById('panel-alineacion');
        if (!existingPanel) {
            existingPanel = document.createElement('div');
            existingPanel.id = 'panel-alineacion';
            document.getElementById('overlay-container').appendChild(existingPanel);
        }
        this.container = existingPanel;

        this.partidoRef = this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL');
        this.alineacionRef = {
            1: this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL/alineaciones/local'),
            2: this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL/alineaciones/visitante')
        };

        this.mostrar = { 1: false, 2: false };
        this.isVisible = false;

        // Diseño moderno (alineación en la cancha)
        let cancha = document.getElementById('panel-alineacion-cancha');
        if (!cancha) {
            cancha = document.createElement('div');
            cancha.id = 'panel-alineacion-cancha';
            document.getElementById('overlay-container').appendChild(cancha);
        }
        this.canchaEl = cancha;
        this.canchaNodo = null;          // Partidos/{p}/ALINEACION_CANCHA
        this.canchaRuta = null;
        this.canchaRef = null;
        this.activo = null;              // equipo en pantalla completa: el último que se encendió
        this.datos = null;               // último PARTIDOACTUAL
        this.canchaClave = '';           // lo dibujado (si no cambia, no se reinicia la animación)
        this.canchaVisible = false;
        window.addEventListener('resize', () => ajustarEscenario(this.canchaEl));

        console.log('📋 PanelAlineacion: Inicializando...');
    }

    initialize() {
        this.renderBase();
        this.listenPartido();
        this.listenAlineaciones();
    }

    renderBase() {
        this.container.innerHTML = `
            <div class="alineacion-tarjetas" id="alineacion-tarjetas">
                ${this.generarTarjeta(1)}
                ${this.generarTarjeta(2)}
            </div>
        `;
    }

    generarTarjeta(numEquipo) {
        return `
            <div class="alineacion-tarjeta" id="alineacion-tarjeta-${numEquipo}">
                <div class="alineacion-header">
                    <img class="alineacion-escudo" id="alineacion-escudo-${numEquipo}" alt="Escudo">
                    <div class="alineacion-nombre-equipo" id="alineacion-nombre-${numEquipo}">EQUIPO</div>
                </div>

                <div class="alineacion-columnas">
                    <div class="alineacion-columna">
                        <div class="alineacion-titulo-seccion">TITULARES</div>
                        <div class="alineacion-lista" id="alineacion-titulares-${numEquipo}"></div>
                    </div>
                    <div class="alineacion-columna alineacion-columna-logo">
                        <img class="alineacion-logo-medio" src="${LOGO_MEDIO_URL}" alt="Logo del medio">
                    </div>
                    <div class="alineacion-columna">
                        <div class="alineacion-titulo-seccion alineacion-titulo-supl">SUPLENTES</div>
                        <div class="alineacion-lista alineacion-lista-supl" id="alineacion-suplentes-${numEquipo}"></div>
                    </div>
                </div>

                <div class="alineacion-titulo-seccion alineacion-titulo-cuerpo" id="alineacion-titulo-cuerpotecnico-${numEquipo}">CUERPO TÉCNICO</div>
                <div class="alineacion-lista alineacion-lista-cuerpo" id="alineacion-cuerpotecnico-${numEquipo}"></div>
            </div>
        `;
    }

    listenPartido() {
        this.partidoRef.on('value', (snapshot) => {
            const data = snapshot.val();
            if (!data) return;

            document.getElementById('alineacion-nombre-1').textContent = data.EQUIPO1 || 'EQUIPO 1';
            document.getElementById('alineacion-nombre-2').textContent = data.EQUIPO2 || 'EQUIPO 2';
            this.toggleEscudo('alineacion-escudo-1', data.ESCUDO1_URL);
            this.toggleEscudo('alineacion-escudo-2', data.ESCUDO2_URL);

            const antes = { ...this.mostrar };
            this.mostrar[1] = data.MOSTRAR_ALINEACION1 === true || data.MOSTRAR_ALINEACION1 === 'true';
            this.mostrar[2] = data.MOSTRAR_ALINEACION2 === true || data.MOSTRAR_ALINEACION2 === 'true';

            // El último que se encendió (igual que AlineacionPanel.kt de Arki Live)
            if (this.mostrar[1] && !antes[1]) this.activo = 1;
            if (this.mostrar[2] && !antes[2]) this.activo = 2;
            if (this.activo === 1 && !this.mostrar[1]) this.activo = this.mostrar[2] ? 2 : null;
            if (this.activo === 2 && !this.mostrar[2]) this.activo = this.mostrar[1] ? 1 : null;
            if (this.activo == null && (this.mostrar[1] || this.mostrar[2])) this.activo = this.mostrar[1] ? 1 : 2;

            this.datos = data;
            this.escucharCancha(String(data.CAMPEONATOCODIGO || '').trim(), String(data.CODIGOPARTIDO || '').trim());
            this.decidirVista();
        });
    }

    // ── Diseño moderno: alineación en la cancha ─────────────────────────────

    escucharCancha(campeonato, partido) {
        const ruta = (campeonato && partido)
            ? `/ARKI_DEPORTES/DatosFutbol/Campeonatos/${campeonato}/Partidos/${partido}/ALINEACION_CANCHA`
            : null;
        if (ruta === this.canchaRuta) return;
        if (this.canchaRef) this.canchaRef.off();
        this.canchaRuta = ruta;
        this.canchaNodo = null;
        this.canchaRef = null;
        if (!ruta) return;
        this.canchaRef = this.db.ref(ruta);
        this.canchaRef.on('value', snap => {
            if (this.canchaRuta !== ruta) return; // llegó tarde de un partido anterior
            this.canchaNodo = snap.val();
            this.decidirVista();
        });
    }

    /** Con la alineación en la cancha del equipo activo: pantalla completa moderna; si no, la tarjeta. */
    decidirVista() {
        const eq = this.activo;
        const jugadores = eq ? jugadoresCancha(this.canchaNodo, eq) : [];
        if (eq && jugadores.length) {
            this.ocultarTarjetas();
            this.mostrarCancha(eq, jugadores);
        } else {
            this.ocultarCancha();
            this.actualizarVisibilidad();
        }
    }

    mostrarCancha(eq, jugadores) {
        const d = this.datos || {};
        const equipo = {
            nombre: String((eq === 1 ? d.EQUIPO1 : d.EQUIPO2) || `EQUIPO ${eq}`).trim().toUpperCase(),
            escudoUrl: String((eq === 1 ? d.ESCUDO1_URL : d.ESCUDO2_URL) || '').trim(),
            jugadores,
            formacionGuardada: this.canchaNodo ? this.canchaNodo[`formacion${eq}`] : ''
        };
        const clave = JSON.stringify([eq, equipo]);
        if (clave !== this.canchaClave) {
            // Otro equipo o datos nuevos: se vuelve a dibujar (y las animaciones corren de nuevo)
            this.canchaClave = clave;
            this.canchaEl.innerHTML = htmlAlineacionCancha(equipo);
        }
        const marcadorFutbol = document.getElementById('panel-marcador');
        if (marcadorFutbol) marcadorFutbol.classList.add('oculto-forzado');
        if (!this.canchaVisible) {
            this.canchaVisible = true;
            this.canchaEl.style.display = 'block';
            ajustarEscenario(this.canchaEl);
            void this.canchaEl.offsetWidth;
            this.canchaEl.classList.add('visible');
        } else {
            ajustarEscenario(this.canchaEl);
        }
    }

    ocultarCancha() {
        if (!this.canchaVisible) return;
        this.canchaVisible = false;
        this.canchaClave = '';
        this.canchaEl.classList.remove('visible');
        if (!this.mostrar[1] && !this.mostrar[2]) {
            const marcadorFutbol = document.getElementById('panel-marcador');
            if (marcadorFutbol) marcadorFutbol.classList.remove('oculto-forzado');
        }
        setTimeout(() => {
            if (!this.canchaVisible) { this.canchaEl.style.display = 'none'; this.canchaEl.innerHTML = ''; }
        }, 500);
    }

    /** Oculta la tarjeta de siempre (sin tocar el marcador: lo maneja la vista moderna). */
    ocultarTarjetas() {
        if (!this.isVisible) return;
        this.container.classList.remove('visible');
        this.isVisible = false;
        setTimeout(() => {
            if (!this.isVisible) this.container.style.display = 'none';
        }, 500);
    }

    listenAlineaciones() {
        [1, 2].forEach(numEquipo => {
            this.alineacionRef[numEquipo].on('value', (snapshot) => {
                this.renderizarTarjeta(numEquipo, snapshot.val() || {});
            });
        });
    }

    renderizarTarjeta(numEquipo, mapaJugadores) {
        const { titulares, suplentes, cuerpoTecnico } = clasificarAlineacion(mapaJugadores);

        const armarFilas = (lista) => lista.map(j =>
            `<div class="alineacion-fila"><span class="alineacion-numero">${j.numero}</span><span class="alineacion-jugador-nombre">${j.nombre}</span></div>`
        ).join('');

        const contTitulares = document.getElementById(`alineacion-titulares-${numEquipo}`);
        const contSuplentes = document.getElementById(`alineacion-suplentes-${numEquipo}`);
        const contCuerpoTecnico = document.getElementById(`alineacion-cuerpotecnico-${numEquipo}`);

        if (contTitulares) contTitulares.innerHTML = armarFilas(titulares) || '<div class="alineacion-vacio">Sin confirmar</div>';
        if (contSuplentes) contSuplentes.innerHTML = armarFilas(suplentes);
        if (contCuerpoTecnico) contCuerpoTecnico.innerHTML = armarFilas(cuerpoTecnico);

        // El título "CUERPO TÉCNICO" solo aparece si hay DT/asistentes cargados
        const tituloCuerpoTecnico = document.getElementById(`alineacion-titulo-cuerpotecnico-${numEquipo}`);
        if (tituloCuerpoTecnico) tituloCuerpoTecnico.style.display = cuerpoTecnico.length ? 'block' : 'none';
        if (contCuerpoTecnico) contCuerpoTecnico.style.display = cuerpoTecnico.length ? 'flex' : 'none';
    }

    toggleEscudo(imgId, url) {
        const img = document.getElementById(imgId);
        if (!img) return;
        const urlValida = typeof url === 'string' && url.trim().length > 0;
        if (urlValida) {
            img.src = url;
            img.classList.add('visible');
        } else {
            img.classList.remove('visible');
            img.removeAttribute('src');
        }
    }

    actualizarVisibilidad() {
        const algunoActivo = this.mostrar[1] || this.mostrar[2];
        const cantidadActivos = (this.mostrar[1] ? 1 : 0) + (this.mostrar[2] ? 1 : 0);

        // Cada tarjeta se muestra/oculta de forma independiente según su bandera
        const tarjeta1 = document.getElementById('alineacion-tarjeta-1');
        const tarjeta2 = document.getElementById('alineacion-tarjeta-2');
        if (tarjeta1) tarjeta1.classList.toggle('mostrar', this.mostrar[1]);
        if (tarjeta2) tarjeta2.classList.toggle('mostrar', this.mostrar[2]);

        // Layout: una sola tarjeta se centra distinto que dos lado a lado
        const contenedor = document.getElementById('alineacion-tarjetas');
        if (contenedor) contenedor.classList.toggle('una-tarjeta', cantidadActivos === 1);

        // Oculta el marcador de fútbol mientras se muestra la alineación, para
        // no competir por atención (mismo patrón que panel-resumen-final).
        const marcadorFutbol = document.getElementById('panel-marcador');

        if (algunoActivo) {
            if (marcadorFutbol) marcadorFutbol.classList.add('oculto-forzado');
            this.container.style.display = 'flex';
            void this.container.offsetWidth; // fuerza reflow para que la transición de entrada corra
            this.container.classList.add('visible');
            this.isVisible = true;
        } else if (this.isVisible) {
            this.container.classList.remove('visible');
            this.isVisible = false;
            if (marcadorFutbol) marcadorFutbol.classList.remove('oculto-forzado');
            setTimeout(() => {
                if (!this.isVisible) this.container.style.display = 'none';
            }, 500);
        }
    }
}

export default PanelAlineacion;