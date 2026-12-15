/**
 * PANEL MARCADOR
 * Renderiza y controla el marcador principal del partido
 */

import { festejarEquipo } from './festejo-gol.js';

class PanelMarcador {
    constructor(configManager, firebaseDB) {
        this.configManager = configManager;
        this.db = firebaseDB;

        this.container = document.getElementById('panel-marcador');

        this.partidoRef = this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL');

        this.serverTimeOffset = 0;
        this.intervalTimer = null;
        this.currentData = null; // Cache de datos para el motor interno

        console.log('⚽ PanelMarcador: Inicializando...');
    }

    initialize() {
        this.renderBase();
        this.listenServerTime();
        this.listenPartido();
    }

    /**
     * HTML base del marcador
     */
    renderBase() {
        this.container.innerHTML = `
            <div class="marcador-wrapper scaled">

                <!-- BARRA ESTADO -->
                <div class="marcador-estado bg-tertiary text-secondary" id="marcador-estado">
                    POR JUGARSE
                </div>

                <!-- CUERPO MARCADOR -->
                <div class="marcador-body">

                    <div class="marcador-equipo equipo-izq bg-primary text-primary" id="equipo-1">
                        EQUIPO 1
                    </div>

                    <div class="marcador-score bg-secondary text-secondary">
                        <span id="goles-1">0</span>
                        <span class="score-separador">-</span>
                        <span id="goles-2">0</span>
                    </div>

                    <div class="marcador-equipo equipo-der bg-primary text-primary" id="equipo-2">
                        EQUIPO 2
                    </div>

                </div>
            </div>
        `;
    }

    /**
     * Escuchar offset de tiempo del servidor
     */
    listenServerTime() {
        this.db.ref('.info/serverTimeOffset').on('value', snap => {
            this.serverTimeOffset = snap.val() || 0;
        });
    }

    /**
     * Escuchar datos del partido
     */
    listenPartido() {
        this.partidoRef.on('value', snap => {
            const data = snap.val();
            
            // DIAGNÓSTICO: Ver si llegan datos y qué goles trae
            if (!data) {
                console.warn("⚽ PanelMarcador: Datos vacíos (null) en /PARTIDOACTUAL");
                return;
            }
            
            this.currentData = data; // Actualizar cache de datos
            console.log(`⚽ MARCADOR UPDATE: ${data.EQUIPO1} (${data.GOLES1}) - (${data.GOLES2}) ${data.EQUIPO2}`);

            // VALIDACIÓN DE VISIBILIDAD (FUTBOL)
            const deporteActual = data.DEPORTE || "FUTBOL"; // Asumir FUTBOL por defecto si no existe
            const mostrarMarcador = data.MARCADOR_FUTBOL === true || data.MARCADOR_FUTBOL === 'true';
            const mostrarPenales = data.MARCADOR_PENALES === true || data.MARCADOR_PENALES === 'true';

            // REGLA MEJORADA: Mostrar si la bandera está activa, el deporte es FUTBOL
            // y no hay un panel con mayor prioridad (penales).
            // Esto evita que se oculte si el marcador de básquet quedó encendido por error.
            if (mostrarMarcador && deporteActual === "FUTBOL" && !mostrarPenales) {
                this.container.style.display = 'block';
            } else {
                this.container.style.display = 'none';
                this.stopTimer();
                return; 
            }

            try {
                this.updateEquipos(data);
                this.updateGoles(data);
                this.updateEstadoTiempo(data);
            } catch (error) {
                console.error("⛔ Error actualizando visuales del Marcador:", error);
            }
        });
    }

    updateEquipos(data) {
        const equipo1El = document.getElementById('equipo-1');
        const equipo2El = document.getElementById('equipo-2');
        equipo1El.textContent = data.EQUIPO1 || 'EQUIPO 1';
        equipo2El.textContent = data.EQUIPO2 || 'EQUIPO 2';

        this.ajustarTamanoNombre(equipo1El);
        this.ajustarTamanoNombre(equipo2El);
    }

