r"""
Arma las páginas locales para OBS (sin internet), cada una UN solo archivo con todo adentro (CSS + JS):
  - marcador_local.html : marcador de fútbol + animación de gol + tanda de penales (panel-marcador / panel-gol /
                          penales-local.js, diseño propio con escudos: durante la tanda, MARCADOR_PENALES, el marcador se esconde)
                          + placa de sustitución (cambio-vista.js / cambio-local.js; evento 'arki-cambio' y cambio_local_datos.js)
  - portada_local.html  : portada de fútbol a pantalla completa (panel-portada de la web)
  - marcador_basquet_local.html : marcador de básquet con cuenta regresiva (panel-marcador-basquet de la web)
  - tercios_local.html  : tercios de gol / esquina / tarjetas / jugador (panel-tercios de la web). Sus datos van
                          aparte: evento 'arki-tercio' y tercio_local_datos.js (VB.NET: EnviarTercioLocal)
  - resumen_final_local.html : resumen final a pantalla completa con escudos (resumen-final-vista.js +
                          resumen-final.css, el mismo diseño de la web). Datos aparte: evento 'arki-resumen' y resumen_final_datos.js
                          (VB.NET: FrmControl.ResumenFinalLocal.vb)
Van en la carpeta de OBS de VB.NET (por defecto D:\PGM TRANSMISION DEPORTES\TABLA_POSICIONES_PGM).
VB.NET escribe al lado marcador_local_datos.js (FrmControl.MarcadorLocal.vb): las dos páginas lo leen.

Uso:  python tools/armar_marcador_local.py "D:\PGM TRANSMISION DEPORTES\TABLA_POSICIONES_PGM"
Volver a correrlo cada vez que cambie el diseño en la web o el branding (colores).
"""
import json, os, re, sys, urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Branding (colores y escala) de la web: se copia al armar, así sin internet se ve igual que el overlay web
URL_CONFIG = 'https://futbolwc-cec45-default-rtdb.firebaseio.com/CONFIGURACION_OVERLAYWEB.json'
LOGO_PORTADA_URL = 'https://res.cloudinary.com/dm5jp6bbj/image/upload/v1773680088/LOGO_ARKI_MEDES_BLANCO_m2otas.png'
LOGO_PORTADA_LOCAL = 'logo_portada.png'

