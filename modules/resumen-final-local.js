/**
 * ═══════════════════════════════════════════════════════════════════════════
 * RESUMEN FINAL LOCAL (resumen_final_local.html, OBS + VB.NET sin internet)
 * ═══════════════════════════════════════════════════════════════════════════
 * Diseño nuevo (todavía no está en la web ni en Arki Live): pantalla completa con los escudos, el marcador,
 * penales, ganador (o campeón en la final), goleadores y barras comparativas, con los colores del branding.
 *
 * Datos: VB.NET (FrmControl.ResumenFinalLocal.vb) por el evento 'arki-resumen' y resumen_final_datos.js.
 *   MOSTRAR_RESUMENFINAL, RESUMEN_TIMESTAMP (ms), RESUMEN_DURACION_MS (-1 = hasta que lo apaguen),
 *   RESUMEN_TITULO, CAMPEONATO, ESTADIO, LUGAR, FECHA, EQUIPO1/2, GOLES1/2, HUBO_PENALES, PENALES1/2,
 *   ESCUDO1_URL/ESCUDO2_URL, GANADOR (0 empate, 1, 2), ES_FINAL, GENERO, ESQUINAS1/2, TAMARILLAS1/2, TROJAS1/2,
 *   GOLEADORES1/2: [{ MINUTO, JUGADOR, NUMERO }].
 * Al abrir o recargar la página no repite un resumen que ya terminó (por RESUMEN_TIMESTAMP + duración).
 */

const MAX_GOLEADORES = 4; // por equipo (un jugador con varios goles cuenta una vez); el resto: "+N más"

export default class ResumenFinalLocal {
    constructor(db) {
        this.db = db;
        this.el = document.getElementById('resumen-local');
        this.visible = false;
        this.timerOcultar = null;
        this.timerSalida = null;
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

        if (!mostrar || restante <= 400) { this.ocultar(); return; }
        if (this.visible && ts === this.ultimoTs) return; // el mismo resumen (llegó por OBS y por el archivo)
        this.ultimoTs = ts;
        this.mostrar(d, restante);
    }

    mostrar(d, restanteMs) {
        clearTimeout(this.timerOcultar);
        clearTimeout(this.timerSalida);
        this.el.innerHTML = this.armar(d);
        this.el.classList.remove('saliendo');
        this.el.style.display = 'block';
        void this.el.offsetWidth; // que el navegador pinte el estado inicial antes de animar
        this.el.classList.add('activo');
        this.visible = true;
        this.ajustarNombres();
        this.ajustarAlto();
        this.contarGoles(d);
        if (restanteMs !== Infinity) this.timerOcultar = setTimeout(() => this.ocultar(), restanteMs);
        console.log('🏆 Resumen final local:', d.EQUIPO1, d.GOLES1, '-', d.GOLES2, d.EQUIPO2);
    }

    ocultar() {
        clearTimeout(this.timerOcultar);
        if (!this.visible) return;
        this.visible = false;
        this.el.classList.add('saliendo');
        this.timerSalida = setTimeout(() => {
            this.el.classList.remove('activo', 'saliendo');
            this.el.style.display = 'none';
            this.el.innerHTML = '';
        }, 900);
    }

    // ── Armado ──────────────────────────────────────────────────────────────

