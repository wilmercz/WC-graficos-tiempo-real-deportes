/**
 * ═══════════════════════════════════════════════════════════════════════════
 * PENAL EN 3D (Fase 35g, paso 4 — PROTOTIPO)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Misma idea y mismos tiempos que la primera persona plana (tactica-penal-vista.js),
 * pero en 3D real con Three.js: estadio, arco con red que se infla, pateador de
 * espaldas con su dorsal, arquero que se tira y una cámara que sigue al balón.
 *
 * Solo se usa con ?penal3d=1 en la URL (pensado para OBS en la PC, no para el
 * teléfono con CameraFi). Three.js (copia local en vendor/) se carga SOLO en ese
 * caso; si no hay WebGL, el panel sigue con la vista plana de siempre.
 *
 * Jugadores genéricos armados con formas simples (cápsulas y cilindros) y
 * animados por código: sin modelos ni archivos externos. Es un prototipo
 * "para ver": si gusta, el siguiente paso serían modelos con animaciones reales.
 *
 * Unidades en metros: línea de gol en z = 0, el arco mira hacia +z, el punto
 * penal está en z = 11 y la cámara empieza detrás del pateador (z ≈ 17).
 * Misma interfaz que TacticaPenalVista: mostrar(v) / ocultar() / detener().
 */

import { PenalTiempos, ResultadoTiro } from './tactica-penal-vista.js';

// Copia local (vendor/, licencia MIT en vendor/THREE_LICENSE.txt): carga al instante y no depende de internet
const THREE_URL = '../vendor/three.module.min.js';

const EQUIPO1 = '#EEF4FF', EQUIPO2 = '#FF8A3D';
const ARQUERO1 = '#22C55E', ARQUERO2 = '#A855F7';
const PIEL = '#C68E5D';

