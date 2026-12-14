/**
 * ═══════════════════════════════════════════════════════════════════════════
 * TANDA DE PENALES EN PRIMERA PERSONA (Fase 35h, igual que Arki Live)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Port de TacticaPenalVista.kt: el tiro visto desde detrás del pateador, en un
 * <canvas> encima del rectángulo de la cancha (la barra con la fila de tiros
 * y el cintillo quedan a la vista).
 *
 * Liviano a propósito: el fondo (tribuna, valla LED, arco con red, césped en
 * perspectiva) se dibuja UNA vez y se guarda; en cada cuadro solo se copia y
 * encima van tres piezas chicas (pateador de espaldas con su dorsal, balón y
 * arquero). Solo dibuja durante los ~5 s del tiro, a 30 cuadros por segundo.
 *
 * Medidas en px CSS relativas al canvas (W × H = tamaño de la cancha).
 */

export const ResultadoTiro = { GOL: 'GOL', ATAJO: 'ATAJO', AFUERA: 'AFUERA' };

/** Tiempos (ms desde que aparece) — los mismos que PenalTiempos en Kotlin */
export const PenalTiempos = {
    FUNDIDO: 300,    // fundido de entrada / salida
    CARRERA: 1300,   // suspenso: pateador quieto, arquero se mueve en la línea
    PATEA: 1800,     // contacto con el balón
    RESULTADO: 2700, // el balón llega (vuela 0.9 s, lento para que la cámara lo siga)
    SIGUE: 1000,     // la cámara sigue al balón después de llegar
    VUELVE: 700      // y vuelve al plano del pateador
};
PenalTiempos.SALE = PenalTiempos.RESULTADO + PenalTiempos.SIGUE + PenalTiempos.VUELVE + 250;

const EQUIPO1 = '#EEF4FF', EQUIPO2 = '#FF8A3D';
const ARQUERO1 = '#22C55E', ARQUERO2 = '#A855F7';
const ZOOM_BALON = 1.9;   // acercamiento máximo al seguir el balón
const FONDO_ESC = 1.5;    // resolución del fondo guardado (para el acercamiento)
const FPS_MS = 33;

