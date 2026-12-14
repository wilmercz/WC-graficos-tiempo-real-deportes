/**
 * RESUMEN FINAL LOCAL (resumen_final_local.html, OBS + VB.NET sin internet)
 * Datos de VB.NET (FrmControl.ResumenFinalLocal.vb) por el evento 'arki-resumen' y resumen_final_datos.js, ya
 * armados como los pide ResumenFinalVista, más MOSTRAR_RESUMENFINAL, RESUMEN_TIMESTAMP (ms) y RESUMEN_DURACION_MS
 * (-1 = hasta que lo apaguen). Al abrir o recargar la página no repite un resumen que ya terminó.
 */
import ResumenFinalVista from './resumen-final-vista.js';

export default class ResumenFinalLocal {
    constructor(db) {
        this.db = db;
        this.vista = new ResumenFinalVista(document.getElementById('resumen-local'));
        this.ultimoTs = 0;
    }

    initialize() {
        this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL').on('value', (snap) => this.recibir(snap.val()));
    }

    recibir(d) {
        if (!d) return;
        const mostrar = d.MOSTRAR_RESUMENFINAL === true || d.MOSTRAR_RESUMENFINAL === 'true';
        const ts = Number(d.RESUMEN_TIMESTAMP) || 0;
        const duracion = Number(d.RESUMEN_DURACION_MS) || 20000;
        const restante = duracion < 0 ? Infinity : duracion - (Date.now() - ts);

        if (!mostrar || restante <= 400) { this.vista.ocultar(); return; }
        if (this.vista.visible && ts === this.ultimoTs) return; // el mismo resumen (llegó por OBS y por el archivo)
        this.ultimoTs = ts;
        this.vista.mostrar(d, restante);
    }
}