const ARCO_ANCHO = 7.32, ARCO_ALTO = 2.44, ARCO_FONDO = 2.0;
const PUNTO = 11;
const RADIO_BALON = 0.11;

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
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mezclar(a, b, f) { const ca = rgb(a), cb = rgb(b); return `rgb(${ca.map((v, i) => Math.round(v + (cb[i] - v) * f)).join(',')})`; }
function luminancia(hex) { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Carga Three.js y arma la escena. Devuelve null si no se puede (sin WebGL o sin red):
 * quien llama sigue con la vista plana.
 */
export async function crearPenal3D(canvas, canalNombre) {
    try {
        const THREE = await import(THREE_URL);
        const v = new TacticaPenal3D(THREE, canvas, canalNombre);
        return v.listo ? v : null;
    } catch (e) {
        console.warn('⚠️ Penal 3D: no se pudo cargar (sigue la vista plana)', e);
        return null;
    }
}

class TacticaPenal3D {
    constructor(THREE, canvas, canalNombre) {
        this.T = THREE;
        this.canvas = canvas;
        this.canalNombre = canalNombre;
        this.vista = null;
        this.raf = null;
        this.listo = false;
        try {
            this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        } catch (e) {
            console.warn('⚠️ Penal 3D: sin WebGL', e);
            return;
        }
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.05;

        this.escena = new THREE.Scene();
        this.escena.background = new THREE.Color('#07112a');
        this.escena.fog = new THREE.Fog('#07112a', 40, 95);
        this.camara = new THREE.PerspectiveCamera(38, 16 / 9.8, 0.1, 200);

        this.armarEstadio();
        this.armarArco();
        this.balon = this.crearBalon();
        this.escena.add(this.balon);
        this.listo = true;
    }

    // ─────────────────────────── Interfaz (igual que la vista plana) ───────────────────────────

    mostrar(v) {
        // Pateador y arquero se rearman en cada tiro (colores y dorsal según el equipo)
        if (this.pateador) this.escena.remove(this.pateador.raiz);
        if (this.arquero) this.escena.remove(this.arquero.raiz);
        this.pateador = this.crearJugador(v.eq === 1 ? EQUIPO1 : EQUIPO2, '#1C2433', v.dorsal, false);
        this.arquero = this.crearJugador(v.eq === 1 ? ARQUERO2 : ARQUERO1, '#1A1A1A', null, true);
        this.arquero.raiz.rotation.y = Math.PI; // mira hacia el pateador (+z)
        this.escena.add(this.pateador.raiz, this.arquero.raiz);
        this.reiniciarRed();

        this.vista = { ...v, desde: performance.now(), ocultaDesde: null };
        this.canvas.classList.add('visible'); // primero visible: oculto mide 0
        this.ajustarTamano();
        this.programar();
        return this.vista;
    }

    ocultar() {
        if (this.vista && this.vista.ocultaDesde == null) this.vista.ocultaDesde = performance.now();
    }

    detener() {
        if (this.raf) cancelAnimationFrame(this.raf);
        this.raf = null;
        this.vista = null;
        this.canvas.classList.remove('visible');
    }

    programar() {
        if (this.raf) cancelAnimationFrame(this.raf);
        const tick = () => {
            if (!this.cuadro()) { this.detener(); return; }
            this.raf = requestAnimationFrame(tick);
        };
        this.raf = requestAnimationFrame(tick);
    }

    ajustarTamano() {
        const W = Math.max(1, this.canvas.clientWidth), H = Math.max(1, this.canvas.clientHeight);
        if (this.W === W && this.H === H) return;
        this.W = W; this.H = H;
        this.renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
        this.renderer.setSize(W, H, false);
        this.camara.aspect = W / H;
        this.camara.updateProjectionMatrix();
    }

    /** @return false si ya no hay nada que dibujar */
    cuadro() {
        const v = this.vista;
        if (!v) return false;
        const now = performance.now();
        if (v.ocultaDesde != null && now - v.ocultaDesde >= PenalTiempos.FUNDIDO) return false;
        const t = now - v.desde;
        const alpha = v.ocultaDesde != null
            ? 1 - clamp((now - v.ocultaDesde) / PenalTiempos.FUNDIDO, 0, 1)
            : clamp(t / PenalTiempos.FUNDIDO, 0, 1);
        this.canvas.style.opacity = alpha.toFixed(3);

        const b = this.posBalon(v, t);
        this.balon.position.set(b.x, b.y, b.z);
        this.balon.rotation.x -= t > PenalTiempos.PATEA ? 0.35 : 0;
        this.balon.rotation.y += t > PenalTiempos.PATEA ? 0.12 : 0;
        this.animarPateador(v, t);
        this.animarArquero(v, t);
        this.animarRed(v, t, b);
        this.moverCamara(v, t, b);
        this.renderer.render(this.escena, this.camara);
        return true;
    }

    // ─────────────────────────── Estadio (se arma una vez) ───────────────────────────

    textura(ancho, alto, dibujar) {
        const cv = document.createElement('canvas');
        cv.width = ancho; cv.height = alto;
        dibujar(cv.getContext('2d'), ancho, alto);
        const tx = new this.T.CanvasTexture(cv);
        tx.colorSpace = this.T.SRGBColorSpace;
        tx.anisotropy = 4;
        return tx;
    }

    armarEstadio() {
        const T = this.T;
        // Luz: cielo/césped + un reflector principal con sombras (solo pateador, arquero y balón las proyectan)
        this.escena.add(new T.HemisphereLight('#dfe8ff', '#1d4d2e', 0.95));
        const sol = new T.DirectionalLight('#ffffff', 2.1);
        sol.position.set(-9, 22, 20);
        sol.castShadow = true;
        sol.shadow.mapSize.set(1024, 1024);
        Object.assign(sol.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 });
        sol.target.position.set(0, 0, 6);
        this.escena.add(sol, sol.target);

        // Césped con franjas de podadora (perpendiculares al arco) y una viñeta suave
        const cesped = this.textura(1024, 1024, (c, w, h) => {
            const n = 14;
            for (let i = 0; i < n; i++) {
                c.fillStyle = i % 2 === 0 ? '#1f7d53' : '#196a46';
                c.fillRect(0, (i / n) * h, w, h / n + 1);
            }
            for (let i = 0; i < 6000; i++) { // grano del pasto
                c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},0.05)`;
                c.fillRect(Math.random() * w, Math.random() * h, 2, 2);
            }
        });
        const suelo = new T.Mesh(new T.PlaneGeometry(80, 70), new T.MeshStandardMaterial({ map: cesped, roughness: 0.95 }));
        suelo.rotation.x = -Math.PI / 2;
        suelo.position.set(0, 0, 12);
        suelo.receiveShadow = true;
        this.escena.add(suelo);

        // Líneas: de gol, área grande, área chica, punto penal y medialuna
        const blanco = new T.MeshBasicMaterial({ color: '#f4f7ff' });
        const linea = (x0, z0, x1, z1) => {
            const largo = Math.hypot(x1 - x0, z1 - z0);
            const m = new T.Mesh(new T.PlaneGeometry(0.12, largo), blanco);
            m.rotation.x = -Math.PI / 2;
            m.rotation.z = -Math.atan2(x1 - x0, z1 - z0);
            m.position.set((x0 + x1) / 2, 0.012, (z0 + z1) / 2);
            this.escena.add(m);
        };
        linea(-40, 0, 40, 0);
        linea(-20.16, 0, -20.16, 16.5); linea(20.16, 0, 20.16, 16.5); linea(-20.16, 16.5, 20.16, 16.5);
        linea(-9.16, 0, -9.16, 5.5); linea(9.16, 0, 9.16, 5.5); linea(-9.16, 5.5, 9.16, 5.5);
        const punto = new T.Mesh(new T.CircleGeometry(0.13, 24), blanco);
        punto.rotation.x = -Math.PI / 2; punto.position.set(0, 0.013, PUNTO);
        this.escena.add(punto);
        const arco = new T.Mesh(new T.RingGeometry(9.09, 9.21, 48, 1, 3.787, 1.851), blanco);
        arco.rotation.x = -Math.PI / 2; arco.position.set(0, 0.012, PUNTO);
        this.escena.add(arco);

        // Valla LED con la marca del canal (no recibe luz: brilla sola)
        const led = this.textura(2048, 64, (c, w, h) => {
            c.fillStyle = '#0B1430'; c.fillRect(0, 0, w, h);
            c.font = `900 ${h * 0.66}px 'Arial Black', Arial, sans-serif`;
            c.textBaseline = 'middle';
            const paso = c.measureText(this.canalNombre).width + 120;
            for (let x = 30, i = 0; x < w; x += paso, i++) {
                c.fillStyle = i % 2 === 0 ? '#FF8A3D' : '#EEF4FF';
                c.fillText(this.canalNombre, x, h / 2 + 2);
            }
        });
        led.wrapS = T.RepeatWrapping; led.repeat.set(2, 1);
        const valla = new T.Mesh(new T.PlaneGeometry(60, 0.9), new T.MeshBasicMaterial({ map: led }));
        valla.position.set(0, 0.45, -4.5);
        this.escena.add(valla);

        // Tribuna detrás del arco (inclinada) con público difuso, y laterales
        const publico = this.textura(2048, 512, (c, w, h) => {
            const g = c.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, '#0a1430'); g.addColorStop(1, '#1b2b4d');
            c.fillStyle = g; c.fillRect(0, 0, w, h);
            const colores = ['#EEF4FF', '#FF8A3D', '#3D8BFF', '#FFD166', '#9AA5B8', '#22C55E'];
            // Gente chica y apretada (cabeza + hombros), más oscura arriba: se lee como público y no como manchas
            for (let i = 0; i < 16000; i++) {
                const y = Math.random() * h;
                c.globalAlpha = (0.18 + Math.random() * 0.4) * (0.45 + 0.55 * y / h);
                c.fillStyle = colores[Math.floor(Math.random() * colores.length)];
                const x = Math.random() * w, r = 1.1 + (y / h) * 1.3;
                c.fillRect(x - r, y, r * 2, r * 1.6);
                c.beginPath(); c.arc(x, y - r * 0.6, r * 0.7, 0, Math.PI * 2); c.fill();
            }
            c.globalAlpha = 1;
        });
        publico.wrapS = T.RepeatWrapping;
        publico.repeat.set(2, 1);
        const matTribuna = new T.MeshLambertMaterial({ map: publico });
        const fondo = new T.Mesh(new T.PlaneGeometry(110, 22), matTribuna);
        fondo.position.set(0, 9, -14); fondo.rotation.x = -0.45;
        this.escena.add(fondo);
        [-1, 1].forEach(lado => {
            const t2 = publico.clone(); t2.needsUpdate = true;
            const lat = new T.Mesh(new T.PlaneGeometry(70, 22), new T.MeshLambertMaterial({ map: t2 }));
            lat.position.set(lado * 42, 9, 14); lat.rotation.y = -lado * Math.PI / 2; lat.rotateX(-0.45);
            this.escena.add(lat);
        });

        // Torres de luz: brillo aditivo (no son luces reales: no cuestan)
        const brillo = this.textura(128, 128, (c, w) => {
            const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
            g.addColorStop(0, 'rgba(255,252,235,1)'); g.addColorStop(0.25, 'rgba(255,250,225,0.55)'); g.addColorStop(1, 'rgba(255,250,225,0)');
            c.fillStyle = g; c.fillRect(0, 0, w, w);
        });
        const matBrillo = new T.SpriteMaterial({ map: brillo, blending: T.AdditiveBlending, depthWrite: false, fog: false });
        [-30, -10, 10, 30].forEach(x => {
            const s = new T.Sprite(matBrillo); s.position.set(x, 19, -16); s.scale.set(9, 9, 1);
            this.escena.add(s);
        });
    }

    armarArco() {
        const T = this.T;
        const matPalo = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 });
        const r = 0.06;
        const palo = (alto, x) => {
            const m = new T.Mesh(new T.CylinderGeometry(r, r, alto, 16), matPalo);
            m.position.set(x, alto / 2, 0); m.castShadow = true;
            this.escena.add(m);
        };
        palo(ARCO_ALTO, -ARCO_ANCHO / 2); palo(ARCO_ALTO, ARCO_ANCHO / 2);
        const trav = new T.Mesh(new T.CylinderGeometry(r, r, ARCO_ANCHO + 2 * r, 16), matPalo);
        trav.rotation.z = Math.PI / 2; trav.position.set(0, ARCO_ALTO, 0); trav.castShadow = true;
        this.escena.add(trav);

        // Red: puntos en una malla (fondo + techo + costados) unidos con líneas; el fondo se deforma con el gol
        const paso = 0.16;
        const nx = Math.round(ARCO_ANCHO / paso), ny = Math.round(ARCO_ALTO / paso), nz = Math.round(ARCO_FONDO / paso);
        const puntos = []; // { base: Vector3, fondo: bool }
        const idx = {};
        const agregar = (clave, x, y, z, esFondo) => {
            idx[clave] = puntos.length;
            puntos.push({ base: new T.Vector3(x, y, z), fondo: esFondo });
        };
        const altoFondo = (y) => y * 0.82; // el fondo es un poco más bajo (techo inclinado)
        for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
            agregar(`f${i},${j}`, -ARCO_ANCHO / 2 + i * paso * (ARCO_ANCHO / (nx * paso)), altoFondo(j * ARCO_ALTO / ny), -ARCO_FONDO, true);
        }
        for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
            const z = -k * ARCO_FONDO / nz;
            agregar(`t${i},${k}`, -ARCO_ANCHO / 2 + i * ARCO_ANCHO / nx, lerp(ARCO_ALTO, altoFondo(ARCO_ALTO), k / nz), z, false);
        }
        [-1, 1].forEach(lado => {
            for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) {
                const z = -k * ARCO_FONDO / nz;
                const techo = lerp(ARCO_ALTO, altoFondo(ARCO_ALTO), k / nz);
                agregar(`l${lado},${k},${j}`, lado * ARCO_ANCHO / 2, j * techo / ny, z, false);
            }
        });
        const pares = [];
        const unir = (a, b) => { if (a !== undefined && b !== undefined) pares.push(a, b); };
        for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { unir(idx[`f${i},${j}`], idx[`f${i + 1},${j}`]); unir(idx[`f${i},${j}`], idx[`f${i},${j + 1}`]); }
        for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) { unir(idx[`t${i},${k}`], idx[`t${i + 1},${k}`]); unir(idx[`t${i},${k}`], idx[`t${i},${k + 1}`]); }
        [-1, 1].forEach(l => { for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) { unir(idx[`l${l},${k},${j}`], idx[`l${l},${k + 1},${j}`]); unir(idx[`l${l},${k},${j}`], idx[`l${l},${k},${j + 1}`]); } });

        this.redPuntos = puntos;
        this.redPares = pares;
        const pos = new Float32Array(pares.length * 3);
        this.redGeo = new T.BufferGeometry();
        this.redGeo.setAttribute('position', new T.BufferAttribute(pos, 3));
        const red = new T.LineSegments(this.redGeo, new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 }));
        this.escena.add(red);
        this.reiniciarRed();
    }

    /** Escribe la red con un empuje opcional del balón (impacto en x,y; cuánto se hunde hacia atrás) */
    escribirRed(impacto = null, hundir = 0) {
        const pos = this.redGeo.attributes.position.array;
        this.redPares.forEach((p, n) => {
            const b = this.redPuntos[p].base;
            let z = b.z;
            if (impacto && this.redPuntos[p].fondo) {
                const d2 = (b.x - impacto.x) ** 2 + (b.y - impacto.y) ** 2;
                z -= hundir * Math.exp(-d2 / 0.35);
            }
            pos[n * 3] = b.x; pos[n * 3 + 1] = b.y; pos[n * 3 + 2] = z;
        });
        this.redGeo.attributes.position.needsUpdate = true;
    }

    reiniciarRed() { this.escribirRed(); this.redMovida = false; }

    crearBalon() {
        const T = this.T;
        const tx = this.textura(512, 256, (c, w, h) => {
            c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
            c.fillStyle = '#1c1c1c';
            for (let i = 0; i < 12; i++) { // parches tipo pentágono repartidos
                const x = ((i % 6) + (i < 6 ? 0.25 : 0.75)) * w / 6, y = (i < 6 ? 0.3 : 0.72) * h;
                c.beginPath();
                for (let k = 0; k < 5; k++) {
                    const a = -Math.PI / 2 + k * 2 * Math.PI / 5;
                    c.lineTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22);
                }
                c.closePath(); c.fill();
            }
        });
        const m = new T.Mesh(new T.SphereGeometry(RADIO_BALON, 32, 16), new T.MeshStandardMaterial({ map: tx, roughness: 0.45 }));
        m.castShadow = true;
        return m;
    }

    // ─────────────────────────── Jugador genérico ───────────────────────────

    /**
     * Figura de ~1.8 m mirando hacia −z, con los pies en el origen. Articulaciones como grupos
     * (cadera, hombros, codos, rodillas) para animarla por código. Más detalle que la primera
     * versión: torso con forma, camiseta con textura (costados, escudo y dorsal pintado en la tela),
     * cuello y puños, short que sigue a las piernas, medias con banda, botines con suela y cara.
     */
    crearJugador(camiseta, short, dorsal, arquero) {
        const T = this.T;
        const clara = luminancia(camiseta) > 0.6;
        const ribete = clara ? '#1A3A6B' : '#ffffff';
        const mat = (color, rough = 0.75) => new T.MeshStandardMaterial({ color, roughness: rough });
        const mCam = new T.MeshStandardMaterial({ map: this.texturaCamiseta(camiseta, ribete, dorsal, clara), roughness: 0.82, side: T.DoubleSide });
        const mManga = mat(mezclar(camiseta, '#000000', 0.04), 0.82), mRibete = mat(ribete, 0.7);
        const mShort = mat(short, 0.78), mFranja = mat(camiseta, 0.8);
        const mPiel = mat(PIEL, 0.55), mPielOsc = mat('#A9744A', 0.6);
        const mMedia = mat(arquero ? camiseta : '#f2f2f2', 0.85), mBanda = mat(arquero ? '#ffffff' : camiseta, 0.8);
        const mBotin = mat('#151515', 0.35), mSuela = mat('#e6e6e6', 0.6), mPelo = mat('#1E1610', 0.95), mOjo = mat('#0d0d0d', 0.25);
        const malla = (geo, m, x = 0, y = 0, z = 0) => {
            const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; return o;
        };
        const raiz = new T.Group();
        const cuerpo = new T.Group(); cuerpo.position.y = 0.95; raiz.add(cuerpo); // cadera

        // ── Torso: perfil girado (cintura angosta, pecho y espalda más anchos, hombros redondeados) ──
        const torso = new T.Group(); cuerpo.add(torso);
        const perfil = [[0, 0.02], [0.158, 0.02], [0.163, 0.1], [0.155, 0.2], [0.168, 0.32], [0.188, 0.43], [0.186, 0.5], [0.155, 0.565], [0.085, 0.6], [0, 0.605]]
            .map(([r, y]) => new T.Vector2(r, y));
        // phiStart = π: la costura de la textura queda adelante (bajo el cuello) y el centro (u = 0.5) en la espalda
        const pecho = malla(new T.LatheGeometry(perfil, 36, Math.PI, Math.PI * 2), mCam);
        pecho.scale.set(1.3, 1, 0.74); torso.add(pecho);
        const cuello = malla(new T.TorusGeometry(0.068, 0.016, 8, 24), mRibete, 0, 0.592, 0);
        cuello.rotation.x = Math.PI / 2; cuello.scale.set(1, 0.85, 1); torso.add(cuello);
        torso.add(malla(new T.CylinderGeometry(0.05, 0.056, 0.12, 12), mPielOsc, 0, 0.64, 0));

        // ── Cabeza: cráneo, mentón, orejas, nariz, ojos, cejas y pelo ──
        const cabeza = new T.Group(); cabeza.position.y = 0.8; torso.add(cabeza);
        const craneo = malla(new T.SphereGeometry(0.112, 24, 18), mPiel); craneo.scale.set(0.93, 1.05, 1); cabeza.add(craneo);
        const menton = malla(new T.SphereGeometry(0.075, 16, 12), mPiel, 0, -0.055, -0.03); menton.scale.set(1, 0.85, 1); cabeza.add(menton);
        [-1, 1].forEach(l => {
            const oreja = malla(new T.SphereGeometry(0.026, 10, 8), mPiel, l * 0.102, 0, 0.005); oreja.scale.set(0.5, 1, 0.8); cabeza.add(oreja);
            cabeza.add(malla(new T.SphereGeometry(0.013, 10, 8), mOjo, l * 0.037, 0.016, -0.1));
            const ceja = malla(new T.BoxGeometry(0.036, 0.008, 0.012), mPelo, l * 0.037, 0.043, -0.102); ceja.rotation.z = -l * 0.12; cabeza.add(ceja);
        });
        const nariz = malla(new T.ConeGeometry(0.016, 0.045, 8), mPielOsc, 0, -0.008, -0.112); nariz.rotation.x = -Math.PI / 2; cabeza.add(nariz);
        const pelo = malla(new T.SphereGeometry(0.121, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), mPelo, 0, 0.01, 0.008);
        pelo.scale.set(0.96, 1.08, 1.04); cabeza.add(pelo);
        const nuca = malla(new T.SphereGeometry(0.116, 20, 12, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.3, Math.PI * 0.45), mPelo, 0, 0.005, 0.01);
        nuca.rotation.y = Math.PI; nuca.scale.set(0.95, 1.05, 1.02); cabeza.add(nuca); // cubre la nuca (se ve desde atrás)

        // ── Brazos: hombro redondo → manga con puño → brazo → codo → antebrazo → mano / guante ──
        const brazo = (lado) => {
            const hombro = new T.Group(); hombro.position.set(lado * 0.225, 0.52, 0); torso.add(hombro);
            hombro.add(malla(new T.SphereGeometry(0.066, 16, 12), mManga));
            hombro.add(malla(new T.CylinderGeometry(0.066, 0.06, 0.17, 14), mManga, 0, -0.085, 0));
            const puno = malla(new T.TorusGeometry(0.059, 0.01, 6, 18), mRibete, 0, -0.168, 0); puno.rotation.x = Math.PI / 2; hombro.add(puno);
            hombro.add(malla(new T.CylinderGeometry(0.05, 0.044, 0.3, 12), arquero ? mManga : mPiel, 0, -0.15, 0));
            const codo = new T.Group(); codo.position.y = -0.3; hombro.add(codo);
            codo.add(malla(new T.SphereGeometry(0.045, 12, 10), arquero ? mManga : mPiel));
            codo.add(malla(new T.CylinderGeometry(0.043, 0.034, 0.26, 12), arquero ? mManga : mPiel, 0, -0.13, 0));
            if (arquero) { // guante grande con puño
                codo.add(malla(new T.CylinderGeometry(0.05, 0.05, 0.06, 12), mat('#22C55E', 0.5), 0, -0.27, 0));
                const guante = malla(new T.BoxGeometry(0.115, 0.15, 0.065), mat('#ffffff', 0.5), 0, -0.36, 0);
                codo.add(guante);
                codo.add(malla(new T.CapsuleGeometry(0.022, 0.05, 4, 8), mat('#ffffff', 0.5), -lado * 0.065, -0.34, -0.01));
            } else { // mano: palma + pulgar
                codo.add(malla(new T.BoxGeometry(0.06, 0.085, 0.032), mPiel, 0, -0.305, 0));
                const pulgar = malla(new T.CapsuleGeometry(0.012, 0.03, 4, 8), mPiel, -lado * 0.034, -0.29, -0.008);
                pulgar.rotation.z = lado * 0.5; codo.add(pulgar);
            }
            return { hombro, codo };
        };
        // ── Short (cintura) y piernas: pernera que sigue al muslo → muslo → rodilla → media con banda → botín ──
        const cintura = malla(new T.CylinderGeometry(0.205, 0.215, 0.12, 20), mShort, 0, 0.02, 0); cintura.scale.z = 0.74; cuerpo.add(cintura);
        const pierna = (lado) => {
            const cadera = new T.Group(); cadera.position.set(lado * 0.105, -0.04, 0); cuerpo.add(cadera);
            cadera.add(malla(new T.CylinderGeometry(0.108, 0.118, 0.22, 16), mShort, 0, -0.08, 0));
            const ruedo = malla(new T.TorusGeometry(0.117, 0.009, 6, 20), mFranja, 0, -0.185, 0); // ribete del short
            ruedo.rotation.x = Math.PI / 2; cadera.add(ruedo);
            cadera.add(malla(new T.CapsuleGeometry(0.068, 0.28, 4, 12), mPiel, 0, -0.24, 0));
            const rodilla = new T.Group(); rodilla.position.y = -0.44; cadera.add(rodilla);
            rodilla.add(malla(new T.SphereGeometry(0.056, 12, 10), mPiel));
            rodilla.add(malla(new T.CylinderGeometry(0.058, 0.045, 0.16, 12), mPiel, 0, -0.07, 0)); // pantorrilla
            rodilla.add(malla(new T.CylinderGeometry(0.057, 0.043, 0.28, 12), mMedia, 0, -0.24, 0));
            const banda = malla(new T.TorusGeometry(0.056, 0.01, 6, 16), mBanda, 0, -0.12, 0); banda.rotation.x = Math.PI / 2; rodilla.add(banda);
            // Botín: capellada redondeada + suela clara + franja
            const pie = new T.Group(); pie.position.set(0, -0.415, -0.035); rodilla.add(pie);
            const capellada = malla(new T.CapsuleGeometry(0.044, 0.15, 4, 12), mBotin); capellada.rotation.x = Math.PI / 2; capellada.scale.set(1.1, 1, 0.85); pie.add(capellada);
            pie.add(malla(new T.BoxGeometry(0.095, 0.018, 0.25), mSuela, 0, -0.038, 0));
            pie.add(malla(new T.BoxGeometry(0.004, 0.022, 0.12), mat('#ffffff', 0.5), lado * 0.049, 0, 0.01));
            return { cadera, rodilla };
        };
        return {
            raiz, cuerpo, torso, cabeza,
            brazoI: brazo(-1), brazoD: brazo(1), piernaI: pierna(-1), piernaD: pierna(1)
        };
    }

    /** Tela de la camiseta: degradado, costados más oscuros, ruedo, escudo y el dorsal en la espalda */
    texturaCamiseta(camiseta, ribete, dorsal, clara) {
        return this.textura(512, 512, (c, w, h) => {
            const g = c.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, mezclar(camiseta, '#ffffff', 0.08)); g.addColorStop(1, mezclar(camiseta, '#000000', 0.14));
            c.fillStyle = g; c.fillRect(0, 0, w, h);
            // Costados (u = 0.25 y 0.75) más oscuros, con borde suave
            [0.25, 0.75].forEach(u => {
                const gx = c.createLinearGradient(u * w - 40, 0, u * w + 40, 0);
                gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.5, 'rgba(0,0,0,0.2)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
                c.fillStyle = gx; c.fillRect(u * w - 40, 0, 80, h);
            });
            // Pliegues sutiles de la tela
            c.strokeStyle = 'rgba(0,0,0,0.06)'; c.lineWidth = 3;
            for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(60 + i * 60, h); c.quadraticCurveTo(80 + i * 60, h * 0.6, 50 + i * 62, h * 0.35); c.stroke(); }
            // Ruedo
            c.fillStyle = ribete; c.globalAlpha = 0.85; c.fillRect(0, h - 10, w, 10); c.globalAlpha = 1;
            // Escudo genérico en el pecho (adelante: cerca de u = 0.92)
            c.fillStyle = ribete;
            c.beginPath(); c.moveTo(470, 120); c.lineTo(490, 126); c.lineTo(488, 150); c.lineTo(470, 162); c.lineTo(452, 150); c.lineTo(450, 126); c.closePath(); c.fill();
            // Dorsal en la espalda (u = 0.5), angosto para que no se deforme en la curva
            if (dorsal) {
                c.save();
                c.translate(w / 2, h * 0.37);
                c.scale(0.55, 1);
                c.font = `900 ${dorsal.length >= 3 ? 120 : 150}px 'Arial Black', Arial, sans-serif`;
                c.textAlign = 'center'; c.textBaseline = 'middle';
                c.lineJoin = 'round'; c.lineWidth = 14;
                c.strokeStyle = clara ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.6)';
                c.strokeText(dorsal, 0, 0);
                c.fillStyle = clara ? '#0B1C3D' : '#ffffff';
                c.fillText(dorsal, 0, 0);
                c.restore();
            }
        });
    }

    /** Postura neutra (todas las articulaciones a cero) */
    neutra(j) {
        [j.brazoI, j.brazoD].forEach(b => { b.hombro.rotation.set(0, 0, 0); b.codo.rotation.set(0, 0, 0); });
        [j.piernaI, j.piernaD].forEach(p => { p.cadera.rotation.set(0, 0, 0); p.rodilla.rotation.set(0, 0, 0); });
        j.cuerpo.rotation.set(0, 0, 0); j.torso.rotation.set(0, 0, 0); j.cabeza.rotation.set(0, 0, 0);
        j.cuerpo.position.y = 0.95;
    }

    // ─────────────────────────── Animación ───────────────────────────

    animarPateador(v, t) {
        const P = this.pateador, T = PenalTiempos;
        this.neutra(P);
        // Quieto detrás del balón (a la izquierda), corre y planta el pie al lado del balón
        const e = clamp((t - T.CARRERA) / (T.PATEA - T.CARRERA), 0, 1);
        const ee = EASE_IN(e);
        P.raiz.position.set(lerp(-1.7, -0.42, ee), 0, lerp(PUNTO + 2.8, PUNTO + 0.3, ee));
        P.raiz.rotation.y = lerp(-0.55, -0.15, ee); // carrera en diagonal (mirando hacia el balón, a su derecha)
        const corriendo = e > 0.01 && e < 0.99;
        if (t < T.CARRERA) { // respira: los hombros suben y bajan
            P.torso.rotation.x = 0.04 * Math.sin(t / 300);
            P.brazoI.hombro.rotation.z = -0.12; P.brazoD.hombro.rotation.z = 0.12;
        } else if (corriendo) { // zancada
            const f = Math.sin(t / 70);
            P.piernaI.cadera.rotation.x = 0.75 * f; P.piernaD.cadera.rotation.x = -0.75 * f;
            P.piernaI.rodilla.rotation.x = -0.9 * Math.max(0, -f); P.piernaD.rodilla.rotation.x = -0.9 * Math.max(0, f);
            P.brazoI.hombro.rotation.x = -0.7 * f; P.brazoD.hombro.rotation.x = 0.7 * f;
            P.brazoI.codo.rotation.x = 0.9; P.brazoD.codo.rotation.x = 0.9;
            P.torso.rotation.x = 0.18;
            P.cuerpo.rotation.y = 0.12 * f;      // la cadera gira con cada paso
            P.torso.rotation.y = -0.22 * f;      // y el torso contrarresta
            P.cabeza.rotation.y = 0.1 * f;
            P.cuerpo.position.y = 0.95 + 0.05 * Math.abs(f);
        }
        if (t >= T.PATEA - 120 && t < T.RESULTADO + 300) { // remate con la derecha
            const k = clamp((t - (T.PATEA - 120)) / 420, 0, 1);
            const atras = k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7;
            P.piernaD.cadera.rotation.x = lerp(-0.9, 1.35, EASE_OUT(clamp((k - 0.2) / 0.8, 0, 1))) * (k < 0.2 ? atras : 1);
            P.piernaD.rodilla.rotation.x = -1.2 * atras;
            P.piernaI.rodilla.rotation.x = -0.25;
            P.brazoI.hombro.rotation.z = -1.25; P.brazoD.hombro.rotation.z = 0.5;   // brazos para equilibrar
            P.brazoI.hombro.rotation.x = -0.4; P.brazoD.hombro.rotation.x = 0.5;
            P.brazoI.codo.rotation.x = 0.5;
            P.torso.rotation.x = -0.2 * atras - 0.08;                             // se echa hacia atrás al rematar
            P.torso.rotation.y = 0.25 * (1 - atras);
            P.cuerpo.rotation.z = 0.08;
        }
        if (t > T.RESULTADO + 150) {
            this.neutra(P);
            if (v.resultado === ResultadoTiro.GOL) { // brazos arriba y salta
                const s = Math.abs(Math.sin((t - T.RESULTADO) / 180));
                P.brazoI.hombro.rotation.z = -2.7; P.brazoD.hombro.rotation.z = 2.7;
                P.cuerpo.position.y = 0.95 + 0.12 * s;
                P.raiz.rotation.y = lerp(P.raiz.rotation.y, Math.PI * 0.85, clamp((t - T.RESULTADO - 150) / 700, 0, 1)); // gira hacia la cámara
            } else if (t > T.RESULTADO + 250) { // manos a la cabeza
                P.brazoI.hombro.rotation.set(0, 0, -2.4); P.brazoD.hombro.rotation.set(0, 0, 2.4);
                P.brazoI.codo.rotation.z = -1.9; P.brazoD.codo.rotation.z = 1.9;
                P.cabeza.rotation.x = 0.35;
            }
        }
    }

    animarArquero(v, t) {
        const A = this.arquero, T = PenalTiempos;
        this.neutra(A);
        // Espera: rodillas flexionadas, brazos abiertos, se mueve en la línea
        A.piernaI.cadera.rotation.x = 0.35; A.piernaD.cadera.rotation.x = 0.35;
        A.piernaI.rodilla.rotation.x = -0.6; A.piernaD.rodilla.rotation.x = -0.6;
        A.cuerpo.position.y = 0.86;
        A.torso.rotation.x = 0.2;
        A.brazoI.hombro.rotation.z = -0.7; A.brazoD.hombro.rotation.z = 0.7;
        A.brazoI.codo.rotation.z = -0.4; A.brazoD.codo.rotation.z = 0.4;
        const desde = T.PATEA + 280; // se tira cuando el balón ya viene
        let x = 0.45 * Math.sin(Math.min(t, desde) / 260);
        let y = 0, giro = 0;
        if (t >= desde) {
            const e = EASE_OUT(clamp((t - desde) / 540, 0, 1));
            A.brazoI.hombro.rotation.z = -2.8; A.brazoD.hombro.rotation.z = 2.8;
            A.brazoI.codo.rotation.z = 0; A.brazoD.codo.rotation.z = 0;
            A.piernaI.cadera.rotation.x = 0.1; A.piernaD.cadera.rotation.x = 0.1;
            A.piernaI.rodilla.rotation.x = -0.15; A.piernaD.rodilla.rotation.x = -0.15;
            if (v.ladoArquero === 0) y = 0.55 * Math.sin(Math.PI * e); // salta en el centro
            else {
                x += v.ladoArquero * 2.3 * e;
                y = 0.55 * Math.sin(Math.PI * Math.min(1, e * 1.1)) + 0.15 * e;
                giro = v.ladoArquero * 1.35 * e; // positivo: el arquero está girado 180° (mira al pateador)
            }
        }
        A.raiz.position.set(x, y, 0.35);
        A.raiz.rotation.z = giro;
    }

    // ─────────────────────────── Balón ───────────────────────────

    objetivo(v) {
        const alto = v.alto ? 1.85 : 0.6;
        if (v.resultado === ResultadoTiro.GOL) return { x: v.ladoTiro * 2.7, y: alto, z: -0.15 };
        if (v.resultado === ResultadoTiro.ATAJO) return { x: v.ladoTiro * 2.3, y: v.ladoTiro === 0 ? 1.1 : alto * 0.8, z: 0.45 };
        if (v.ladoTiro === 0) return { x: 0.6, y: ARCO_ALTO + 0.9, z: 0 }; // por encima del travesaño
        return { x: v.ladoTiro * (ARCO_ANCHO / 2 + 1.1), y: 1.3, z: 0 };
    }

    posBalon(v, t) {
        const T = PenalTiempos;
        const ini = { x: 0, y: RADIO_BALON, z: PUNTO };
        if (t < T.PATEA) return ini;
        const o = this.objetivo(v);
        const a = clamp((t - T.PATEA) / (T.RESULTADO - T.PATEA), 0, 1);
        const e = EASE_OUT(a);
        const p = { x: lerp(ini.x, o.x, e), y: lerp(ini.y, o.y, e) + 0.5 * Math.sin(Math.PI * e), z: lerp(ini.z, o.z, e) };
        if (t > T.RESULTADO) {
            const g = EASE_OUT(clamp((t - T.RESULTADO) / 900, 0, 1));
            if (v.resultado === ResultadoTiro.GOL) { // entra hasta la red y cae
                p.z = lerp(o.z, -ARCO_FONDO + 0.25, clamp(g * 2, 0, 1));
                p.y = Math.max(RADIO_BALON, lerp(o.y, RADIO_BALON, g) + 0.25 * Math.sin(Math.PI * clamp(g * 2, 0, 1)));
            } else if (v.resultado === ResultadoTiro.ATAJO) { // rebota hacia un costado y hacia la cámara
                const lado = v.ladoArquero === 0 ? 1 : v.ladoArquero;
                p.x = lerp(o.x, lado * 6, g); p.z = lerp(o.z, 6.5, g);
                p.y = Math.max(RADIO_BALON, lerp(o.y, RADIO_BALON, g) + 1.4 * Math.sin(Math.PI * g));
            } else { // sigue de largo hacia la tribuna
                p.x = o.x + (o.x === 0 ? 0 : Math.sign(o.x)) * 3 * g; p.z = lerp(o.z, -9, g); p.y = o.y + 2.5 * g;
            }
        }
        return p;
    }

    /** Gol: la red se hunde donde pega el balón y vuelve (vibra) */
    animarRed(v, t, b) {
        if (v.resultado !== ResultadoTiro.GOL || t < PenalTiempos.RESULTADO) {
            if (this.redMovida) this.reiniciarRed();
            return;
        }
        const f = (t - PenalTiempos.RESULTADO) / 1000;
        if (f > 1.2) { if (this.redMovida) this.reiniciarRed(); return; }
        const o = this.objetivo(v);
        const hundir = 0.75 * Math.exp(-3 * f) * Math.cos(f * 11) + 0.25 * Math.exp(-2 * f);
        this.escribirRed({ x: o.x, y: o.y }, Math.max(0, hundir));
        this.redMovida = true;
    }

    // ─────────────────────────── Cámara ───────────────────────────

    /**
     * Detrás del pateador mirando al arco; en la carrera se acerca un poco; con el disparo sigue al balón
     * acercándose; lo acompaña un momento después de llegar y vuelve al plano general.
     */
    moverCamara(v, t, b) {
        const T = PenalTiempos;
        // Detrás y apenas a la izquierda del pateador (como la vista plana: él en primer plano, el arco al fondo)
        const general = { px: -1.1, py: 2.0, pz: PUNTO + 6.6, lx: 0.2, ly: 1.15, lz: 0 };
        const previa = EASE_IN_OUT(clamp((t - T.CARRERA) / (T.PATEA - T.CARRERA), 0, 1));
        const c0 = {
            px: lerp(general.px, -0.5, previa), py: lerp(general.py, 1.85, previa), pz: lerp(general.pz, PUNTO + 5.2, previa),
            lx: lerp(general.lx, 0.1, previa), ly: lerp(general.ly, 1.05, previa), lz: 0
        };
        // Sigue al balón sin perder el arco: no mira más allá de la tribuna baja ni más arriba de ~3 m
        const fx = clamp(b.x, -4.8, 4.8), fy = Math.min(b.y, 2.8), fz = Math.max(b.z, -1);
        const siguiendo = { px: fx * 0.45 + 0.3, py: Math.max(1.3, fy + 0.8), pz: fz + 7.2, lx: fx, ly: fy, lz: fz };
        let c;
        if (t < T.PATEA) c = c0;
        else if (t < T.RESULTADO) {
            const e = EASE_IN_OUT(clamp((t - T.PATEA) / (T.RESULTADO - T.PATEA), 0, 1));
            c = {}; for (const k in c0) c[k] = lerp(c0[k], siguiendo[k], e);
        } else if (t < T.RESULTADO + T.SIGUE) c = siguiendo;
        else {
            const e = EASE_IN_OUT(clamp((t - T.RESULTADO - T.SIGUE) / T.VUELVE, 0, 1));
            c = {}; for (const k in general) c[k] = lerp(siguiendo[k], general[k], e);
        }
        this.camara.position.set(c.px, c.py, c.pz);
        this.camara.lookAt(c.lx, c.ly, c.lz);
    }
}
