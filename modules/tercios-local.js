/**
 * ═══════════════════════════════════════════════════════════════════════════
 * TERCIOS LOCALES - diseño y animación propios de tercios_local.html (VB.NET → OBS, sin internet)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Solo para la página local (tools/armar_marcador_local.py lo pone después de panel-tercios.js): cambia cómo
 * PanelTercios dibuja, muestra y esconde el tercio. La lógica de cuándo sale (MOSTRAR_TERCIO, ACCION_TIMESTAMP,
 * TERCIO_DURACION_MS) sigue siendo la de panel-tercios.js. El overlay web no cambia.
 *
 * Entrada: barra naranja → el cuerpo se abre de izquierda a derecha → insignia (balón que gira, tarjeta que cae,
 * logo en los de producción) → palabras que suben una por una → la 2ª línea baja desde detrás del cuerpo →
 * brillo que cruza cada pocos segundos. Salida al revés. "¡GOOOOL!", el minuto y el marcador van resaltados.
 * Tamaño: en OBS, CSS personalizado → :root { --tercio-escala: 0.8; } (1 = el doble del tercio de la web).
 * 14/12 (aprobado): también en la web overlay (app.js lo importa); en la página local se quita el import al armarla.
 */
import PanelTercios from './panel-tercios.js';

const TL_LOGO = 'https://res.cloudinary.com/dm5jp6bbj/image/upload/v1773680088/LOGO_ARKI_MEDES_BLANCO_m2otas.png'; // local: logo_portada.png

const TL_EMOJI = /^\s*((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:️|‍|\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier})*)\s*/u;
const TL_SALIDA_MS = 950;

function tlEscapar(texto) {
    const d = document.createElement('div');
    d.textContent = texto;
    return d.innerHTML;
}

