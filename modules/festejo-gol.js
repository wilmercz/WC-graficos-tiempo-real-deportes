/**
 * FESTEJO DEL GOL EN LA ZONA DEL EQUIPO (marcador con cámara y barra de la cancha táctica).
 *
 * Para que la mirada del público sepa enseguida DE QUIÉN es el gol, además de la animación de gol y la hinchada:
 *  - la zona del equipo que anota se agranda y late unos segundos con resplandor naranja y un barrido de brillo,
 *  - la zona del rival se apaga un poco mientras dura,
 *  - la caja de goles de ese equipo da un golpe con una onda y sale un "+1" que sube.
 * Estilos: styles/festejo-gol.css.
 */

const timers = new WeakMap();

/**
 * @param {HTMLElement} zona     bloque del equipo que anota
 * @param {HTMLElement} rival    bloque del otro equipo (se atenúa)
 * @param {HTMLElement} caja     caja (o número) de goles del equipo que anota
 * @param {number} duracionMs    cuánto late la zona
 */
export function festejarEquipo(zona, rival, caja, duracionMs = 4000) {
    if (!zona) return;
    [zona, rival, caja].forEach(el => {
        if (!el) return;
        clearTimeout(timers.get(el));
        el.classList.remove('festejo-zona', 'festejo-rival', 'festejo-caja');
    });
    void zona.offsetWidth; // reinicia las animaciones si llega otro gol encima

    zona.classList.add('festejo-zona');
    if (rival) rival.classList.add('festejo-rival');
    if (caja) {
        caja.classList.add('festejo-caja');
        const mas = document.createElement('span');
        mas.className = 'festejo-mas1';
        mas.textContent = '+1';
        caja.appendChild(mas);
        setTimeout(() => mas.remove(), 1800);
    }

    const fin = () => {
        zona.classList.remove('festejo-zona');
        if (rival) rival.classList.remove('festejo-rival');
        if (caja) caja.classList.remove('festejo-caja');
    };
    timers.set(zona, setTimeout(fin, duracionMs));
}