// ── Curvas (mismas que CubicBezier en Kotlin) ──
function bezier(x1, y1, x2, y2) {
    return (t) => {
        if (t <= 0) return 0;
        if (t >= 1) return 1;
        let lo = 0, hi = 1, u = t;
        for (let i = 0; i < 20; i++) {
            u = (lo + hi) / 2;
            const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
            if (x < t) lo = u; else hi = u;
        }
        return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
    };
}
const EASE_OUT = bezier(0, 0, 0.58, 1);
const EASE_IN = bezier(0.42, 0, 1, 1);
const EASE_IN_OUT = bezier(0.42, 0, 0.58, 1);
const lerp = (a, b, f) => a + (b - a) * f;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mezclar(a, b, f) {
    const ca = rgb(a), cb = rgb(b);
    return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * f)).join(',')})`;
}
function luminancia(hex) {
    const [r, g, b] = rgb(hex);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export class TacticaPenalVista {
    /**
     * @param canvas <canvas> ya ubicado encima de la cancha (mismo tamaño que el SVG)
     * @param canalNombre texto de la valla LED
     */
    constructor(canvas, canalNombre) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.canalNombre = canalNombre;
        this.vista = null;      // { eq, dorsal, resultado, ladoTiro, alto, ladoArquero, desde, ocultaDesde }
        this.fondo = null;      // canvas guardado
        this.fondoClave = '';
        this.timer = null;
    }

    /** Empieza un tiro. Devuelve la vista (para ocultarla luego con ocultar()). */
    mostrar(v) {
        this.vista = { ...v, desde: performance.now(), ocultaDesde: null };
        this.canvas.classList.add('visible'); // primero visible: oculto mide 0 de ancho
        this.ajustarTamano();
        this.geometria(this.vista);
        this.programar();
        return this.vista;
    }

    ocultar() {
        if (this.vista && this.vista.ocultaDesde == null) this.vista.ocultaDesde = performance.now();
    }

    /** Corta en seco (p. ej. al terminar la tanda o al ocultar la táctica) */
    detener() {
        clearTimeout(this.timer);
        this.timer = null;
        this.vista = null;
        this.canvas.classList.remove('visible');
    }

    programar() {
        clearTimeout(this.timer);
        const tick = () => {
            if (!this.dibujar()) { this.detener(); return; }
            this.timer = setTimeout(tick, FPS_MS);
        };
        tick();
    }

    ajustarTamano() {
        // Área de dibujo sin el borde (el borde es CSS, igual que el del SVG)
        const W = Math.max(1, this.canvas.clientWidth), H = Math.max(1, this.canvas.clientHeight);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (this.W !== W || this.H !== H || this.dpr !== dpr) {
            this.W = W; this.H = H; this.dpr = dpr;
            this.canvas.width = Math.round(W * dpr);
            this.canvas.height = Math.round(H * dpr);
        }
        // Geometría de la escena (igual que Kotlin, relativa a W × H)
        this.horizonte = 0.36 * H;
        this.lineaGol = 0.50 * H;
        this.arcoW = 0.40 * W;
        this.arcoH = this.arcoW / 3; // 7.32 × 2.44 m
        this.arcoIzq = W / 2 - this.arcoW / 2;
        this.arcoTop = this.lineaGol - this.arcoH;
        this.arcoCx = W / 2; // centro del arco (en el córner va a un costado)
        this.variante = this.variante || 'PENAL';
        this.punto = { x: W / 2 + 0.05 * W, y: 0.86 * H };
        this.radioBalon = 0.034 * H;
        this.k = H / 820; // ≈ 1 con la cancha de 1920×1080 (grosores de línea)
    }

    /**
     * Escena: PENAL (como siempre), JUGADA (replay de gol: arco más lejos y chico, sin punto penal, con
     * defensas), CORNER (arco a la derecha, banderín abajo a la izquierda), MEDIO (tarjeta: sin arco).
     */
    geometria(v) {
        const { W, H } = this;
        const esc = v?.escena === 'TARJETA' ? 'MEDIO' : v?.escena || (v?.jugada && v.jugada !== 'PENAL' ? 'JUGADA' : 'PENAL');
        this.variante = esc;
        this.horizonte = 0.36 * H; this.lineaGol = 0.50 * H; this.arcoW = 0.40 * W; this.arcoCx = W / 2;
        if (esc === 'JUGADA') { this.horizonte = 0.38 * H; this.lineaGol = 0.53 * H; this.arcoW = 0.27 * W; }
        else if (esc === 'CORNER') { this.lineaGol = 0.52 * H; this.arcoW = 0.26 * W; this.arcoCx = 0.66 * W; }
        this.arcoH = this.arcoW / 3;
        this.arcoIzq = this.arcoCx - this.arcoW / 2;
        this.arcoTop = this.lineaGol - this.arcoH;
    }

    /** @return false si ya no hay nada que dibujar */
    dibujar() {
        const v = this.vista;
        if (!v) return false;
        const now = performance.now();
        if (v.ocultaDesde != null && now - v.ocultaDesde >= PenalTiempos.FUNDIDO) return false;
        const t = now - v.desde;
        const alpha = v.ocultaDesde != null
            ? 1 - clamp((now - v.ocultaDesde) / PenalTiempos.FUNDIDO, 0, 1)
            : clamp(t / PenalTiempos.FUNDIDO, 0, 1);
        const { W, H, ctx: c } = this;

        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        c.clearRect(0, 0, W, H);
        c.globalAlpha = 1;
        this.canvas.style.opacity = alpha.toFixed(3);

        if (v.escena) { // tarjeta / córner (sin la lógica del tiro)
            this.dibujarEscena(c, v, t);
            if (v.rotulo) this.dibujarRotulo(c, v.rotulo);
            return true;
        }

        // Cámara: se acerca en la carrera, sigue al balón hasta la red (o a donde termine) y vuelve
        const b = this.balon(v, t);
        const cam = this.camara(t, b.x, b.y);
        c.save();
        c.translate(W / 2, H / 2);
        c.scale(cam.z, cam.z);
        c.translate(-cam.x, -cam.y);
        c.drawImage(this.obtenerFondo(), 0, 0, W, H);

        // Sombra del balón en el césped
        const sombraY = lerp(this.origen(v).y + this.radioBalon * 0.8, this.lineaGol, this.avanceBalon(t));
        c.fillStyle = 'rgba(0,0,0,0.43)';
        c.beginPath();
        c.ellipse(b.x, sombraY, this.radioBalon * b.esc, this.radioBalon * 0.3 * b.esc, 0, 0, Math.PI * 2);
        c.fill();

        const detrasDelArquero = v.resultado === ResultadoTiro.GOL && t >= PenalTiempos.RESULTADO;
        if (detrasDelArquero) this.dibujarBalon(c, b.x, b.y, b.esc);
        this.arquero(c, v, t);
        if (detrasDelArquero) this.redInflada(c, b.x, b.y, t);
        //if (!detrasDelArquero) this.dibujarBalon(c, b.x, b.y, b.esc);
        // Defensas (solo replay de gol): el balón se dibuja delante o detrás según ya los pasó
        const pasoDefensa = this.avanceBalon(t) > 0.45;
        if (!detrasDelArquero && pasoDefensa) this.dibujarBalon(c, b.x, b.y, b.esc);
        this.defensas(c, v, t);
        if (!detrasDelArquero && !pasoDefensa) this.dibujarBalon(c, b.x, b.y, b.esc);
        this.pateador(c, v, t);
        c.restore();
        if (v.rotulo) this.dibujarRotulo(c, v.rotulo);
        return true;
    }

    // ─────────────────────────── Cámara ───────────────────────────
    camara(t, bx, by) {
        const { W, H } = this;
        const T = PenalTiempos;
        const cx = W / 2, cy = H / 2;
        const previa = EASE_IN_OUT(clamp((t - T.CARRERA) / (T.PATEA - T.CARRERA), 0, 1));
        const x0 = lerp(cx, W / 2, previa), y0 = lerp(cy, 0.47 * H, previa), z0 = lerp(1, 1.08, previa);
        let fx, fy, z;
        if (t < T.PATEA) { fx = x0; fy = y0; z = z0; }
        else if (t < T.RESULTADO) {
            const e = EASE_IN_OUT(this.avanceBalon(t));
            fx = lerp(x0, bx, e); fy = lerp(y0, by, e); z = lerp(z0, ZOOM_BALON, e);
        } else if (t < T.RESULTADO + T.SIGUE) { fx = bx; fy = by; z = ZOOM_BALON; }
        else {
            const e = EASE_IN_OUT(clamp((t - T.RESULTADO - T.SIGUE) / T.VUELVE, 0, 1));
            fx = lerp(bx, cx, e); fy = lerp(by, cy, e); z = lerp(ZOOM_BALON, 1, e);
        }
        // Que el cuadro no se salga del fondo dibujado
        const mx = W / (2 * z), my = H / (2 * z);
        return { x: clamp(fx, mx, W - mx), y: clamp(fy, my, H - my), z };
    }

    // ─────────────────────────── Fondo (una sola vez) ───────────────────────────
    obtenerFondo() {
        const clave = `${this.W}x${this.H}@${this.dpr}:${this.variante}`;
        if (!this.fondo || this.fondoClave !== clave) {
            this.fondo = this.crearFondo();
            this.fondoClave = clave;
        }
        return this.fondo;
    }

    crearFondo() {
        const { W, H, k } = this;
        const esc = FONDO_ESC * this.dpr;
        const cv = document.createElement('canvas');
        cv.width = Math.round(W * esc); cv.height = Math.round(H * esc);
        const c = cv.getContext('2d');
        c.scale(esc, esc);
        const hz = this.horizonte;

        // Tribuna de noche con público difuso
        let g = c.createLinearGradient(0, 0, 0, hz);
        g.addColorStop(0, '#08122A'); g.addColorStop(1, '#1B2B4D');
        c.fillStyle = g; c.fillRect(0, 0, W, hz);
        let semilla = 7;
        const rnd = () => { semilla = (semilla * 16807) % 2147483647; return (semilla - 1) / 2147483646; };
        const colores = ['#EEF4FF', '#FF8A3D', '#3D8BFF', '#FFD166', '#9AA5B8'];
        for (let i = 0; i < 900; i++) {
            const y = 0.07 * H + rnd() * (hz - 0.11 * H);
            c.globalAlpha = (50 + Math.floor(rnd() * 70)) / 255;
            c.fillStyle = colores[Math.floor(rnd() * colores.length)];
            c.beginPath();
            c.arc(rnd() * W, y, (1.6 + rnd() * 2.2) * k * (0.6 + y / hz), 0, Math.PI * 2);
            c.fill();
        }
        c.globalAlpha = 1;
        // Luces del estadio
        [0.12, 0.38, 0.62, 0.88].forEach(fx => {
            const rg = c.createRadialGradient(fx * W, 0.02 * H, 0, fx * W, 0.02 * H, 0.16 * H);
            rg.addColorStop(0, 'rgba(255,250,225,0.47)'); rg.addColorStop(1, 'rgba(255,250,225,0)');
            c.fillStyle = rg;
            c.fillRect(fx * W - 0.16 * H, 0, 0.32 * H, 0.18 * H);
        });
        // Valla LED con la marca del canal
        const vTop = hz - 0.055 * H, vH = 0.055 * H;
        c.fillStyle = '#0B1430'; c.fillRect(0, vTop, W, vH);
        c.font = `900 ${vH * 0.62}px 'Arial Black', Arial, sans-serif`;
        c.textBaseline = 'middle';
        try { c.letterSpacing = `${vH * 0.62 * 0.12}px`; } catch (_) { /* navegadores viejos */ }
        const paso = c.measureText(this.canalNombre).width + 0.08 * W;
        for (let x = 0.02 * W, i = 0; x < W; x += paso, i++) {
            c.fillStyle = i % 2 === 0 ? '#FF8A3D' : '#EEF4FF';
            c.fillText(this.canalNombre, x, vTop + vH / 2);
        }
        try { c.letterSpacing = '0px'; } catch (_) { /* */ }
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(0, vTop, W, 1.5 * k);

        // Césped en perspectiva: franjas que se ensanchan hacia la cámara
        const franjas = 11;
        for (let n = 0; n < franjas; n++) {
            const y0 = hz + (H - hz) * Math.pow(n / franjas, 1.55);
            const y1 = hz + (H - hz) * Math.pow((n + 1) / franjas, 1.55);
            c.fillStyle = n % 2 === 0 ? '#1D7A52' : '#176845';
            c.fillRect(0, y0, W, y1 - y0 + 1);
        }
        // Líneas: de gol, área chica (lados que se abren hacia la cámara) y punto penal
        c.strokeStyle = 'rgba(255,255,255,0.78)'; c.lineWidth = 3 * k;
        const lg = this.lineaGol, aw = this.arcoW, acx = this.arcoCx, variante = this.variante;
        if (variante === 'CORNER') {
            this.fondoEsquina(c); // plano general de la esquina (sin el arco de frente)
        } else if (variante === 'MEDIO') {
            // Tarjeta: mitad de cancha (línea central y círculo), sin arco
            const my = 0.62 * H;
            c.beginPath(); c.moveTo(0, my); c.lineTo(W, my); c.stroke();
            c.beginPath(); c.ellipse(W / 2, my, 0.24 * W, 0.075 * H, 0, 0, Math.PI * 2); c.stroke();
        } else {
        c.beginPath(); c.moveTo(0, lg); c.lineTo(W, lg); c.stroke();
        const chicaY = lg + 0.085 * H;
        c.beginPath();
        c.moveTo(acx - aw * 1.25, lg); c.lineTo(acx - aw * 1.45, chicaY);
        c.lineTo(acx + aw * 1.45, chicaY); c.lineTo(acx + aw * 1.25, lg);
        c.stroke();
        if (variante === 'PENAL') { // punto penal solo en el penal
            c.fillStyle = 'rgba(255,255,255,0.86)';
            c.beginPath();
            c.ellipse(this.punto.x, this.punto.y + this.radioBalon * 0.55 + 2.5 * k, 7 * k, 2.5 * k, 0, 0, Math.PI * 2);
            c.fill();
        }
        if (variante === 'CORNER') { // arco del córner y banderín abajo a la izquierda
            c.beginPath(); c.ellipse(0.16 * W, 0.95 * H, 0.09 * W, 0.04 * H, 0, -Math.PI / 2, 0); c.stroke();
            c.fillStyle = '#E8E8E8'; c.fillRect(0.155 * W, 0.80 * H, 3 * k, 0.15 * H);
            c.fillStyle = '#FF8A3D';
            c.beginPath(); c.moveTo(0.155 * W + 3 * k, 0.80 * H); c.lineTo(0.155 * W + 34 * k, 0.815 * H);
            c.lineTo(0.155 * W + 3 * k, 0.83 * H); c.closePath(); c.fill();
        }

        // Arco: red (el fondo más alto y angosto: está más lejos) y palos
        const at = this.arcoTop, ai = this.arcoIzq;
        const fondoTop = at + 0.03 * H, fondoBase = lg - 0.035 * H;
        const fondoIzq = ai + aw * 0.06, fondoDer = ai + aw * 0.94;
        c.fillStyle = 'rgba(0,0,0,0.27)'; c.fillRect(ai, at, aw, lg - at);
        c.strokeStyle = 'rgba(255,255,255,0.37)'; c.lineWidth = 1.2 * k;
        c.beginPath();
        for (let n = 0; n <= 26; n++) {
            const x = lerp(fondoIzq, fondoDer, n / 26);
            c.moveTo(x, fondoTop); c.lineTo(x, fondoBase);
        }
        for (let n = 0; n <= 9; n++) {
            const y = lerp(fondoTop, fondoBase, n / 9);
            c.moveTo(fondoIzq, y); c.lineTo(fondoDer, y);
        }
        for (let n = 0; n <= 4; n++) {
            const f = n / 4;
            c.moveTo(ai, lerp(at, lg, f)); c.lineTo(fondoIzq, lerp(fondoTop, fondoBase, f));
            c.moveTo(ai + aw, lerp(at, lg, f)); c.lineTo(fondoDer, lerp(fondoTop, fondoBase, f));
            c.moveTo(lerp(ai, ai + aw, f), at); c.lineTo(lerp(fondoIzq, fondoDer, f), fondoTop);
        }
        c.stroke();
        c.save();
        c.shadowColor = 'rgba(0,0,0,0.47)'; c.shadowBlur = 4 * k; c.shadowOffsetX = 2 * k; c.shadowOffsetY = 3 * k;
        c.strokeStyle = '#ffffff'; c.lineWidth = 7 * k; c.lineCap = 'square';
        c.beginPath();
        c.moveTo(ai, lg); c.lineTo(ai, at); c.lineTo(ai + aw, at); c.lineTo(ai + aw, lg);
        c.stroke();
        c.restore();
        } // fin: no MEDIO
        // Viñeta
        const vg = c.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.max(W, H) * 0.75);
        vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.43)');
        c.fillStyle = vg; c.fillRect(0, 0, W, H);
        return cv;
    }

    // ─────────────────────────── Replay dramatizado (jugadas) ───────────────────────────
    /**
     * Desde dónde sale el balón. Sin v.jugada (o 'PENAL') = el punto penal, como siempre.
     * Las demás son para el replay recreado de un gol: FRENTE (de fuera del área), CRUZADO_IZQ /
     * CRUZADO_DER (en diagonal desde un costado). El pateador llega al balón desde atrás a la izquierda.
     */
    origen(v) {
        const { W, H } = this;
        switch (v.jugada) {
            case 'FRENTE': return { x: W / 2 - 0.03 * W, y: 0.84 * H };
            case 'CRUZADO_IZQ': return { x: 0.24 * W, y: 0.84 * H };
            case 'CRUZADO_DER': return { x: 0.74 * W, y: 0.84 * H };
            default: return this.punto;
        }
    }

    /** Rótulo fijo arriba a la izquierda: "REPLAY" y debajo, más chico, la aclaración ("RECREACIÓN") */
    dibujarRotulo(c, r) {
        const { k } = this;
        const x = 22 * k, y = 20 * k, alto = 38 * k;
        c.save();
        c.font = `900 ${22 * k}px 'Arial Black', Arial, sans-serif`;
        const ancho = c.measureText(r.titulo).width + 30 * k;
        c.fillStyle = 'rgba(8,18,42,0.82)';
        c.beginPath(); c.roundRect(x, y, ancho, alto, 8 * k); c.fill();
        c.fillStyle = '#FF8A3D'; c.fillRect(x, y, 6 * k, alto);
        c.fillStyle = '#ffffff'; c.textBaseline = 'middle'; c.textAlign = 'left';
        c.fillText(r.titulo, x + 18 * k, y + alto / 2 + 1 * k);
        if (r.nota) {
            c.font = `700 ${13 * k}px Arial, sans-serif`;
            c.fillStyle = 'rgba(255,255,255,0.78)';
            c.fillText(r.nota, x + 4 * k, y + alto + 14 * k);
        }
        c.restore();
    }

    // ─────────────────────────── Balón ───────────────────────────
    avanceBalon(t) {
        return clamp((t - PenalTiempos.PATEA) / (PenalTiempos.RESULTADO - PenalTiempos.PATEA), 0, 1);
    }

    objetivo(v) {
        const { W, H, arcoW, arcoH, lineaGol } = this;
        const alto = v.alto ? 0.72 : 0.28;
        const cx = this.arcoCx; // = W / 2 en el penal
        if (v.resultado === ResultadoTiro.GOL) return { x: cx + v.ladoTiro * arcoW * 0.36, y: lineaGol - arcoH * alto };
        if (v.resultado === ResultadoTiro.ATAJO) return { x: cx + v.ladoTiro * arcoW * 0.30, y: lineaGol - arcoH * alto };
        if (v.ladoTiro === 0) return { x: cx, y: this.arcoTop - 0.07 * H }; // por encima del travesaño
        return { x: cx + v.ladoTiro * arcoW * 0.62, y: lineaGol - arcoH * 0.55 };
    }

    /** Posición y escala del balón (se achica al alejarse) */
    balon(v, t) {
        const { W, H } = this;
        const T = PenalTiempos;
        const o = this.objetivo(v);
        const p0 = this.origen(v);
        if (t < T.PATEA) return { x: p0.x, y: p0.y, esc: 1 };
        const e = EASE_OUT(this.avanceBalon(t));
        let x = lerp(p0.x, o.x, e);
        let y = lerp(p0.y, o.y, e) - 0.06 * H * Math.sin(Math.PI * e);
        let esc = lerp(1, 0.42, e);
        if (t > T.RESULTADO) {
            const f = clamp((t - T.RESULTADO) / 900, 0, 1);
            const g = EASE_OUT(f);
            if (v.resultado === ResultadoTiro.GOL) { y += 0.012 * H * g; esc -= 0.04 * f; } // se mete en la red
            else if (v.resultado === ResultadoTiro.ATAJO) { // rebota hacia un costado y hacia la cámara
                const lado = v.ladoArquero === 0 ? 1 : v.ladoArquero;
                x = lerp(o.x, W / 2 + lado * 0.44 * W, g);
                y = lerp(o.y, 0.66 * H, g) - 0.08 * H * Math.sin(Math.PI * g);
                esc = lerp(0.42, 0.62, g);
            } else { // sigue de largo hacia la tribuna
                x = lerp(o.x, o.x + (o.x - this.arcoCx) * 0.35, g);
                y = lerp(o.y, o.y - 0.10 * H, g);
                esc = lerp(0.42, 0.25, g);
            }
        }
        return { x, y, esc };
    }

    dibujarBalon(c, x, y, esc) {
        const r = this.radioBalon * esc;
        const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x - r * 0.35, y - r * 0.35, r * 1.4);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#B9C2CF');
        c.fillStyle = g;
        c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#1C1C1C';
        c.beginPath();
        for (let i = 0; i < 5; i++) {
            const a = (-90 + i * 72) * Math.PI / 180;
            const px = x + Math.cos(a) * r * 0.38, py = y + Math.sin(a) * r * 0.38;
            if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath(); c.fill();
        c.strokeStyle = 'rgba(0,0,0,0.63)'; c.lineWidth = Math.max(1, 1.4 * this.k * esc);
        c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
    }

    /** Gol: la red se infla alrededor del balón (anillos que se abren y apagan) */
    redInflada(c, x, y, t) {
        const f = clamp((t - PenalTiempos.RESULTADO) / 700, 0, 1);
        if (f >= 1) return;
        c.lineWidth = 1.5 * this.k;
        c.strokeStyle = `rgba(255,255,255,${(0.59 * (1 - f)).toFixed(3)})`;
        for (let n = 1; n <= 3; n++) {
            c.beginPath(); c.arc(x, y, this.radioBalon * (0.5 + n * 0.45 + f * 0.6), 0, Math.PI * 2); c.stroke();
        }
    }

    // ─────────────────────────── Arquero (de frente) ───────────────────────────
    arquero(c, v, t) {
        const { W, H } = this;
        const alto = this.arcoH * 0.84;
        const color = v.eq === 1 ? ARQUERO2 : ARQUERO1; // el arquero es del rival
        let x = this.arcoCx + 0.03 * W * Math.sin(t / 260); // se mueve en la línea mientras espera
        let y = this.lineaGol;
        let giro = 0;
        const desde = PenalTiempos.PATEA + 280; // se tira cuando el balón ya viene
        if (t >= desde) {
            x = this.arcoCx + 0.03 * W * Math.sin(desde / 260);
            const e = EASE_OUT(clamp((t - desde) / 540, 0, 1));
            if (v.ladoArquero === 0) y -= 0.08 * H * Math.max(0, Math.sin(Math.PI * Math.min(e, 1))); // salta en el centro
            else {
                x += v.ladoArquero * this.arcoW * 0.30 * e;
                y -= 0.05 * H * Math.sin(Math.PI * e);
                giro = v.ladoArquero * 72 * e;
            }
        }
        c.save();
        c.translate(x, y); c.rotate(giro * Math.PI / 180); c.translate(-x, -y);
        this.figura(c, x, y, alto, color, '#1A1A1A', { deFrente: true, brazosArriba: t >= desde, guantes: true });
        c.restore();
    }

    // ─────────────────────────── Pateador (de espaldas) ───────────────────────────
    pateador(c, v, t) {
        const { W, H } = this;
        const T = PenalTiempos;
        const color = v.eq === 1 ? EQUIPO1 : EQUIPO2;
        // Quieto detrás del balón (a la izquierda), corre y queda al lado del punto
        const e = clamp((t - T.CARRERA) / (T.PATEA - T.CARRERA), 0, 1);
        const p0 = this.origen(v);
        // Jugadas del replay: arranca más cerca del balón (si no, de frente queda cortado en el borde)
        const recreada = v.jugada && v.jugada !== 'PENAL';
        const x = lerp(p0.x - (recreada ? 0.11 : 0.18) * W, p0.x - (recreada ? 0.05 : 0.07) * W, EASE_IN(e));
        const pies = lerp(p0.y + 0.26 * H, p0.y + 0.13 * H, EASE_IN(e));
        const alto = lerp(0.78 * H, 0.66 * H, e);
        const corriendo = e >= 0.01 && e <= 0.99;
        const trote = corriendo ? 0.012 * H * Math.abs(Math.sin(t / 70)) : 0;
        const respira = t < T.CARRERA ? 0.004 * H * Math.sin(t / 300) : 0;
        const festeja = v.resultado === ResultadoTiro.GOL && t > T.RESULTADO + 150;
        c.save();
        if (t >= T.PATEA && t < T.RESULTADO + 200) { // remate
            c.translate(x, pies); c.rotate(-6 * Math.PI / 180); c.translate(-x, -pies);
        }
        this.figura(c, x, pies - trote + respira, alto, color, '#1C2433', {
            deFrente: false, brazosArriba: festeja, dorsal: v.dorsal, guantes: false,
            manosCabeza: v.resultado !== ResultadoTiro.GOL && t > T.RESULTADO + 250,
            zancada: corriendo ? Math.sin(t / 70) : 0
        });
        c.restore();
    }

    /**
     * Jugador de [alto] con los pies en (x, pies): de espaldas (pateador) con pelo y dorsal grande; de frente
     * (arquero) con cara y guantes. Torso que se angosta, mangas, short con franja, medias con banda y botines.
     */
    figura(c, x, pies, alto, camiseta, short, o) {
        const { deFrente, brazosArriba, dorsal, guantes, manosCabeza = false, zancada = 0, brazoTarjeta = 0, tarjeta = null } = o;
        const u = alto / 100;
        const piel = '#C68E5D', pielOscura = '#A9744A';
        const clara = luminancia(camiseta) > 0.6;
        const ribete = clara ? '#1A3A6B' : '#ffffff';
        const rr = (x0, y0, x1, y1, r) => { c.beginPath(); c.roundRect(x0, y0, x1 - x0, y1 - y0, r); c.fill(); };

        // Piernas (una adelanta y otra atrasa al correr)
        [-1, 1].forEach(lado => {
            const pie = pies + zancada * lado * 5 * u;
            const lx = x + lado * 8.5 * u;
            const g = c.createLinearGradient(lx - 5 * u, 0, lx + 5 * u, 0);
            g.addColorStop(0, piel); g.addColorStop(1, pielOscura);
            c.fillStyle = g; rr(lx - 5.2 * u, pie - 47 * u, lx + 5.2 * u, pie - 20 * u, 5 * u);
            c.fillStyle = deFrente ? camiseta : '#ffffff'; rr(lx - 5.6 * u, pie - 24 * u, lx + 5.6 * u, pie - 4 * u, 3 * u);
            c.fillStyle = deFrente ? '#ffffff' : camiseta; c.fillRect(lx - 5.6 * u, pie - 22 * u, 11.2 * u, 2.5 * u);
            c.fillStyle = '#111111'; rr(lx - 7 * u, pie - 6 * u, lx + 7 * u, pie, 3 * u);
            c.fillStyle = 'rgba(255,255,255,0.59)'; c.fillRect(lx - 4 * u, pie - 5 * u, 7 * u, 1 * u);
        });
        // Short con franja lateral
        const shortTop = pies - 60 * u;
        let g = c.createLinearGradient(0, shortTop, 0, pies - 43 * u);
        g.addColorStop(0, mezclar(short, '#ffffff', 0.1)); g.addColorStop(1, short);
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x - 17 * u, shortTop); c.lineTo(x + 17 * u, shortTop); c.lineTo(x + 19 * u, pies - 43 * u);
        c.lineTo(x + 1.5 * u, pies - 43 * u); c.lineTo(x, pies - 47 * u); c.lineTo(x - 1.5 * u, pies - 43 * u);
        c.lineTo(x - 19 * u, pies - 43 * u); c.closePath(); c.fill();
        c.fillStyle = camiseta;
        c.fillRect(x - 18.2 * u, shortTop + 2 * u, 2.2 * u, 14 * u);
        c.fillRect(x + 16 * u, shortTop + 2 * u, 2.2 * u, 14 * u);

        // Brazos: hombro → codo (manga) → mano (antebrazo)
        const hombroY = pies - 88 * u;
        const manos = brazosArriba ? [[x - 31 * u, hombroY - 32 * u], [x + 31 * u, hombroY - 32 * u]]
            : manosCabeza ? [[x - 8 * u, hombroY - 15 * u], [x + 8 * u, hombroY - 15 * u]]
            : guantes ? [[x - 33 * u, pies - 66 * u], [x + 33 * u, pies - 66 * u]]
            : [[x - 25 * u, pies - 55 * u + zancada * 4 * u], [x + 25 * u, pies - 55 * u - zancada * 4 * u]];
        if (brazoTarjeta > 0) { // árbitro: el brazo derecho sube con la tarjeta por encima de la cabeza
            const sube = [x - 24 * u, hombroY - 32 * u];
            manos[0] = [lerp(manos[0][0], sube[0], brazoTarjeta), lerp(manos[0][1], sube[1], brazoTarjeta)];
        }
        c.lineCap = 'round';
        manos.forEach(([mx, my], i) => {
            const sx = x + (i === 0 ? -18 : 18) * u, sy = hombroY + 4 * u;
            const ex = sx + (mx - sx) * 0.45, ey = sy + (my - sy) * 0.45;
            c.strokeStyle = guantes ? camiseta : piel; c.lineWidth = 7 * u;
            c.beginPath(); c.moveTo(ex, ey); c.lineTo(mx, my); c.stroke();
            c.strokeStyle = mezclar(camiseta, '#000000', 0.08); c.lineWidth = 10 * u;
            c.beginPath(); c.moveTo(sx, sy); c.lineTo(ex, ey); c.stroke();
            if (guantes) {
                c.fillStyle = '#ffffff'; rr(mx - 6.5 * u, my - 7.5 * u, mx + 6.5 * u, my + 6.5 * u, 4 * u);
                c.fillStyle = '#22C55E'; c.fillRect(mx - 6.5 * u, my + 3 * u, 13 * u, 3.5 * u);
            } else {
                c.fillStyle = piel; c.beginPath(); c.arc(mx, my, 4.2 * u, 0, Math.PI * 2); c.fill();
            }
        });

        // Torso: hombros anchos que se angostan a la cintura, con sombreado
        g = c.createLinearGradient(x - 21 * u, 0, x + 21 * u, 0);
        g.addColorStop(0, mezclar(camiseta, '#000000', 0.22)); g.addColorStop(0.35, mezclar(camiseta, '#ffffff', 0.10));
        g.addColorStop(0.6, camiseta); g.addColorStop(1, mezclar(camiseta, '#000000', 0.25));
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(x - 21 * u, hombroY + 3 * u);
        c.quadraticCurveTo(x - 22 * u, hombroY - 1 * u, x - 14 * u, hombroY - 1.5 * u);
        c.lineTo(x + 14 * u, hombroY - 1.5 * u);
        c.quadraticCurveTo(x + 22 * u, hombroY - 1 * u, x + 21 * u, hombroY + 3 * u);
        c.lineTo(x + 17 * u, shortTop + 2 * u); c.lineTo(x - 17 * u, shortTop + 2 * u);
        c.closePath(); c.fill();
        // Cuello de la camiseta
        c.strokeStyle = ribete; c.lineWidth = 2.2 * u;
        c.beginPath(); c.ellipse(x, hombroY - 0.5 * u, 7 * u, 4.5 * u, 0, 0, Math.PI); c.stroke();
        // Dorsal en la espalda, con borde
        if (!deFrente && dorsal) {
            c.font = `900 ${(dorsal.length >= 3 ? 17 : 24) * u}px 'Arial Black', Arial, sans-serif`;
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.lineJoin = 'round'; c.lineWidth = 2 * u;
            c.strokeStyle = clara ? 'rgba(255,255,255,0.59)' : 'rgba(0,0,0,0.63)';
            c.strokeText(dorsal, x, hombroY + 21 * u);
            c.fillStyle = clara ? '#0B1C3D' : '#ffffff';
            c.fillText(dorsal, x, hombroY + 21 * u);
        }
        // Cuello, orejas y cabeza
        c.fillStyle = pielOscura; c.fillRect(x - 4 * u, hombroY - 7 * u, 8 * u, 7 * u);
        const cabezaY = hombroY - 14 * u;
        c.fillStyle = piel;
        [-9.3, 9.3].forEach(dx => { c.beginPath(); c.arc(x + dx * u, cabezaY + 1 * u, 2.4 * u, 0, Math.PI * 2); c.fill(); });
        c.beginPath(); c.ellipse(x, cabezaY - 0.25 * u, 9 * u, 10.25 * u, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#1E1610';
        if (deFrente) {
            c.beginPath(); c.ellipse(x, cabezaY - 4 * u, 9.5 * u, 7 * u, 0, Math.PI, 2 * Math.PI); c.fill();
            [-3.2, 3.2].forEach(dx => { c.beginPath(); c.arc(x + dx * u, cabezaY + 1.5 * u, 1.1 * u, 0, Math.PI * 2); c.fill(); });
        } else {
            // De espaldas: el pelo cubre la nuca, con un leve brillo
            c.beginPath(); c.ellipse(x, cabezaY - 1.5 * u, 9.4 * u, 9.5 * u, 0, 0, Math.PI * 2); c.fill();
            c.strokeStyle = 'rgba(255,255,255,0.27)'; c.lineWidth = 1.5 * u;
            c.beginPath(); c.ellipse(x - 1 * u, cabezaY - 5.5 * u, 5 * u, 3.5 * u, 0, 200 * Math.PI / 180, 290 * Math.PI / 180); c.stroke();
        }
        // Tarjeta en la mano levantada (encima de todo)
        if (tarjeta && brazoTarjeta > 0.25) {
            const [mx, my] = manos[0];
            c.save();
            c.translate(mx, my); c.rotate(-8 * Math.PI / 180);
            c.globalAlpha = clamp((brazoTarjeta - 0.25) / 0.3, 0, 1);
            c.shadowColor = 'rgba(0,0,0,0.45)'; c.shadowBlur = 5 * u;
            c.fillStyle = tarjeta; rr(-6 * u, -20 * u, 6 * u, -2 * u, 1.5 * u);
            c.restore();
        }
    }

    // ─────────────────────────── Defensas (replay de gol) ───────────────────────────
    /** Dos rivales entre el balón y el arco que se lanzan a bloquear cuando sale el remate */
    defensas(c, v, t) {
        if (this.variante !== 'JUGADA') return;
        const { W, H } = this;
        const color = v.eq === 1 ? EQUIPO2 : EQUIPO1; // son del rival
        const e = EASE_OUT(clamp((t - PenalTiempos.PATEA + 120) / 450, 0, 1));
        [[-1, 0.37, 0.70], [1, 0.63, 0.72]].forEach(([lado, fx, fy]) => {
            const x = fx * W + lado * 0.05 * W * e;
            const pies = fy * H - 0.03 * H * Math.sin(Math.PI * e);
            c.save();
            c.translate(x, pies); c.rotate(lado * 32 * e * Math.PI / 180); c.translate(-x, -pies);
            this.figura(c, x, pies + 0.004 * H * Math.sin(t / 240), 0.25 * H, color, '#1C2433',
                { deFrente: true, brazosArriba: e > 0.2, guantes: false });
            c.restore();
        });
    }

    // ─────────────────────────── Escenas sin tiro (tarjeta / córner) ───────────────────────────
    /** Cámara fija con acercamiento lento; el cuadro nunca se sale del fondo */
    camaraFija(c, cx, cy, z) {
        const { W, H } = this;
        const mx = W / (2 * z), my = H / (2 * z);
        c.translate(W / 2, H / 2);
        c.scale(z, z);
        c.translate(-clamp(cx, mx, W - mx), -clamp(cy, my, H - my));
    }

    /**
     * Esquina en plano general: la banda (más cerca de la cámara) es horizontal abajo; la línea de meta se
     * aleja desde la esquina C hacia el fondo F. punto(s) = punto de la línea de meta (0 = esquina, 1 = fondo);
     * prof(s) = escala por la distancia.
     */
    esquinaGeo() {
        const { W, H } = this;
        const C = { x: 0.86 * W, y: 0.84 * H }, F = { x: 0.56 * W, y: 0.40 * H };
        return {
            C, F,
            punto: (s) => ({ x: lerp(C.x, F.x, s), y: lerp(C.y, F.y, s) }),
            prof: (s) => lerp(1, 0.38, s)
        };
    }

    /** Fondo de la esquina: banda, línea de meta en perspectiva, áreas, arco lejano, arco de esquina y banderín */
    fondoEsquina(c) {
        const { W, H, k } = this;
        const g = this.esquinaGeo();
        c.strokeStyle = 'rgba(255,255,255,0.80)'; c.lineWidth = 3 * k; c.lineJoin = 'round';
        // Banda y línea de meta
        c.beginPath(); c.moveTo(0, g.C.y); c.lineTo(g.C.x, g.C.y); c.lineTo(g.F.x, g.F.y); c.stroke();
        // Áreas grande y chica: salen de la línea de meta hacia adentro (izquierda)
        [[0.30, 0.84, 0.30], [0.45, 0.69, 0.11]].forEach(([s1, s2, largo]) => {
            const a = g.punto(s1), b = g.punto(s2), da = g.prof(s1), db = g.prof(s2);
            c.lineWidth = 2.4 * k;
            c.beginPath();
            c.moveTo(a.x, a.y); c.lineTo(a.x - largo * W * da, a.y);
            c.lineTo(b.x - largo * W * db, b.y); c.lineTo(b.x, b.y);
            c.stroke();
        });
        // Arco de la esquina (hacia adentro de la cancha) y banderín
        c.lineWidth = 2.6 * k;
        c.beginPath(); c.ellipse(g.C.x, g.C.y, 0.035 * W, 0.016 * H, 0, Math.PI, Math.PI * 1.5); c.stroke();
        c.fillStyle = '#E8E8E8'; c.fillRect(g.C.x - 1.5 * k, g.C.y - 0.13 * H, 3 * k, 0.13 * H);
        c.fillStyle = '#FF8A3D';
        c.beginPath(); c.moveTo(g.C.x + 1.5 * k, g.C.y - 0.13 * H); c.lineTo(g.C.x + 30 * k, g.C.y - 0.115 * H);
        c.lineTo(g.C.x + 1.5 * k, g.C.y - 0.10 * H); c.closePath(); c.fill();
        // Arco lejano sobre la línea de meta, con la red hacia afuera
        const p1 = g.punto(0.52), p2 = g.punto(0.62), d1 = g.prof(0.52), d2 = g.prof(0.62);
        const h1 = 0.12 * H * d1, h2 = 0.12 * H * d2, fondo = 0.035 * W;
        c.fillStyle = 'rgba(0,0,0,0.25)';
        c.beginPath(); c.moveTo(p1.x, p1.y); c.lineTo(p1.x, p1.y - h1); c.lineTo(p2.x, p2.y - h2); c.lineTo(p2.x, p2.y);
        c.lineTo(p2.x + fondo * d2, p2.y - 0.01 * H); c.lineTo(p1.x + fondo * d1, p1.y - 0.01 * H); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1 * k;
        c.beginPath();
        for (let n = 0; n <= 6; n++) {
            const f = n / 6, x = lerp(p1.x, p2.x, f), y = lerp(p1.y, p2.y, f), h = lerp(h1, h2, f), d = lerp(d1, d2, f);
            c.moveTo(x, y - h); c.lineTo(x + fondo * d, y - 0.01 * H);
        }
        c.stroke();
        c.strokeStyle = '#ffffff'; c.lineWidth = 4 * k;
        c.beginPath(); c.moveTo(p1.x, p1.y); c.lineTo(p1.x, p1.y - h1); c.lineTo(p2.x, p2.y - h2); c.lineTo(p2.x, p2.y); c.stroke();
    }

    dibujarEscena(c, v, t) {
        const { W, H } = this;
        c.save();
        if (v.escena === 'TARJETA') {
            // El árbitro levanta la tarjeta frente al jugador (de espaldas, con '?'); el jugador se agarra la cabeza
            this.camaraFija(c, W / 2, 0.58 * H, lerp(1, 1.07, EASE_IN_OUT(clamp(t / EscenaTiempos.TARJETA, 0, 1))));
            c.drawImage(this.obtenerFondo(), 0, 0, W, H);
            const sube = EASE_OUT(clamp((t - 650) / 450, 0, 1));
            const tiembla = sube >= 1 ? 0.003 * H * Math.sin(t / 90) : 0;
            c.fillStyle = 'rgba(0,0,0,0.35)';
            c.beginPath(); c.ellipse(0.60 * W, 0.97 * H, 0.07 * W, 0.018 * H, 0, 0, Math.PI * 2); c.fill();
            this.figura(c, 0.60 * W, 0.97 * H + tiembla, 0.54 * H, '#1B1B1B', '#111111',
                { deFrente: true, brazosArriba: false, guantes: false, brazoTarjeta: sube, tarjeta: v.tarjeta || '#FFD21F' });
            const color = v.eq === 1 ? EQUIPO1 : EQUIPO2;
            const protesta = t > 1250;
            this.figura(c, 0.35 * W, 1.08 * H + (protesta ? 0 : 0.004 * H * Math.sin(t / 300)), 0.80 * H, color, '#1C2433',
                { deFrente: false, dorsal: v.dorsal, guantes: false, manosCabeza: protesta });
        } else if (v.escena === 'CORNER') {
            // Plano general (como la cámara de TV): la esquina de la cancha con el banderín; el cobrador corre,
            // patea y el centro sale hacia el área. Ahí termina (no se sabe qué pasó después).
            const T = EscenaTiempos;
            this.camaraFija(c, 0.70 * W, 0.64 * H, lerp(1.16, 1.24, EASE_IN_OUT(clamp(t / T.CORNER, 0, 1))));
            c.drawImage(this.obtenerFondo(), 0, 0, W, H);
            const g = this.esquinaGeo();
            const color = v.eq === 1 ? EQUIPO1 : EQUIPO2, rival = v.eq === 1 ? EQUIPO2 : EQUIPO1;
            // Jugadores chicos esperando en el área y el arquero en su arco (lejos)
            const area = [[0.30, 0.10, rival], [0.42, 0.16, color], [0.50, 0.08, rival], [0.58, 0.14, color], [0.66, 0.06, color], [0.46, 0.24, rival]];
            area.forEach(([s, haciaAdentro, col], i) => {
                const p = g.punto(s), d = g.prof(s);
                const x = p.x - haciaAdentro * W * d, pies = p.y + 0.01 * H;
                this.figura(c, x + 0.004 * W * Math.sin(t / 300 + i), pies, 0.12 * H * d, col, '#1C2433',
                    { deFrente: col === rival, guantes: false });
            });
            const pa = g.punto(0.57), da = g.prof(0.57);
            this.figura(c, pa.x - 0.012 * W * da + 0.004 * W * Math.sin(t / 260), pa.y, 0.12 * H * da,
                v.eq === 1 ? ARQUERO2 : ARQUERO1, '#1A1A1A', { deFrente: true, guantes: true });
            // Balón: quieto en el arco de la esquina; al patear sale en curva alta hacia el área
            const b0 = { x: g.C.x - 0.022 * W, y: g.C.y - 0.012 * H };
            const dest = g.punto(0.5);
            const vuelo = clamp((t - T.CORNER_PATEA) / (T.CORNER - T.CORNER_PATEA), 0, 1);
            const ev = EASE_OUT(vuelo);
            const bx = lerp(b0.x, dest.x - 0.10 * W, ev);
            const by = lerp(b0.y, dest.y + 0.02 * H, ev) - 0.20 * H * Math.sin(Math.PI * Math.min(1, ev * 0.9));
            // Sombra del balón en el césped
            c.fillStyle = 'rgba(0,0,0,0.35)';
            c.beginPath(); c.ellipse(lerp(b0.x, dest.x - 0.10 * W, ev), lerp(b0.y, dest.y + 0.02 * H, ev) + 0.008 * H,
                0.010 * W * (1 - 0.5 * ev), 0.004 * H, 0, 0, Math.PI * 2); c.fill();
            this.dibujarBalon(c, bx, by, lerp(0.42, 0.22, ev));
            // Cobrador (de espaldas, con '?'): toma carrera desde atrás y patea en la esquina
            const e = clamp((t - 300) / (T.CORNER_PATEA - 300), 0, 1);
            const corre = e > 0.02 && e < 0.98;
            // Toma carrera desde afuera de la cancha (abajo a la derecha) y llega por detrás del balón
            const px = lerp(g.C.x + 0.045 * W, b0.x + 0.012 * W, EASE_IN(e));
            const pies = lerp(g.C.y + 0.10 * H, b0.y + 0.025 * H, EASE_IN(e));
            c.save();
            if (t >= T.CORNER_PATEA && t < T.CORNER_PATEA + 350) { c.translate(px, pies); c.rotate(-7 * Math.PI / 180); c.translate(-px, -pies); }
            this.figura(c, px, pies - (corre ? 0.004 * H * Math.abs(Math.sin(t / 70)) : 0), 0.19 * H, color, '#1C2433',
                { deFrente: false, dorsal: v.dorsal, guantes: false, zancada: corre ? Math.sin(t / 70) : 0 });
            c.restore();
        }
        c.restore();
    }
}

/** Duración de las escenas sin tiro (ms desde que aparecen; el fundido de salida va aparte) */
export const EscenaTiempos = { TARJETA: 3300, CORNER: 2700, CORNER_PATEA: 1500 };
