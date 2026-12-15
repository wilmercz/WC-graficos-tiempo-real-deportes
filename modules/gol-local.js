/**
 * ═══════════════════════════════════════════════════════════════════════════
 * GOL LOCAL - Festejo del gol en la zona del equipo (marcador_local.html, tema "placa")
 * ═══════════════════════════════════════════════════════════════════════════
 * Cuando festejo-gol.js pone .festejo-zona en el nombre del equipo que anotó (en la página local, al instante: sin la franja de GOL),
 * encima de esa zona sale una capa con un balón que entra rodando y "¡GOOOL!", y se ALTERNA con el nombre
 * del equipo (giro vertical, ~0.9 s cada uno) mientras la zona late. El rival ya se apaga (festejo-gol.js).
 * La capa va aparte (no dentro del nombre): panel-marcador.js reescribe el nombre con cada foto.
 * Además: tono de la placa según el estado (.ml-por-jugarse / .ml-finalizado, perdedor apagado al finalizar).
 * Estilos: marcador-local-tema.css (.ml-gol-capa, .ml-por-jugarse, .ml-finalizado). La web y Arki Live no cambian todavía.
 */

const ML_SVG_BALON = `<svg class="ml-gol-balon" viewBox="0 0 40 40" aria-hidden="true">
  <circle cx="20" cy="20" r="18" fill="#fff"/>
  <path d="M20 12.5 L27 17.6 L24.4 25.8 H15.6 L13 17.6 Z" fill="#111"/>
  <path d="M20 12.5 V4 M27 17.6 L35 14.5 M24.4 25.8 L29.5 33 M15.6 25.8 L10.5 33 M13 17.6 L5 14.5" stroke="#111" stroke-width="2"/>
  <circle cx="20" cy="20" r="18" fill="none" stroke="rgba(0,0,0,.3)" stroke-width="1.5"/></svg>`;

export default class GolLocal {
    initialize() {
        const esperar = () => {
            const e1 = document.getElementById('equipo-1'), e2 = document.getElementById('equipo-2');
            if (!e1 || !e2) return setTimeout(esperar, 500);
            [e1, e2].forEach(el => new MutationObserver(() => this.revisar(el))
                .observe(el, { attributes: true, attributeFilter: ['class'] }));
            // Tono según el estado del partido (POR JUGARSE / FINALIZADO): clase en la placa
            const estado = document.getElementById('marcador-estado');
            if (estado) {
                const ver = () => this.tono(estado);
                new MutationObserver(ver).observe(estado, { attributes: true, attributeFilter: ['class'] });
                ['goles-1', 'goles-2'].forEach(id => {
                    const g = document.getElementById(id);
                    if (g) new MutationObserver(ver).observe(g, { childList: true, characterData: true, subtree: true });
                });
                ver();
            }
        };
        esperar();
    }

    /** .ml-por-jugarse / .ml-finalizado en la placa; al finalizar, .ml-gana-1/2 para apagar un poco al perdedor. */
    tono(estado) {
        const w = estado.closest('.marcador-wrapper');
        if (!w) return;
        const por = estado.classList.contains('por-jugarse');
        const fin = estado.classList.contains('finalizado');
        w.classList.toggle('ml-por-jugarse', por);
        w.classList.toggle('ml-finalizado', fin);
        const g1 = Number(document.getElementById('goles-1')?.textContent) || 0;
        const g2 = Number(document.getElementById('goles-2')?.textContent) || 0;
        w.classList.toggle('ml-gana-1', fin && g1 > g2);
        w.classList.toggle('ml-gana-2', fin && g2 > g1);
    }

    revisar(zona) {
        const festeja = zona.classList.contains('festejo-zona');
        if (festeja && !zona._capaGol) this.poner(zona);
        else if (!festeja && zona._capaGol) this.quitar(zona);
    }

    poner(zona) {
        const padre = zona.closest('.marcador-wrapper');
        if (!padre) return;
        padre.style.position = 'relative';
        const capa = document.createElement('div');
        capa.className = 'ml-gol-capa';
        capa.innerHTML = `${ML_SVG_BALON}<span>¡GOOOL!</span>`;
        // Encima de la zona (offset relativo al wrapper; el zoom del marcador no afecta: misma caja)
        const z = zona.getBoundingClientRect(), p = padre.getBoundingClientRect();
        const escala = padre.offsetWidth ? p.width / padre.offsetWidth : 1;
        Object.assign(capa.style, {
            left: `${(z.left - p.left) / escala}px`, top: `${(z.top - p.top) / escala}px`,
            width: `${z.width / escala}px`, height: `${z.height / escala}px`
        });
        padre.appendChild(capa);
        zona.classList.add('ml-gol-alterna');
        zona._capaGol = capa;
        // Toda la placa festeja: destello dorado del borde y un barrido de luz (styles: .ml-gol-placa)
        const placa = zona.closest('.marcador-body');
        if (placa) { placa.classList.remove('ml-gol-placa'); void placa.offsetWidth; placa.classList.add('ml-gol-placa'); }
    }

    quitar(zona) {
        const capa = zona._capaGol;
        zona._capaGol = null;
        zona.classList.remove('ml-gol-alterna');
        const placa = zona.closest('.marcador-body');
        if (placa) placa.classList.remove('ml-gol-placa');
        capa.classList.add('ml-gol-sale');
        setTimeout(() => capa.remove(), 300);
    }
}
