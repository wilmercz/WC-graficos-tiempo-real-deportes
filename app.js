/**
 * ═══════════════════════════════════════════════════════════════════════════
 * APP.JS - Punto de entrada principal
 * ═══════════════════════════════════════════════════════════════════════════
 */

// 1. IMPORTAR MÓDULOS
// Importar configuración (ajusta la ruta si es necesario)
import { firebaseConfig, FIREBASE_PATH } from './config/firebase-config.js';

import ConfigManager from './modules/config-manager.js';
import ScaleManager from './modules/scale-manager.js';
import PanelController from './modules/panel-controller.js';
import PanelLogos from './modules/panel-logos.js';
import PanelMarcador from './modules/panel-marcador.js';
import PanelMarcadorBasquet from './modules/panel-marcador-basquet.js';
import PenalesLocal from './modules/penales-local.js'; // tanda con escudos (mismo diseño que marcador_local.html)
import PanelGol from './modules/panel-gol.js'; // franja de GOL: apagada desde el 14/12 (el gol se festeja en el marcador)
import EscudosMarcadorLocal from './modules/escudos-marcador-local.js';
import GolLocal from './modules/gol-local.js';
import PanelTercios from './modules/panel-tercios.js';
import './modules/tercios-local.js'; // diseño de tercios aprobado 14/12 (cambia cómo PanelTercios dibuja)
import PanelCambio from './modules/panel-cambio.js'; // placa vieja: apagada desde el 14/12
import CambioLocal from './modules/cambio-local.js';
import { fuenteCambiosWeb } from './modules/cambio-web.js';
import PanelPublicidad from './modules/panel-publicidad.js';
import PanelPortada from './modules/panel-portada.js';
import PanelTactica from './modules/panel-tactica.js';
import PanelTablaPosiciones from './modules/panel-tabla-posiciones.js';
import PanelComparativa from './modules/panel-comparativa.js';
import AudioManager from './modules/audio-manager.js'; // Tu nuevo módulo de audio
import PanelResumenFinal from './modules/panel-resumen-final.js';
import { WebRTCManager } from './modules/webrtc-manager.js'; // 💡 1. IMPORTAR EL MÓDULO
import PanelRedes from './modules/panel-redes.js';
import PanelAlineacion from './modules/panel-alineacion.js';
import PanelSimultaneo from './modules/panel-simultaneo.js';

// 2. CONFIGURACIÓN DE FIREBASE
// Inicializar Firebase
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.database();

// 3. INICIALIZAR TODO CUANDO EL DOM ESTÉ LISTO
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Iniciando ARKI Deportes Overlay...');

    // --- A. Configuración y Estilos Globales ---
    // Ruta en Firebase donde está la config (ajusta si es necesario)
    const configManager = new ConfigManager(db, FIREBASE_PATH?.CONFIGURACION_OVERLAYWEB || '/ARKI_DEPORTES/CONFIGURACION_OVERLAYWEB');
    configManager.initialize();

    // Gestor de Escala (Zoom global)
    const scaleManager = new ScaleManager(configManager);
    scaleManager.initialize();

    // --- B. Controlador de Paneles (Logos, Marcador, Penales) ---
    const panelController = new PanelController(configManager);
    panelController.initialize();

    // Panel de Logos
    const panelLogos = new PanelLogos(db);
    panelLogos.initialize();

    // Panel Portada
    const panelPortada = new PanelPortada(db);
    panelPortada.initialize();

    // Panel Táctica (Cancha Virtual)
    try {
        const panelTactica = new PanelTactica(db);
        panelTactica.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelTactica:", error);
    }

    // Panel Alineación (pantalla completa con titulares/suplentes/cuerpo técnico)
try {
    const panelAlineacion = new PanelAlineacion(db);
    panelAlineacion.initialize();
} catch (error) {
    console.error("⛔ Error fatal iniciando PanelAlineacion:", error);
}

    
    // --- C. Módulos Específicos ---
    
    let panelMarcador, panelMarcadorBasquet, panelPenales, panelTercios, panelPublicidad;

    // Marcador
    try {
        panelMarcador = new PanelMarcador(configManager, db);
        panelMarcador.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelMarcador:", error);
    }

    // Marcador Basquet (Nuevo)
    try {
        panelMarcadorBasquet = new PanelMarcadorBasquet(configManager, db);
        panelMarcadorBasquet.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelMarcadorBasquet:", error);
    }

    // Panel de Animación de Gol
    try {
        // 14/12 (aprobado): sin franja de GOL encima; el gol se festeja dentro del marcador (GolLocal).
        // Para volver a la franja: descomentar y poner 4000/4500 en el festejo de panel-marcador.js.
        // new PanelGol(db).initialize();
        new EscudosMarcadorLocal(db).initialize();
        new GolLocal().initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelGol:", error);
    }

    // Penales
    try {
        panelPenales = new PenalesLocal(db);
        panelPenales.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelPenales:", error);
    }

    // Tercios (Acciones de juego y Sonidos FX)
    try {
        panelTercios = new PanelTercios(db);
        panelTercios.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelTercios:", error);
    }

    // Sustitución (entra / sale) para el televidente
    try {
        // 14/12 (aprobado): la misma placa animada de OBS (doble/triple cambio en una sola placa)
        // new PanelCambio(db).initialize();
        new CambioLocal(fuenteCambiosWeb(db), db).initialize();
    } catch (error) {
        console.error("⛔ Error iniciando PanelCambio:", error);
    }

    // Publicidad (Lowerthirds Ads)
    try {
        console.log("👉 Intentando iniciar PanelPublicidad...");
        panelPublicidad = new PanelPublicidad(db);
        panelPublicidad.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelPublicidad:", error);
    }

    // Tabla de Posiciones
    try {
        const panelTablaPosiciones = new PanelTablaPosiciones(db);
        panelTablaPosiciones.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelTablaPosiciones:", error);
    }

    // Panel Comparativa Equipos (Head to Head)
    try {
        const panelComparativa = new PanelComparativa(db);
        panelComparativa.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelComparativa:", error);
    }

    // Panel Redes Sociales
    try {
        const panelRedes = new PanelRedes(db);
        panelRedes.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelRedes:", error);
    }

    // Panel Resumen Final
    try {
        const panelResumenFinal = new PanelResumenFinal(db);
        panelResumenFinal.initialize();
    } catch (error) {
        console.error("⛔ Error fatal iniciando PanelResumenFinal:", error);
    }

    // Marcador del partido simultáneo (PARTIDOACTUAL/SIMULTANEO)
    try {
        const panelSimultaneo = new PanelSimultaneo(db);
        panelSimultaneo.initialize();
    } catch (error) {
        console.error("⛔ Error iniciando PanelSimultaneo:", error);
    }

    // Audio Manager (Música de fondo / Cortinas)
    const audioManager = new AudioManager(db);
    audioManager.initialize();

    // WebRTC Manager (para video en vivo desde Kotlin)
    const webRTCManager = new WebRTCManager({ modules: { firebaseClient: configManager.db } }); // 💡 2. INICIALIZARLO
    webRTCManager.init();

    // --- Debugging Global (Opcional) ---
    window.appManagers = {
        configManager,
        scaleManager,
        panelController,
        panelLogos,
        panelMarcador,
        panelPenales,
        panelTercios,
        panelPublicidad
    };

    console.log('✅ Todo inicializado correctamente.');
});
