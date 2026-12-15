/**
 * ═══════════════════════════════════════════════════════════════════════════
 * CAMBIO LOCAL - Sustituciones en marcador_local.html (OBS + VB.NET, sin internet)
 * ═══════════════════════════════════════════════════════════════════════════
 * VB.NET (FrmControl.CambioLocal.vb, desde OBS_Cambios) manda por su propia fuente
 * (evento 'arki-cambio' y cambio_local_datos.js):
 *   { CAMBIOS: [{ ID, EQUIPO: 1|2, NOMBRE_EQUIPO, ENTRA_NUMERO, ENTRA_NOMBRE, SALE_NUMERO, SALE_NOMBRE, MINUTO, TIMESTAMP }],
 *     DURACION_MS, OCULTAR_TS, ULTIMA_ACTUALIZACION }
 * CAMBIOS trae los del último minuto: así un doble cambio no se pierde aunque solo llegue el archivo.
 *
 * Reglas:
 * - Cada cambio sale una vez (por ID). Uno de hace más de VIGENCIA_MS no sale (al abrir/recargar la página).
 * - Otro cambio del MISMO equipo con la placa al aire se suma a ella (doble / triple cambio).
 *   Uno del otro equipo espera en cola.
 * - OCULTAR_TS (botones de apagar lowerthirds de VB.NET) la esconde y vacía la cola.
 * - El escudo sale del marcador (MARCADOR_ESCUDO1/2, la misma foto que manda VB.NET).
 */

const CL_RUTA = '/ARKI_DEPORTES/PARTIDOACTUAL';
const CL_VIGENCIA_MS = 20000;
const CL_DURACION_MS = 10000;  // si VB.NET no manda DURACION_MS
const CL_EXTRA_MS = 4000;      // tiempo de más por cada cambio que se suma a la placa
const CL_PAUSA_MS = 500;       // entre una placa y la siguiente de la cola

export default class CambioLocal {
    /**
     * @param {object} dbCambios  FuenteLocal de 'arki-cambio'
     * @param {object} dbMarcador FuenteLocal del marcador (escudos)
     */
    constructor(dbCambios, dbMarcador) {
        this.dbCambios = dbCambios;
        this.dbMarcador = dbMarcador;
        this.vista = new CambioVista(document.getElementById('panel-cambio-local'));
        this.vista.onOculta = () => setTimeout(() => this.siguiente(), CL_PAUSA_MS);
        this.marcador = {};
        this.vistos = new Set();
        this.cola = [];
        this.duracion = CL_DURACION_MS;
        this.ultimoOcultar = 0;
    }

    initialize() {
        this.dbMarcador.ref(CL_RUTA).on('value', s => { this.marcador = s.val() || {}; });
        this.dbCambios.ref(CL_RUTA).on('value', s => this.alLeer(s.val() || {}));
        console.log('✅ CambioLocal: esperando cambios de VB.NET (arki-cambio)');
    }

    alLeer(d) {
        this.duracion = Number(d.DURACION_MS) > 0 ? Number(d.DURACION_MS) : CL_DURACION_MS;

        const ocultar = Number(d.OCULTAR_TS) || 0;
        if (ocultar > this.ultimoOcultar) {
            const primera = this.ultimoOcultar === 0;
            this.ultimoOcultar = ocultar;
            if (!primera || Date.now() - ocultar < CL_VIGENCIA_MS) {
                this.cola = [];
                this.vista.ocultar();
            }
        }

        const ahora = Date.now();
        const nuevos = (Array.isArray(d.CAMBIOS) ? d.CAMBIOS : [])
            .filter(c => c && c.ID && !this.vistos.has(c.ID))
            .sort((a, b) => (Number(a.TIMESTAMP) || 0) - (Number(b.TIMESTAMP) || 0));

        nuevos.forEach(c => {
            this.vistos.add(c.ID);
            const ts = Number(c.TIMESTAMP) || 0;
            if (ocultar && ts <= ocultar) return;              // pedido antes de apagar
            if (ts && ahora - ts > CL_VIGENCIA_MS) return;      // viejo: no se anuncia
            this.recibir(c);
        });
    }

    recibir(c) {
        const equipo = Number(c.EQUIPO) === 2 ? 2 : 1;
        const cambio = {
            entraNumero: c.ENTRA_NUMERO, entraNombre: c.ENTRA_NOMBRE,
            saleNumero: c.SALE_NUMERO, saleNombre: c.SALE_NOMBRE
        };
        console.log(`🔄 Cambio local: ${c.NOMBRE_EQUIPO} entra #${c.ENTRA_NUMERO} sale #${c.SALE_NUMERO}`);

        // Doble / triple cambio: se suma a la placa al aire
        if (this.vista.puedeAgregar(equipo) && this.cola.length === 0) {
            this.vista.agregar(cambio, this.duracion + CL_EXTRA_MS);
            return;
        }
        // En cola: si el último de la cola es del mismo equipo, va en esa misma placa
        const ultimo = this.cola[this.cola.length - 1];
        if (ultimo && ultimo.equipo === equipo && ultimo.cambios.length < 3) {
            ultimo.cambios.push(cambio);
        } else {
            this.cola.push({ equipo, nombreEquipo: c.NOMBRE_EQUIPO, minuto: c.MINUTO, cambios: [cambio] });
        }
        if (!this.vista.placa) this.siguiente();
    }

    siguiente() {
        if (this.vista.placa) return;
        const item = this.cola.shift();
        if (!item) return;
        const m = this.marcador;
        const escudo = m.MOSTRAR_ESCUDOS_MARCADOR === false ? ''
            : (item.equipo === 2 ? (m.MARCADOR_ESCUDO2 || m.ESCUDO2_URL) : (m.MARCADOR_ESCUDO1 || m.ESCUDO1_URL)) || '';
        item.escudo = escudo;
        item.escudoColor = !!escudo && (item.equipo === 2 ? m.MARCADOR_ESCUDO2_COLOR : m.MARCADOR_ESCUDO1_COLOR) === true && !!(item.equipo === 2 ? m.MARCADOR_ESCUDO2 : m.MARCADOR_ESCUDO1);
        this.vista.mostrar(item, this.duracion + (item.cambios.length - 1) * CL_EXTRA_MS);
    }
}
