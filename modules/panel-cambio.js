/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PANEL CAMBIO - Sustitución para el televidente (como en la tele)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * La app (panel Alineación de Tiempo Real) escribe cada cambio confirmado en
 *   /ARKI_DEPORTES/PARTIDOACTUAL/CAMBIOS_AIRE/{codigoHecho} =
 *     { EQUIPO: 1|2, NOMBRE_EQUIPO, SALE_NUMERO, SALE_NOMBRE, ENTRA_NUMERO, ENTRA_NOMBRE, MINUTO, TIMESTAMP }
 * y, si se deshace, borra ese hijo.
 *
 * Reglas:
 * - Solo sale lo NUEVO: lo que ya existía al abrir el overlay no se muestra, y tampoco un cambio con más de
 *   [VENTANA_MS] de antigüedad (hora del servidor), para no repetir cambios viejos al recargar o cambiar de partido.
 * - Varios cambios seguidos (doble cambio) salen en cola, uno tras otro.
 * - Si se deshace mientras está en pantalla, sale de inmediato; si estaba en cola, ya no sale.
 * - Abajo a la derecha (el tercio usa abajo a la izquierda), entra desde la derecha y se va solo.
 */

const VENTANA_MS = 90 * 1000;   // un cambio más viejo que esto ya no se anuncia
const DURACION_MS = 10000;      // tiempo en pantalla
const PAUSA_ENTRE_MS = 500;     // entre un cambio y el siguiente de la cola
const SALIDA_MS = 600;          // debe coincidir con la transición de #panel-cambio en el CSS

class PanelCambio {
    constructor(firebaseDB) {
        this.db = firebaseDB;
        this.container = document.getElementById('panel-cambio');
        this.cambiosRef = this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL/CAMBIOS_AIRE');

        this.serverTimeOffset = 0;
        this.escudos = { 1: '', 2: '' };
        this.escudosVisibles = true;

        this.vistos = new Set();     // códigos ya mostrados, en cola o ignorados
        this.cola = [];              // [{ codigo, datos }]
        this.actual = null;          // código en pantalla
        this.primeraLectura = true;
        this.timer = null;

        console.log('🔄 PanelCambio: Inicializando...');
    }

    initialize() {
        if (!this.container) {
            console.error('❌ PanelCambio: Contenedor #panel-cambio no encontrado.');
            return;
        }
        this.db.ref('.info/serverTimeOffset').on('value', snap => { this.serverTimeOffset = snap.val() || 0; });

        // Escudos: campos sueltos (PARTIDOACTUAL entero cambia cada segundo por el reloj)
        const partido = this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL');
        partido.child('ESCUDO1_URL').on('value', s => { this.escudos[1] = s.val() || ''; });
        partido.child('ESCUDO2_URL').on('value', s => { this.escudos[2] = s.val() || ''; });
        partido.child('MOSTRAR_ESCUDOS').on('value', s => {
            const v = s.val();
            this.escudosVisibles = !(v === false || v === 'false');
        });

        this.cambiosRef.on('value', snap => this.alLeer(snap.val() || {}));
        console.log('✅ PanelCambio: Escuchando CAMBIOS_AIRE.');
    }

    alLeer(cambios) {
        const codigos = Object.keys(cambios);

        if (this.primeraLectura) {
            // Lo que ya estaba al abrir el overlay no se anuncia
            codigos.forEach(c => this.vistos.add(c));
            this.primeraLectura = false;
            return;
        }

        // Deshecho: sale de la cola o de la pantalla
        this.cola = this.cola.filter(item => cambios[item.codigo]);
        if (this.actual && !cambios[this.actual]) this.ocultar();

        const ahora = Date.now() + this.serverTimeOffset;
        const nuevos = codigos
            .filter(c => !this.vistos.has(c))
            .map(c => ({ codigo: c, datos: cambios[c] || {} }))
            .sort((a, b) => (Number(a.datos.TIMESTAMP) || 0) - (Number(b.datos.TIMESTAMP) || 0));

        nuevos.forEach(item => {
            this.vistos.add(item.codigo);
            const ts = Number(item.datos.TIMESTAMP) || 0;
            if (ts && ahora - ts > VENTANA_MS) return; // viejo: no se anuncia
            this.cola.push(item);
        });

        if (!this.actual) this.siguiente();
    }

    siguiente() {
        const item = this.cola.shift();
        if (!item) return;
        this.mostrar(item);
    }

    mostrar({ codigo, datos }) {
        this.actual = codigo;
        const equipo = Number(datos.EQUIPO) === 2 ? 2 : 1;
        const escudo = this.escudosVisibles ? this.escudos[equipo] : '';
        const minuto = String(datos.MINUTO || '').trim();

        this.container.innerHTML = `
            <div class="cambio-wrapper">
                <div class="cambio-cabecera">
                    ${escudo ? `<img class="cambio-escudo" src="${escapar(escudo)}" alt="">` : ''}
                    <span class="cambio-titulo">SUSTITUCIÓN</span>
                    <span class="cambio-equipo">${escapar(datos.NOMBRE_EQUIPO || '')}</span>
                    ${minuto ? `<span class="cambio-minuto">${escapar(minuto)}'</span>` : ''}
                </div>
                <div class="cambio-fila cambio-entra">
                    <span class="cambio-flecha">▲</span>
                    <span class="cambio-numero">${escapar(datos.ENTRA_NUMERO || '')}</span>
                    <span class="cambio-nombre">${escapar(datos.ENTRA_NOMBRE || '')}</span>
                </div>
                <div class="cambio-fila cambio-sale">
                    <span class="cambio-flecha">▼</span>
                    <span class="cambio-numero">${escapar(datos.SALE_NUMERO || '')}</span>
                    <span class="cambio-nombre">${escapar(datos.SALE_NOMBRE || '')}</span>
                </div>
            </div>
        `;
        const img = this.container.querySelector('.cambio-escudo');
        if (img) img.onerror = () => img.remove();

        void this.container.offsetWidth; // reflow: que la transición de entrada corra
        this.container.classList.add('visible');
        console.log(`🔄 PanelCambio: ${datos.NOMBRE_EQUIPO} entra #${datos.ENTRA_NUMERO} sale #${datos.SALE_NUMERO}`);

        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.ocultar(), DURACION_MS);
    }

    ocultar() {
        clearTimeout(this.timer);
        this.container.classList.remove('visible');
        this.timer = setTimeout(() => {
            this.actual = null;
            this.container.innerHTML = '';
            setTimeout(() => { if (!this.actual) this.siguiente(); }, PAUSA_ENTRE_MS);
        }, SALIDA_MS);
    }
}

function escapar(t) {
    return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export default PanelCambio;
