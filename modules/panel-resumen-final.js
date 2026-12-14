/**
 * ===================================================================================
 * PANEL RESUMEN FINAL (web overlay)
 * Pantalla completa con el resumen del partido al terminar: diseño con escudos (resumen-final-vista.js +
 * styles/resumen-final.css), el mismo de la página local de VB.NET y de Arki Live.
 *
 * Se enciende con MOSTRAR_RESUMENFINAL en PARTIDOACTUAL (Arki Live, Arki Deportes) y a los 20 s lo apaga
 * escribiendo MOSTRAR_RESUMENFINAL = false (Arki Live hace lo mismo a los 20 s).
 * Goleadores: nodo Goles del partido (DatosFutbol/Campeonatos/{campeonato}/Partidos/{partido}/Goles), el que
 * llenan Arki Live / Arki Deportes / VB.NET con jugador. Los goles sin autor salen como "GOL".
 * ===================================================================================
 */
import ResumenFinalVista from './resumen-final-vista.js';

const DURACION_MS = 20000;

class PanelResumenFinal {
    constructor(firebaseDB) {
        this.db = firebaseDB;

        let panel = document.getElementById('panel-resumen-final');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'panel-resumen-final';
            document.getElementById('overlay-container').appendChild(panel);
        }
        this.vista = new ResumenFinalVista(panel);
        this.partidoRef = this.db.ref('/ARKI_DEPORTES/PARTIDOACTUAL');
        this.hideTimeout = null;
        this.mostrando = false;   // MOSTRAR_RESUMENFINAL encendido (aunque se esté esperando a los goleadores)
        this.firma = '';          // datos con los que se dibujó (para redibujar solo si cambian)
        this.pedido = 0;
        console.log('🏆 PanelResumenFinal: Inicializando...');
    }

    initialize() {
        this.partidoRef.on('value', snap => {
            const data = snap.val();
            if (!data) return;
            const mostrar = data.MOSTRAR_RESUMENFINAL === true || data.MOSTRAR_RESUMENFINAL === 'true';
            if (mostrar) this.encender(data);
            else this.apagar();
        });
    }

    async encender(p) {
        const nuevo = !this.mostrando;
        this.mostrando = true;
        const pedido = ++this.pedido;
        if (nuevo) {
            clearTimeout(this.hideTimeout);
            this.hideTimeout = setTimeout(() => {
                console.log('🕒 PanelResumenFinal: tiempo agotado, apagando MOSTRAR_RESUMENFINAL...');
                this.partidoRef.child('MOSTRAR_RESUMENFINAL').set(false).catch(err => console.error('❌ MOSTRAR_RESUMENFINAL', err));
                this.apagar(); // aunque la escritura falle
            }, DURACION_MS);
        }
        const goles = await this.leerGoles(p);
        if (pedido !== this.pedido || !this.mostrando) return; // llegó otro cambio mientras se leían los goles

        const d = armarDatos(p, goles);
        const firma = JSON.stringify(d);
        if (firma === this.firma && this.vista.visible) return; // nada nuevo que dibujar
        this.firma = firma;
        this.vista.mostrar(d);
    }

    apagar() {
        this.mostrando = false;
        this.firma = '';
        this.pedido++;
        clearTimeout(this.hideTimeout);
        this.vista.ocultar();
    }

    /** Goles con jugador del partido (una sola lectura; null si no se puede). */
    async leerGoles(p) {
        if (!p.CAMPEONATOCODIGO || !p.CODIGOPARTIDO) return null;
        try {
            const ruta = `/ARKI_DEPORTES/DatosFutbol/Campeonatos/${p.CAMPEONATOCODIGO}/Partidos/${p.CODIGOPARTIDO}/Goles`;
            const snap = await Promise.race([
                this.db.ref(ruta).once('value'),
                new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), 4000))
            ]);
            const v = snap.val();
            return v ? Object.values(v).filter(Boolean) : [];
        } catch (e) {
            console.warn('⚠️ PanelResumenFinal: no se pudieron leer los goleadores', e);
            return null;
        }
    }
}

/** PARTIDOACTUAL + goles → datos de ResumenFinalVista. */
function armarDatos(p, goles) {
    const n = (v) => Number(v) || 0;
    const g1 = n(p.GOLES1), g2 = n(p.GOLES2);
    const pen1 = n(p.PENALES1), pen2 = n(p.PENALES2);
    let ganador = 0;
    if (g1 !== g2) ganador = g1 > g2 ? 1 : 2;
    else if (pen1 !== pen2) ganador = pen1 > pen2 ? 1 : 2;

    const etapa = n(p.ETAPA);
    const titulos = { 1: 'CUARTOS DE FINAL', 2: 'SEMIFINAL', 3: 'GRAN FINAL' };

    return {
        RESUMEN_TITULO: (p.RESUMEN_TEXTO_SUPERIOR || titulos[etapa] || 'FINAL DEL PARTIDO').toUpperCase(),
        CAMPEONATO: p.CAMPEONATOTXT || p.CAMPEONATO || '',
        ESTADIO: p.ESTADIO || '',
        LUGAR: p.LUGAR || '',
        FECHA: new Date().toLocaleDateString('es-EC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
        EQUIPO1: p.EQUIPO1 || 'EQUIPO 1',
        EQUIPO2: p.EQUIPO2 || 'EQUIPO 2',
        GOLES1: g1, GOLES2: g2,
        HUBO_PENALES: pen1 > 0 || pen2 > 0,
        PENALES1: pen1, PENALES2: pen2,
        GANADOR: ganador,
        ES_FINAL: etapa === 3,
        GENERO: p.GENERO || '',
        ESCUDO1_URL: p.ESCUDO1_COLOR_URL || p.ESCUDO1_URL || '',
        ESCUDO2_URL: p.ESCUDO2_COLOR_URL || p.ESCUDO2_URL || '',
        ESQUINAS1: n(p.ESQUINAS1), ESQUINAS2: n(p.ESQUINAS2),
        TAMARILLAS1: n(p.TAMARILLAS1), TAMARILLAS2: n(p.TAMARILLAS2),
        TROJAS1: n(p.TROJAS1), TROJAS2: n(p.TROJAS2),
        GOLEADORES1: goleadoresDe(goles, p.CODIGOEQUIPO1, g1),
        GOLEADORES2: goleadoresDe(goles, p.CODIGOEQUIPO2, g2)
    };
}

/** Goles del equipo en orden de minuto; los que no tienen autor (marcador > lista) van como "GOL". */
function goleadoresDe(goles, codigoEquipo, totalGoles) {
    const lista = (goles || [])
        .filter(g => codigoEquipo && g.CODIGOEQUIPO === codigoEquipo)
        .map(g => ({
            MINUTO: g.MINUTO ?? '',
            // Arki Live guarda "#10 NOMBRE": el dorsal ya va aparte (NUMERO)
            JUGADOR: String(g.JUGADOR || '').replace(/^#\s*\d+\s*/, '').trim(),
            NUMERO: Number(g.NUMERO) || 0
        }))
        .sort((a, b) => (Number(a.MINUTO) || 0) - (Number(b.MINUTO) || 0));
    if (goles) for (let i = lista.length; i < totalGoles; i++) lista.push({ MINUTO: '', JUGADOR: '', NUMERO: 0 });
    return lista;
}

export default PanelResumenFinal;