    /**
     * Si el nombre supera el ancho máximo de la caja (max-width en CSS),
     * reduce la letra de a 1px hasta que entre (mínimo 18px). Si aun así
     * no entra, el CSS lo corta con "…".
     */
    ajustarTamanoNombre(el) {
        const TAMANO_BASE = 28;
        const TAMANO_MINIMO = 18;

        let tamano = TAMANO_BASE;
        el.style.fontSize = `${tamano}px`;

        while (el.scrollWidth > el.clientWidth && tamano > TAMANO_MINIMO) {
            tamano--;
            el.style.fontSize = `${tamano}px`;
        }
    }

    updateGoles(data) {
        document.getElementById('goles-1').textContent = data.GOLES1 ?? 0;
        document.getElementById('goles-2').textContent = data.GOLES2 ?? 0;

        // Festejo en la zona del equipo que anota (solo si SUBE; la primera lectura no festeja)
        const g = [Number(data.GOLES1) || 0, Number(data.GOLES2) || 0];
        if (this.golesPrevios) {
            const eq = g[0] > this.golesPrevios[0] ? 1 : (g[1] > this.golesPrevios[1] ? 2 : 0);
            if (eq) {
                clearTimeout(this.festejoTimer);
                // 14/12 (aprobado): sin la franja de GOL el festejo va DENTRO del marcador, al instante y 7 s
                // (gol-local.js alterna nombre ↔ balón + ¡GOOOL!). Con la franja de vuelta: 4000 y 4500.
                this.festejoTimer = setTimeout(() => festejarEquipo(
                    document.getElementById(`equipo-${eq}`),
                    document.getElementById(`equipo-${eq === 1 ? 2 : 1}`),
                    document.getElementById(`goles-${eq}`),
                    7000), 150);
            }
        }
        this.golesPrevios = g;
    }

    /**
     * Manejo del estado y cronómetro
     */
    updateEstadoTiempo(data) {
        const estadoEl = document.getElementById('marcador-estado');
        // Limpiamos todas las clases de estado específicas antes de aplicar la nueva.
        estadoEl.classList.remove('finalizado', 'entretiempo', 'por-jugarse');

        const numeroDeTiempo = data.NumeroDeTiempo;

        // Validar si está en pausa según el motor nuevo
        const enPausa = data.CRONO_EN_PAUSA === true || data.CRONO_EN_PAUSA === 'true';

        // Gestionar color del texto. Usamos .style.color para tener máxima prioridad
        // Si está en pausa, lo ponemos en naranja/rojo, si corre en gris.
        if (enPausa) {
             estadoEl.style.color = 'var(--color-primario)'; // Naranja para pausa
        } else if (numeroDeTiempo === '1T' || numeroDeTiempo === '3T') {
            // Tiempo corriendo
            estadoEl.style.color = 'var(--color-texto-secundario)';
        }

        switch (numeroDeTiempo) {
            case '0T':
                estadoEl.textContent = 'POR JUGARSE';
                estadoEl.classList.add('por-jugarse');
                this.stopTimer();
                break;
            
            case '1T':
            case '3T':
                // Inicia o muestra el cronómetro
                this.startTimer(data);
                
                if (enPausa) {
                    this.stopTimer();
                    this.updateTimerVisuals(); 
                }
                break;

            case '2T':
                estadoEl.textContent = 'ENTRETIEMPO';
                estadoEl.classList.add('entretiempo');
                this.stopTimer();
                break;

            case '4T':
                estadoEl.textContent = 'FINALIZADO';
                // Cuando el partido finaliza (4T), añadimos la clase para que el CSS la ponga en rojo.
                estadoEl.classList.add('finalizado');
                this.stopTimer();
                break;

            case '5T':
            case 'PENALES':
                estadoEl.textContent = 'DEFINICIÓN PENALES';
                break;

            default:
                // Si el valor no es ninguno de los esperados, mostramos "POR JUGARSE" como estado inicial.
                estadoEl.textContent = 'POR JUGARSE';
                estadoEl.classList.add('por-jugarse');
                this.stopTimer();
                break;
        }
    }

    
    startTimer(data) {
        if (this.intervalTimer) return; // Si ya está corriendo, no lo reiniciamos

        console.log("🕒 Iniciando motor de cronómetro local...");
        this.intervalTimer = setInterval(() => {
            this.updateTimerVisuals();
        }, 1000);
        
        this.updateTimerVisuals();
    }

