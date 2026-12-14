import { clasificarAlineacion, LOGO_MEDIO_URL } from './alineacion-utils.js';
import { TacticaPenalVista, PenalTiempos, ResultadoTiro, EscenaTiempos } from './tactica-penal-vista.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PANEL TÁCTICA (CANCHA VIRTUAL)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Pantalla exclusiva de FÚTBOL: una cancha grande con 22 puntos (11 por
 * equipo) simulando jugadores. Reacciona a los mismos campos de Firebase
 * que ya usan panel-marcador.js / panel-tercios.js:
 *
 *   - NumeroDeTiempo: '0T' por jugarse, '1T' primer tiempo, '2T' entretiempo,
 *     '3T' segundo tiempo, '4T' finalizado, '5T'/'PENALES' definición penales.
 *   - CRONO_EN_PAUSA, CRONO_OFFSET, CRONO_PAUSA_ACUMULADA, CRONO_INICIO_PAUSA,
 *     FECHA_PLAY, TIEMPOJUEGO: motor del cronómetro (igual que el marcador).
 *   - GOLES1 / GOLES2, ESQUINAS1 / ESQUINAS2, TAMARILLAS1 / TAMARILLAS2,
 *     TROJAS1 / TROJAS2: se detecta cuándo SUBEN respecto al valor anterior
 *     para disparar la animación correspondiente (gol, córner, tarjeta).
 *     TAMARILLAS y TROJAS además quedan mostradas de forma permanente junto
 *     al nombre del equipo (contador acumulado), no solo como flash.
 *   - CAMPEONATO (nuevo campo, agrégalo en tu control): texto pequeño arriba
 *     del cronómetro.
 *   - ESTADIO (ya existe, lo usa panel-resumen-final.js) y LUGAR (nuevo
 *     campo): cintillo en la parte inferior de la cancha.
 *
 * Visibilidad: se activa con el interruptor MOSTRAR_TACTICA (nuevo campo,
 * agrégalo en tu panel de control igual que MOSTRAR_PORTADA) y solo se
 * muestra si DEPORTE === 'FUTBOL'.
 *
 * MOVIMIENTO: cada jugador es un <g> SVG con transform: translate(x,y).
 * Cambiar ese transform por JS + una transición CSS logra el desplazamiento
 * animado sin ninguna librería externa.
 */

