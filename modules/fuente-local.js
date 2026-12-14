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
 */

const RUTA_PARTIDO = '/ARKI_DEPORTES/PARTIDOACTUAL';
const ARCHIVO_DATOS = 'marcador_local_datos.js'; // junto a la página (VB.NET lo escribe ahí)
const LECTURA_MS = 2000;

export default class FuenteLocal {
    /** @param {object} forzar campos que la página pone siempre (p. ej. { MOSTRAR_PORTADA: true }). */
    constructor(forzar = {}) {
        this.forzar = forzar;
        this.datos = null;
        this.ultima = 0;
        this.oyentes = []; // callbacks de PARTIDOACTUAL

        // OBS → evento de la página
        window.addEventListener('arki-marcador', (e) => this.recibir(e.detail, 'OBS'));
        // El archivo de respaldo llama a esta función
        window.__arkiMarcadorLocal = (d) => this.recibir(d, 'archivo');

        this.leerArchivo();
        setInterval(() => this.leerArchivo(), LECTURA_MS);
    }

    recibir(d, origen) {
        if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
        if (!d || typeof d !== 'object') return;
        const ts = Number(d.ULTIMA_ACTUALIZACION) || 0;
        if (ts && ts <= this.ultima) return; // repetida o vieja
        this.ultima = ts || Date.now();
        this.datos = Object.assign({}, d, this.forzar);
        if (origen === 'OBS') console.log(`📡 Marcador local (OBS): ${d.EQUIPO1} ${d.GOLES1}-${d.GOLES2} ${d.EQUIPO2} ${d.NumeroDeTiempo}`);
        const snap = { val: () => this.datos };
        this.oyentes.forEach(cb => { try { cb(snap); } catch (err) { console.error('⛔ Marcador local:', err); } });
    }

    /** Vuelve a cargar el archivo de respaldo (script con marca de tiempo para que no use la copia vieja). */
    leerArchivo() {
        const s = document.createElement('script');
        s.src = `${ARCHIVO_DATOS}?t=${Date.now()}`;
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
            once() { return Promise.resolve({ val: () => null }); }
        };
    }
}
