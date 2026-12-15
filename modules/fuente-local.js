/**
 * ═══════════════════════════════════════════════════════════════════════════
 * FUENTE LOCAL - Datos del partido SIN internet (marcador-local.html)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Imita lo poco de Firebase que usan los paneles (db.ref(ruta).on('value', cb)) pero los datos los
 * manda VB.NET desde la misma computadora, por dos caminos:
 *  1. Al instante: por el websocket de OBS (CallVendorRequest obs-browser → emit_event). OBS se lo
 *     entrega a la página como un evento de window llamado 'arki-marcador' (event.detail = datos).
 *  2. Respaldo: VB.NET también escribe marcador_local_datos.js (misma carpeta). La página lo lee al abrir y cada 2 s
 *     (si OBS recarga la fuente o si el evento no llegó, igual se pone al día).
 * Solo se aplica una foto más nueva que la anterior (ULTIMA_ACTUALIZACION).
 *
 * Los tercios (tercios_local.html) usan otra fuente igual pero con su propio evento y archivo
 * ('arki-tercio' / tercio_local_datos.js): un tercio es algo de un momento, no el estado del partido.
 * Con vigenciaMs, un tercio más viejo que eso llega apagado (al abrir la página no repite el último).
 */

const RUTA_PARTIDO = '/ARKI_DEPORTES/PARTIDOACTUAL';
const ARCHIVO_DATOS = 'marcador_local_datos.js'; // junto a la página (VB.NET lo escribe ahí)
const LECTURA_MS = 700; // 14/12: 2000 → 700 (sin websocket el tercio se sentía retrasado)

export default class FuenteLocal {
    /**
     * @param {object} forzar campos que la página pone siempre (p. ej. { MOSTRAR_PORTADA: true }).
     * @param {object} opciones { evento, archivo, funcion, vigenciaMs } (por defecto: el marcador).
     */
    constructor(forzar = {}, opciones = {}) {
        this.forzar = forzar;
        this.evento = opciones.evento || 'arki-marcador';
        this.archivo = opciones.archivo || ARCHIVO_DATOS;
        this.vigenciaMs = opciones.vigenciaMs || 0;
        this.datos = null;
        this.ultima = 0;
        this.oyentes = []; // callbacks de PARTIDOACTUAL

        // OBS → evento de la página
        window.addEventListener(this.evento, (e) => this.recibir(e.detail, 'OBS'));
        // El archivo de respaldo llama a esta función
        window[opciones.funcion || '__arkiMarcadorLocal'] = (d) => this.recibir(d, 'archivo');

        this.leerArchivo();
        setInterval(() => this.leerArchivo(), LECTURA_MS);
    }

    recibir(d, origen) {
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
        if (!d || typeof d !== 'object') return;
        const ts = Number(d.ULTIMA_ACTUALIZACION) || 0;
        if (ts && ts < this.ultima) return; // vieja
        // Misma marca de tiempo: VB.NET puede mandar dos fotos en el mismo milisegundo (p. ej. el turno y enseguida
        // el tiro de la tanda). Solo se descarta si es idéntica; si cambió algo, se aplica.
        const texto = JSON.stringify(d);
        if (ts && ts === this.ultima && texto === this.ultimoTexto) return;
        this.ultima = ts || Date.now();
        this.ultimoTexto = texto;
        this.datos = Object.assign({}, d, this.forzar);
        // Tercio viejo (p. ej. el que quedó en el archivo al abrir la página): llega apagado
        // (los de producción, TERCIO_DURACION_MS = -1, quedan hasta que VB.NET los apague: esos sí se vuelven a ver)
        if (this.vigenciaMs && Number(d.TERCIO_DURACION_MS) >= 0 && Date.now() - (Number(d.ACCION_TIMESTAMP) || 0) > this.vigenciaMs) this.datos.MOSTRAR_TERCIO = false;
        if (origen === 'OBS') console.log(`📡 Local (OBS, ${this.evento}):`, d.ACCION_JUGADA_MINUTO || `${d.EQUIPO1} ${d.GOLES1}-${d.GOLES2} ${d.EQUIPO2} ${d.NumeroDeTiempo}`);
        const snap = { val: () => this.datos };
        this.oyentes.forEach(cb => { try { cb(snap); } catch (err) { console.error('⛔ Marcador local:', err); } });
    }

    /** Vuelve a cargar el archivo de respaldo (script con marca de tiempo para que no use la copia vieja). */
    leerArchivo() {
        const s = document.createElement('script');
        s.src = `${this.archivo}?t=${Date.now()}`;
        s.onload = s.onerror = () => s.remove();
        document.head.appendChild(s);
    }

    /** Lo mismo que firebase.database(): solo lo que usan marcador, gol y configuración. */
    ref(ruta) {
        const fuente = this;
        return {
            on(evento, cb) {
                if (evento !== 'value') return;
                if (ruta === RUTA_PARTIDO) {
                    fuente.oyentes.push(cb);
                    if (fuente.datos) cb({ val: () => fuente.datos });
                } else if (ruta === '.info/serverTimeOffset') {
                    cb({ val: () => 0 }); // misma computadora que VB.NET: sin desfase de hora
                } else {
                    // Configuración (colores del branding): la que se copió de Firebase al armar la página
                    // (tools/armar_marcador_local.py); si no hay, los colores por defecto
                    cb({ val: () => window.__ARKI_CONFIG_LOCAL || null });
                }
            },
            off() {},
            once() { return Promise.resolve({ val: () => null }); },
            // PanelTercios apaga MOSTRAR_TERCIO al terminar: aquí solo se anota en la copia local
            child(campo) {
                return {
                    set(valor) {
                        if (ruta === RUTA_PARTIDO && fuente.datos) fuente.datos[campo] = valor;
                        return Promise.resolve();
                    }
                };
            }
        };
    }
}