    armar(d) {
        const n = (v) => Number(v) || 0;
        const g1 = n(d.GOLES1), g2 = n(d.GOLES2);
        const ganador = n(d.GANADOR);
        const esFinal = d.ES_FINAL === true || d.ES_FINAL === 'true';
        const femenino = String(d.GENERO || '').toUpperCase().startsWith('FEM');
        const hubopen = d.HUBO_PENALES === true || d.HUBO_PENALES === 'true';

        const insignia = (lado) => {
            if (!ganador || ganador !== lado) return '';
            return esFinal
                ? `<div class="rl-insignia rl-campeon"><span class="rl-trofeo">🏆</span>${femenino ? '¡CAMPEONA!' : '¡CAMPEÓN!'}</div>`
                : `<div class="rl-insignia">GANADOR</div>`;
        };

        const equipo = (lado) => {
            const nombre = esc(d['EQUIPO' + lado] || ('EQUIPO ' + lado)).toUpperCase();
            const url = d['ESCUDO' + lado + '_URL'];
            const escudo = url
                ? `<img class="rl-escudo-img" src="${esc(url)}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'rl-escudo-ini',textContent:'${inicial(nombre)}'}))">`
                : `<div class="rl-escudo-ini">${inicial(nombre)}</div>`;
            const estado = !ganador ? '' : (ganador === lado ? 'rl-gana' : 'rl-pierde');
            return `
            <div class="rl-equipo rl-lado-${lado} ${estado}">
                <div class="rl-escudo">
                    <div class="rl-halo"></div>
                    <div class="rl-aro"></div>
                    ${escudo}
                </div>
                <div class="rl-nombre"><span>${nombre}</span></div>
                <div class="rl-insignia-slot">${insignia(lado)}</div>
            </div>`;
        };

        const penales = hubopen
            ? `<div class="rl-penales"><b>${n(d.PENALES1)}</b><span>PENALES</span><b>${n(d.PENALES2)}</b></div>`
            : '';
        const estadoTxt = !ganador && !hubopen ? 'EMPATE' : 'FINAL';

        const lugar = [d.ESTADIO ? '🏟 ' + esc(d.ESTADIO) : '', d.LUGAR ? '📍 ' + esc(d.LUGAR) : '', d.FECHA ? '📅 ' + esc(d.FECHA) : '']
            .filter(Boolean).join('<i></i>');

        return `
        <div class="rl-fondo">
            <div class="rl-cancha"></div>
            <div class="rl-luz rl-luz-1"></div>
            <div class="rl-luz rl-luz-2"></div>
            <div class="rl-barrido"></div>
        </div>
        ${esFinal && ganador ? confeti() : ''}
        <div class="rl-escena">
            <header class="rl-cabecera">
                <img class="rl-logo" src="logo_portada.png" alt="" onerror="this.remove()">
                <div class="rl-titulo"><span>${esc(d.RESUMEN_TITULO || 'FINAL DEL PARTIDO')}</span></div>
                ${d.CAMPEONATO ? `<div class="rl-campeonato">${esc(d.CAMPEONATO)}</div>` : ''}
            </header>

            <section class="rl-duelo">
                ${equipo(1)}
                <div class="rl-centro">
                    <div class="rl-estado">${estadoTxt}</div>
                    <div class="rl-marcador">
                        <span class="rl-gol ${ganador === 1 ? 'rl-gol-gana' : ''}" data-gol="${g1}">0</span>
                        <span class="rl-sep"></span>
                        <span class="rl-gol ${ganador === 2 ? 'rl-gol-gana' : ''}" data-gol="${g2}">0</span>
                    </div>
                    ${penales}
                </div>
                ${equipo(2)}
            </section>

            <section class="rl-goles">
                ${goleadores(d.GOLEADORES1, 1)}
                <div class="rl-goles-eje"><span>⚽</span></div>
                ${goleadores(d.GOLEADORES2, 2)}
            </section>

            <section class="rl-stats">
                ${stat('TIROS DE ESQUINA', n(d.ESQUINAS1), n(d.ESQUINAS2), '⚑', 0)}
                ${stat('TARJETAS AMARILLAS', n(d.TAMARILLAS1), n(d.TAMARILLAS2), '<i class="rl-tarjeta rl-amarilla"></i>', 1)}
                ${stat('TARJETAS ROJAS', n(d.TROJAS1), n(d.TROJAS2), '<i class="rl-tarjeta rl-roja"></i>', 2)}
            </section>

            ${lugar ? `<footer class="rl-pie">${lugar}</footer>` : ''}
        </div>`;
    }

    /** Nombres largos: se achican hasta caber en su columna. */
    ajustarNombres() {
        this.el.querySelectorAll('.rl-nombre span').forEach((s) => {
            let tam = 50;
            s.style.fontSize = tam + 'px';
            const max = s.parentElement.clientWidth;
            while (s.scrollWidth > max && tam > 26) { tam -= 2; s.style.fontSize = tam + 'px'; }
        });
    }

    /** Si con muchos goleadores no entra en 1080 px, se achica todo un poco (además de --resumen-escala). */
    ajustarAlto() {
        const escena = this.el.querySelector('.rl-escena');
        if (!escena) return;
        escena.style.setProperty('--rl-ajuste', '1');
        const alto = escena.scrollHeight;
        if (alto > 1080) escena.style.setProperty('--rl-ajuste', (1080 / alto).toFixed(3));
    }

