/**
 * CAMBIO WEB - adaptador para usar la placa de cambios de la página local (CambioLocal + CambioVista) en la web
 * overlay (aprobada el 14/12). Convierte /ARKI_DEPORTES/PARTIDOACTUAL/CAMBIOS_AIRE/{codigo} de Firebase (lo escriben
 * Arki Live y Arki Deportes) al formato de VB.NET: { CAMBIOS: [{ ID, EQUIPO, NOMBRE_EQUIPO, ENTRA_*, SALE_*, MINUTO,
 * TIMESTAMP }] }. La hora del servidor se pasa a hora local para la vigencia de 20 s.
 */
export function fuenteCambiosWeb(db) {
    let offset = 0;
    db.ref('.info/serverTimeOffset').on('value', s => { offset = s.val() || 0; });
    return {
        ref: () => ({
            on: (evento, cb) => db.ref('/ARKI_DEPORTES/PARTIDOACTUAL/CAMBIOS_AIRE').on('value', snap => {
                const v = snap.val() || {};
                const CAMBIOS = Object.keys(v).map(k => {
                    const c = v[k] || {};
                    const ts = Number(c.TIMESTAMP) || 0;
                    return Object.assign({}, c, { ID: k, TIMESTAMP: ts ? ts - offset : 0 });
                });
                cb({ val: () => ({ CAMBIOS }) });
            })
        })
    };
}
