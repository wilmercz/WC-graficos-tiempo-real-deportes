/**
 * ESCUDOS EN EL MARCADOR LOCAL (solo marcador_local.html; el marcador de la web no cambia)
 * Agrega a cada lado del marcador una caja azul oscuro con el escudo del equipo.
 * Datos que manda VB.NET (FrmControl.MarcadorLocal.vb):
 *   MARCADOR_ESCUDO1 / MARCADOR_ESCUDO2 : a color si existe, si no el negativo (ruta relativa o link)
 *   MARCADOR_ESCUDO1_COLOR / ..._COLOR2 : true = a color (va sobre el fondo claro del nombre);
 *                                         false = negativo (va sobre una caja azul)
 *   MOSTRAR_ESCUDOS_MARCADOR            : casilla ChkBanderas de VB.NET (false = sin escudos)
 * Si ninguno de los dos equipos tiene escudo, el marcador queda como siempre.
 * En la web (14/12, aprobado): sin MARCADOR_ESCUDO* usa ESCUDOn_COLOR_URL / ESCUDOn_URL de la nube en círculo claro,
 * y respeta MOSTRAR_ESCUDOS si no llega MOSTRAR_ESCUDOS_MARCADOR.
 */
export default class EscudosMarcadorLocal {
    constructor(db) {
        this.db = db;
        this.cajas = null;
    }

    initialize() {
        this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL').on('value', snap => this.actualizar(snap.val()));
    }

    crearCajas() {
        const body = document.querySelector('#panel-marcador .marcador-body');
        if (!body) return null;
        const caja = (lado) => {
            const div = document.createElement('div');
            div.className = `marcador-escudo-local ${lado}`;
            const img = document.createElement('img');
            img.alt = '';
            img.onerror = () => img.classList.remove('visible');
            div.appendChild(img);
            return div;
        };
        const izq = caja('izq'), der = caja('der');
        body.insertBefore(izq, body.firstChild);
        body.appendChild(der);
        return { body, izq, der };
    }

    poner(caja, url, aColor) {
        caja.classList.toggle('a-color', !!aColor);
        const img = caja.querySelector('img');
        if (url) {
            if (img.getAttribute('src') !== url) img.src = url;
            img.classList.add('visible');
        } else {
            img.classList.remove('visible');
            img.removeAttribute('src');
        }
    }

    actualizar(d) {
        if (!d) return;
        const url = (n) => String(d[`MARCADOR_ESCUDO${n}`] || d[`ESCUDO${n}_COLOR_URL`] || d[`ESCUDO${n}_URL`] || '').trim();
        const aColor = (n) => d[`MARCADOR_ESCUDO${n}`] ? d[`MARCADOR_ESCUDO${n}_COLOR`] === true : true;
        const e1 = url(1), e2 = url(2);
        const apagados = d.MOSTRAR_ESCUDOS_MARCADOR === false ||
            (d.MOSTRAR_ESCUDOS_MARCADOR === undefined && d.MOSTRAR_ESCUDOS === false);
        const mostrar = !apagados && (e1 || e2);
        if (!this.cajas) {
            if (!mostrar) return;
            this.cajas = this.crearCajas();
            if (!this.cajas) return;
        }
        this.cajas.body.classList.toggle('con-escudos', !!mostrar);
        if (!mostrar) return;
        this.poner(this.cajas.izq, e1, aColor(1));
        this.poner(this.cajas.der, e2, aColor(2));
    }
}