PAGINAS = {
    'marcador_local.html': {
        'titulo': 'Marcador local',
        'css': ['main.css', 'animations.css', 'panel-marcador.css', 'panel-gol.css', 'festejo-gol.css', 'escudos-marcador-local.css', 'marcador-local-tema.css', 'penales-local.css', 'cambio-local.css'],
        # Más grande que en la web (1.45): 1.7 → 1.65 → 1.58 → 1.5 (14/12). En OBS se puede cambiar con CSS personalizado.
        # Tema "placa" del marcador (marcador-local-tema.css): solo la página local.
        # Penales: diseño propio de la página local (penales-local.*; tamaño --penales-escala en OBS).
        'css_extra': ':root { --escala-principal: 1.5; }',
        'js': ['festejo-gol.js', 'fuente-local.js', 'config-manager.js', 'scale-manager.js', 'panel-marcador.js', 'panel-gol.js', 'escudos-marcador-local.js', 'penales-local.js', 'cambio-vista.js', 'cambio-local.js', 'gol-local.js'],
        'html': '<div id="panel-gol"></div>\n    <div id="panel-marcador" class="panel"></div>\n    <div id="penales-local"></div>\n    <div id="panel-cambio-local"></div>',
        # MARCADOR_PENALES lo manda VB.NET (FrmControl.PenalesTanda.vb): con la tanda sale el panel de penales
        'inicio': """const db = new FuenteLocal({ MARCADOR_FUTBOL: true });
const configManager = new ConfigManager(db, '/ARKI_DEPORTES/CONFIGURACION_OVERLAYWEB');
configManager.initialize();
new ScaleManager(configManager).initialize();
// Sin la franja de GOL encima (14/12): el gol se festeja DENTRO del marcador (gol-local.js). Para volver a la franja,
// quitar el comentario de la línea siguiente y poner 4500 en la espera del festejo (más abajo, FESTEJO_ESPERA).
// new PanelGol(db).initialize();
new PanelMarcador(configManager, db).initialize();
new EscudosMarcadorLocal(db).initialize();
new PenalesLocal(db).initialize();
new GolLocal().initialize();
// Sustituciones: datos aparte (algo de un momento), evento 'arki-cambio' y cambio_local_datos.js (VB.NET: FrmControl.CambioLocal.vb)
const dbCambios = new FuenteLocal({}, { evento: 'arki-cambio', archivo: 'cambio_local_datos.js', funcion: '__arkiCambioLocal' });
new CambioLocal(dbCambios, db).initialize();""",
    },
    'portada_local.html': {
        'titulo': 'Portada local',
        'css': ['main.css', 'animations.css', 'panel-portada.css'],
        'css_extra': '',
        'js': ['fuente-local.js', 'config-manager.js', 'scale-manager.js', 'panel-portada.js'],
        'html': '<div id="panel-portada"></div>',
        'inicio': """const db = new FuenteLocal({ MOSTRAR_PORTADA: true });
const configManager = new ConfigManager(db, '/ARKI_DEPORTES/CONFIGURACION_OVERLAYWEB');
configManager.initialize();
new ScaleManager(configManager).initialize();
new PanelPortada(db).initialize();""",
    },
    'marcador_basquet_local.html': {
        'titulo': 'Marcador de básquet local',
        'css': ['main.css', 'animations.css', 'panel-marcador-basquet.css'],
        'css_extra': '',
        'js': ['fuente-local.js', 'config-manager.js', 'scale-manager.js', 'panel-marcador-basquet.js'],
        'html': '<div id="panel-marcador-basquet" class="panel"></div>',
        'inicio': """const db = new FuenteLocal({ MARCADOR_BASQUET: true });
const configManager = new ConfigManager(db, '/ARKI_DEPORTES/CONFIGURACION_OVERLAYWEB');
configManager.initialize();
new ScaleManager(configManager).initialize();
new PanelMarcadorBasquet(configManager, db).initialize();""",
    },
    'tercios_local.html': {
        'titulo': 'Tercios locales',
        # Diseño propio de la página local (tercios-local.*): más grande y con otra animación; la web no cambia
        'css': ['main.css', 'animations.css', 'panel-tercios.css', 'tercios-local.css'],
        # 14/12: el doble de la web se veía demasiado grande → 0.75 → 0.65 (línea principal ~30 px). En OBS: --tercio-escala
        'css_extra': ':root { --tercio-escala: 0.65; }',
        'js': ['fuente-local.js', 'config-manager.js', 'scale-manager.js', 'panel-tercios.js', 'tercios-local.js'],
        'html': '<div id="panel-tercios" class="panel"></div>',
        # Fuente propia: un tercio de hace más de 15 s no se repite al abrir o recargar la página
        'inicio': """const db = new FuenteLocal({}, { evento: 'arki-tercio', archivo: 'tercio_local_datos.js', funcion: '__arkiTercioLocal', vigenciaMs: 15000 });
const configManager = new ConfigManager(db, '/ARKI_DEPORTES/CONFIGURACION_OVERLAYWEB');
configManager.initialize();
new ScaleManager(configManager).initialize();
new PanelTercios(db).initialize();""",
    },
    'resumen_final_local.html': {
        'titulo': 'Resumen final local',
        'css': ['main.css', 'resumen-final.css'],
        'css_extra': '',
        'js': ['fuente-local.js', 'config-manager.js', 'resumen-final-vista.js', 'resumen-final-local.js'],
        'html': '<div id="resumen-local"></div>',
        # La vigencia (no repetir un resumen viejo al abrir la página) la maneja resumen-final-local.js
        'inicio': """const db = new FuenteLocal({}, { evento: 'arki-resumen', archivo: 'resumen_final_datos.js', funcion: '__arkiResumenLocal' });
const configManager = new ConfigManager(db, '/ARKI_DEPORTES/CONFIGURACION_OVERLAYWEB');
configManager.initialize();
new ResumenFinalLocal(db).initialize();""",
    },
}

def leer(*p):
    return open(os.path.join(RAIZ, *p), encoding='utf-8').read()

def sin_modulo(src):
    src = re.sub(r'^\s*import\s.*?;\s*$', '', src, flags=re.M)
    src = re.sub(r'^\s*export\s+default\s+[A-Za-z_]\w*\s*;\s*$', '', src, flags=re.M)
    src = re.sub(r'^export\s+default\s+class\s', 'class ', src, flags=re.M)
    src = re.sub(r'^export\s+(function|class|const)\s', r'\1 ', src, flags=re.M)
    assert not re.search(r'^\s*(import|export)\s', src, flags=re.M), 'quedó un import/export'
    return src

