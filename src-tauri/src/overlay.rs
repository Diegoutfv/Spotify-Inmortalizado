//! Servidor local para el overlay de OBS ("Fuente de navegador").
//!
//! Solo escucha en 127.0.0.1 y sirve dos rutas: `/overlay` (la página) y `/now` (la canción actual
//! en JSON). Solo usa la biblioteca estándar. El estado de la canción se guarda siempre (es mínimo);
//! el servidor solo se enciende si el usuario activa el overlay.
use std::{
    io::{Read, Write},
    net::{Shutdown, TcpListener, TcpStream},
    sync::{
        atomic::{AtomicBool, AtomicU16, AtomicU64, Ordering},
        Mutex,
    },
    thread,
    time::Duration,
};

const PAGE: &str = include_str!("overlay.html");

struct Now {
    title: String,
    artist: String,
    album: String,
    cover: String,
    playing: bool,
    seq: u64,
    action: String,
    aseq: u64,
}

static NOW: Mutex<Now> = Mutex::new(Now {
    title: String::new(),
    artist: String::new(),
    album: String::new(),
    cover: String::new(),
    playing: false,
    seq: 0,
    action: String::new(),
    aseq: 0,
});
static RUNNING: AtomicBool = AtomicBool::new(false);
static PORT: AtomicU16 = AtomicU16::new(0);
static GEN: AtomicU64 = AtomicU64::new(0);

/// Guarda la canción actual. `seq` sube cuando cambia la canción, para que la página anime el cambio.
pub fn set_now(title: &str, artist: &str, album: &str, cover: &str, playing: bool) {
    let mut n = NOW.lock().unwrap_or_else(|e| e.into_inner());
    if n.title != title || n.artist != artist || n.cover != cover {
        n.seq += 1;
    }
    n.title = title.to_string();
    n.artist = artist.to_string();
    n.album = album.to_string();
    n.cover = cover.to_string();
    n.playing = playing;
}

/// Registra una acción del usuario (siguiente, anterior, pausa, play) para que el overlay la anime.
pub fn set_action(kind: &str) {
    if !matches!(kind, "next" | "prev" | "pause" | "play") {
        return;
    }
    let mut n = NOW.lock().unwrap_or_else(|e| e.into_inner());
    n.action = kind.to_string();
    n.aseq += 1;
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out
}

fn now_json() -> String {
    let n = NOW.lock().unwrap_or_else(|e| e.into_inner());
    format!(
        "{{\"title\":\"{}\",\"artist\":\"{}\",\"album\":\"{}\",\"cover\":\"{}\",\"playing\":{},\"seq\":{},\"action\":\"{}\",\"aseq\":{}}}",
        json_escape(&n.title),
        json_escape(&n.artist),
        json_escape(&n.album),
        json_escape(&n.cover),
        n.playing,
        n.seq,
        json_escape(&n.action),
        n.aseq
    )
}

fn respond(stream: &mut TcpStream, status: &str, content_type: &str, body: &str) {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(body.as_bytes());
}

fn handle(mut stream: TcpStream, port: u16) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let mut buf = [0u8; 4096];
    let n = stream.read(&mut buf).unwrap_or(0);
    let req = String::from_utf8_lossy(&buf[..n]);
    let mut lines = req.lines();
    let first = lines.next().unwrap_or("");
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or("");
    let target = parts.next().unwrap_or("");

    // Solo se acepta el nombre 127.0.0.1 / localhost (evita que una página web externa lea los datos).
    let host_ok = lines.any(|l| {
        let l = l.to_ascii_lowercase();
        match l.strip_prefix("host:") {
            Some(v) => {
                let v = v.trim();
                v == format!("127.0.0.1:{port}") || v == format!("localhost:{port}")
            }
            None => false,
        }
    });

    if !host_ok {
        respond(&mut stream, "403 Forbidden", "text/plain; charset=utf-8", "Host no permitido");
    } else if method != "GET" {
        respond(&mut stream, "405 Method Not Allowed", "text/plain; charset=utf-8", "Solo GET");
    } else {
        match target.split('?').next().unwrap_or("") {
            "/" | "/overlay" => respond(&mut stream, "200 OK", "text/html; charset=utf-8", PAGE),
            "/now" => respond(&mut stream, "200 OK", "application/json; charset=utf-8", &now_json()),
            _ => respond(&mut stream, "404 Not Found", "text/plain; charset=utf-8", "No encontrado"),
        }
    }
    let _ = stream.shutdown(Shutdown::Write);
}

/// Enciende el servidor en el primer puerto libre desde `preferred` y devuelve el puerto usado.
pub fn start(preferred: u16) -> Result<u16, String> {
    if RUNNING.load(Ordering::SeqCst) {
        return Ok(PORT.load(Ordering::SeqCst));
    }
    let mut bound = None;
    for p in preferred..preferred.saturating_add(10) {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", p)) {
            bound = Some((listener, p));
            break;
        }
    }
    let (listener, port) = bound.ok_or_else(|| format!("No hay puertos libres a partir del {preferred}"))?;
    let generation = GEN.fetch_add(1, Ordering::SeqCst) + 1;
    PORT.store(port, Ordering::SeqCst);
    RUNNING.store(true, Ordering::SeqCst);
    thread::spawn(move || {
        for conn in listener.incoming() {
            if !RUNNING.load(Ordering::SeqCst) || GEN.load(Ordering::SeqCst) != generation {
                break;
            }
            if let Ok(stream) = conn {
                thread::spawn(move || handle(stream, port));
            }
        }
    });
    Ok(port)
}

/// Apaga el servidor (se despierta el hilo con una conexión para que salga y libere el puerto).
pub fn stop() {
    if RUNNING.swap(false, Ordering::SeqCst) {
        GEN.fetch_add(1, Ordering::SeqCst);
        let port = PORT.load(Ordering::SeqCst);
        let _ = TcpStream::connect(("127.0.0.1", port));
    }
}