function tlPalabras(texto) {
    let enParentesis = false; // "(Total: 2)" va más chico
    return texto.split(/\s+/).filter(Boolean).map((p, i) => {
        let clase = 'tl-palabra';
        if (p.startsWith('(')) enParentesis = true;
        if (enParentesis) clase += ' tl-extra';
        if (p.endsWith(')')) enParentesis = false;
        if (/^¡?GO+L!?$/i.test(p)) clase += ' tl-gol';
        else if (/^\d+['′]$/.test(p)) clase += ' tl-minuto';
        else if (/^\d+-\d+$/.test(p)) clase += ' tl-score';
        return `<span class="${clase}" style="--i:${i}"><span>${tlEscapar(p)}</span></span>`;
    }).join(' ');
}

function tlInsignia(emoji) {
    if (!emoji) return '<img class="tl-logo" src="${TL_LOGO}" alt="" onerror="this.remove()">';
    if (emoji.startsWith('🟨')) return '<span class="tl-tarjeta tl-tarjeta-amarilla"></span>';
    if (emoji.startsWith('🟥')) return '<span class="tl-tarjeta tl-tarjeta-roja"></span>';
    if (emoji.startsWith('⚽')) return '<span class="tl-emoji tl-balon">⚽</span>';
    return `<span class="tl-emoji">${tlEscapar(emoji)}</span>`;
}

function tlTipo(emoji) {
    if (emoji.startsWith('⚽')) return 'gol';
    if (emoji.startsWith('🟨')) return 'amarilla';
    if (emoji.startsWith('🟥')) return 'roja';
    if (emoji.startsWith('🚩')) return 'esquina';
    return 'info';
}

PanelTercios.prototype.renderBase = function () {
    this.container.innerHTML = '<div class="tl-tercio"></div>';
    this.tl = this.container.firstElementChild;
    // TERCIO_STAT (VB.NET y Arki Live, 14/12; con TEXTO solo vale para ese tercio): comparativa de los dos equipos para esquinas y tarjetas. Este oyente se registra
    // antes que el de panel-tercios.js (renderBase va primero en initialize), así llega antes que showAction.
    if (!this.tlOyente) {
        this.tlOyente = true;
        this.partidoRef.on('value', s => { this.tlStat = (s.val() || {}).TERCIO_STAT || null; });
    }
};

const TL_STAT_NOMBRE = { ESQUINA: ['ESQUINA', 'ESQUINAS'], AMARILLA: ['AMARILLA', 'AMARILLAS'], ROJA: ['ROJA', 'ROJAS'] };

/** Franja de la línea 2: EQUIPO 1 [n1] ▬▬▬▬ [n2] EQUIPO 2 │ n EN EL PARTIDO. Resalta al equipo de la jugada. */
function tlComparativa(st) {
    const n1 = Number(st.N1) || 0, n2 = Number(st.N2) || 0, lado = Number(st.LADO) || 1;
    const [uno, varios] = TL_STAT_NOMBRE[st.TIPO] || ['', ''];
    const total = n1 + n2;
    const l = (eq) => eq === lado ? ' lado' : '';
    const ancho = (n) => Math.max(n, 0.0001);
    return `<span class="tl-stat">
        <span class="tl-st-eq${l(1)}">${tlEscapar(st.EQ1 || '')}</span>
        <span class="tl-st-n${l(1)}">${n1}</span>
        <span class="tl-st-barra"><i class="${l(1)}" style="flex:${ancho(n1)}"></i><i class="${l(2)}" style="flex:${ancho(n2)}"></i></span>
        <span class="tl-st-n${l(2)}">${n2}</span>
        <span class="tl-st-eq${l(2)}">${tlEscapar(st.EQ2 || '')}</span>
        <span class="tl-st-total"><b>${total}</b> ${total === 1 ? uno : varios} EN EL PARTIDO</span>
    </span>`;
}

PanelTercios.prototype.showAction = function (text, audioUrl) {
    // Sonido FX de la web (ACCION_AUDIO_URL), como panel-tercios.js
    if (audioUrl) {
        try {
            const audio = new Audio(audioUrl);
            audio.volume = 0.7;
            audio.play().catch(e => console.warn('⚠️ Tercio: no se pudo reproducir el audio', e.message));
        } catch (e) { console.error('❌ Tercio: audio', e); }
    }
    if (!this.tl) this.renderBase();
    const [crudo = '', linea2 = ''] = String(text || '').split('|').map(s => s.trim());
    const m = crudo.match(TL_EMOJI);
    const emoji = m ? m[1] : '';
    const linea1 = m ? crudo.slice(m[0].length) : crudo;

    if (this.tlSalida) { clearTimeout(this.tlSalida); this.tlSalida = null; }
    this.tl.className = `tl-tercio tl-${tlTipo(emoji)}` + (linea2 ? ' tl-dos' : '');
    this.tl.innerHTML = `
        <div class="tl-acento"></div>
        <div class="tl-revela">
            <div class="tl-cuerpo">
                <div class="tl-insignia">${tlInsignia(emoji)}</div>
                <div class="tl-l1">${tlPalabras(linea1)}</div>
                <div class="tl-brillo"></div>
            </div>
        </div>
        ${linea2 ? `<div class="tl-sub-mascara"><div class="tl-sub">${this.tlStat && this.tlStat.TIPO && (!this.tlStat.TEXTO || this.tlStat.TEXTO === String(text || '')) ? tlComparativa(this.tlStat) : `<span>${tlEscapar(linea2)}</span>`}</div></div>` : ''}`;
    void this.tl.offsetWidth; // reinicia las animaciones
    this.tl.classList.add('tl-entra');
    this.container.classList.add('visible');

    if (this.hideTimeout) clearTimeout(this.hideTimeout);
    if (this.displayDuration < 0) return; // queda hasta que VB.NET lo apague
    this.hideTimeout = setTimeout(() => {
        this.partidoRef.child('MOSTRAR_TERCIO').set(false).finally(() => this.hideAction());
    }, this.displayDuration);
};

PanelTercios.prototype.hideAction = function () {
    if (this.hideTimeout) clearTimeout(this.hideTimeout);
    const tl = this.tl;
    if (!tl || !tl.classList.contains('tl-entra')) return;
    tl.classList.remove('tl-entra');
    tl.classList.add('tl-sale');
    this.tlSalida = setTimeout(() => {
        this.tlSalida = null;
        if (!tl.classList.contains('tl-sale')) return;
        this.container.classList.remove('visible');
        tl.className = 'tl-tercio';
        tl.innerHTML = '';
    }, TL_SALIDA_MS);
};