def branding():
    try:
        with urllib.request.urlopen(URL_CONFIG, timeout=15) as r:
            cfg = json.load(r) or {}
        return {k: cfg[k] for k in ('COLORES', 'ESCALA_GLOBAL', 'ANIMACIONES', 'BRANDING_ACTIVO') if k in cfg}
    except Exception as e:
        print('⚠️ No se pudo leer el branding de Firebase (quedan los colores por defecto):', e)
        return None

def bajar_logo(destino):
    ruta = os.path.join(destino, LOGO_PORTADA_LOCAL)
    if os.path.exists(ruta):
        return True
    try:
        with urllib.request.urlopen(LOGO_PORTADA_URL, timeout=20) as r:
            open(ruta, 'wb').write(r.read())
        print('Logo de la portada copiado:', ruta)
        return True
    except Exception as e:
        print('⚠️ No se pudo bajar el logo de la portada (queda el link de internet):', e)
        return False

def armar(destino):
    marca = branding()
    if marca: print('Branding:', marca.get('COLORES'))
    logo_local = bajar_logo(destino)
    for nombre, pag in PAGINAS.items():
        css = '\n'.join(f'/* ── {f} ── */\n' + leer('styles', f) for f in pag['css']) + '\n' + pag['css_extra']
        js = '\n'.join(f'// ── {f} ──\n' + sin_modulo(leer('modules', f)) for f in pag['js'])
        # Marcador local: nombres 2 puntos más chicos (28 → 26 de base) para angostar las zonas de los equipos
        if nombre == 'marcador_local.html':
            assert 'const TAMANO_BASE = 28;' in js
            js = js.replace('const TAMANO_BASE = 28;', 'const TAMANO_BASE = 26;', 1)
            css = css.replace('font-size: 28px;\n    line-height: 32px;', 'font-size: 26px;\n    line-height: 32px;')
            # En básquet los puntos suben a cada rato: la animación de GOL solo en fútbol
            a = 'const huboGolEquipo1 = currentGol1 > this.lastGol1;'
            b = 'const huboGolEquipo2 = currentGol2 > this.lastGol2;'
            assert a in js and b in js
            js = js.replace(a, "const esFutbol = (data.DEPORTE || 'FUTBOL') === 'FUTBOL';\n        const huboGolEquipo1 = esFutbol && currentGol1 > this.lastGol1;", 1)
            js = js.replace(b, 'const huboGolEquipo2 = esFutbol && currentGol2 > this.lastGol2;', 1)
            # Festejo del gol en la zona: 6 s (la web 4 s) para que el nombre y ¡GOOOL! alternen varias veces (gol-local.js)
            # FESTEJO_ESPERA: sin franja de GOL el festejo empieza al instante (la web espera 4.5 s a que se vaya la franja)
            f = "document.getElementById(`goles-${eq}`),\n                    4000), 4500);"
            assert f in js
            js = js.replace(f, f.replace('4000), 4500);', '7000), 150);'), 1)
        if logo_local:
            js = js.replace(LOGO_PORTADA_URL, LOGO_PORTADA_LOCAL)
        html = f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>ARKI Deportes - {pag['titulo']} (OBS + VB.NET, sin internet)</title>
<!-- ARCHIVO GENERADO por arki-deportes-overlay/tools/armar_marcador_local.py: no editar a mano.
     OBS: Fuente de navegador → "Archivo local" → este archivo; 1920 × 1080.
     Los datos los manda VB.NET (casilla ChMarcadorHtmlLocal en Ajustes): por OBS al instante y en
     marcador_local_datos.js. Hasta que VB.NET mande un partido no se ve nada. -->
<style>
{css}
</style>
</head>
<body>
<div id="overlay-container">
    {pag['html']}
</div>
<script>
window.__ARKI_CONFIG_LOCAL = {json.dumps(marca, ensure_ascii=False)};
(function () {{
{js}
{pag['inicio']}
console.log('✅ {pag['titulo']} lista: esperando datos de VB.NET');
}})();
</script>
</body>
</html>
"""
        ruta = os.path.join(destino, nombre)
        open(ruta, 'w', encoding='utf-8', newline='\r\n').write(html)
        print('Escrito:', ruta)

if __name__ == '__main__':
    armar(sys.argv[1] if len(sys.argv) > 1 else r'D:\PGM TRANSMISION DEPORTES\TABLA_POSICIONES_PGM')
