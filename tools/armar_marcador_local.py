"""
Arma marcador_local.html: UN solo archivo con todo adentro (CSS + JS del marcador y la animación de gol),
para la carpeta de OBS de VB.NET (por defecto D:\\PGM TRANSMISION DEPORTES\\TABLA_POSICIONES_PGM).
Sin módulos ni carpetas aparte: abre en OBS como "Archivo local" o con file:///.
VB.NET escribe al lado marcador_local_datos.js (FrmControl.MarcadorLocal.vb).

Uso:  python tools/armar_marcador_local.py "D:\\PGM TRANSMISION DEPORTES\\TABLA_POSICIONES_PGM"
Volver a correrlo cada vez que cambie el marcador o la animación de gol de la web.
"""
import json, os, re, sys, urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSS = ['main.css', 'animations.css', 'panel-marcador.css', 'panel-gol.css', 'festejo-gol.css']
JS = ['festejo-gol.js', 'fuente-local.js', 'config-manager.js', 'scale-manager.js', 'panel-marcador.js', 'panel-gol.js']

def leer(*p):
    return open(os.path.join(RAIZ, *p), encoding='utf-8').read()

def sin_modulo(src):
    src = re.sub(r'^\s*import\s.*?;\s*$', '', src, flags=re.M)
    src = re.sub(r'^\s*export\s+default\s+[A-Za-z_]\w*\s*;\s*$', '', src, flags=re.M)
    src = re.sub(r'^export\s+default\s+class\s', 'class ', src, flags=re.M)
    src = re.sub(r'^export\s+(function|class|const)\s', r'\1 ', src, flags=re.M)
    assert not re.search(r'^\s*(import|export)\s', src, flags=re.M), 'quedó un import/export'
    return src

# Branding (colores y escala) de la web: se copia al armar, así sin internet se ve igual que el overlay web
URL_CONFIG = 'https://futbolwc-cec45-default-rtdb.firebaseio.com/CONFIGURACION_OVERLAYWEB.json'

def branding():
    try:
        with urllib.request.urlopen(URL_CONFIG, timeout=15) as r:
            cfg = json.load(r) or {}
        return {k: cfg[k] for k in ('COLORES', 'ESCALA_GLOBAL', 'ANIMACIONES', 'BRANDING_ACTIVO') if k in cfg}
    except Exception as e:
        print('⚠️ No se pudo leer el branding de Firebase (quedan los colores por defecto):', e)
        return None

def armar(destino):
    marca = branding()
    if marca: print('Branding:', marca.get('COLORES'))
    css = '\n'.join(f'/* ── {f} ── */\n' + leer('styles', f) for f in CSS)
    js = '\n'.join(f'// ── {f} ──\n' + sin_modulo(leer('modules', f)) for f in JS)
    html = f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>ARKI Deportes - Marcador local (OBS + VB.NET, sin internet)</title>
<!-- ARCHIVO GENERADO por arki-deportes-overlay/tools/armar_marcador_local.py: no editar a mano.
     OBS: Fuente de navegador → "Archivo local" → este archivo; 1920 × 1080.
     Los datos los manda VB.NET (casilla ChMarcadorHtmlLocal): por OBS al instante y en marcador_local_datos.js.
     Hasta que VB.NET mande un partido no se ve nada. -->
<style>
{css}
</style>
</head>
<body>
<div id="overlay-container">
    <div id="panel-gol"></div>
    <div id="panel-marcador" class="panel"></div>
</div>
<script>
window.__ARKI_CONFIG_LOCAL = {json.dumps(marca, ensure_ascii=False)};
(function () {{
{js}
const db = new FuenteLocal();
const configManager = new ConfigManager(db, '/ARKI_DEPORTES/CONFIGURACION_OVERLAYWEB');
configManager.initialize();
new ScaleManager(configManager).initialize();
new PanelGol(db).initialize();
new PanelMarcador(configManager, db).initialize();
console.log('✅ Marcador local listo: esperando datos de VB.NET');
}})();
</script>
</body>
</html>
"""
    ruta = os.path.join(destino, 'marcador_local.html')
    open(ruta, 'w', encoding='utf-8', newline='\r\n').write(html)
    print('Escrito:', ruta)

if __name__ == '__main__':
    armar(sys.argv[1] if len(sys.argv) > 1 else r'D:\PGM TRANSMISION DEPORTES\TABLA_POSICIONES_PGM')
