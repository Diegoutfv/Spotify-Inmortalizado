# Spotify Inmortalizado

Reproductor de escritorio **ligero** para Spotify Premium, hecho con [Tauri](https://tauri.app) y JavaScript puro (sin frameworks). Pesa unos pocos MB y usa muy poca RAM.

> Proyecto no oficial, no afiliado ni respaldado por Spotify AB. "Spotify" es marca de su propietario.

## Funciones

- Playlists propias y colaborativas (con todas sus canciones), reproducción normal o aleatoria
- Canciones que te gustan (biblioteca) y botón de corazón
- Búsqueda de canciones
- Crear playlists y añadir canciones
- Controles: play/pausa, anterior/siguiente, aleatorio, repetir, volumen y progreso
- Playlists fijadas al inicio y navegación con los botones laterales del mouse
- Teclas multimedia (siguiente/anterior) que funcionan incluso con un juego en primer plano, y panel multimedia de Windows con canción y portada
- Buscador dentro de cada playlist y de tus canciones (Ctrl+F)
- Título de la ventana con "Artista - Canción" y botones de me gusta, anterior, play/pausa y siguiente en la miniatura de la barra de tareas
- Letras sincronizadas con la canción (botón ♪ del reproductor), obtenidas de [LRCLIB](https://lrclib.net); solo se envían título, artista, álbum y duración de la canción
- Cola de reproducción: botón en cada canción para añadirla a la cola y panel con lo que suena y lo que viene
- Overlay para OBS: muestra la canción que suena (portada, título y artista, con desplazamiento para textos largos) en una Fuente de navegador, con animaciones al saltar de canción y al pausar
- Aviso cuando hay una versión nueva publicada en GitHub
- Inicio de sesión seguro con OAuth **PKCE** (sin backend ni secretos)

## Requisitos

- **Windows 10/11** (usa WebView2, que ya incluye el DRM necesario para reproducir)
- Cuenta de **Spotify Premium** (obligatorio para el reproductor de Spotify)
- [Node.js](https://nodejs.org) LTS
- [Rust](https://rustup.rs) y las *Build Tools de Visual Studio* con "Desarrollo para el escritorio con C++"

## 1. Crea tu app en Spotify (2 minutos)

Cada persona usa **su propio Client ID** (no hay claves compartidas):

1. Entra al [Dashboard de Spotify for Developers](https://developer.spotify.com/dashboard) y pulsa **Create app**.
2. Marca **Web API** y **Web Playback SDK**.
3. En **Redirect URIs** añade exactamente `http://127.0.0.1:8888/callback` (Spotify solo acepta `http` con `127.0.0.1`).
4. Guarda y copia el **Client ID** desde *Settings*. El Client Secret no se necesita.

## 2. Ejecuta la app

```bash
npm install
npm run tauri dev
```

> En PowerShell, si `npm` da error de "ejecución de scripts deshabilitada", usa `npm.cmd`.
> Si la compilación falla por bloqueo de archivos (antivirus, rutas largas), apunta la salida a una carpeta corta:
> `$env:CARGO_TARGET_DIR="C:\cargo-target\inmortalizado"`

La primera compilación tarda unos minutos. Al abrir la ventana, pega tu Client ID e inicia sesión.

Para generar un instalador: `npm run tauri build`.

## Overlay para OBS

<p>
  <img src="docs/overlay-playing.png" alt="Overlay reproduciendo: portada, título y artista" width="280">
  <img src="docs/overlay-next.png" alt="Aviso al saltar de canción" width="280">
  <img src="docs/overlay-paused.png" alt="Overlay en pausa, con la información visible" width="280">
</p>

*De izquierda a derecha: reproduciendo, aviso al saltar de canción y en pausa. Las capturas usan datos y portada de ejemplo.*

Botón de antena en la cabecera de la app → activa el interruptor. La app sirve una página solo en tu propio equipo (`127.0.0.1`, apagada por defecto). En OBS: **＋ → Fuente de navegador**, pega la dirección que muestra la app (por defecto `http://127.0.0.1:8899/overlay`) y usa el ancho y el alto que te indica la app según el tamaño y la resolución que elijas (por ejemplo 780 × 180 para 1440p con el tamaño "Grande").

Opciones extra, añadidas al final de la dirección: `&accent=%2300ff88` (color del artista), `&hide=paused` (ocultar en pausa), `&cover=0` (sin portada), `&align=right` (alineado a la derecha), `&shade=0` / `&shade=2` (sombreado detrás del texto más débil o más fuerte; por defecto 1), `&pause=10` (segundos de espera antes de repetir el desplazamiento de un texto largo; por defecto 6), `&first=2` (espera antes del primer desplazamiento de cada canción; por defecto 1), `&actions=0` (sin las animaciones de siguiente, anterior y pausa), `&lang=es` (textos de esas animaciones en español; por defecto en inglés) y `&bg=1` (con fondo).
## Limitaciones de Spotify (modo desarrollo)

Las apps nuevas están en *Development mode*:

- El dueño de la app debe tener Premium y solo se permiten unos pocos usuarios por app (añádelos en **User Management** del dashboard).
- Desde febrero 2026 solo se puede ver el contenido de playlists **propias o colaborativas**.
- La búsqueda devuelve 10 resultados por página.

Consulta la [guía de migración](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide) para más detalles.

## Privacidad

El Client ID y los tokens se guardan solo en el almacenamiento local de la app en tu equipo. No hay servidores intermedios: la app habla directamente con Spotify.

## Licencia

MIT. Consulta el archivo [LICENSE](LICENSE).