// Numeración de posiciones (igual para ambos equipos, 0 a 10):
//   0        -> Arquero (GK)
//   1 a 4    -> Defensas
//   5 a 7    -> Mediocampistas
//   8 a 10   -> Delanteros
const ORDEN_POSICIONES = ['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'FWD'];

// Formación base del equipo 1 (ataca hacia la derecha, arco propio a la izquierda)
const FORMACION_EQUIPO1 = [
    { x: 90, y: 450 },                                             // 0  GK
    { x: 260, y: 150 }, { x: 260, y: 350 }, { x: 260, y: 550 }, { x: 260, y: 750 }, // 1-4 DEF
    { x: 520, y: 230 }, { x: 520, y: 450 }, { x: 520, y: 670 },    // 5-7 MID
    { x: 700, y: 230 }, { x: 700, y: 450 }, { x: 700, y: 670 }     // 8-10 FWD
];
// Formación equipo 2: espejo horizontal (viewBox de ancho 1600)
const FORMACION_EQUIPO2 = FORMACION_EQUIPO1.map(p => ({ x: 1600 - p.x, y: p.y }));

// Posiciones de "banca" (descanso), franja inferior del viewBox (y = 930)
const BANCA_EQUIPO1 = Array.from({ length: 11 }, (_, i) => ({ x: 70 + i * 46, y: 930 }));
const BANCA_EQUIPO2 = BANCA_EQUIPO1.map(p => ({ x: 1600 - p.x, y: p.y }));

// Fila de espera de la TANDA DE PENALES (definición al final del partido),
// a lo largo de la línea de medio campo: equipo1 arriba, equipo2 abajo.
// idx 1..10 (los 10 jugadores de campo, sin contar al arquero idx0).
const FILA_PENALES_EQUIPO1 = Array.from({ length: 10 }, (_, i) => ({ x: 560 + i * 50, y: 400 }));
const FILA_PENALES_EQUIPO2 = Array.from({ length: 10 }, (_, i) => ({ x: 560 + i * 50, y: 500 }));

const CENTRO_CANCHA = { x: 800, y: 450 };

// Tamaño de las camisetas en la banca (separación 46) y en la fila de la tanda (50):
// con dorsal miden 80 de ancho y a tamaño normal se encimaban
const ESCALA_BANCA = 0.55;
const ESCALA_FILA = 0.6;

// ── Cámara virtual (Fase 35b): acercamiento durante las jugadas; barra, cintillo y avisos quedan fijos ──
const ZOOM_JUGADA = 1.35;
const ZOOM_ESQUINA = 1.25;

// ── Reacción del logo (Fase 35e): tras cada gol (ya con la cancha en su lugar) y con el atajo REDES ──
const CANAL_NOMBRE = 'ARKIMEDES TV';
const PROMO_GOL_MS = 2900;   // la del gol se quita sola; la de REDES, al apagar REDES
const VUELTA_GOL_MS = 800;   // vuelta rápida a la formación después del festejo
const CORTINA_TAPA_MS = 750; // replay dramatizado: el logo crece y tapa la cancha
const CORTINA_ABRE_MS = 450; // y se abre para mostrar la jugada (o volver a la cancha)

// Punto penal: a esta distancia del arco HACIA ADENTRO de la cancha (igual que Arki Live)
const PUNTO_PENAL = 150;

// ── Alineación real (Partidos/{p}/ALINEACION_CANCHA + CambiosEquipo1/2), igual que TacticaPlantel.kt ──
// Coordenadas del propio equipo: x 0 = su arco → 70, x 1 = medio campo → 730; y 0 = su banda izquierda → 60, y 1 → 840
const PLANTEL_X0 = 70, PLANTEL_ANCHO = 660, PLANTEL_Y0 = 60, PLANTEL_ALTO = 780;

// ── Camisetas (mismas medidas y colores que TacticaRenderer.kt, en unidades del viewBox) ──
const CAMISETA_W = 80;          // con dorsal
const CAMISETA_W_SIN = 54;      // sin alineación: camiseta lisa, más chica
const DORSAL_2 = 38, DORSAL_3 = 29;
// Silueta de 80 × 83.2 centrada en (0,0): escote curvo, mangas cortas, cuerpo
const CAMISETA_PATH = 'M-11.2,-41.6 Q0,-30.8 11.2,-41.6 L25.6,-37.4 L40,-21.6 L30.4,-8.3 L23.2,-15 L23.2,41.6 L-23.2,41.6 L-23.2,-15 L-30.4,-8.3 L-40,-21.6 L-25.6,-37.4 Z';

// LOGO_MEDIO_URL ahora viene importado de alineacion-utils.js (una sola fuente)
const ARCO_EQUIPO1_X = 40;   // arco que defiende el equipo 1
const ARCO_EQUIPO2_X = 1560; // arco que defiende el equipo 2

// Cuánto tiempo queda en pantalla la felicitación al ganador antes de ocultarse sola
const DURACION_CELEBRACION_MS = 17000;

// Cada cuánto se mueven solos los jugadores en juego. En doble pantalla es más
// espaciado: menos tiempo animando = menos trabajo para CameraFi.
const WANDER_MS = 3200;
const WANDER_DOBLE_PANTALLA_MS = 9000;

import { festejarEquipo } from './festejo-gol.js';

function parseFechaPlayToMs(fechaPlay) {
    if (!fechaPlay) return null;
    if (typeof fechaPlay === 'number') return fechaPlay;
    if (typeof fechaPlay !== 'string') return null;
    const ms = new Date(fechaPlay).getTime();
    return Number.isFinite(ms) ? ms : null;
}

class PanelTactica {
    constructor(firebaseDB) {
        this.db = firebaseDB;
        this.container = document.getElementById('panel-tactica');
        this.partidoRef = this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL');
        this.alineacionRef = {
            1: this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL/alineaciones/local'),      // equipo1
            2: this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL/alineaciones/visitante')   // equipo2
        };

        this.serverTimeOffset = 0;
        this.intervalTimer = null;   // cronómetro (texto)
        this.wanderInterval = null;  // "vida" de los jugadores en juego
        this.currentData = null;
        this.prevData = null;        // snapshot anterior, para detectar goles/córners/tarjetas
        this.primeraCarga = true;    // evita disparar animaciones con los valores iniciales

        this.estadoCancha = 'BANCA'; // 'BANCA' | 'JUEGO'
        this.hidratacionActiva = false; // true mientras data.MOSTRAR_HIDRATACION === true
        this.penalActivo = { 1: false, 2: false };   // TACTICA_PENAL1 / TACTICA_PENAL2
        this.lesionActiva = { 1: false, 2: false };  // TACTICA_JUGADORLESION1 / TACTICA_JUGADORLESION2
        this.penalesTandaActiva = false;             // MARCADOR_PENALES (definición final del partido)
        this.prevSerie = { 1: {}, 2: {} };           // cache de PENALES_SERIE1/2 para detectar tiros nuevos

        // Lado de cancha. "IZQUIERDA"/"DERECHA" se refiere al equipo1; el
        // equipo2 siempre está del lado contrario. Por defecto, equipo1
        // arranca a la izquierda (comportamiento de siempre, sin romper nada
        // si Kotlin todavía no envía este campo).
        this.ladoEquipo1 = 'IZQUIERDA'; // TACTICA_LADO_EQUIPO1

        // Logos rotativos de la columna derecha de la franja inferior
        // (misma fuente que panel-logos.js: /ARKI_DEPORTES/LOGOS_AI_AIRE)
        this.logosRotativos = [];
        this.logoRotativoIndex = 0;
        this.logosRotativosInterval = null;
        this.expulsados = { 1: new Set(), 2: new Set() };

        // Partido+ganador ya felicitado, para no repetir la celebración si
        // llegan varias actualizaciones de Firebase con el mismo resultado
        this.celebracionKey = null;

        this.doblePantalla = false; // TACTICA_DOBLE_PANTALLA (modo liviano)

        // Alineación real: null = 4-3-3 de siempre con camisetas sin número.
        // Se lee de la ruta permanente del partido (la misma que usa Arki Live).
        this.plantel = { 1: null, 2: null };

        // Cámara virtual: null = plano general. Se apaga en doble pantalla o con ?sin_camara=1
        this.enfoque = null;
        this.camaraHabilitada = true;

        // Reacción del logo: { porRedes } mientras está en pantalla
        this.promo = null;
        this.redes = false;
        this.promoTimer = null;
        this.promoSalidaTimer = null;
        this.maestraRef = null;
        this.maestraRuta = null;

        // Cola simple para no solapar secuencias (gol/córner/expulsión)
        this.colaSecuencias = [];
        this.secuenciaActiva = false;
    }

    initialize() {
        if (!this.container) return;

        // Interruptor por URL: en el dispositivo que graba con cámara (donde
        // NO se quiere que la táctica cubra la pantalla), se abre la misma
        // página con ?ocultar_tactica=1 al final. Ese dispositivo específico
        // nunca renderiza ni escucha nada de este panel, sin importar lo que
        // diga MOSTRAR_TACTICA en Firebase. El otro dispositivo (audio, sin
        // cámara) sigue usando la URL normal, sin el parámetro.
        const params = new URLSearchParams(window.location.search);
        if (params.get('ocultar_tactica') === '1') {
            console.log('📴 PanelTactica: desactivado en este dispositivo (?ocultar_tactica=1 en la URL)');
            return;
        }

        this.camaraHabilitada = params.get('sin_camara') !== '1';
        // Tanda de penales en primera persona: encendida (como el switch de Live por defecto);
        // ?sin_penal1p=1 la apaga en ese equipo (el tiro se ve con suspenso en la vista de arriba)
        this.primeraPersona = params.get('sin_penal1p') !== '1';
        // Replay dramatizado (recreación en primera persona) después de cada gol y de un penal fallado.
        // ?sin_replay=1 lo apaga en ese equipo; TACTICA_REPLAY_AUTO=false en PARTIDOACTUAL lo apaga para todos.
        this.replayAuto = params.get('sin_replay') !== '1';
        this.ultimoPenal = null; // { eq, resultado, ts }: el replay del gol siguiente sale como penal
        // Penal en 3D (prototipo, Fase 35g paso 4): solo con ?penal3d=1 (OBS en la PC)
        this.penal3d = params.get('penal3d') === '1';

        this.renderBase();
        this.vistaPenal = new TacticaPenalVista(document.getElementById('tactica-penal-canvas'), CANAL_NOMBRE);
        this.vista3d = null;
        if (this.penal3d) {
            // Se carga aparte (Three.js desde internet): si falla, se sigue con la vista plana
            import('./tactica-penal-3d.js')
                .then(m => m.crearPenal3D(document.getElementById('tactica-penal-canvas-3d'), CANAL_NOMBRE))
                .then(v => { this.vista3d = v; console.log(v ? '🎮 Penal 3D listo' : '⚠️ Penal 3D no disponible: vista plana'); })
                .catch(e => console.warn('⚠️ Penal 3D no disponible: vista plana', e));
        }
        this.listenServerTime();
        this.listenFirebase();
        this.listenAlineaciones();
        this.listenLogosRotativos();
    }

    // ============================================================
    // RENDER BASE
    // ============================================================
    renderBase() {
        this.container.innerHTML = `
            <div class="tactica-content">

                <!-- BARRA SUPERIOR: escudos, nombres, goles y cronómetro -->
                <div class="tactica-topbar">
                    <div class="tactica-equipo-info equipo-izq">
                        <img class="tactica-escudo" id="tactica-escudo1" alt="Escudo equipo 1">
                        <div class="tactica-equipo-textos">
                            <span class="tactica-nombre" id="tactica-equipo1">EQUIPO 1</span>
                            <span class="tactica-tarjetas-persist" id="tactica-tarjetas-persist1"></span>
                            <span class="tactica-tanda-fila" id="tactica-tanda-fila1"></span>
                        </div>
                        <div class="tactica-goles-box">
                            <span class="tactica-goles" id="tactica-goles1">0</span>
                        </div>
                        <div class="tactica-tarjeta-flash" id="tactica-tarjeta1"></div>
                    </div>

                    <div class="tactica-central-col">
                        <div class="tactica-campeonato" id="tactica-campeonato"></div>
                        <div class="tactica-estado-central" id="tactica-estado">POR JUGARSE</div>
                    </div>

                    <div class="tactica-equipo-info equipo-der">
                        <img class="tactica-escudo" id="tactica-escudo2" alt="Escudo equipo 2">
                        <div class="tactica-equipo-textos">
                            <span class="tactica-nombre" id="tactica-equipo2">EQUIPO 2</span>
                            <span class="tactica-tarjetas-persist" id="tactica-tarjetas-persist2"></span>
                            <span class="tactica-tanda-fila" id="tactica-tanda-fila2"></span>
                        </div>
                        <div class="tactica-goles-box">
                            <span class="tactica-goles" id="tactica-goles2">0</span>
                        </div>
                        <div class="tactica-tarjeta-flash" id="tactica-tarjeta2"></div>
                    </div>
                </div>

                <!-- CANCHA -->
                <div class="tactica-cancha-wrap">
                    <div class="tactica-flash-central" id="tactica-flash-central">
                        <div class="tactica-flash-capa tactica-capa-blanca"></div>
                        <div class="tactica-flash-capa tactica-capa-naranja"></div>
                        <div class="tactica-flash-capa tactica-capa-azul"></div>
                        <span class="tactica-flash-texto" id="tactica-flash-texto"></span>
                    </div>

                    <!-- Hinchada: siluetas que entran desde las esquinas al celebrar un gol -->
                    <div class="tactica-hinchada esquina-tl" id="tactica-hinchada-tl">${this.generarSiluetas(3)}</div>
                    <div class="tactica-hinchada esquina-tr" id="tactica-hinchada-tr">${this.generarSiluetas(3)}</div>
                    <div class="tactica-hinchada esquina-bl" id="tactica-hinchada-bl">${this.generarSiluetas(3)}</div>
                    <div class="tactica-hinchada esquina-br" id="tactica-hinchada-br">${this.generarSiluetas(3)}</div>

                    <!-- Alineación (solo titulares, para no recargar la pantalla), a los lados de la cancha.
                         z-index por debajo de la hinchada: si hay gol, la hinchada
                         igual sale por encima de la lista sin hacer nada especial. -->
                    <div class="tactica-lista-alineacion lista-izq" id="tactica-lista-1">
                        <div class="tactica-lista-titulo" id="tactica-lista-titulo-1">TITULARES</div>
                        <div class="tactica-lista-jugadores" id="tactica-lista-titulares-1"></div>
                    </div>
                    <div class="tactica-lista-alineacion lista-der" id="tactica-lista-2">
                        <div class="tactica-lista-titulo" id="tactica-lista-titulo-2">TITULARES</div>
                        <div class="tactica-lista-jugadores" id="tactica-lista-titulares-2"></div>
                    </div>

                    <!-- Modo DOBLE PANTALLA (TACTICA_DOBLE_PANTALLA): ventana transparente
                         a la izquierda para ver la cámara de CameraFi (reacción del público).
                         Oculta en modo normal; ver .doble-pantalla en el CSS. -->
                    <div class="tactica-ventana-camara">
                        <span class="tactica-ventana-etiqueta"><span class="tactica-ventana-punto"></span>EN VIVO</span>
                    </div>

                    <svg id="tactica-svg" class="tactica-svg" viewBox="0 0 1600 980" preserveAspectRatio="xMidYMid meet">
                        <defs>
                            <radialGradient id="tactica-grad" cx="50%" cy="45%" r="75%">
                                <stop offset="0%" stop-color="#000000" stop-opacity="0"/>
                                <stop offset="100%" stop-color="#000000" stop-opacity="0.22"/>
                            </radialGradient>

                            <!-- Franjas de césped estilo cancha real (cortes de podadora) -->
                            <pattern id="tactica-cesped-cebra" width="200" height="980" patternUnits="userSpaceOnUse">
                                <rect x="0" y="0" width="100" height="980" fill="#0d5c52"></rect>
                                <rect x="100" y="0" width="100" height="980" fill="#124f47"></rect>
                            </pattern>

                            <!-- Camisetas: degradado vertical (arriba más claro, abajo más oscuro) por equipo y arquero -->
                            ${this.gradienteCamiseta('tactica-cam-1', '#EEF4FF')}
                            ${this.gradienteCamiseta('tactica-cam-2', '#FF8A3D')}
                            ${this.gradienteCamiseta('tactica-cam-gk1', '#22C55E')}
                            ${this.gradienteCamiseta('tactica-cam-gk2', '#A855F7')}
                            <clipPath id="tactica-cam-clip"><path d="${CAMISETA_PATH}"></path></clipPath>
                        </defs>

                        <!-- Cámara virtual: todo lo de la cancha va dentro de este grupo (ver aplicarCamara) -->
                        <g class="tactica-camara" id="tactica-camara">
                        <!-- Base: césped a rayas -->
                        <rect class="tactica-fondo" x="0" y="0" width="1600" height="980" rx="0" fill="url(#tactica-cesped-cebra)"></rect>
                        <!-- Encima: viñeta oscura sutil para dar profundidad, sin tapar las rayas -->
                        <rect x="0" y="0" width="1600" height="980" fill="url(#tactica-grad)"></rect>

                        <!-- Logo del medio como marca de agua "pintada" en el gramado.
                             Va ANTES que las líneas/jugadores en el SVG a propósito: así
                             queda debajo de ellos, como si estuviera pintada en el pasto. -->
                        <image class="tactica-marca-agua" href="${LOGO_MEDIO_URL}"
                               x="640" y="335" width="320" height="230"
                               preserveAspectRatio="xMidYMid meet"></image>

                        <g class="tactica-lineas">
                            <rect x="40" y="40" width="1520" height="820" rx="4"></rect>
                            <line x1="800" y1="40" x2="800" y2="860"></line>
                            <circle cx="800" cy="450" r="110"></circle>
                            <circle class="tactica-punto-centro" cx="800" cy="450" r="5"></circle>
                            <rect x="40" y="290" width="220" height="320"></rect>
                            <rect x="40" y="390" width="90" height="120"></rect>
                            <rect x="1340" y="290" width="220" height="320"></rect>
                            <rect x="1470" y="390" width="90" height="120"></rect>
                            <rect class="tactica-arco" x="30" y="410" width="10" height="80"></rect>
                            <rect class="tactica-arco" x="1560" y="410" width="10" height="80"></rect>
                        </g>

                        <!-- Reacción del logo (debajo de los jugadores: no se pierde la jugada) -->
                        <g class="tactica-promo" id="tactica-promo">
                            <circle class="tactica-promo-onda onda-naranja" cx="800" cy="450" r="110"></circle>
                            <circle class="tactica-promo-onda onda-azul" cx="800" cy="450" r="110"></circle>
                            <circle class="tactica-promo-aro" cx="800" cy="450" r="110"></circle>
                            <g class="tactica-promo-latido">
                                <g class="tactica-promo-volteo">
                                    <image class="tactica-promo-logo" href="${LOGO_MEDIO_URL}"
                                           x="640" y="335" width="320" height="230" preserveAspectRatio="xMidYMid meet"></image>
                                    <g class="tactica-promo-youtube">
                                        <rect x="685" y="369" width="230" height="162" rx="46"></rect>
                                        <path d="M772,412 L844,450 L772,488 Z"></path>
                                    </g>
                                </g>
                            </g>
                            <g class="tactica-promo-nombre">
                                <rect class="tactica-promo-caja" id="tactica-promo-caja" x="620" y="584" width="360" height="44" rx="12"></rect>
                                <rect class="tactica-promo-filete" id="tactica-promo-filete" x="752" y="624" width="96" height="4" rx="2"></rect>
                                <text class="tactica-promo-texto" id="tactica-promo-texto" x="800" y="607">${CANAL_NOMBRE}</text>
                            </g>
                        </g>

                        <!-- Balón: dos "fantasmas" que lo siguen con un retraso corto hacen la estela
                             solo mientras se mueve (quieto quedan tapados debajo del balón) -->
                        <circle class="tactica-balon-estela estela-2" id="tactica-balon-estela2" r="6"></circle>
                        <circle class="tactica-balon-estela estela-1" id="tactica-balon-estela1" r="8"></circle>
                        <g class="tactica-balon" id="tactica-balon">
                            <ellipse class="tactica-balon-sombra" cx="3" cy="9" rx="10" ry="4"></ellipse>
                            <circle class="tactica-balon-cuerpo" r="10"></circle>
                            <path class="tactica-balon-parche" d="M0,-4 L3.8,-1.2 L2.4,3.2 L-2.4,3.2 L-3.8,-1.2 Z"></path>
                        </g>

                        ${this.generarMarkupEquipo(1)}
                        ${this.generarMarkupEquipo(2)}
                        </g>
                    </svg>

                    <!-- Tanda de penales en primera persona (solo se dibuja durante el tiro) -->
                    <canvas class="tactica-penal-canvas" id="tactica-penal-canvas"></canvas>
                    <!-- Replay dramatizado: intro / outro con el logo sobre blanco degradado -->
                    <div class="tactica-replay-cortina" id="tactica-replay-cortina">
                        <img class="tactica-replay-logo" src="${LOGO_MEDIO_URL}" alt="">
                        <div class="tactica-replay-texto">REPLAY</div>
                    </div>
                    ${new URLSearchParams(window.location.search).get('penal3d') === '1'
                        ? '<canvas class="tactica-penal-canvas" id="tactica-penal-canvas-3d"></canvas>' : ''}
                </div>

                <!-- Franja inferior en 3 columnas: logo permanente | estadio/lugar | logos rotativos -->
                <div class="tactica-sede" id="tactica-sede">
                    <div class="tactica-sede-col tactica-sede-col-logo">
                        <img class="tactica-logo-permanente" src="${LOGO_MEDIO_URL}" alt="Logo del medio">
                    </div>

                    <div class="tactica-sede-col tactica-sede-col-info">
                        <svg class="tactica-sede-icono" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                            <ellipse cx="12" cy="12" rx="10" ry="6.5" fill="none" stroke="currentColor" stroke-width="2"></ellipse>
                            <rect x="6.5" y="9" width="11" height="6" rx="1.2" fill="currentColor"></rect>
                        </svg>
                        <span id="tactica-estadio"></span>
                        <svg class="tactica-sede-icono" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                            <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" fill="currentColor"></path>
                        </svg>
                        <span id="tactica-lugar"></span>
                    </div>

                    <div class="tactica-sede-col tactica-sede-col-rotativos">
                        <img class="tactica-logo-rotativo-img" id="tactica-logo-rotativo-img" alt="Logo patrocinador">
                    </div>
                </div>

                <!-- Felicitación al ganador al final del partido (se oculta sola).
                     Va después de la franja inferior para quedar por encima de ella,
                     pero con z-index menor que la hinchada para que esta se vea. -->
                <div class="tactica-celebracion" id="tactica-celebracion">
                    <div class="tactica-confeti">${this.generarConfeti(40)}</div>
                    <div class="tactica-celebracion-card">
                        <div class="tactica-flash-capa tactica-capa-blanca"></div>
                        <div class="tactica-flash-capa tactica-capa-naranja"></div>
                        <div class="tactica-flash-capa tactica-capa-azul"></div>
                        <div class="tactica-cel-contenido">
                            <div class="tactica-cel-titulo" id="tactica-cel-titulo"></div>
                            <div class="tactica-cel-equipo">
                                <img class="tactica-cel-escudo" id="tactica-cel-escudo" alt="Escudo del ganador">
                                <span class="tactica-cel-nombre" id="tactica-cel-nombre"></span>
                            </div>
                            <div class="tactica-cel-marcador" id="tactica-cel-marcador"></div>
                            <div class="tactica-cel-penales" id="tactica-cel-penales"></div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        // Posición inicial: todos en la banca (reposo), sin transición para evitar
        // que "vuelen" desde el origen (0,0) al cargar la página.
        this.aplicarPosiciones(1, BANCA_EQUIPO1, true);
        this.aplicarPosiciones(2, BANCA_EQUIPO2, true);
        this.moverBalon(CENTRO_CANCHA.x, CENTRO_CANCHA.y, 0);
        this.actualizarLadoVisual();
    }

    /**
     * Genera el <g> de los 11 jugadores de un equipo.
     * Cada jugador incluye, ya preparados para el futuro:
     *   - <text class="tactica-dorsal">: número de camiseta (vacío por ahora)
     *   - <text class="tactica-nombre-jugador">: nombre/apellido corto (vacío por ahora)
     *   - <text class="tactica-expulsado-marca">: una "X" que se muestra solo
     *     si el jugador recibe roja (ver expulsarJugador()).
     */
    generarMarkupEquipo(numEquipo) {
        // Estructura de cada jugador (Fase 35a, igual que Arki Live):
        //   g.tactica-jugador      → posición (transform translate por JS + transición CSS)
        //     g.tactica-escala     → tamaño (atributo transform: con o sin dorsal)
        //       ellipse sombra     → en el piso, no salta al festejar
        //       g.tactica-figura   → pulso / festejo (animación CSS)
        //         camiseta + ribete + dorsal + "C" de capitán
        // Sin filtros (drop-shadow/blur): el overlay también corre en CameraFi.
        const esc = (CAMISETA_W_SIN / CAMISETA_W).toFixed(3);
        let html = `<g class="tactica-equipo tactica-equipo${numEquipo}">`;
        for (let idx = 0; idx <= 10; idx++) {
            const arquero = idx === 0;
            const fill = arquero ? `tactica-cam-gk${numEquipo}` : `tactica-cam-${numEquipo}`;
            html += `
                <g class="tactica-jugador${arquero ? ' arquero' : ''}" id="tactica-j-t${numEquipo}-${idx}" data-team="${numEquipo}" data-idx="${idx}">
                    <g class="tactica-escala" id="tactica-escala-t${numEquipo}-${idx}" transform="scale(${esc})">
                        <ellipse class="tactica-sombra" cx="2.4" cy="41.6" rx="36" ry="10"></ellipse>
                        <g class="tactica-figura" style="animation-delay:${(idx * 0.08).toFixed(2)}s">
                            <path class="tactica-dot tactica-camiseta" d="${CAMISETA_PATH}" fill="url(#${fill})"></path>
                            <g class="tactica-ribete" clip-path="url(#tactica-cam-clip)">
                                <line x1="-40" y1="-21.6" x2="-30.4" y2="-8.3"></line>
                                <line x1="40" y1="-21.6" x2="30.4" y2="-8.3"></line>
                                <path d="M-12.8,-40.8 A12.8,10.8 0 0 0 12.8,-40.8" fill="none"></path>
                                <rect class="tactica-brillo" x="-24" y="-42" width="9.6" height="84"></rect>
                            </g>
                            <path class="tactica-borde" d="${CAMISETA_PATH}"></path>
                            <text class="tactica-dorsal" id="tactica-dorsal-t${numEquipo}-${idx}" y="8.3"></text>
                            <g class="tactica-capitan" id="tactica-capitan-t${numEquipo}-${idx}">
                                <circle cx="33.6" cy="-34.9" r="11"></circle>
                                <text x="33.6" y="-34.9">C</text>
                            </g>
                        </g>
                    </g>
                    <text class="tactica-nombre-jugador" id="tactica-nombre-t${numEquipo}-${idx}" y="48"></text>
                    <text class="tactica-expulsado-marca" y="10">✕</text>
                </g>`;
        }
        html += `</g>`;
        return html;
    }

    /** Degradado de la tela: 18 % más claro arriba, 22 % más oscuro abajo (como LinearGradient en Kotlin) */
    gradienteCamiseta(id, base) {
        const mezclar = (hex, con, f) => {
            const n = parseInt(hex.slice(1), 16);
            const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.round(v + (con - v) * f));
            return `rgb(${c.join(',')})`;
        };
        return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="${mezclar(base, 255, 0.18)}"></stop>
                    <stop offset="100%" stop-color="${mezclar(base, 0, 0.22)}"></stop>
                </linearGradient>`;
    }

    /**
     * Genera N siluetas de "hinchas celebrando" (pictograma genérico: cabeza,
     * torso y brazos en alto), coloreadas por CSS mediante currentColor.
     * No representa a ninguna persona real ni personaje con derechos de autor.
     */
    generarSiluetas(cantidad) {
        let html = '';
        for (let i = 0; i < cantidad; i++) {
            html += `
                <svg class="tactica-silueta" viewBox="0 0 40 60" style="animation-delay:${(i * 0.13).toFixed(2)}s">
                    <line x1="14" y1="22" x2="3" y2="4"></line>
                    <line x1="26" y1="22" x2="37" y2="4"></line>
                    <circle cx="20" cy="9" r="7"></circle>
                    <path d="M20,18 C13,18 9,24 9,32 L9,50 C9,54 13,56 16,56 L24,56 C27,56 31,54 31,50 L31,32 C31,24 27,18 20,18 Z"></path>
                </svg>`;
        }
        return html;
    }

    /** Papelitos de colores para la felicitación final (caen en bucle mientras se muestra) */
    generarConfeti(cantidad) {
        const colores = ['#ffd166', '#ff8a3d', '#ffffff', '#4fc3f7', '#ef476f', '#06d6a0'];
        let html = '';
        for (let i = 0; i < cantidad; i++) {
            const izquierda = (Math.random() * 100).toFixed(1);
            const retraso = (Math.random() * 3).toFixed(2);
            const duracion = (3 + Math.random() * 3).toFixed(2);
            const ancho = 8 + Math.floor(Math.random() * 8);
            const color = colores[i % colores.length];
            html += `<span style="left:${izquierda}%;width:${ancho}px;height:${ancho * 1.6}px;background:${color};animation-delay:${retraso}s;animation-duration:${duracion}s"></span>`;
        }
        return html;
    }

    /**
     * Muestra la hinchada del equipo que anotó, desde las 2 esquinas del
     * MISMO LADO de la pantalla donde está su nombre en la barra superior
     * (equipo 1 = bloque izquierdo → esquinas izquierdas; equipo 2 = bloque
     * derecho → esquinas derechas), sin importar hacia qué arco atacó.
     */
    mostrarHinchada(numEquipoAnota) {
        const esquinas = this.ladoActualDe(numEquipoAnota) === 'IZQUIERDA'
            ? ['tactica-hinchada-tl', 'tactica-hinchada-bl']  // nombre del equipo está AHORA a la izquierda
            : ['tactica-hinchada-tr', 'tactica-hinchada-br']; // nombre del equipo está AHORA a la derecha

        esquinas.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.classList.remove('equipo1', 'equipo2');
            el.classList.add(`equipo${numEquipoAnota}`);
            el.classList.add('mostrar');
        });
    }

    ocultarHinchada() {
        document.querySelectorAll('.tactica-hinchada').forEach(el => {
            el.classList.remove('mostrar', 'equipo1', 'equipo2');
        });
    }

    // ============================================================
    // FIREBASE
    // ============================================================
    listenServerTime() {
        this.db.ref('.info/serverTimeOffset').on('value', snap => {
            this.serverTimeOffset = snap.val() || 0;
        });
    }

    // ============================================================
    // ALINEACIÓN (solo titulares), a los lados de la cancha
    // ============================================================
    // Fuente: /ARKI_DEPORTES/PARTIDOACTUAL/alineaciones/local (equipo1) y
    // .../visitante (equipo2), poblado por inicializarAlineacionesDesdeEquipos()
    // del lado Kotlin. Cada jugador trae { numero, nombre, posicion, titular }.
    // Se lee también en MAYÚSCULA por defensividad (el catálogo permanente de
    // jugadores tiene registros mezclados en mayúscula/minúscula; por las dudas
    // cubrimos ambos casos aquí también aunque "alineaciones" debería venir
    // limpio desde el modelo Kotlin JugadorAlineacion).
    listenAlineaciones() {
        [1, 2].forEach(numEquipo => {
            this.alineacionRef[numEquipo].on('value', (snapshot) => {
                const data = snapshot.val() || {};
                this.renderizarAlineacion(numEquipo, data);
            });
        });
    }

    // ============================================================
    // LOGOS ROTATIVOS (columna derecha de la franja inferior)
    // ============================================================
    // Misma fuente y mismo intervalo (60s) que panel-logos.js, pero es una
    // rotación propia e independiente — no comparte DOM con #panel-logos.
    listenLogosRotativos() {
        this.db.ref('/ARKI_DEPORTES/LOGOS_AI_AIRE').on('value', (snapshot) => {
            const data = snapshot.val();
            this.logosRotativos = data
                ? Object.values(data).filter(item => item?.url && typeof item.url === 'string').map(item => item.url)
                : [];
            this.logoRotativoIndex = 0;
            this.mostrarLogoRotativoActual();
            this.reiniciarRotacionLogos();
        });
    }

    mostrarLogoRotativoActual() {
        const img = document.getElementById('tactica-logo-rotativo-img');
        if (!img) return;

        if (!this.logosRotativos.length) {
            img.style.display = 'none';
            return;
        }
        img.style.display = 'block';
        img.src = this.logosRotativos[this.logoRotativoIndex];
    }

    reiniciarRotacionLogos() {
        if (this.logosRotativosInterval) clearInterval(this.logosRotativosInterval);
        if (this.logosRotativos.length <= 1) return;

        this.logosRotativosInterval = setInterval(() => {
            this.logoRotativoIndex = (this.logoRotativoIndex + 1) % this.logosRotativos.length;
            this.mostrarLogoRotativoActual();
        }, 60000);
    }

    renderizarAlineacion(numEquipo, mapaJugadores) {
        // Solo titulares: suplentes y cuerpo técnico recargaban demasiado la pantalla
        const { titulares } = clasificarAlineacion(mapaJugadores);

        const contTitulares = document.getElementById(`tactica-lista-titulares-${numEquipo}`);
        if (contTitulares) {
            contTitulares.innerHTML = titulares.map(j =>
                `<div class="tactica-lista-fila"><span class="tactica-lista-numero">${j.numero}</span><span class="tactica-lista-nombre">${j.nombre}</span></div>`
            ).join('');
        }

        // Si aún no hay titulares cargados para este equipo, ocultamos el panel
        // completo en vez de mostrar un recuadro vacío.
        const panelEl = document.getElementById(`tactica-lista-${numEquipo}`);
        if (panelEl) panelEl.style.display = titulares.length ? 'flex' : 'none';
    }

    // ============================================================
    // ALINEACIÓN REAL EN CANCHA (formación + dorsales), Fase 35a
    // ============================================================
    // Misma fuente y mismas reglas que Arki Live (TacticaPlantel.kt): la
    // alineación inicial con posiciones que arma ArkiDeportes
    // (Partidos/{p}/ALINEACION_CANCHA) + los cambios registrados
    // (CambiosEquipo1/2) aplicados en orden: el que ENTRA ocupa el lugar del
    // que SALE. Si no hay alineación con posiciones, todo queda como siempre
    // (4-3-3 fijo, camisetas sin número). En la web no hay interruptor.
    escucharRutaMaestra(campeonato, partido) {
        const ruta = (campeonato && partido)
            ? `/ARKI_DEPORTES/DatosFutbol/Campeonatos/${campeonato}/Partidos/${partido}`
            : null;
        if (ruta === this.maestraRuta) return;
        if (this.maestraRef) this.maestraRef.forEach(r => r.off());
        this.maestraRef = null;
        this.maestraRuta = ruta;
        this.maestra = { alineacion: null, cambios1: null, cambios2: null };
        if (!ruta) { this.aplicarPlantel(); return; }

        // Solo los 3 nodos que se usan (no el partido entero: trae mucho más)
        const campos = { alineacion: 'ALINEACION_CANCHA', cambios1: 'CambiosEquipo1', cambios2: 'CambiosEquipo2' };
        this.maestraRef = Object.entries(campos).map(([clave, nodo]) => {
            const ref = this.db.ref(`${ruta}/${nodo}`);
            ref.on('value', snap => {
                if (this.maestraRuta !== ruta) return; // llegó tarde de un partido anterior
                this.maestra[clave] = snap.val();
                this.aplicarPlantel();
            });
            return ref;
        });
    }

    aplicarPlantel() {
        const m = this.maestra || {};
        const nuevo = {
            1: this.armarPlantel(m.alineacion, 1, m.cambios1),
            2: this.armarPlantel(m.alineacion, 2, m.cambios2)
        };
        if (JSON.stringify(nuevo) === JSON.stringify(this.plantel)) return;
        this.plantel = nuevo;

        [1, 2].forEach(eq => {
            const p = this.plantel[eq];
            for (let idx = 0; idx <= 10; idx++) {
                const el = document.getElementById(`tactica-j-t${eq}-${idx}`);
                if (!el) continue;
                const ficha = p ? p.fichas[idx] : null;
                // Con alineación real puede haber menos de 11 (fútbol 7, indor…): los sobrantes no existen
                const oculto = !!p && !ficha;
                el.classList.toggle('oculto', oculto);
                if (oculto) {
                    const b = (eq === 1 ? BANCA_EQUIPO1 : BANCA_EQUIPO2)[idx];
                    this.moverJugador(eq, idx, b.x, b.y, 0, ESCALA_BANCA);
                }
                const numero = ficha ? ficha.numero : '';
                const dorsal = document.getElementById(`tactica-dorsal-t${eq}-${idx}`);
                if (dorsal) {
                    dorsal.textContent = numero;
                    dorsal.setAttribute('font-size', numero.length >= 3 ? DORSAL_3 : DORSAL_2);
                }
                document.getElementById(`tactica-escala-t${eq}-${idx}`)
                    ?.setAttribute('transform', `scale(${numero ? 1 : (CAMISETA_W_SIN / CAMISETA_W).toFixed(3)})`);
                document.getElementById(`tactica-capitan-t${eq}-${idx}`)
                    ?.classList.toggle('visible', !!(ficha && ficha.capitan));
            }
            const titulo = document.getElementById(`tactica-lista-titulo-${eq}`);
            if (titulo) titulo.textContent = p && p.formacion ? `TITULARES · ${p.formacion}` : 'TITULARES';
        });

        if (this.estadoCancha === 'JUEGO' && !this.secuenciaActiva && !this.hayOverrideActivo()) {
            this.aplicarPosiciones(1, this.formacionDe(1));
            this.aplicarPosiciones(2, this.formacionDe(2));
        }
    }

    /** Port de TacticaPlantel.armar(): null si ese equipo no tiene alineación con posiciones */
    armarPlantel(nodo, indice, cambios) {
        const dorsal = (v) => {
            const t = (v == null ? '' : String(v)).trim();
            return t.replace(/^0+/, '') || (t ? '0' : '');
        };
        const num = (v, def) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? n : def; };
        const clamp01 = (v) => Math.max(0, Math.min(1, v));

        const equipo = nodo ? nodo[`EQUIPO${indice}`] : null;
        if (!equipo) return null;
        const vistos = new Set();
        const iniciales = [];
        Object.values(equipo).forEach(j => {
            if (!j || typeof j !== 'object') return;
            const numero = dorsal(j.numero);
            if (!numero || vistos.has(numero)) return;
            vistos.add(numero);
            iniciales.push({
                numero,
                posicion: String(j.posicion || '').trim().toUpperCase(),
                x: clamp01(num(j.x, 0)),
                y: clamp01(num(j.y, 0.5)),
                capitan: j.capitan === true || j.capitan === 'true'
            });
        });
        if (!iniciales.length) return null;

        // Cambios en orden: FECHAALTA ("yyyy-MM-dd HH:mm:ss" ordena como texto) y luego la clave push
        const lista = Object.entries(cambios || {})
            .filter(([, v]) => v && typeof v === 'object')
            .map(([k, v]) => ({ k, fecha: String(v.FECHAALTA || ''), sale: dorsal(v.SALE_NUMERO), entra: dorsal(v.ENTRA_NUMERO) }))
            .sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
        const enCancha = iniciales.slice();
        lista.forEach(({ sale, entra }) => {
            if (!sale || !entra) return;
            const i = enCancha.findIndex(j => j.numero === sale);
            if (i < 0) return;
            // El que entra hereda el lugar; la cinta de capitán no se sabe a quién pasa: se quita
            enCancha[i] = { ...enCancha[i], numero: entra, capitan: false };
        });

        // Arquero primero; el resto de atrás hacia adelante (los índices altos son los que atacan)
        const ordenados = enCancha
            .sort((a, b) => ((a.posicion === 'GK' ? 0 : 1) - (b.posicion === 'GK' ? 0 : 1)) || (a.x - b.x) || (a.y - b.y))
            .slice(0, 11);
        const fichas = ordenados.map(j => ({
            numero: j.numero,
            capitan: j.capitan,
            x: PLANTEL_X0 + j.x * PLANTEL_ANCHO,
            y: PLANTEL_Y0 + j.y * PLANTEL_ALTO,
            rol: j.posicion === 'GK' ? 'GK' : j.x < 0.45 ? 'DEF' : j.x < 0.85 ? 'MID' : 'FWD'
        }));
        return { fichas, formacion: this.formacionMostrada(ordenados, nodo[`formacion${indice}`]) };
    }

    /** Igual que AlineacionCanchaModel.formacionMostrada(): la guardada si suma los de campo; si no, la calculada */
    formacionMostrada(lista, guardada) {
        const campo = lista.filter(j => j.posicion !== 'GK');
        const g = String(guardada || '').trim();
        const lineas = g.split('-').map(t => parseInt(t.trim(), 10));
        if (g && lineas.every(n => n > 0) && lineas.reduce((a, b) => a + b, 0) === campo.length) return g;
        if (!campo.length) return '';
        const defensa = campo.filter(j => j.x < 0.45).length;
        const ataque = campo.filter(j => j.x >= 0.85).length;
        return [defensa, campo.length - defensa - ataque, ataque].filter(n => n > 0).join('-');
    }

    /**
     * Posiciones de juego en el marco "de fábrica" (equipo1 a la izquierda), que luego
     * transformarCoord() voltea en X si el equipo cambió de lado. Con la alineación real la
     * banda (Y) depende del lado ACTUAL: atacando a la izquierda su banda izquierda va abajo.
     */
    formacionDe(numEquipo) {
        const fijo = numEquipo === 1 ? FORMACION_EQUIPO1 : FORMACION_EQUIPO2;
        const p = this.plantel[numEquipo];
        if (!p) return fijo;
        const haciaDerecha = this.ladoActualDe(numEquipo) === 'IZQUIERDA';
        const banca = numEquipo === 1 ? BANCA_EQUIPO1 : BANCA_EQUIPO2;
        return Array.from({ length: 11 }, (_, idx) => {
            const f = p.fichas[idx];
            if (!f) return banca[idx];
            const y = haciaDerecha ? f.y : 900 - f.y;
            return { x: numEquipo === 1 ? f.x : 1600 - f.x, y };
        });
    }

    rolDe(numEquipo, idx) {
        const f = this.plantel[numEquipo]?.fichas[idx];
        return f ? f.rol : ORDEN_POSICIONES[idx];
    }

    /** Juega en la cancha: existe (con alineación real puede haber menos de 11) y no fue expulsado */
    juega(numEquipo, idx) {
        const p = this.plantel[numEquipo];
        return !this.expulsados[numEquipo].has(idx) && (!p || idx < p.fichas.length);
    }

    /** Los n más adelantados en juego (sin alineación real: 7–10 como siempre) */
    atacantes(numEquipo, n = 4) {
        if (!this.plantel[numEquipo]) return [7, 8, 9, 10].filter(i => this.juega(numEquipo, i));
        const r = [];
        for (let i = 10; i >= 1 && r.length < n; i--) if (this.juega(numEquipo, i)) r.push(i);
        return r.reverse();
    }

    /** Pateador / cobrador: el 9 de siempre, o el más adelantado con la alineación real */
    pateador(numEquipo) {
        if (!this.plantel[numEquipo]) return this.expulsados[numEquipo].has(9) ? null : 9;
        for (let i = 10; i >= 1; i--) if (this.juega(numEquipo, i)) return i;
        return null;
    }

    // ============================================================
    // CÁMARA VIRTUAL (Fase 35b, igual que Arki Live)
    // ============================================================
    // Acerca la cancha al punto de la jugada: el punto enfocado se agranda
    // ×zoom y se corre un 40 % hacia el centro (no queda pegado al borde).
    // Solo cambia el transform de UN grupo SVG con transición CSS de 750 ms;
    // barra superior, cintillo, avisos e hinchada (HTML) quedan fijos.
    enfocar(x, y, zoom = ZOOM_JUGADA) {
        const e = { x, y, zoom };
        if (this.enfoque && this.enfoque.x === x && this.enfoque.y === y && this.enfoque.zoom === zoom) return;
        this.enfoque = e;
        this.aplicarCamara();
    }

    soltarEnfoque() {
        if (!this.enfoque) return;
        this.enfoque = null;
        this.aplicarCamara();
    }

    aplicarCamara() {
        const g = document.getElementById('tactica-camara');
        if (!g) return;
        const e = (this.camaraHabilitada && !this.doblePantalla) ? this.enfoque : null;
        if (!e) {
            g.style.transform = 'translate(0px, 0px) scale(1)';
            return;
        }
        const qx = e.x + (CENTRO_CANCHA.x - e.x) * 0.4;
        const qy = e.y + (490 - e.y) * 0.4; // 490 = centro del viewBox (980 de alto)
        // Sin pasarse del borde: el césped siempre cubre todo el marco (si no, cerca del arco
        // aparecía una franja del fondo azul a un costado)
        const tx = Math.min(0, Math.max(1600 - 1600 * e.zoom, qx - e.x * e.zoom));
        const ty = Math.min(0, Math.max(980 - 980 * e.zoom, qy - e.y * e.zoom));
        g.style.transform = `translate(${tx}px, ${ty}px) scale(${e.zoom})`;
    }

    // ============================================================
    // REACCIÓN DEL LOGO (Fase 35e, igual que Arki Live)
    // ============================================================
    // El logo del centro se aclara y late (con ondas naranja/azul desde el
    // círculo central), voltea UNA vez a YouTube y vuelve; debajo, el nombre
    // del canal en un recuadro oscuro. Va debajo de los jugadores.
    // Todo con animaciones CSS que solo corren mientras se ve.
    mostrarPromo(porRedes) {
        const g = document.getElementById('tactica-promo');
        if (!g) return;
        if (this.promo) { if (porRedes) this.promo.porRedes = true; return; } // ya está en pantalla
        this.promo = { porRedes };
        clearTimeout(this.promoSalidaTimer);
        g.classList.remove('mostrar', 'saliendo');
        void g.getBoundingClientRect(); // reinicia las animaciones
        g.classList.add('mostrar');
        this.ajustarCajaNombre(); // ya visible: se puede medir el texto
    }

    /** @param soloGol true = no quita la que puso REDES (la quita REDES al apagarse) */
    ocultarPromo(soloGol = false) {
        clearTimeout(this.promoTimer);
        if (!this.promo || (soloGol && this.promo.porRedes)) return;
        this.promo = null;
        const g = document.getElementById('tactica-promo');
        if (!g) return;
        g.classList.add('saliendo');
        this.promoSalidaTimer = setTimeout(() => g.classList.remove('mostrar', 'saliendo'), 600);
    }

    actualizarRedes(activo) {
        if (activo === this.redes) return;
        this.redes = activo;
        if (activo) this.mostrarPromo(true);
        else if (this.promo && this.promo.porRedes) this.ocultarPromo();
    }

    /** El recuadro se ajusta al ancho real del texto (se mide una sola vez al mostrarse) */
    ajustarCajaNombre() {
        const t = document.getElementById('tactica-promo-texto');
        const caja = document.getElementById('tactica-promo-caja');
        const filete = document.getElementById('tactica-promo-filete');
        if (!t || !caja || !filete) return;
        let tw = 0;
        try { tw = t.getComputedTextLength(); } catch (_) { /* oculto: se usa el valor por defecto */ }
        if (!(tw > 0)) return;
        caja.setAttribute('x', 800 - tw / 2 - 22);
        caja.setAttribute('width', tw + 44);
        filete.setAttribute('x', 800 - tw * 0.3);
        filete.setAttribute('width', tw * 0.6);
    }

    listenFirebase() {
        this.partidoRef.on('value', (snapshot) => {
            const data = snapshot.val();
            if (!data) return;

            this.currentData = data;

            // Alineación real: se (re)suscribe si cambió el partido al aire
            this.escucharRutaMaestra(data.CAMPEONATOCODIGO, data.CODIGOPARTIDO);

            // Cambio de lado (ej. al segundo tiempo). Si cambió, actualizamos
            // la barra superior/listas ya mismo y, si el partido está en
            // juego, reubicamos a todos con el nuevo lado sin esperar a que
            // cambie otra cosa.
            const nuevoLadoEquipo1 = (data.TACTICA_LADO_EQUIPO1 === 'DERECHA') ? 'DERECHA' : 'IZQUIERDA';
            if (nuevoLadoEquipo1 !== this.ladoEquipo1) {
                this.ladoEquipo1 = nuevoLadoEquipo1;
                this.actualizarLadoVisual();
                if (this.estadoCancha === 'JUEGO') this.pasarAFormacion(true);
            }

            const deporte = (data.DEPORTE || 'FUTBOL').toUpperCase();
            const mostrarTactica = data.MOSTRAR_TACTICA === true || data.MOSTRAR_TACTICA === 'true';
            const debeVerse = mostrarTactica && deporte === 'FUTBOL';

            if (debeVerse) {
                this.container.classList.add('visible');
            } else {
                this.container.classList.remove('visible');
            }

            // Doble pantalla: cancha a la derecha + ventana a la cámara a la izquierda
            const doblePantalla = data.TACTICA_DOBLE_PANTALLA === true || data.TACTICA_DOBLE_PANTALLA === 'true';
            this.container.classList.toggle('doble-pantalla', doblePantalla);
            if (doblePantalla !== this.doblePantalla) {
                this.doblePantalla = doblePantalla;
                if (this.wanderInterval) this.iniciarWander(); // reprograma con el nuevo ritmo
                this.aplicarCamara(); // en doble pantalla no hay cámara virtual (modo liviano)
            }

            // ============================================================
            // Suprimir el recuadro clásico de "panel-gol" MIENTRAS la Cancha
            // Virtual está en pantalla, para no duplicar la animación de gol
            // (esta ya tiene su propio flash central con el mismo efecto).
            // Importante: esto NO modifica panel-gol.js ni su CSS; solo le
            // forzamos un display:none por fuera mientras dura la táctica.
            // Al ocultar la táctica se le devuelve el control normal.
            // ============================================================
            this.suprimirPanelGol(debeVerse);

            // Minutos de hidratación: manda a todos a la banca y muestra el
            // aviso mientras data.MOSTRAR_HIDRATACION sea true, sin importar
            // en qué NumeroDeTiempo esté el partido.
            const mostrarHidratacion = data.MOSTRAR_HIDRATACION === true || data.MOSTRAR_HIDRATACION === 'true';
            this.actualizarHidratacion(mostrarHidratacion, data);

            // Penal en juego (falta cobrada dentro del partido, no la tanda final)
            this.actualizarPenal(1, data.TACTICA_PENAL1 === true || data.TACTICA_PENAL1 === 'true');
            this.actualizarPenal(2, data.TACTICA_PENAL2 === true || data.TACTICA_PENAL2 === 'true');

            // Jugador lesionado: sus compañeros lo rodean, todo se congela
            this.actualizarLesion(1, data.TACTICA_JUGADORLESION1 === true || data.TACTICA_JUGADORLESION1 === 'true');
            this.actualizarLesion(2, data.TACTICA_JUGADORLESION2 === true || data.TACTICA_JUGADORLESION2 === 'true');

            // Atajo REDES: el logo reacciona mientras esté encendido
            this.actualizarRedes(debeVerse && (data.Mostrar_Redes === true || data.Mostrar_Redes === 'true'));

            // Tanda de penales (definición al final del partido)
            const mostrarTandaPenales = data.MARCADOR_PENALES === true || data.MARCADOR_PENALES === 'true';
            this.actualizarTandaPenales(mostrarTandaPenales, data);

            this.actualizarEncabezado(data);
            this.actualizarEstadoJuego(data);

            // Solo procesamos eventos (gol/córner/tarjeta) si ya tuvimos una
            // primera carga; si no, cualquier marcador ya existente (ej. al
            // refrescar la página en un partido 2-1) dispararía animaciones
            // falsas.
            if (!this.primeraCarga) {
                this.detectarEventos(this.prevData, data);
                this.detectarFinDePartido(this.prevData, data);
            } else {
                this.primeraCarga = false;
            }

            this.prevData = data;
        });
    }

    /**
     * Fuerza display:none (con !important, vía JS) sobre #panel-gol mientras
     * la Cancha Virtual está visible, y se lo libera al ocultarla. No toca
     * panel-gol.js ni panel-gol.css: panel-gol sigue funcionando exactamente
     * igual que siempre para las transmisiones normales con panel-marcador.
     */
    suprimirPanelGol(tacticaVisible) {
        const panelGolEl = document.getElementById('panel-gol');
        if (!panelGolEl) return;

        if (tacticaVisible) {
            panelGolEl.style.setProperty('display', 'none', 'important');
        } else {
            panelGolEl.style.removeProperty('display');
        }
    }

    actualizarEncabezado(data) {
        document.getElementById('tactica-equipo1').textContent = data.EQUIPO1 || 'EQUIPO 1';
        document.getElementById('tactica-equipo2').textContent = data.EQUIPO2 || 'EQUIPO 2';
        document.getElementById('tactica-goles1').textContent = data.GOLES1 ?? 0;
        document.getElementById('tactica-goles2').textContent = data.GOLES2 ?? 0;
        this.toggleEscudo('tactica-escudo1', data.ESCUDO1_URL);
        this.toggleEscudo('tactica-escudo2', data.ESCUDO2_URL);

        // Campeonato (arriba del cronómetro, letra pequeña)
        document.getElementById('tactica-campeonato').textContent = data.CAMPEONATO || '';

        // Estadio + Lugar (cintillo en la parte inferior de la cancha)
        this.actualizarSede(data);

        // Tarjetas acumuladas (no desaparecen, a diferencia del flash momentáneo).
        // En la tanda de penales esa fila se cambia por la fila de tiros (como en Live).
        const tanda = data.MARCADOR_PENALES === true || data.MARCADOR_PENALES === 'true';
        this.actualizarTarjetasPersistentes(1, tanda ? 0 : data.TAMARILLAS1, tanda ? 0 : data.TROJAS1);
        this.actualizarTarjetasPersistentes(2, tanda ? 0 : data.TAMARILLAS2, tanda ? 0 : data.TROJAS2);
        this.actualizarFilaTanda(1, tanda ? data.PENALES_SERIE1 : null, data.PENALES1);
        this.actualizarFilaTanda(2, tanda ? data.PENALES_SERIE2 : null, data.PENALES2);

        // ============================================================
        // PENDIENTE (futuro): mismo mecanismo que en panel-portada.js.
        // Cuando definas los campos, descomenta:
        //
        // this.actualizarEtiquetasJugadores(1, data.ALINEACION1, data.DORSALES1);
        // this.actualizarEtiquetasJugadores(2, data.ALINEACION2, data.DORSALES2);
        // ============================================================
    }

    /** Estadio + Lugar. Si alguno falta, se oculta el separador " • " y, si no hay ninguno, se oculta todo el cintillo. */
    /** Estadio + Lugar (columna central de la franja inferior). La franja en
     *  sí ya no se oculta por esto — ahora también vive ahí el logo permanente
     *  y los logos rotativos, así que se queda siempre visible. */
    actualizarSede(data) {
        const estadio = (data.ESTADIO || '').trim();
        const lugar = (data.LUGAR || '').trim();

        document.getElementById('tactica-estadio').textContent = estadio;
        document.getElementById('tactica-lugar').textContent = lugar;
    }

    /**
     * Contador persistente de tarjetas junto al nombre del equipo.
     * A diferencia de mostrarTarjeta() (el flash que aparece y desaparece),
     * esto queda siempre visible mientras el equipo tenga tarjetas sumadas,
     * para que no se "pierdan" de vista durante el partido.
     */
    actualizarTarjetasPersistentes(numEquipo, amarillas, rojas) {
        const el = document.getElementById(`tactica-tarjetas-persist${numEquipo}`);
        if (!el) return;

        const numAmarillas = Number(amarillas) || 0;
        const numRojas = Number(rojas) || 0;

        let html = '';
        if (numAmarillas > 0) {
            html += `<span class="mini-tarjeta mini-amarilla"></span><span class="mini-conteo">${numAmarillas}</span>`;
        }
        if (numRojas > 0) {
            html += `<span class="mini-tarjeta mini-roja"></span><span class="mini-conteo">${numRojas}</span>`;
        }

        el.innerHTML = html;
        el.style.display = html ? 'inline-flex' : 'none';
    }

    /**
     * Fila de tiros de la tanda bajo el nombre: ● verde gol, ● rojo con ✕ fallo, ○ pendiente;
     * mínimo 5, en muerte súbita los últimos 7; al final el conteo "(n)" en dorado.
     */
    actualizarFilaTanda(numEquipo, serie, penales) {
        const el = document.getElementById(`tactica-tanda-fila${numEquipo}`);
        if (!el) return;
        if (serie == null) { el.innerHTML = ''; el.style.display = 'none'; return; }
        const tirados = this.serieResuelta(serie);
        const total = Math.max(5, tirados.length + (tirados.length >= 5 ? 1 : 0));
        const desde = Math.max(0, total - 7);
        let html = '';
        for (let i = desde; i < total; i++) {
            const v = tirados[i];
            html += v === 1 ? '<span class="tanda-tiro gol"></span>'
                : v === 0 ? '<span class="tanda-tiro fallo"></span>'
                : '<span class="tanda-tiro pendiente"></span>';
        }
        html += `<span class="tanda-conteo">(${Number(penales) || 0})</span>`;
        el.innerHTML = html;
        el.style.display = 'inline-flex';
    }

    /** Tiros ya resueltos, en orden (1 gol / 0 fallo), hasta el primer pendiente */
    serieResuelta(serie) {
        const r = [];
        for (let i = 0; i < 30; i++) {
            const v = Array.isArray(serie) ? serie[i] : (serie ? (serie[i] ?? serie[String(i)]) : undefined);
            if (v === 1 || v === '1' || v === true) r.push(1);
            else if (v === 0 || v === '0' || v === false) r.push(0);
            else break;
        }
        return r;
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

    // ============================================================
    // ESTADO DEL PARTIDO (cronómetro + banca/formación)
    // ============================================================
    /**
     * Minutos de hidratación (data.MOSTRAR_HIDRATACION).
     * Al activarse: todos a la banca + aviso persistente en el centro.
     * Al desactivarse: se oculta el aviso y, si el partido seguía en juego
     * (1T/3T), los jugadores vuelven a formación.
     */
    /** true si CUALQUIER interrupción especial está activa (hidratación, penal, lesión o tanda de penales) */
    // ============================================================
    // LADO DE CANCHA (cambio de lado al segundo tiempo)
    // ============================================================
    // Un solo punto de verdad: todo lo que dibuja posiciones, decide arcos,
    // arma la barra superior o las listas laterales, pasa por estas
    // funciones. Así nunca queda una parte de la pantalla desincronizada
    // del resto cuando cambia el lado.

    /** "IZQUIERDA" o "DERECHA" — de qué lado está AHORA ese equipo */
    ladoActualDe(numEquipo) {
        if (numEquipo === 1) return this.ladoEquipo1;
        return this.ladoEquipo1 === 'IZQUIERDA' ? 'DERECHA' : 'IZQUIERDA';
    }

    /** true si ese equipo NO está en su lado "de fábrica" (equipo1=izquierda, equipo2=derecha) */
    debeInvertirseEnCancha(numEquipo) {
        const ladoCanonico = numEquipo === 1 ? 'IZQUIERDA' : 'DERECHA';
        return this.ladoActualDe(numEquipo) !== ladoCanonico;
    }

    /** Espeja un punto {x,y} en el eje X si ese equipo cambió de lado */
    transformarCoord(numEquipo, punto) {
        if (!this.debeInvertirseEnCancha(numEquipo)) return punto;
        return { x: 1600 - punto.x, y: punto.y };
    }

    /** Arco que defiende ese equipo AHORA MISMO */
    arcoQueDefiende(numEquipo) {
        return this.ladoActualDe(numEquipo) === 'IZQUIERDA' ? ARCO_EQUIPO1_X : ARCO_EQUIPO2_X;
    }

    /** Arco que ataca ese equipo AHORA MISMO (el contrario al que defiende) */
    arcoQueAtaca(numEquipo) {
        return this.arcoQueDefiende(numEquipo) === ARCO_EQUIPO1_X ? ARCO_EQUIPO2_X : ARCO_EQUIPO1_X;
    }

    /** Signo (±1) para alejar un festejo/formación del arco hacia el centro de la cancha */
    direccionHaciaCentro(arcoX) {
        return arcoX === ARCO_EQUIPO1_X ? 1 : -1;
    }

    /**
     * Refleja el lado actual en la barra superior (nombres/escudos/goles) y
     * en las listas laterales (titulares/suplentes) moviendo la CLASE
     * izq/der entre los dos bloques — el contenido de cada uno sigue siendo
     * siempre el mismo equipo, solo cambia dónde se dibuja.
     */
    actualizarLadoVisual() {
        const equipo1Izq = this.ladoEquipo1 === 'IZQUIERDA';

        const bloque1 = document.getElementById('tactica-equipo1')?.closest('.tactica-equipo-info');
        const bloque2 = document.getElementById('tactica-equipo2')?.closest('.tactica-equipo-info');
        if (bloque1 && bloque2) {
            bloque1.classList.toggle('equipo-izq', equipo1Izq);
            bloque1.classList.toggle('equipo-der', !equipo1Izq);
            bloque2.classList.toggle('equipo-izq', !equipo1Izq);
            bloque2.classList.toggle('equipo-der', equipo1Izq);
        }

        const lista1 = document.getElementById('tactica-lista-1');
        const lista2 = document.getElementById('tactica-lista-2');
        if (lista1 && lista2) {
            lista1.classList.toggle('lista-izq', equipo1Izq);
            lista1.classList.toggle('lista-der', !equipo1Izq);
            lista2.classList.toggle('lista-izq', !equipo1Izq);
            lista2.classList.toggle('lista-der', equipo1Izq);
        }
    }

    hayOverrideActivo() {
        return this.hidratacionActiva
            || this.penalActivo[1] || this.penalActivo[2]
            || this.lesionActiva[1] || this.lesionActiva[2]
            || this.penalesTandaActiva;
    }

    /**
     * Se llama cuando UNA interrupción específica termina. Si ya no queda
     * ninguna otra activa, reaplica banca o formación según corresponda.
     * Usa pasarAFormacion(forzar=true) porque, al salir de un penal/lesión,
     * el estado interno nunca dejó de ser 'JUEGO' — sin forzar, el guard de
     * pasarAFormacion() no reaplicaría las posiciones ni reiniciaría el
     * "wander".
     */
    reanudarSiNoHayMasOverrides() {
        if (this.hayOverrideActivo()) return; // todavía hay otra interrupción activa, no tocar nada
        if (!this.currentData) return;

        const numeroDeTiempo = (this.currentData.NumeroDeTiempo || '').toUpperCase();
        if (numeroDeTiempo === '1T' || numeroDeTiempo === '3T') {
            this.pasarAFormacion(true);
        } else {
            this.pasarABanca();
        }
    }

    actualizarHidratacion(activa, data) {
        const yaEstabaActiva = this.hidratacionActiva;
        this.hidratacionActiva = activa;

        if (activa && !yaEstabaActiva) {
            this.pasarABanca();
            this.mostrarFlashCentral('MINUTOS DE HIDRATACIÓN', 'hidratacion');
        } else if (!activa && yaEstabaActiva) {
            this.ocultarFlashCentral();
            this.reanudarSiNoHayMasOverrides();
        }
    }

    /**
     * Penal DENTRO del partido (falta cobrada), no la tanda de definición
     * final. numEquipoQueTira = equipo que cobra el penal (ataca el arco
     * contrario). Todo se congela (se detiene el "wander") mientras dure.
     */
    actualizarPenal(numEquipoQueTira, activo) {
        const yaEstaba = this.penalActivo[numEquipoQueTira];
        this.penalActivo[numEquipoQueTira] = activo;
        if (activo === yaEstaba) return;

        if (activo) {
            // Se encola (misma cola que gol/córner) para GARANTIZAR un tiempo
            // mínimo visible del armado del penal. Sin esto, si el gol se
            // confirma casi en el mismo instante (típico al probar rápido),
            // "¡GOOOL!" pisa el flash de "PENAL" antes de que se alcance a
            // ver — en un partido real siempre hay varios segundos de por
            // medio, pero preferimos no depender de eso.
            this.encolar(() => this.secuenciaArmarPenal(numEquipoQueTira));
        } else {
            // Resultado EXPLÍCITO (no inferido): TACTICA_PENAL_RESULTADO lo
            // escribe Kotlin en el mismo clic que resuelve el penal, junto
            // con apagar TACTICA_PENAL1/2. Si dice "FALLO", animamos el
            // fallo. Si dice "GOL" (o no llega el dato, ej. se resolvió con
            // los botones clásicos), no hacemos nada especial acá — la
            // propia detección de GOLES1/2 ya dispara secuenciaGol() con su
            // festejo por su cuenta.
            const resultado = this.currentData ? this.currentData.TACTICA_PENAL_RESULTADO : null;
            if (resultado === 'GOL' || resultado === 'FALLO') this.ultimoPenal = { eq: numEquipoQueTira, resultado, ts: Date.now() };
            if (resultado === 'FALLO') {
                this.encolar(() => this.secuenciaPenalFallo(numEquipoQueTira));
            } else {
                this.ocultarFlashCentral();
                this.soltarEnfoque();
                this.reanudarSiNoHayMasOverrides();
            }
        }
    }

    /** Penal fallado: el balón se queda en el arco (atajado/afuera), nunca cruza la línea */
    async secuenciaPenalFallo(numEquipoQueTira) {
        const arcoRivalX = this.arcoQueAtaca(numEquipoQueTira);
        const signo = this.direccionHaciaCentro(arcoRivalX);

        // corregido (igual que Arki Live): frente al arco, sin cruzar la línea; antes quedaba detrás del arco
        this.moverBalon(arcoRivalX + signo * 30, CENTRO_CANCHA.y, 700);
        this.mostrarFlashCentral('FALLÓ EL PENAL', 'corner'); // reutiliza el estilo (amarillo) del córner/fallo
        await this.sleep(1800);
        this.ocultarFlashCentral();
        this.soltarEnfoque();

        this.aplicarPosiciones(1, this.formacionDe(1));
        this.aplicarPosiciones(2, this.formacionDe(2));
        this.moverBalon(CENTRO_CANCHA.x, CENTRO_CANCHA.y, 1300);
        await this.sleep(1300);

        // Ya con la cancha en su lugar: replay dramatizado del penal fallado
        await this.replayDramatizado(numEquipoQueTira, false);

        if (this.estadoCancha === 'JUEGO') this.iniciarWander();
    }

    // ============================================================
    // REPLAY DRAMATIZADO (después de lo que ya pasa con el gol / el penal fallado)
    // ============================================================
    // El logo del centro crece sobre un fondo blanco degradado y tapa la cancha (intro); debajo se arma
    // la vista en primera persona de la tanda de penales con la jugada recreada; al terminar, la misma
    // cortina (outro) y vuelve la cancha. Rótulo "REPLAY · RECREACIÓN": no es la jugada real.
    //  - Gol de penal (TACTICA_PENAL_RESULTADO = GOL hace < 30 s): desde el punto penal.
    //  - Otro gol: FRENTE (de fuera del área) o CRUZADO_IZQ / CRUZADO_DER, al azar.
    //  - Penal fallado: ATAJÓ o AFUERA al azar.
    // No sale en doble pantalla, con la táctica oculta, durante la tanda, con ?sin_replay=1 ni con
    // TACTICA_REPLAY_AUTO = false. Dura ~6.5 s.
    async replayDramatizado(eq, esGol) {
        const d = this.currentData || {};
        if (!this.replayAuto || d.TACTICA_REPLAY_AUTO === false || d.TACTICA_REPLAY_AUTO === 'false') return;
        if (this.doblePantalla || this.penalesTandaActiva || !this.container.classList.contains('visible')) return;
        const vista = this.vistaPenal;
        const cortina = document.getElementById('tactica-replay-cortina');
        if (!vista || !cortina) return;

        const p = this.ultimoPenal;
        const esPenal = !!p && p.eq === eq && Date.now() - p.ts < 30000;
        if (esPenal) this.ultimoPenal = null;
        if (!esGol && !esPenal) return;

        const azar = (arr) => arr[Math.floor(Math.random() * arr.length)];
        const jugada = esPenal ? 'PENAL' : azar(['FRENTE', 'CRUZADO_IZQ', 'CRUZADO_DER']);
        let resultado, ladoTiro, ladoArquero;
        if (esGol) {
            resultado = ResultadoTiro.GOL;
            // El cruzado va al palo contrario; el arquero a veces se estira y no llega
            ladoTiro = jugada === 'CRUZADO_IZQ' ? 1 : jugada === 'CRUZADO_DER' ? -1 : azar([-1, 0, 1]);
            ladoArquero = jugada.startsWith('CRUZADO') && Math.random() < 0.5 ? ladoTiro
                : (ladoTiro === 0 ? azar([-1, 1]) : -ladoTiro);
        } else {
            resultado = Math.random() < 0.6 ? ResultadoTiro.ATAJO : ResultadoTiro.AFUERA;
            ladoTiro = azar([-1, 0, 1]);
            ladoArquero = resultado === ResultadoTiro.ATAJO ? ladoTiro : azar([-1, 0, 1]);
        }
        const rotulo = { titulo: 'REPLAY', nota: esPenal ? 'PENAL · RECREACIÓN' : 'GOL · RECREACIÓN' };

        try {
            await this.cortinaReplay(cortina, true);
            vista.mostrar({ eq, dorsal: '?', resultado, ladoTiro, alto: Math.random() < 0.5, ladoArquero, jugada, rotulo });
            await this.sleep(PenalTiempos.FUNDIDO + 60);
            await this.cortinaReplay(cortina, false);
            await this.sleep(PenalTiempos.SALE - PenalTiempos.FUNDIDO - 60 - CORTINA_ABRE_MS);
            await this.cortinaReplay(cortina, true);
            vista.detener();
            await this.cortinaReplay(cortina, false);
        } catch (e) {
            console.warn('⚠️ Replay dramatizado:', e);
            vista.detener();
            cortina.classList.remove('tapa', 'abre');
        }
    }

    /** Mismas condiciones que el replay: táctica visible, sin doble pantalla ni tanda, no apagado */
    dramaPermitido() {
        const d = this.currentData || {};
        if (!this.replayAuto || d.TACTICA_REPLAY_AUTO === false || d.TACTICA_REPLAY_AUTO === 'false') return false;
        return !this.doblePantalla && !this.penalesTandaActiva && this.container.classList.contains('visible');
    }

    /**
     * Escena dramatizada SIN cortina (tarjeta, córner): la vista en primera persona aparece con su fundido,
     * dura lo suyo y se va. Va por la cola, así nunca se pisa con un gol o un córner.
     */
    async escenaDramatizada(v, duracion) {
        if (!this.dramaPermitido() || !this.vistaPenal) return;
        // Tarjetas y córner tienen además su propio interruptor (el replay del gol/penal no depende de este)
        const d = this.currentData || {};
        if (d.TACTICA_RECREACION_TARJETAS_ESQUINAS === false || d.TACTICA_RECREACION_TARJETAS_ESQUINAS === 'false') return;
        try {
            this.vistaPenal.mostrar(v);
            await this.sleep(duracion);
            this.vistaPenal.ocultar();
            await this.sleep(PenalTiempos.FUNDIDO + 40);
        } catch (e) {
            console.warn('⚠️ Escena dramatizada:', e);
        }
        this.vistaPenal.detener();
    }

    /** Tarjeta: el árbitro la levanta frente al jugador, DESPUÉS de la animación de siempre (3.2 s) */
    dramaTarjeta(eq, tipo) {
        setTimeout(() => this.encolar(() => this.escenaDramatizada({
            escena: 'TARJETA', eq, dorsal: '?', tarjeta: tipo === 'roja' ? '#E53935' : '#FFD21F',
            rotulo: { titulo: tipo === 'roja' ? 'TARJETA ROJA' : 'TARJETA AMARILLA', nota: 'RECREACIÓN' }
        }, EscenaTiempos.TARJETA)), 3300);
    }

    /** tapar = el logo crece con el fondo blanco hasta cubrir la cancha; si no, se abre y desaparece */
    async cortinaReplay(cortina, tapar) {
        if (tapar) {
            cortina.classList.remove('abre');
            void cortina.offsetWidth; // reinicia la transición del logo
            cortina.classList.add('tapa');
            await this.sleep(CORTINA_TAPA_MS);
        } else {
            cortina.classList.add('abre');
            cortina.classList.remove('tapa');
            await this.sleep(CORTINA_ABRE_MS);
            cortina.classList.remove('abre');
        }
    }

    async secuenciaArmarPenal(numEquipoQueTira) {
        this.detenerWander();

        const arcoRivalX = this.arcoQueAtaca(numEquipoQueTira);
        // corregido (igual que Arki Live): el punto penal va HACIA ADENTRO de la cancha; antes quedaba detrás del arco
        const puntoX = arcoRivalX + this.direccionHaciaCentro(arcoRivalX) * PUNTO_PENAL;
        const idxPateador = this.pateador(numEquipoQueTira); // el 9, o el más adelantado con la alineación real

        if (idxPateador != null) {
            this.moverJugador(numEquipoQueTira, idxPateador, puntoX, CENTRO_CANCHA.y, 1300);
        }
        this.moverBalon(puntoX, CENTRO_CANCHA.y, 1300);
        this.ocultarPromo(true);
        this.enfocar((arcoRivalX + puntoX) / 2, CENTRO_CANCHA.y);
        this.mostrarFlashCentral('PENAL', 'penal');

        // Tiempo mínimo garantizado: cualquier otra secuencia encolada (ej.
        // secuenciaGol si el gol llega casi al instante) espera a que termine
        // este await antes de poder pisar el flash central.
        await this.sleep(1800);
    }

    /**
     * Jugador lesionado: se queda "en el piso" en su posición de formación y
     * varios compañeros (menos el arquero) se acercan a rodearlo en círculo.
     * No sabemos cuál jugador específico se lesionó (el dato no llega desde
     * Firebase), así que se usa siempre el mismo slot (idx 6, mediocampista
     * central) como punto de reunión — es una simplificación visual.
     */
    actualizarLesion(numEquipo, activo) {
        const yaEstaba = this.lesionActiva[numEquipo];
        this.lesionActiva[numEquipo] = activo;
        if (activo === yaEstaba) return;

        if (activo) {
            this.detenerWander();

            // corregido (igual que Arki Live): el centro se transforma según el lado ACTUAL
            const p = this.plantel[numEquipo];
            const idxLesionado = (p && p.fichas.length <= 6) ? Math.floor(p.fichas.length / 2) : 6;
            const centro = this.transformarCoord(numEquipo, this.formacionDe(numEquipo)[idxLesionado]);
            const idxAlrededor = [1, 2, 5, 7, 8, 9, 10].filter(
                i => i !== idxLesionado && this.juega(numEquipo, i)
            );

            const radio = 70;
            idxAlrededor.forEach((idx, i) => {
                const angulo = (i / idxAlrededor.length) * Math.PI * 2;
                const x = centro.x + Math.cos(angulo) * radio;
                const y = centro.y + Math.sin(angulo) * radio;
                this.moverJugador(numEquipo, idx, x, y, 1400);
            });
        } else {
            this.reanudarSiNoHayMasOverrides();
        }
    }

    // ============================================================
    // TANDA DE PENALES (definición al final del partido)
    // ============================================================
    // Fuente de verdad: PENALES_SERIE1 / PENALES_SERIE2 — el MISMO campo que
    // ya usa panel-penales.js para pintar los puntos en verde (gol, valor 1)
    // o rojo (fallo, valor 0). Cada índice i del arreglo es el tiro número
    // (i+1) de ESE equipo (no el orden global entre ambos equipos).
    //
    // ⚠️ LÓGICA PENDIENTE DE REVISAR BIEN: qué equipo inicia la tanda.
    // Se asume PENALES_INICIA = 1 → arranca el equipo1, = 2 → arranca el
    // equipo2. Mientras no exista un primer valor en PENALES_TURNO, se usa
    // PENALES_INICIA como referencia inicial; en cuanto Kotlin empiece a
    // actualizar PENALES_TURNO en cada tiro, ese campo manda.

    actualizarTandaPenales(activa, data) {
        const yaEstaba = this.penalesTandaActiva;
        this.penalesTandaActiva = activa;

        if (activa && !yaEstaba) {
            this.detenerWander();
            // corregido (igual que Live): el reloj se detiene y dice DEFINICIÓN PENALES; antes seguía corriendo
            this.detenerCronometro();
            const estadoEl = document.getElementById('tactica-estado');
            if (estadoEl) {
                estadoEl.classList.remove('finalizado', 'entretiempo', 'por-jugarse');
                estadoEl.classList.add('penales'); // letra más chica: si no, los nombres pasan a 2 líneas
                estadoEl.textContent = 'DEFINICIÓN PENALES';
            }
            this.soltarEnfoque();
            this.ubicarFormacionPenales();
            // Los tiros que YA estaban al encenderse no se animan (al recargar la página con la tanda
            // en curso se repetían todos); solo se animan los que lleguen desde ahora.
            this.prevSerie = { 1: {}, 2: {} };
            [1, 2].forEach(eq => this.serieResuelta(eq === 1 ? data.PENALES_SERIE1 : data.PENALES_SERIE2)
                .forEach((v, i) => { this.prevSerie[eq][i] = v === 1; }));
        } else if (!activa && yaEstaba) {
            this.vistaPenal?.detener();
            this.vista3d?.detener();
            this.ocultarFlashCentral();
            this.soltarEnfoque();
            this.reanudarSiNoHayMasOverrides();
            return;
        }

        if (!activa) return;

        this.detectarNuevoTiro(1, data.PENALES_SERIE1, data);
        this.detectarNuevoTiro(2, data.PENALES_SERIE2, data);

        // Solo reubicamos al pateador actual si no hay una animación de tiro
        // en curso (this.secuenciaActiva la maneja la cola encolar/procesarCola)
        if (!this.secuenciaActiva) {
            const turno = Number(data.PENALES_TURNO || data.PENALES_INICIA || 1);
            this.ubicarPateadorActual(turno === 2 ? 2 : 1, data);
        }
    }

    /** Arqueros a sus propios arcos; el resto, en fila sobre la línea de medio campo */
    ubicarFormacionPenales() {
        const gk1 = this.transformarCoord(1, FORMACION_EQUIPO1[0]);
        const gk2 = this.transformarCoord(2, FORMACION_EQUIPO2[0]);
        this.moverJugador(1, 0, gk1.x, gk1.y, 1200);
        this.moverJugador(2, 0, gk2.x, gk2.y, 1200);

        for (let idx = 1; idx <= 10; idx++) {
            if (this.juega(1, idx)) {
                const pos = this.transformarCoord(1, FILA_PENALES_EQUIPO1[idx - 1]);
                this.moverJugador(1, idx, pos.x, pos.y, 1400, ESCALA_FILA);
            }
            if (this.juega(2, idx)) {
                const pos = this.transformarCoord(2, FILA_PENALES_EQUIPO2[idx - 1]);
                this.moverJugador(2, idx, pos.x, pos.y, 1400, ESCALA_FILA);
            }
        }
        this.moverBalon(CENTRO_CANCHA.x, CENTRO_CANCHA.y, 1200);
    }

    /** Cuenta cuántos tiros de esa serie ya están resueltos (gol o fallo, no importa cuál) */
    contarTirosResueltos(serieObj) {
        if (!serieObj) return 0;
        let count = 0;
        for (let i = 0; i < 20; i++) { // margen amplio por si hay muerte súbita
            const v = Array.isArray(serieObj) ? serieObj[i] : (serieObj[i] ?? serieObj[String(i)]);
            const resuelto = v === 1 || v === '1' || v === true || v === 0 || v === '0' || v === false;
            if (resuelto) count++; else break;
        }
        return count;
    }

    /** Mueve al próximo pateador del equipo que tiene el turno hacia el punto de tiro */
    ubicarPateadorActual(numEquipoTurno, data) {
        const serie = numEquipoTurno === 1 ? data.PENALES_SERIE1 : data.PENALES_SERIE2;
        const idxPateador = this.contarTirosResueltos(serie) + 1; // 1er pateador = idx1, 2do = idx2...

        // Más de 10 tiros para un mismo equipo (muerte súbita repitiendo la
        // fila) no está contemplado todavía — se queda como está.
        if (idxPateador > 10) return;

        const arcoRivalX = this.arcoQueAtaca(numEquipoTurno);
        const puntoX = arcoRivalX + this.direccionHaciaCentro(arcoRivalX) * PUNTO_PENAL; // corregido: dentro de la cancha

        if (this.juega(numEquipoTurno, idxPateador)) {
            this.moverJugador(numEquipoTurno, idxPateador, puntoX, CENTRO_CANCHA.y, 1400);
        }
        this.moverBalon(puntoX, CENTRO_CANCHA.y, 1400);
    }

    /** Compara la serie nueva contra el cache y encola la animación de cada tiro recién resuelto */
    detectarNuevoTiro(numEquipo, serieActual, data) {
        if (!serieActual) return;

        const cacheNuevo = {};
        for (let i = 0; i < 20; i++) {
            const v = Array.isArray(serieActual) ? serieActual[i] : (serieActual[i] ?? serieActual[String(i)]);
            const esGol = v === 1 || v === '1' || v === true;
            const esFallo = v === 0 || v === '0' || v === false;

            if (esGol || esFallo) {
                cacheNuevo[i] = esGol;
                if (this.prevSerie[numEquipo][i] === undefined) {
                    const idxPateador = i + 1;
                    const gana = this.ganadorTrasTiro(data, numEquipo, i + 1);
                    this.encolar(() => this.secuenciaTiroPenal(numEquipo, idxPateador, esGol, gana));
                }
            }
        }
        this.prevSerie[numEquipo] = cacheNuevo;
    }

    /**
     * ¿Este tiro (el n-ésimo del equipo eq) decidió la tanda? Igual que ganadorTrasTiro() en Kotlin:
     * el rival, según quién inició, llevaba n−1 o n tiros. En los primeros 5 decide si el otro ya no
     * alcanza; en muerte súbita, con los mismos tiros, gana quien quede arriba.
     * @return equipo ganador (1/2) o null
     */
    ganadorTrasTiro(data, eq, n) {
        const propia = this.serieResuelta(eq === 1 ? data.PENALES_SERIE1 : data.PENALES_SERIE2).slice(0, n);
        const nRival = Number(data.PENALES_INICIA) === eq ? n - 1 : n;
        const rival = this.serieResuelta(eq === 1 ? data.PENALES_SERIE2 : data.PENALES_SERIE1).slice(0, nRival);
        if (rival.length < nRival) return null; // el rival no pateó todavía lo que le tocaba
        const gP = propia.filter(v => v === 1).length;
        const gR = rival.filter(v => v === 1).length;
        let ganaEq;
        if (n <= 5 && nRival <= 5) {
            if (gP > gR + (5 - nRival)) ganaEq = true;
            else if (gR > gP + (5 - n)) ganaEq = false;
            else return null;
        } else if (n === nRival && gP !== gR) ganaEq = gP > gR;
        else return null;
        return ganaEq ? eq : 3 - eq;
    }

    textoGana(eq) {
        const d = this.currentData || {};
        const n = String((eq === 1 ? d.EQUIPO1 : d.EQUIPO2) || '').trim().toUpperCase();
        return n ? `¡GANA ${n}!` : `¡GANA EQUIPO ${eq}!`;
    }

    /**
     * Tiro de la tanda con suspenso (Fase 35h, igual que Live): el pateador toma distancia, pausa,
     * corre y dispara; el arquero rival se tira. El marcador solo dice gol o fallo: el lado del tiro,
     * el del arquero y si el fallo fue atajada o afuera se sortean. Con la primera persona el tiro se
     * ve desde detrás del pateador; la vista de arriba se acomoda igual por debajo.
     */
    async secuenciaTiroPenal(eq, idx, esGol, gana = null) {
        const arco = this.arcoQueAtaca(eq);
        const signo = this.direccionHaciaCentro(arco);
        const puntoX = arco + signo * PUNTO_PENAL;
        const rival = 3 - eq;
        const juegaPateador = idx >= 1 && idx <= 10 && this.juega(eq, idx);
        const azar = (arr) => arr[Math.floor(Math.random() * arr.length)];
        const resultado = esGol ? ResultadoTiro.GOL : (Math.random() < 0.6 ? ResultadoTiro.ATAJO : ResultadoTiro.AFUERA);
        const ladoTiro = azar([-1, 0, 1]);
        const ladoArquero = resultado === ResultadoTiro.GOL ? (ladoTiro === 0 ? azar([-1, 1]) : -ladoTiro)
            : resultado === ResultadoTiro.ATAJO ? ladoTiro : azar([-1, 0, 1]);
        const alto = Math.random() < 0.5;
        const textoResultado = resultado === ResultadoTiro.GOL ? '¡GOL!' : resultado === ResultadoTiro.ATAJO ? '¡ATAJÓ!' : '¡AFUERA!';
        const texto = gana != null ? this.textoGana(gana) : textoResultado;
        const tipo = (resultado === ResultadoTiro.GOL || gana != null) ? 'gol' : 'corner';
        const extraGana = gana != null ? 900 : 0;
        const elPateador = document.getElementById(`tactica-j-t${eq}-${idx}`);

        // Pateador toma distancia detrás del balón; la cámara se acerca al arco
        if (juegaPateador) this.moverJugador(eq, idx, puntoX + signo * 70, CENTRO_CANCHA.y + 20, 600);
        this.moverBalon(puntoX, CENTRO_CANCHA.y, 600);
        this.enfocar((arco + puntoX) / 2, CENTRO_CANCHA.y);
        await this.sleep(750);

        const tiro = { eq, idx, juegaPateador, arco, signo, puntoX, rival, resultado, ladoTiro, ladoArquero };
        // En doble pantalla no (modo liviano y la cancha cambia de lugar): suspenso en la vista de arriba
        const vista = this.vista3d || this.vistaPenal; // 3D si está cargado (?penal3d=1), si no la plana
        if (this.primeraPersona && !this.doblePantalla && this.container.classList.contains('visible') && vista) {
            const dorsal = this.plantel[eq]?.fichas[idx]?.numero || null;
            vista.mostrar({ eq, dorsal, resultado, ladoTiro, alto, ladoArquero });
            await this.sleep(PenalTiempos.PATEA);
            // Por debajo la vista de arriba hace lo mismo (sin pausas): al volver todo está en su lugar
            this.ejecutarTiroArriba(tiro, true);
            await this.sleep(PenalTiempos.RESULTADO - PenalTiempos.PATEA);
            this.mostrarFlashCentral(texto, tipo);
            if (resultado === ResultadoTiro.GOL) elPateador?.classList.add('celebrando');
            await this.sleep(PenalTiempos.SALE - PenalTiempos.RESULTADO + extraGana);
            vista.ocultar();
            await this.sleep(PenalTiempos.FUNDIDO);
        } else {
            // Suspenso en la vista de arriba: pausa, carrera y disparo
            await this.sleep(700);
            await this.ejecutarTiroArriba(tiro, false);
            this.mostrarFlashCentral(texto, tipo);
            if (resultado === ResultadoTiro.GOL) elPateador?.classList.add('celebrando');
            await this.sleep(1500 + extraGana);
        }
        elPateador?.classList.remove('celebrando');
        this.ocultarFlashCentral();
        this.soltarEnfoque();

        // Todos a su lugar: arquero al arco, pateador a su fila, balón al centro
        const gk = this.transformarCoord(rival, (rival === 1 ? FORMACION_EQUIPO1 : FORMACION_EQUIPO2)[0]);
        this.moverJugador(rival, 0, gk.x, gk.y, 900);
        if (juegaPateador) {
            const fila = eq === 1 ? FILA_PENALES_EQUIPO1 : FILA_PENALES_EQUIPO2;
            const pos = this.transformarCoord(eq, fila[idx - 1]);
            this.moverJugador(eq, idx, pos.x, pos.y, 1000, ESCALA_FILA);
        }
        this.moverBalon(CENTRO_CANCHA.x, CENTRO_CANCHA.y, 1000);
        await this.sleep(1000);
    }

    /**
     * Carrera, disparo y estirada en la vista de arriba (rapido = por debajo de la primera persona).
     * La izquierda del pateador, vista desde arriba, queda arriba o abajo según el arco.
     */
    async ejecutarTiroArriba(t, rapido) {
        const { eq, idx, juegaPateador, arco, signo, puntoX, rival, resultado, ladoTiro, ladoArquero } = t;
        const yLado = (d) => CENTRO_CANCHA.y - d * signo;
        if (juegaPateador) this.moverJugador(eq, idx, puntoX + signo * 18, CENTRO_CANCHA.y + 6, rapido ? 200 : 420);
        await this.sleep(rapido ? 200 : 420);
        const yTiro = yLado(ladoTiro * 30);
        if (resultado === ResultadoTiro.GOL) this.moverBalon(arco - signo * 8, yTiro, 450);
        else if (resultado === ResultadoTiro.ATAJO) this.moverBalon(arco + signo * 22, yTiro, 420);
        else this.moverBalon(arco - signo * 25, yLado((ladoTiro === 0 ? (Math.random() < 0.5 ? -1 : 1) : ladoTiro) * 75), 500);
        this.moverJugador(rival, 0, arco + signo * 12, yLado(ladoArquero * 34), 380);
        await this.sleep(480);
        if (resultado === ResultadoTiro.ATAJO) this.moverBalon(arco + signo * 120, yLado(ladoArquero * 110), 600); // rebote
    }

    actualizarEstadoJuego(data) {
        // Mientras haya CUALQUIER interrupción especial activa (hidratación,
        // penal, lesión o tanda de penales), esas funciones tienen el control
        // total de la cancha; no lo pisamos con la lógica normal de
        // NumeroDeTiempo.
        if (this.hayOverrideActivo()) return;

        const estadoEl = document.getElementById('tactica-estado');
        const numeroDeTiempo = data.NumeroDeTiempo;
        const enPausa = data.CRONO_EN_PAUSA === true || data.CRONO_EN_PAUSA === 'true';

        estadoEl.classList.remove('finalizado', 'entretiempo', 'por-jugarse', 'penales');

        switch (numeroDeTiempo) {
            case '0T':
                estadoEl.textContent = 'POR JUGARSE';
                estadoEl.classList.add('por-jugarse');
                this.detenerCronometro();
                this.pasarABanca();
                // Nuevo partido: se limpian las expulsiones del encuentro anterior
                // (corregido: también la ✕ y la transparencia, que quedaban pegadas)
                this.expulsados = { 1: new Set(), 2: new Set() };
                this.container.querySelectorAll('.tactica-jugador.expulsado').forEach(j => j.classList.remove('expulsado'));
                this.ocultarCelebracion();
                this.ocultarPromo(true);
                break;

            case '1T':
            case '3T':
                this.iniciarCronometro();
                if (enPausa) this.detenerCronometro();
                this.pasarAFormacion();
                break;

            case '2T': // Entretiempo
                estadoEl.textContent = 'ENTRETIEMPO';
                estadoEl.classList.add('entretiempo');
                this.detenerCronometro();
                this.pasarABanca();
                break;

            case '4T':
                estadoEl.textContent = 'FINALIZADO';
                estadoEl.classList.add('finalizado');
                this.detenerCronometro();
                this.pasarABanca();
                break;

            case '5T':
            case 'PENALES':
                estadoEl.textContent = 'DEFINICIÓN PENALES';
                estadoEl.classList.add('penales');
                this.detenerCronometro();
                this.pasarABanca();
                break;

            default:
                estadoEl.textContent = 'POR JUGARSE';
                estadoEl.classList.add('por-jugarse');
                this.detenerCronometro();
                this.pasarABanca();
                break;
        }
    }

    /** Cronómetro: misma lógica que panel-marcador.js, aplicada a #tactica-estado */
    iniciarCronometro() {
        if (this.intervalTimer) return;
        this.intervalTimer = setInterval(() => this.actualizarTextoCronometro(), 1000);
        this.actualizarTextoCronometro();
    }

    actualizarTextoCronometro() {
        const data = this.currentData;
        if (!data) return;

        const estadoEl = document.getElementById('tactica-estado');
        const numeroTiempo = data.NumeroDeTiempo || '1T';
        const tiempoJuegoEnMinutos = Number(data.TIEMPOJUEGO) || 45;

        const startMs = parseFechaPlayToMs(data.FECHA_PLAY);
        const pausaAcumuladaMs = (Number(data.CRONO_PAUSA_ACUMULADA) || 0) * 1000;
        const offsetMs = (Number(data.CRONO_OFFSET) || 0) * 1000;
        const enPausa = data.CRONO_EN_PAUSA === true || data.CRONO_EN_PAUSA === 'true';
        const inicioPausaMs = parseFechaPlayToMs(data.CRONO_INICIO_PAUSA);
        const limiteSegundos = tiempoJuegoEnMinutos * 60;

        if (startMs == null) {
            estadoEl.textContent = `${numeroTiempo} • 00:00`;
            return;
        }

        let now = Date.now() + this.serverTimeOffset;
        if (enPausa && inicioPausaMs) now = inicioPausaMs;

        const nombresVisuales = { '1T': '1T', '3T': '2T' };
        const nombreAMostrar = nombresVisuales[numeroTiempo] || numeroTiempo;

        const elapsedMs = (now - startMs) - pausaAcumuladaMs + offsetMs;
        const elapsedSeconds = Math.max(0, Math.floor(elapsedMs / 1000));

        if (elapsedSeconds > 7200) this.detenerCronometro();

        let texto;
        if (elapsedSeconds <= limiteSegundos) {
            const minutos = Math.floor(elapsedSeconds / 60);
            const segundos = elapsedSeconds % 60;
            texto = `${nombreAMostrar} • ${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
        } else {
            const textoBase = `${nombreAMostrar} • ${String(tiempoJuegoEnMinutos).padStart(2, '0')}:00`;
            const segundosExtra = elapsedSeconds - limiteSegundos;
            const minutosExtra = Math.ceil(segundosExtra / 60);
            texto = (minutosExtra > 0) ? `${textoBase} +${minutosExtra}` : textoBase;
        }
        estadoEl.textContent = texto;
    }

    detenerCronometro() {
        if (this.intervalTimer) {
            clearInterval(this.intervalTimer);
            this.intervalTimer = null;
        }
    }

    // ============================================================
    // DETECCIÓN DE EVENTOS (gol / córner / tarjetas)
    // ============================================================
    detectarEventos(anterior, actual) {
        if (!anterior) return;

        const subio = (campo) => (Number(actual[campo]) || 0) > (Number(anterior[campo]) || 0);

        if (subio('GOLES1')) this.encolar(() => this.secuenciaGol(1));
        if (subio('GOLES2')) this.encolar(() => this.secuenciaGol(2));

        if (subio('ESQUINAS1')) this.encolar(() => this.secuenciaCorner(1, actual.TACTICA_ESQUINA_BANDA));
        if (subio('ESQUINAS2')) this.encolar(() => this.secuenciaCorner(2, actual.TACTICA_ESQUINA_BANDA));

        if (subio('TAMARILLAS1')) { this.mostrarTarjeta(1, 'amarilla'); this.dramaTarjeta(1, 'amarilla'); }
        if (subio('TAMARILLAS2')) { this.mostrarTarjeta(2, 'amarilla'); this.dramaTarjeta(2, 'amarilla'); }

        if (subio('TROJAS1')) { this.mostrarTarjeta(1, 'roja'); this.encolar(() => this.secuenciaExpulsion(1)); this.dramaTarjeta(1, 'roja'); }
        if (subio('TROJAS2')) { this.mostrarTarjeta(2, 'roja'); this.encolar(() => this.secuenciaExpulsion(2)); this.dramaTarjeta(2, 'roja'); }
    }

    /** Cola simple: evita que dos secuencias (gol + córner, etc.) se pisen entre sí */
    encolar(fn) {
        this.colaSecuencias.push(fn);
        this.procesarCola();
    }

    async procesarCola() {
        if (this.secuenciaActiva) return;
        const siguiente = this.colaSecuencias.shift();
        if (!siguiente) return;

        this.secuenciaActiva = true;
        try {
            await siguiente();
        } catch (e) {
            console.error('⛔ PanelTactica: Error en secuencia', e);
        }
        this.secuenciaActiva = false;
        this.procesarCola();
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // ============================================================
    // POSICIONAMIENTO BASE (banca / formación)
    // ============================================================
    pasarABanca() {
        if (this.estadoCancha === 'BANCA') return;
        this.estadoCancha = 'BANCA';
        this.detenerWander();
        this.soltarEnfoque();
        this.aplicarPosiciones(1, BANCA_EQUIPO1);
        this.aplicarPosiciones(2, BANCA_EQUIPO2);
        this.moverBalon(CENTRO_CANCHA.x, CENTRO_CANCHA.y, 1200);
    }

    pasarAFormacion(forzar = false) {
        if (this.estadoCancha === 'JUEGO' && !forzar) return;
        this.estadoCancha = 'JUEGO';
        this.aplicarPosiciones(1, this.formacionDe(1));
        this.aplicarPosiciones(2, this.formacionDe(2));
        this.moverBalon(CENTRO_CANCHA.x, CENTRO_CANCHA.y, 1400);
        this.iniciarWander();
    }

    aplicarPosiciones(numEquipo, formacion, instantaneo = false, duracionMs = 1300) {
        const enBanca = formacion === BANCA_EQUIPO1 || formacion === BANCA_EQUIPO2;
        formacion.forEach((pos, idx) => {
            if (this.expulsados[numEquipo].has(idx)) return; // se queda donde fue expulsado
            const p = this.transformarCoord(numEquipo, pos);
            this.moverJugador(numEquipo, idx, p.x, p.y, instantaneo ? 0 : duracionMs, enBanca ? ESCALA_BANCA : 1);
        });
    }

    /**
     * @param escala 1 en la cancha; más chica en la banca y en la fila de la tanda, donde las
     *   camisetas con dorsal (80 de ancho) se enciman con la separación de 46/50 (la transición
     *   la achica o agranda mientras camina)
     */
    moverJugador(numEquipo, idx, x, y, duracionMs, escala = 1) {
        const el = document.getElementById(`tactica-j-t${numEquipo}-${idx}`);
        if (!el) return;
        el.style.transitionDuration = `${duracionMs}ms`;
        el.style.transform = `translate(${x}px, ${y}px) scale(${escala})`;
    }

    moverBalon(x, y, duracionMs) {
        const balon = document.getElementById('tactica-balon');
        if (!balon) return;
        balon.style.transitionDuration = `${duracionMs}ms`;
        balon.style.transform = `translate(${x}px, ${y}px)`;
        // Estela (Fase 35a): misma trayectoria con 45 / 90 ms de retraso; quieta queda debajo del balón
        [1, 2].forEach(i => {
            const e = document.getElementById(`tactica-balon-estela${i}`);
            if (!e) return;
            e.style.transitionDuration = `${duracionMs}ms`;
            e.style.transitionDelay = duracionMs > 0 ? `${i * 45}ms` : '0ms';
            e.style.transform = `translate(${x}px, ${y}px)`;
        });
    }

    // ============================================================
    // "VIDA" DEL JUEGO: pequeños movimientos aleatorios en formación
    // ============================================================
    iniciarWander() {
        this.detenerWander();
        this.wanderInterval = setInterval(() => this.tickWander(), this.doblePantalla ? WANDER_DOBLE_PANTALLA_MS : WANDER_MS);
    }

    detenerWander() {
        if (this.wanderInterval) {
            clearInterval(this.wanderInterval);
            this.wanderInterval = null;
        }
    }

    tickWander() {
        if (this.secuenciaActiva || this.estadoCancha !== 'JUEGO') return;

        [1, 2].forEach(numEquipo => {
            this.formacionDe(numEquipo).forEach((base, idx) => {
                if (idx === 0) return; // el arquero casi no se mueve de su área
                if (!this.juega(numEquipo, idx)) return;

                const rol = this.rolDe(numEquipo, idx);
                const rangoX = rol === 'DEF' ? 50 : (rol === 'MID' ? 90 : 110);
                const rangoY = 60;

                const x = this.clamp(base.x + (Math.random() * 2 - 1) * rangoX, 60, 1540);
                const y = this.clamp(base.y + (Math.random() * 2 - 1) * rangoY, 60, 840);
                const p = this.transformarCoord(numEquipo, { x, y });
                this.moverJugador(numEquipo, idx, p.x, p.y, 2600);
            });
        });

        // El balón "viaja" hacia un jugador al azar, simulando un pase
        const equipoAzar = Math.random() < 0.5 ? 1 : 2;
        const enCancha = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(i => this.juega(equipoAzar, i)); // evita al arquero
        if (!enCancha.length) return;
        const idxAzar = enCancha[Math.floor(Math.random() * enCancha.length)];
        const el = document.getElementById(`tactica-j-t${equipoAzar}-${idxAzar}`);
        if (el) {
            const m = el.style.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
            if (m) this.moverBalon(parseFloat(m[1]), parseFloat(m[2]), 1500);
        }
    }

    clamp(valor, min, max) {
        return Math.max(min, Math.min(max, valor));
    }

    // ============================================================
    // SECUENCIA: GOL
    // ============================================================
    async secuenciaGol(numEquipoAnota) {
        this.detenerWander();

        const arcoRivalX = this.arcoQueAtaca(numEquipoAnota);
        const signo = this.direccionHaciaCentro(arcoRivalX); // de qué lado se agrupan respecto al arco
        const idxAtacantes = this.atacantes(numEquipoAnota);
        this.ocultarPromo(true); // otro gol encima de la reacción: primero la jugada
        this.enfocar(arcoRivalX + signo * 170, CENTRO_CANCHA.y);

        // 1) El equipo que anota avanza hacia el arco rival junto con el balón
        this.moverBalon(arcoRivalX, CENTRO_CANCHA.y, 1500);
        idxAtacantes.forEach((idx, i) => {
            this.moverJugador(numEquipoAnota, idx, arcoRivalX + signo * (70 + i * 25), CENTRO_CANCHA.y + (i - 1.5) * 45, 1500);
        });
        await this.sleep(1600);

        // 2) ¡Gol! Flash central + la hinchada entra desde las esquinas de inmediato
        this.mostrarFlashCentral('¡GOOOL!', 'gol');
        this.mostrarHinchada(numEquipoAnota);
        // La zona del equipo que anota (barra de arriba) se agranda y late: se ve de quién es el festejo
        const zonaDe = n => document.getElementById(`tactica-equipo${n}`)?.closest('.tactica-equipo-info');
        festejarEquipo(zonaDe(numEquipoAnota), zonaDe(numEquipoAnota === 1 ? 2 : 1),
            document.getElementById(`tactica-goles${numEquipoAnota}`)?.closest('.tactica-goles-box'), 4800);
        await this.sleep(1800);

        // 3) Festejo: se agrupan y "saltan" (clase CSS con animación de rebote),
        //    mientras el flash central y la hinchada se quedan celebrando
        const grupo = idxAtacantes.map(idx => document.getElementById(`tactica-j-t${numEquipoAnota}-${idx}`)).filter(Boolean);
        grupo.forEach(el => el.classList.add('celebrando'));
        idxAtacantes.forEach((idx, i) => {
            this.moverJugador(numEquipoAnota, idx, arcoRivalX + signo * 110, CENTRO_CANCHA.y + (i - 1.5) * 32, 900);
        });
        await this.sleep(3000);
        grupo.forEach(el => el.classList.remove('celebrando'));
        this.ocultarFlashCentral();
        this.ocultarHinchada();
        this.soltarEnfoque();

        // 4) Vuelta rápida a la formación (la cámara tarda 750 ms en volver al plano general)
        this.aplicarPosiciones(1, this.formacionDe(1), false, VUELTA_GOL_MS);
        this.aplicarPosiciones(2, this.formacionDe(2), false, VUELTA_GOL_MS);
        this.moverBalon(CENTRO_CANCHA.x, CENTRO_CANCHA.y, VUELTA_GOL_MS);
        await this.sleep(VUELTA_GOL_MS);

        // 4b) Replay dramatizado (recreación) con intro/outro del logo; no sale si está apagado
        await this.replayDramatizado(numEquipoAnota, true);

        // 5) Ya con la cancha en su lugar: reacciona el logo del centro (no retiene la cola)
        if (this.container.classList.contains('visible')) {
            this.mostrarPromo(false);
            clearTimeout(this.promoTimer);
            this.promoTimer = setTimeout(() => this.ocultarPromo(true), PROMO_GOL_MS);
        }

        if (this.estadoCancha === 'JUEGO') this.iniciarWander();
    }

    // ============================================================
    // SECUENCIA: TIRO DE ESQUINA
    // ============================================================
    async secuenciaCorner(numEquipoCobra, bandaReal) {
        this.detenerWander();

        const arcoRivalX = this.arcoQueAtaca(numEquipoCobra);
        const esquinaArribaY = 55;
        const esquinaAbajoY = 845;
        // Si viene el dato real (cargado desde la Cancha de Control en Kotlin,
        // que sabe exactamente qué esquina se tocó), lo usamos. Si no hay dato
        // (ej. se cargó con los botones clásicos de ControlPartidoTab, que no
        // distinguen arriba/abajo), queda al azar como respaldo.
        const esquinaY = bandaReal === 'ARRIBA' ? esquinaArribaY
            : bandaReal === 'ABAJO' ? esquinaAbajoY
            : (Math.random() < 0.5 ? esquinaArribaY : esquinaAbajoY);
        const signo = this.direccionHaciaCentro(arcoRivalX);

        const real = !!this.plantel[numEquipoCobra];
        const idxCobrador = !real ? (this.expulsados[numEquipoCobra].has(9) ? 8 : 9) : (this.pateador(numEquipoCobra) ?? 0);
        const idxAtacantes = !real
            ? [7, 8, 10].filter(i => i !== idxCobrador && !this.expulsados[numEquipoCobra].has(i))
            : this.atacantes(numEquipoCobra).filter(i => i !== idxCobrador).slice(-3);

        this.enfocar(arcoRivalX + signo * 160, (esquinaY + CENTRO_CANCHA.y) / 2, ZOOM_ESQUINA);
        this.ocultarPromo(true);
        this.mostrarFlashCentral('TIRO DE ESQUINA', 'corner');

        // El cobrador va a la bandera de córner con el balón
        this.moverJugador(numEquipoCobra, idxCobrador, arcoRivalX + signo * -10, esquinaY, 1300);
        this.moverBalon(arcoRivalX + signo * -10, esquinaY, 1300);

        // El resto de atacantes se mete al área a esperar el centro
        idxAtacantes.forEach((idx, i) => {
            this.moverJugador(numEquipoCobra, idx, arcoRivalX + signo * (60 + i * 30), CENTRO_CANCHA.y + (i - 1) * 60, 1400);
        });
        await this.sleep(1500);
        this.ocultarFlashCentral();

        // Centro al área
        this.moverBalon(arcoRivalX + signo * 40, CENTRO_CANCHA.y, 900);
        await this.sleep(1100);
        this.soltarEnfoque();

        // Todo vuelve a la formación
        this.aplicarPosiciones(1, this.formacionDe(1));
        this.aplicarPosiciones(2, this.formacionDe(2));
        this.moverBalon(CENTRO_CANCHA.x, CENTRO_CANCHA.y, 1200);
        await this.sleep(1200);

        // Dramatizado del córner (sin cortina de replay)
        await this.escenaDramatizada({ escena: 'CORNER', eq: numEquipoCobra, dorsal: '?',
            rotulo: { titulo: 'TIRO DE ESQUINA', nota: 'RECREACIÓN' } }, EscenaTiempos.CORNER);

        if (this.estadoCancha === 'JUEGO') this.iniciarWander();
    }

    // ============================================================
    // TARJETAS
    // ============================================================
    mostrarTarjeta(numEquipo, tipo) {
        const el = document.getElementById(`tactica-tarjeta${numEquipo}`);
        if (!el) return;

        el.classList.remove('tarjeta-amarilla', 'tarjeta-roja', 'mostrar');
        void el.offsetWidth; // reinicia la animación
        el.classList.add(tipo === 'roja' ? 'tarjeta-roja' : 'tarjeta-amarilla');
        el.classList.add('mostrar');

        setTimeout(() => el.classList.remove('mostrar'), 3200);
    }

    /** Roja: además de la tarjeta, un jugador del equipo sancionado sale de la cancha */
    async secuenciaExpulsion(numEquipo) {
        // Elige un jugador todavía en cancha (evita arquero mientras haya otra opción)
        const candidatos = [8, 9, 10, 5, 6, 7, 1, 2, 3, 4].filter(idx => this.juega(numEquipo, idx));
        const idx = candidatos.length ? candidatos[0] : 0;

        this.expulsados[numEquipo].add(idx);

        const el = document.getElementById(`tactica-j-t${numEquipo}-${idx}`);
        if (el) el.classList.add('expulsado');

        // Camina hacia la banca de su equipo (su mismo slot de banca)
        const banca = numEquipo === 1 ? BANCA_EQUIPO1 : BANCA_EQUIPO2;
        const destino = banca[idx];
        this.moverJugador(numEquipo, idx, destino.x, destino.y, 2200, ESCALA_BANCA);

        await this.sleep(2200);
    }

    // ============================================================
    // FLASH CENTRAL (gol / córner)
    // ============================================================
    mostrarFlashCentral(texto, claseTipo) {
        const el = document.getElementById('tactica-flash-central');
        const textoEl = document.getElementById('tactica-flash-texto');
        if (!el || !textoEl) return;
        textoEl.textContent = texto;
        el.classList.remove('gol', 'corner', 'penal', 'hidratacion', 'mostrar'); // corregido: 'penal' quedaba pegado
        void el.offsetWidth; // fuerza reflow para poder reiniciar las animaciones de las capas
        el.classList.add(claseTipo, 'mostrar');
    }

    ocultarFlashCentral() {
        const el = document.getElementById('tactica-flash-central');
        if (!el) return;
        el.classList.remove('mostrar');
    }

    // ============================================================
    // FELICITACIÓN AL GANADOR (fin del partido)
    // ============================================================
    // Se dispara en cualquiera de los 3 caminos con los que Kotlin cierra un
    // partido: pasa a '4T' con un ganador por goles, se apaga
    // MARCADOR_PENALES al terminar la tanda (finalizarPartidoDesdePenales),
    // o llega un NOMBREGANADOR nuevo (forzarCalculoGanador). El ganador se
    // calcula aquí con goles/penales en vez de leer NOMBREGANADOR, porque al
    // terminar por penales Kotlin no escribe ese campo en PARTIDOACTUAL.
    detectarFinDePartido(anterior, actual) {
        if (!anterior) return;
        const esTrue = (v) => v === true || v === 'true';

        const finNormal = anterior.NumeroDeTiempo !== '4T' && actual.NumeroDeTiempo === '4T';
        const finPenales = esTrue(anterior.MARCADOR_PENALES) && !esTrue(actual.MARCADOR_PENALES);
        const nuevoGanador = !!actual.NOMBREGANADOR && actual.NOMBREGANADOR !== anterior.NOMBREGANADOR;
        if (!finNormal && !finPenales && !nuevoGanador) return;
        if (esTrue(actual.MARCADOR_PENALES)) return; // la tanda sigue en curso, todavía no hay ganador

        const ganador = this.determinarGanador(actual);
        if (!ganador) return; // empate sin penales (ej. fase de grupos): no hay a quién felicitar

        const key = `${actual.CODIGOPARTIDO || ''}|${ganador.numEquipo}`;
        if (key === this.celebracionKey) return;
        this.celebracionKey = key;

        if (!this.container.classList.contains('visible')) return;
        this.encolar(() => this.secuenciaCelebracion(ganador, actual));
    }

    /** Misma regla que Partido.calcularGanadorFinal() en Kotlin: goles y, si empatan, penales */
    determinarGanador(data) {
        const g1 = Number(data.GOLES1) || 0;
        const g2 = Number(data.GOLES2) || 0;
        const p1 = Number(data.PENALES1) || 0;
        const p2 = Number(data.PENALES2) || 0;

        let numEquipo = null;
        let porPenales = false;
        if (g1 > g2) numEquipo = 1;
        else if (g2 > g1) numEquipo = 2;
        else if (p1 !== p2) { numEquipo = p1 > p2 ? 1 : 2; porPenales = true; }
        if (!numEquipo) return null;

        return {
            numEquipo,
            nombre: (numEquipo === 1 ? data.EQUIPO1 : data.EQUIPO2) || `EQUIPO ${numEquipo}`,
            escudo: numEquipo === 1 ? data.ESCUDO1_URL : data.ESCUDO2_URL,
            g1, g2, p1, p2, porPenales
        };
    }

    /** Mismos textos que prepararTextosProduccionGanador() en Kotlin, según la ETAPA */
    tituloSegunEtapa(etapa) {
        switch (Number(etapa)) {
            case 3: return '¡FELICIDADES CAMPEÓN!';
            case 2: return '¡NUEVO FINALISTA!';
            case 1: return '¡CLASIFICADO A LA SIGUIENTE RONDA!';
            default: return '¡VICTORIA!';
        }
    }

    async secuenciaCelebracion(ganador, data) {
        const el = document.getElementById('tactica-celebracion');
        if (!el) return;

        document.getElementById('tactica-cel-titulo').textContent = this.tituloSegunEtapa(data.ETAPA);
        document.getElementById('tactica-cel-nombre').textContent = ganador.nombre;
        document.getElementById('tactica-cel-marcador').textContent =
            `${data.EQUIPO1 || 'EQUIPO 1'}  ${ganador.g1} - ${ganador.g2}  ${data.EQUIPO2 || 'EQUIPO 2'}`;

        const penalesEl = document.getElementById('tactica-cel-penales');
        penalesEl.textContent = ganador.porPenales ? `PENALES ${ganador.p1} - ${ganador.p2}` : '';
        penalesEl.style.display = ganador.porPenales ? 'block' : 'none';

        const escudoEl = document.getElementById('tactica-cel-escudo');
        const urlValida = typeof ganador.escudo === 'string' && ganador.escudo.trim().length > 0;
        if (urlValida) escudoEl.src = ganador.escudo; else escudoEl.removeAttribute('src');
        escudoEl.style.display = urlValida ? 'block' : 'none';

        this.detenerWander();
        this.soltarEnfoque();
        el.classList.remove('mostrar');
        void el.offsetWidth; // reinicia las animaciones de capas y textos
        el.classList.add('mostrar');
        this.mostrarHinchada(ganador.numEquipo);

        // Los jugadores del ganador se juntan en su mitad de cancha a festejar
        const centroX = this.ladoActualDe(ganador.numEquipo) === 'IZQUIERDA' ? 520 : 1080;
        const festejan = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter(i => this.juega(ganador.numEquipo, i));
        festejan.forEach((idx, i) => {
            const angulo = (i / festejan.length) * Math.PI * 2;
            this.moverJugador(ganador.numEquipo, idx,
                centroX + Math.cos(angulo) * 110, CENTRO_CANCHA.y + Math.sin(angulo) * 110, 1400);
        });
        const grupo = festejan.map(idx => document.getElementById(`tactica-j-t${ganador.numEquipo}-${idx}`)).filter(Boolean);
        grupo.forEach(j => j.classList.add('celebrando'));

        await this.sleep(DURACION_CELEBRACION_MS);

        this.ocultarCelebracion();
        grupo.forEach(j => j.classList.remove('celebrando'));

        // Cada uno vuelve a donde corresponde según el estado actual del partido
        const enJuego = this.estadoCancha === 'JUEGO';
        this.aplicarPosiciones(1, enJuego ? this.formacionDe(1) : BANCA_EQUIPO1);
        this.aplicarPosiciones(2, enJuego ? this.formacionDe(2) : BANCA_EQUIPO2);
        await this.sleep(1300);
        if (enJuego) this.iniciarWander();
    }

    ocultarCelebracion() {
        document.getElementById('tactica-celebracion')?.classList.remove('mostrar');
        this.ocultarHinchada();
    }

    // ============================================================
    // PENDIENTE (futuro): nombres/dorsales de jugadores
    // ============================================================
    // "nombres" y "dorsales" son arreglos de hasta 11 posiciones en el MISMO
    // ORDEN de la cancha (0=Arquero, 1-4=Defensas, 5-7=Mediocampistas,
    // 8-10=Delanteros). Prioridad: si hay nombre se muestra el nombre; si no
    // hay nombre pero sí dorsal, se muestra el número; si no hay nada, el
    // punto queda solo con su color.
    //
    // Ejemplo de campos esperados en Firebase (ajustar cuando definas los
    // nombres reales):
    //   data.ALINEACION1 = ["Corozo M.", "Perez J.", ...]
    //   data.DORSALES1   = [1, 4, 5, 7, ...]
    actualizarEtiquetasJugadores(numEquipo, nombres, dorsales) {
        for (let idx = 0; idx <= 10; idx++) {
            const nombreEl = document.getElementById(`tactica-nombre-t${numEquipo}-${idx}`);
            const dorsalEl = document.getElementById(`tactica-dorsal-t${numEquipo}-${idx}`);

            const nombre = Array.isArray(nombres) ? nombres[idx] : null;
            const dorsal = Array.isArray(dorsales) ? dorsales[idx] : null;

            if (nombreEl) nombreEl.textContent = nombre || '';
            if (dorsalEl) dorsalEl.textContent = (!nombre && dorsal != null) ? dorsal : '';
        }
    }
}

export default PanelTactica;