    /**
     * Cálculo puro y visualización
     */
    updateTimerVisuals() {
        const data = this.currentData;
        if (!data) return;

        const numeroTiempo = data.NumeroDeTiempo || '1T';
        let tiempoJuegoEnMinutos = Number(data.TIEMPOJUEGO) || 45;

        const estadoEl = document.getElementById('marcador-estado');

        // Parsear la fecha de inicio
        const startMs = parseFechaPlayToMs(data.FECHA_PLAY);
        
        // Datos del nuevo motor
        const pausaAcumuladaMs = (Number(data.CRONO_PAUSA_ACUMULADA) || 0) * 1000;
        const offsetMs = (Number(data.CRONO_OFFSET) || 0) * 1000;
        const enPausa = data.CRONO_EN_PAUSA === true || data.CRONO_EN_PAUSA === 'true';
        const inicioPausaMs = parseFechaPlayToMs(data.CRONO_INICIO_PAUSA);

        // Limite para tiempo extra (ej: 45 o 90)
        // NOTA: Si es 2T, el tiempoJuego suele ser 90, pero el cronómetro corre lineal desde el inicio del 2T?
        // Depende de cómo lo maneje el backend. 
        // Si FECHA_PLAY se resetea en el 2T, tiempoJuego base es 45.
        // Asumiremos que FECHA_PLAY es el inicio del tiempo actual.
        
        const tiempoJuegoLimiteEnSegundos = tiempoJuegoEnMinutos * 60;

        if (startMs == null) {
            console.warn('⛔ FECHA_PLAY inválida:', data.FECHA_PLAY);
            document.getElementById('marcador-estado').textContent = `${numeroTiempo} • 00:00`;
            return;
        }

        let now = Date.now() + this.serverTimeOffset;
        
        if (enPausa && inicioPausaMs) {
            now = inicioPausaMs;
        }

        // MAPEO DE NOMBRES VISUALES
        const nombresVisuales = {
            '1T': '1T',
            '3T': '2T'
        };
        const nombreAMostrar = nombresVisuales[numeroTiempo] || numeroTiempo;

        // FÓRMULA DE MOTOR: (Ahora - Inicio) - Pausas + Offset
        const elapsedMs = (now - startMs) - pausaAcumuladaMs + offsetMs;
        const elapsedSeconds = Math.max(0, Math.floor(elapsedMs / 1000));

            // 2. LÍMITE DE SEGURIDAD (1 HORA)
            if (elapsedSeconds > 7200) { // 2 Horas
                // console.warn('⌛ Cronómetro muy alto.');
                this.stopTimer();
            }

            let texto;

            // 3. LÓGICA DE TIEMPO REGULAR VS TIEMPO EXTRA
            if (elapsedSeconds <= tiempoJuegoLimiteEnSegundos) {
                const minutos = Math.floor(elapsedSeconds / 60);
                const segundos = elapsedSeconds % 60;
                texto = `${nombreAMostrar} • ${String(minutos).padStart(2, '0')}:${String(segundos).padStart(2, '0')}`;
            } else {
                // Tiempo Extra (ej: 45:00 +2)
                // Mostramos el tiempo reglamentario clavado
                const textoBase = `${nombreAMostrar} • ${String(tiempoJuegoEnMinutos).padStart(2, '0')}:00`;
                
                const segundosDeTiempoExtra = elapsedSeconds - tiempoJuegoLimiteEnSegundos;
                const minutosDeTiempoExtra = Math.ceil(segundosDeTiempoExtra / 60);

                texto = (minutosDeTiempoExtra > 0) ? `${textoBase} +${minutosDeTiempoExtra}` : textoBase;
            }

            estadoEl.textContent = texto;
    }


    stopTimer() {
        if (this.intervalTimer) {
            clearInterval(this.intervalTimer);
            this.intervalTimer = null;
        }
    }
}

function parseFechaPlayToMs(fechaPlay) {
    if (!fechaPlay) return null;

    // Si ya viene numérico (ms), úsalo
    if (typeof fechaPlay === 'number') return fechaPlay;

    if (typeof fechaPlay !== 'string') return null;

    // Caso típico: "2026-01-13T22:51:15.102" (sin zona)
    // new Date() lo interpreta como local y suele funcionar bien.
    const ms = new Date(fechaPlay).getTime();
    return Number.isFinite(ms) ? ms : null;
}

export default PanelMarcador;