    /** Los goles cuentan desde 0 cuando entra el marcador. */
    contarGoles() {
        this.el.querySelectorAll('.rl-gol').forEach((s) => {
            const fin = Number(s.dataset.gol) || 0;
            if (fin === 0) { s.textContent = '0'; return; }
            const pasos = Math.min(fin, 12);
            let i = 0;
            setTimeout(() => {
                const t = setInterval(() => {
                    i++;
                    s.textContent = String(Math.round((fin * i) / pasos));
                    if (i >= pasos) { clearInterval(t); s.classList.add('rl-gol-listo'); }
                }, 700 / pasos);
            }, 1150);
        });
    }
}

// ── Piezas ──────────────────────────────────────────────────────────────────

function goleadores(lista, lado) {
    const goles = normalizarLista(lista);
    if (!goles.length) return `<div class="rl-goleadores rl-gl-${lado}"><div class="rl-sin-goles">Sin goles</div></div>`;

    // Un mismo jugador con varios goles va en una sola línea: NOMBRE  12'  45'
    const grupos = [];
    const porNombre = new Map();
    goles.forEach((g) => {
        const nombre = String(g.JUGADOR || '').trim().toUpperCase();
        const minuto = String(g.MINUTO ?? '').trim();
        const clave = nombre || ('#' + grupos.length);
        let grupo = nombre ? porNombre.get(clave) : null;
        if (!grupo) {
            grupo = { nombre: nombre || 'GOL', numero: g.NUMERO, minutos: [] };
            grupos.push(grupo);
            if (nombre) porNombre.set(clave, grupo);
        }
        if (minuto !== '') grupo.minutos.push(minuto);
    });

    const visibles = grupos.slice(0, MAX_GOLEADORES);
    const resto = grupos.length - visibles.length;
    const filas = visibles.map((g, i) => {
        const dorsal = Number(g.numero) > 0 ? `<em>${Number(g.numero)}</em>` : '';
        const mins = g.minutos.map((m) => `<u>${esc(m)}'</u>`).join('');
        const veces = g.minutos.length > 1 ? `<s>×${g.minutos.length}</s>` : '';
        return `<div class="rl-goleador" style="--i:${i}">${dorsal}<span class="rl-gl-nombre">${esc(g.nombre)}</span>${veces}<span class="rl-gl-min">${mins}</span></div>`;
    }).join('');
    return `<div class="rl-goleadores rl-gl-${lado}">${filas}${resto > 0 ? `<div class="rl-goleador rl-mas" style="--i:${visibles.length}">+${resto} más</div>` : ''}</div>`;
}

function stat(titulo, v1, v2, icono, i) {
    const total = v1 + v2;
    const p1 = total ? (v1 / total) * 100 : 0;
    const p2 = total ? (v2 / total) * 100 : 0;
    const lider = v1 === v2 ? 0 : (v1 > v2 ? 1 : 2);
    return `
    <div class="rl-stat" style="--i:${i}">
        <span class="rl-stat-val ${lider === 1 ? 'rl-lider' : ''}">${v1}</span>
        <div class="rl-barra rl-barra-1"><b style="--p:${p1}%"></b></div>
        <span class="rl-stat-tit"><span class="rl-stat-ico">${icono}</span>${titulo}</span>
        <div class="rl-barra rl-barra-2"><b style="--p:${p2}%"></b></div>
        <span class="rl-stat-val ${lider === 2 ? 'rl-lider' : ''}">${v2}</span>
    </div>`;
}

function confeti() {
    const colores = ['var(--color-primario)', 'var(--color-secundario)', '#FFD54A', '#FFFFFF'];
    let html = '<div class="rl-confeti">';
    for (let i = 0; i < 70; i++) {
        const x = Math.random() * 100;
        const r = Math.random();
        html += `<i style="left:${x}%;background:${colores[i % colores.length]};animation-delay:${(1.6 + r * 3).toFixed(2)}s;animation-duration:${(3.5 + Math.random() * 3).toFixed(2)}s;--giro:${Math.round(Math.random() * 720 - 360)}deg;--deriva:${Math.round(Math.random() * 160 - 80)}px"></i>`;
    }
    return html + '</div>';
}

function normalizarLista(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v.filter(Boolean);
    if (typeof v === 'object') return Object.values(v).filter(Boolean);
    return [];
}

function inicial(nombre) {
    return (String(nombre).trim()[0] || '?').toUpperCase();
}

function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
