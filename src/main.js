const { invoke } = window.__TAURI__.core;
const { openUrl } = window.__TAURI__.opener;

const APP_NAME = "Spotify Inmortalizado";
const PORT = 8888;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = [
  "streaming",
  "user-read-email",
  "user-read-private",
  "user-read-playback-state",
  "user-modify-playback-state",
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-private",
  "playlist-modify-public",
  "user-library-read",
  "user-library-modify",
].join(" ");

const $ = (id) => document.getElementById(id);
const ls = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};

/* ---------- Iconos (SVG) ---------- */

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const REPEAT_D = "M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z";
const ICON = {
  play: svg("M8 5v14l11-7z"),
  pause: svg("M6 5h4v14H6zm8 0h4v14h-4z"),
  prev: svg("M6 6h2v12H6zm3.5 6 8.5 6V6z"),
  next: svg("M16 6h2v12h-2zM6 18l8.5-6L6 6z"),
  shuffle: svg("M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"),
  repeat: svg(REPEAT_D),
  repeatOne: svg(REPEAT_D + "M13 15V9h-1l-2 1v1h1.5v4H13z"),
  heart: svg("M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z"),
  heartFill: svg("M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"),
  logout: svg("M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.58L17 17l5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"),
  lyrics: svg("M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-2 12H6v-2h12v2zm0-3H6V9h12v2zm0-3H6V6h12v2z"),
  queue: svg("M15 6H3v2h12V6zm0 4H3v2h12v-2zM3 16h8v-2H3v2zM17 6v8.18c-.31-.11-.65-.18-1-.18-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3V8h3V6h-5z"),
  queueAdd: svg("M3 6h11v2H3zM3 10h11v2H3zM3 14h7v2H3zM15 16h6v2h-6zM17 14h2v6h-2z"),
  broadcast: svg("M12 10a2 2 0 100 4 2 2 0 000-4zM7.8 7.8a6 6 0 000 8.4l1.4-1.4a4 4 0 010-5.6zM16.2 7.8l-1.4 1.4a4 4 0 010 5.6l1.4 1.4a6 6 0 000-8.4z"),
  pin: svg("M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z"),
};

function setFill(el) {
  el.style.setProperty("--p", `${(el.value / el.max) * 100}%`);
}

/* ---------- Auth (Authorization Code + PKCE) ---------- */

function b64url(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomString(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return b64url(a).slice(0, n);
}
async function sha256(text) {
  return b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

async function tokenRequest(params) {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.error || "Error de token");
  ls.set("access_token", data.access_token);
  ls.set("expires_at", String(Date.now() + data.expires_in * 1000));
  if (data.refresh_token) ls.set("refresh_token", data.refresh_token);
}

async function getToken() {
  if (Date.now() > Number(ls.get("expires_at") || 0) - 60_000) {
    await tokenRequest({
      grant_type: "refresh_token",
      refresh_token: ls.get("refresh_token"),
      client_id: ls.get("client_id"),
    });
  }
  return ls.get("access_token");
}

async function login() {
  const clientId = $("clientId").value.trim();
  if (!clientId) return setLoginMsg("Falta el Client ID", true);
  ls.set("client_id", clientId);
  setLoginMsg("Esperando el inicio de sesión en tu navegador…");

  const verifier = randomString(64);
  const state = randomString(16);
  const authUrl = "https://accounts.spotify.com/authorize?" + new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    code_challenge_method: "S256",
    code_challenge: await sha256(verifier),
    state,
  });

  try {
    const waiting = invoke("wait_for_callback", { port: PORT });
    await openUrl(authUrl);
    const path = await waiting;
    const q = new URL(path, "http://127.0.0.1").searchParams;
    if (q.get("error")) throw new Error(q.get("error"));
    if (q.get("state") !== state) throw new Error("Estado inválido");
    await tokenRequest({
      grant_type: "authorization_code",
      code: q.get("code"),
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    });
    ls.set("scopes", SCOPES);
    startApp();
  } catch (e) {
    setLoginMsg(String(e.message || e), true);
  }
}

function setLoginMsg(text, isError = false) {
  const el = $("loginMsg");
  el.textContent = text;
  el.classList.toggle("error", isError);
}

function clearTokens() {
  ["access_token", "refresh_token", "expires_at", "scopes"].forEach(ls.del);
}

function logout() {
  clearTokens();
  location.reload();
}

/* ---------- Web API ---------- */

async function api(path, { method = "GET", body } = {}) {
  const url = path.startsWith("http") ? path : "https://api.spotify.com/v1" + path;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: "Bearer " + (await getToken()),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204 || res.status === 202) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.message || `Error ${res.status}`);
  return data;
}

// Sigue la paginación ("next") hasta `pages` páginas.
async function fetchAll(path, pages = 4) {
  const out = [];
  let url = path;
  for (let i = 0; i < pages && url; i++) {
    const data = await api(url);
    out.push(...(data?.items || []));
    url = data?.next || null;
  }
  return out;
}

function setStatus(text, isError = false) {
  const el = $("status");
  el.textContent = text;
  el.classList.toggle("error", isError);
}

/* ---------- Listas de canciones (reutilizable) ---------- */

// Los items de playlist pueden venir como {item} (API nueva) o {track} (antigua).
function trackOf(entry) {
  const t = entry?.item || entry?.track || entry;
  return t && t.uri && t.type !== "episode" && !t.is_local ? t : null;
}

function artistNames(t) {
  return (t.artists || []).map((a) => a.name).join(", ");
}

function makeRow({ img, title, subtitle, onClick, action }) {
  const li = document.createElement("li");
  li.className = "row";
  const im = document.createElement("img");
  im.loading = "lazy";
  im.src = img || "";
  const meta = document.createElement("div");
  meta.className = "meta";
  const s = document.createElement("strong");
  s.textContent = title;
  const sp = document.createElement("span");
  sp.textContent = subtitle || "";
  meta.append(s, sp);
  li.append(im, meta);
  for (const a of [].concat(action || [])) {
    const b = document.createElement("button");
    if (a.html) b.innerHTML = a.html; else b.textContent = a.label;
    b.title = a.title;
    if (a.cls) b.className = a.cls;
    b.addEventListener("click", (e) => { e.stopPropagation(); a.run(); });
    li.append(b);
  }
  li.addEventListener("click", onClick);
  return li;
}

function renderTracks(ul, list, { append = false, context = null } = {}) {
  if (!append) ul.textContent = "";
  const start = append ? ul.children.length : 0;
  list.slice(start).forEach((t, k) => {
    const i = start + k;
    ul.append(makeRow({
      img: t.album?.images?.at(-1)?.url,
      title: t.name,
      subtitle: artistNames(t),
      onClick: () => play(list, i, context),
      action: [
        { html: ICON.queueAdd, title: "Añadir a la cola", run: () => addToQueue(t) },
        { label: "＋", title: "Añadir a playlist", run: () => openPicker(t.uri) },
      ],
    }));
  });
}

// Con `context` (uri de playlist) Spotify reproduce la playlist completa;
// sin él se envía una ventana de hasta 100 canciones.
async function play(list, index, context = null) {
  if (!deviceId) return setStatus("El reproductor aún se está iniciando…", true);
  try {
    const body = context
      ? { context_uri: context, ...(index != null ? { offset: { uri: list[index].uri } } : {}) }
      : { uris: list.slice(index, index + 100).map((t) => t.uri) };
    await api(`/me/player/play?device_id=${deviceId}`, { method: "PUT", body });
    setStatus("");
  } catch (e) {
    setStatus(e.message, true);
  }
}

async function setShuffle(on) {
  if (!deviceId) return;
  try {
    await api(`/me/player/shuffle?${new URLSearchParams({ state: String(on), device_id: deviceId })}`, { method: "PUT" });
    $("shuffle").classList.toggle("on", on);
    shuffleOn = on;
  } catch (e) {
    setStatus(e.message, true);
  }
}

async function cycleRepeat() {
  if (!deviceId) return;
  const next = ["context", "track", "off"][lastState?.repeat_mode ?? 0] ?? "off";
  // repeat_mode: 0 = off -> context; 1 = context -> track; 2 = track -> off
  try {
    await api(`/me/player/repeat?${new URLSearchParams({ state: next, device_id: deviceId })}`, { method: "PUT" });
  } catch (e) {
    setStatus(e.message, true);
  }
}

/* ---------- Pestañas ---------- */

const VIEWS = ["search", "playlists", "playlist", "library"];
function showView(name) {
  VIEWS.forEach((v) => { $("view-" + v).hidden = v !== name; });
  const tab = name === "playlist" ? "playlists" : name;
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  setStatus("");
}

/* Historial de navegación (botones atrás/adelante del mouse) */
const navStack = [];
let navIdx = -1;

function navPush(entry) {
  navStack.splice(navIdx + 1);
  navStack.push(entry);
  navIdx = navStack.length - 1;
}

function navGo(delta) {
  if (!$("picker").hidden) return;
  const i = navIdx + delta;
  if (i < 0 || i >= navStack.length) return;
  navIdx = i;
  const e = navStack[i];
  if (e.playlist) openPlaylist(e.playlist, true);
  else selectTab(e.tab, true);
}

function selectTab(name, fromHistory = false) {
  if (!$("lyrics").hidden || !$("queue").hidden) setPanel(null);
  if (!fromHistory) navPush({ tab: name });
  showView(name);
  if (name === "playlists") loadPlaylists();
  if (name === "library") loadLibrary();
}

/* ---------- Búsqueda (máx. 10 por página en la API actual) ---------- */

const SEARCH_LIMIT = 10;
let searchTracks = [];
let searchQuery = "";

async function search(query, more = false) {
  if (!more) { searchQuery = query; searchTracks = []; }
  setStatus("Buscando…");
  try {
    const data = await api(`/search?${new URLSearchParams({
      q: searchQuery, type: "track", limit: String(SEARCH_LIMIT), offset: String(searchTracks.length),
    })}`);
    const items = data.tracks.items.filter(Boolean);
    searchTracks.push(...items);
    renderTracks($("results"), searchTracks, { append: more });
    $("more").hidden = !data.tracks.next;
    setStatus(searchTracks.length ? "" : "Sin resultados");
  } catch (e) {
    setStatus(e.message, true);
  }
}

/* ---------- Playlists ---------- */

let me = null;
let myPlaylists = [];

async function loadPlaylists() {
  setStatus("Cargando playlists…");
  try {
    myPlaylists = await fetchAll("/me/playlists?limit=50");
    myPlaylists = myPlaylists.filter(Boolean);
    if (!me) me = await api("/me").catch(() => null);
    renderPlaylists();
    setStatus(myPlaylists.length ? "" : "No tienes playlists todavía");
  } catch (e) {
    setStatus(e.message, true);
  }
}

/* Playlists fijadas al inicio (se guardan en el equipo, en el orden en que las fijas) */
const PIN_KEY = "pinned_playlists";

function getPins() {
  try { return JSON.parse(ls.get(PIN_KEY) || "[]"); } catch { return []; }
}

function togglePin(id) {
  const pins = getPins();
  const i = pins.indexOf(id);
  if (i >= 0) pins.splice(i, 1); else pins.push(id);
  ls.set(PIN_KEY, JSON.stringify(pins));
  renderPlaylists();
}

function sectionTitle(text) {
  const li = document.createElement("li");
  li.className = "section-title";
  li.textContent = text;
  return li;
}

// Spotify (modo desarrollo) solo deja leer las canciones de playlists propias o colaborativas.
function canListItems(p) {
  return !me || p.owner?.id === me.id || !!p.collaborative;
}

const NO_LIST_MSG = "Spotify no permite a esta app ver las canciones de playlists de otras personas. Puedes reproducirla igualmente con los botones de arriba.";

function playlistRow(p, pinned) {
  const total = (p.items || p.tracks)?.total;
  return makeRow({
    img: p.images?.[0]?.url,
    title: p.name,
    subtitle: [
      p.owner?.display_name,
      total != null ? `${total} canciones` : "",
      canListItems(p) ? "" : "solo reproducir",
    ].filter(Boolean).join(" · "),
    onClick: () => openPlaylist(p),
    action: {
      html: ICON.pin,
      title: pinned ? "Quitar de fijadas" : "Fijar al inicio",
      cls: "pin" + (pinned ? " on" : ""),
      run: () => togglePin(p.id),
    },
  });
}

function renderPlaylists() {
  const ul = $("playlists");
  ul.textContent = "";
  const pins = getPins();
  const pinned = pins.map((id) => myPlaylists.find((p) => p.id === id)).filter(Boolean);
  const rest = myPlaylists.filter((p) => !pins.includes(p.id));
  if (pinned.length) {
    ul.append(sectionTitle("Fijadas"));
    pinned.forEach((p) => ul.append(playlistRow(p, true)));
    if (rest.length) ul.append(sectionTitle("Todas"));
  }
  rest.forEach((p) => ul.append(playlistRow(p, false)));
}

let openPl = null; // { uri }

/* Buscador dentro de una playlist / de Me gusta (filtra en el equipo, sin pedir nada a Spotify) */
let plAll = [];
let plContext = null;
let libAll = [];

function filterTracks(all, query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all;
  return all.filter((t) => {
    const hay = `${t.name} ${artistNames(t)} ${t.album?.name || ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

function applyFilter(ul, all, query, context) {
  const list = filterTracks(all, query);
  renderTracks(ul, list, { context });
  if (query.trim()) setStatus(list.length ? `${list.length} de ${all.length} canciones` : "Sin coincidencias");
  else setStatus("");
}

const applyPlFilter = () => applyFilter($("plTracks"), plAll, $("plFilter").value, plContext);
const applyLibFilter = () => applyFilter($("libTracks"), libAll, $("libFilter").value, null);

async function openPlaylist(p, fromHistory = false) {
  if (!fromHistory) navPush({ playlist: p });
  showView("playlist");
  openPl = { uri: p.uri };
  $("plTitle").textContent = p.name;
  $("plTracks").textContent = "";
  $("plFilter").value = "";
  plAll = [];
  if (!canListItems(p)) return setStatus(NO_LIST_MSG);
  setStatus("Cargando canciones…");
  try {
    const data = await api(`/playlists/${p.id}/items?limit=50`);
    if (!data?.items) return setStatus(NO_LIST_MSG);
    let entries = data.items;
    if (data.next) entries = entries.concat(await fetchAll(data.next, 100));
    const list = entries.map(trackOf).filter(Boolean);
    plAll = list;
    plContext = p.uri;
    applyPlFilter();
    const skipped = entries.length - list.length;
    setStatus(list.length
      ? (skipped ? `${skipped} elementos no mostrados (archivos locales o podcasts)` : "")
      : "Playlist vacía");
  } catch (e) {
    if (/forbidden|\b403\b/i.test(e.message)) setStatus(NO_LIST_MSG);
    else setStatus(e.message, true);
  }
}

async function createPlaylist(name) {
  try {
    await api("/me/playlists", { method: "POST", body: { name, public: false } });
    $("newPl").value = "";
    await loadPlaylists();
  } catch (e) {
    setStatus(e.message, true);
  }
}

/* ---------- Selector "añadir a playlist" ---------- */

async function openPicker(uri) {
  try {
    if (!me) me = await api("/me");
    if (!myPlaylists.length) myPlaylists = (await fetchAll("/me/playlists?limit=50")).filter(Boolean);
  } catch (e) {
    return setStatus(e.message, true);
  }
  const ul = $("pickerList");
  ul.textContent = "";
  const editable = myPlaylists.filter((p) => p.owner?.id === me.id || p.collaborative);
  if (!editable.length) {
    const li = document.createElement("li");
    li.className = "msg";
    li.textContent = "No tienes playlists editables. Crea una en la pestaña Playlists.";
    ul.append(li);
  }
  editable.forEach((p) => ul.append(makeRow({
    img: p.images?.at(-1)?.url,
    title: p.name,
    onClick: async () => {
      $("picker").hidden = true;
      try {
        await api(`/playlists/${p.id}/items`, { method: "POST", body: { uris: [uri] } });
        setStatus(`Añadida a "${p.name}"`);
      } catch (e) {
        setStatus(e.message, true);
      }
    },
  })));
  $("picker").hidden = false;
}

/* ---------- Biblioteca (canciones que te gustan) ---------- */

async function loadLibrary() {
  setStatus("Cargando tu biblioteca…");
  try {
    const entries = await fetchAll("/me/tracks?limit=50", 100);
    const list = entries.map(trackOf).filter(Boolean);
    $("libFilter").value = "";
    libAll = list;
    applyLibFilter();
    setStatus(list.length ? "" : "Aún no tienes canciones guardadas");
  } catch (e) {
    setStatus(e.message, true);
  }
}

/* ---------- Me gusta (corazón del reproductor) ---------- */

let currentUri = null;
let liked = false;

function setLiked(v) {
  liked = v;
  $("like").innerHTML = v ? ICON.heartFill : ICON.heart;
  $("like").classList.toggle("on", v);
  publishThumb();
}

async function refreshLiked(uri) {
  try {
    const res = await api(`/me/library/contains?${new URLSearchParams({ uris: uri })}`);
    if (uri === currentUri) setLiked(!!res?.[0]);
  } catch {
    setLiked(false);
  }
}

async function toggleLike() {
  if (!currentUri) return;
  const next = !liked;
  try {
    await api(`/me/library?${new URLSearchParams({ uris: currentUri })}`, { method: next ? "PUT" : "DELETE" });
    setLiked(next);
  } catch (e) {
    setStatus(e.message, true);
  }
}

/* ---------- Controles y estado de reproducción ---------- */

// Avisa al overlay de OBS de una acción para que la anime (siguiente, anterior, pausa, play).
function overlayAction(kind) {
  invoke("overlay_action", { kind }).catch(() => {});
}

// Controles de reproducción (botones, teclas multimedia y miniatura de la barra de tareas).
const ctl = {
  toggle: () => player?.togglePlay(),
  play: () => player?.resume(),
  pause: () => player?.pause(),
  next: () => { overlayAction("next"); return player?.nextTrack(); },
  prev: () => { overlayAction("prev"); return player?.previousTrack(); },
};

// Título de la ventana: "Artista - Canción" mientras suena algo (se ve en la barra de tareas).
let lastWindowTitle = "";
function setWindowTitle(text) {
  if (text === lastWindowTitle) return;
  lastWindowTitle = text;
  try { window.__TAURI__.window.getCurrentWindow().setTitle(text); } catch {}
}

// Informa a Windows (título de ventana, panel multimedia y botones de la miniatura) de lo que suena.
let npPlaying = false;
let npKey = "";

function publishThumb(isLiked = liked) {
  invoke("thumb_update", { playing: npPlaying, liked: !!isLiked }).catch(() => {});
}

function publishNowPlaying({ title, artist, album, cover, playing, liked: isLiked }) {
  npPlaying = playing;
  setWindowTitle(playing ? (artist ? `${artist} - ${title}` : title) : APP_NAME);
  if ("mediaSession" in navigator) {
    const key = `${title}|${artist}|${cover}`;
    if (key !== npKey) {
      npKey = key;
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist,
        album,
        artwork: cover ? [{ src: cover, sizes: "300x300" }] : [],
      });
    }
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }
  invoke("media_update", { title, artist, album, cover, playing }).catch(() => {});
  publishThumb(isLiked);
}


function setupThumbButtons() {
  window.__TAURI__.event.listen("thumb-click", (e) => {
    switch (e.payload) {
      case "like": toggleLike(); break;
      case "prev": mediaAction("prev", ctl.prev); break;
      case "playpause": ctl.toggle(); break;
      case "next": mediaAction("next", ctl.next); break;
    }
  }).catch(() => {});
}

/* ---------- Reproductor (Web Playback SDK) ---------- */

let player = null;
let deviceId = null;
let lastState = null;
let seeking = false;
let shuffleOn = false;

// Teclas multimedia de Windows: siguiente / anterior.
// (Play/Pausa ya las maneja Windows de forma nativa con el audio del reproductor.)
// Evita que una misma pulsación (recibida por dos vías) cambie dos canciones.
const lastMediaAction = {};
function mediaAction(name, fn) {
  const now = Date.now();
  if (now - (lastMediaAction[name] || 0) < 300) return;
  lastMediaAction[name] = now;
  fn();
}

// Controles multimedia del sistema de Windows (los mismos que usan los reproductores normales).
// Funcionan también con juegos en primer plano, a diferencia de los atajos globales.
function setupMediaSession() {
  const ms = navigator.mediaSession;
  if (!ms) return;
  const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch {} };
  set("nexttrack", () => mediaAction("next", ctl.next));
  set("previoustrack", () => mediaAction("prev", ctl.prev));
}

async function setupMediaKeys() {
  setupMediaSession();
  // Gancho de teclado del sistema (Rust): funciona aunque un juego tenga el foco.
  try {
    await window.__TAURI__.event.listen("media-key", (e) => {
      if (e.payload === "next") mediaAction("next", ctl.next);
      else if (e.payload === "prev") mediaAction("prev", ctl.prev);
      else if (e.payload === "play") ctl.play();
      else if (e.payload === "pause") ctl.pause();
    });
  } catch (err) {
    console.warn("No se pudo escuchar media-key:", err);
  }
  const gs = window.__TAURI__?.globalShortcut;
  if (!gs) return;
  const bind = async (key, action) => {
    try {
      if (await gs.isRegistered(key)) await gs.unregister(key);
      await gs.register(key, (e) => { if (e.state === "Pressed") action(); });
    } catch (err) {
      console.warn(`No se pudo registrar ${key}:`, err);
    }
  };
  await bind("MediaTrackNext", () => mediaAction("next", ctl.next));
  await bind("MediaTrackPrevious", () => mediaAction("prev", ctl.prev));
}

function initPlayer() {
  window.onSpotifyWebPlaybackSDKReady = () => {
    player = new Spotify.Player({
      name: "Spotify Inmortalizado",
      getOAuthToken: async (cb) => cb(await getToken()),
      volume: Number($("vol").value) / 100,
    });
    player.addListener("ready", ({ device_id }) => {
      deviceId = device_id;
      api("/me/player", { method: "PUT", body: { device_ids: [device_id], play: false } }).catch(() => {});
    });
    player.addListener("player_state_changed", renderState);
    for (const ev of ["initialization_error", "authentication_error", "account_error", "playback_error"]) {
      player.addListener(ev, ({ message }) => setStatus(`${ev}: ${message}`, true));
    }
    player.connect();
    setupMediaKeys();
  };
  const s = document.createElement("script");
  s.src = "https://sdk.scdn.co/spotify-player.js";
  document.head.append(s);
}

// Para detectar pausa/reanudación de la misma canción (venga de donde venga: teclas, botones o el móvil).
let prevTrackUri = null;
let prevPausedFlag = null;

function renderState(state) {
  lastState = state;
  if (!state) return;
  const curUri = state.track_window.current_track.uri;
  if (curUri === prevTrackUri && prevPausedFlag !== null && prevPausedFlag !== state.paused) {
    overlayAction(state.paused ? "pause" : "play");
  }
  prevTrackUri = curUri;
  prevPausedFlag = state.paused;
  const t = state.track_window.current_track;
  $("title").textContent = t.name;
  $("artist").textContent = t.artists.map((a) => a.name).join(", ");
  $("cover").src = t.album.images[0]?.url || "";
  $("toggle").innerHTML = state.paused ? ICON.play : ICON.pause;
  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.setPositionState({
        duration: state.duration / 1000,
        position: Math.min(state.position, state.duration) / 1000,
        playbackRate: 1,
      });
    } catch {}
  }
  // Título de ventana, panel multimedia de Windows y botones de la miniatura.
  publishNowPlaying({
    title: t.name,
    artist: t.artists.map((a) => a.name).join(", "),
    album: t.album?.name || "",
    cover: t.album?.images?.[0]?.url || "",
    playing: !state.paused,
    liked,
  });
  shuffleOn = state.shuffle;
  $("shuffle").classList.toggle("on", state.shuffle);
  $("repeat").classList.toggle("on", state.repeat_mode > 0);
  $("repeat").innerHTML = state.repeat_mode === 2 ? ICON.repeatOne : ICON.repeat;
  if (t.uri !== currentUri) {
    currentUri = t.uri;
    setLiked(false);
    refreshLiked(t.uri);
    if (!$("lyrics").hidden) refreshLyrics();
    if (!$("queue").hidden) refreshQueue();
  }
}

setInterval(() => {
  if (!lastState || seeking) return;

  const pos = lastState.paused ? lastState.position : lastState.position + (Date.now() - lastState.timestamp);
  $("seek").value = lastState.duration ? Math.min(1000, (pos / lastState.duration) * 1000) : 0;
  setFill($("seek"));
}, 500);

/* ---------- Letras (servicio LRCLIB) ---------- */

// Las letras se piden a lrclib.net (gratuito, sin cuenta). Solo se envían título, artista, álbum y duración.
const LYRICS_API = "https://lrclib.net/api";
const lyricsCache = new Map();
let lyricsLines = []; // [{ t: segundos, text }] cuando la letra está sincronizada
let lyricsActive = -1;
let lyricsToken = 0;
let lyricsUserScroll = 0;
let lyricsPos = 0; // posición de desplazamiento animada
let lyricsTarget = null;
let lyricsRaf = 0;
let lyricsLastFrame = 0;

function parseLrc(lrc) {
  const out = [];
  for (const raw of lrc.split("\n")) {
    const m = raw.match(/^\s*((?:\[\d+:\d+(?:\.\d+)?\])+)\s*(.*)$/);
    if (!m) continue;
    const text = m[2].trim();
    for (const tag of m[1].match(/\[\d+:\d+(?:\.\d+)?\]/g)) {
      const [mm, ss] = tag.slice(1, -1).split(":");
      out.push({ t: Number(mm) * 60 + Number(ss), text });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

// Quita sufijos que suelen impedir encontrar la letra ("- Remastered 2011", "(feat. X)").
function cleanTitle(name) {
  return name
    .replace(/\s*[-–]\s*(?:\d{4}\s+)?(?:remaster(?:ed)?|live|mono|stereo|single|radio|version|edit|deluxe).*$/i, "")
    .replace(/\s*\((?:feat|with|ft)\.?[^)]*\)/gi, "")
    .trim();
}

async function fetchLyrics(t, durationMs) {
  if (lyricsCache.has(t.uri)) return lyricsCache.get(t.uri);
  const artist = t.artists?.[0]?.name || "";
  const secs = Math.round((durationMs || 0) / 1000);
  const title = cleanTitle(t.name);
  try {
    let data = null;
    const exact = await fetch(`${LYRICS_API}/get?${new URLSearchParams({
      track_name: title, artist_name: artist, album_name: t.album?.name || "", duration: String(secs),
    })}`);
    if (exact.ok) {
      data = await exact.json();
    } else if (exact.status === 404) {
      const res = await fetch(`${LYRICS_API}/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`);
      if (res.ok) {
        const list = (await res.json()).filter((x) => !secs || Math.abs((x.duration || 0) - secs) <= 6);
        data = list.find((x) => x.syncedLyrics) || list.find((x) => x.plainLyrics) || null;
      }
    } else {
      return null; // error temporal del servicio: no se guarda en caché
    }
    const result = data
      ? {
          synced: data.syncedLyrics ? parseLrc(data.syncedLyrics) : null,
          plain: data.plainLyrics || null,
          instrumental: !!data.instrumental,
        }
      : { none: true };
    lyricsCache.set(t.uri, result);
    return result;
  } catch {
    return null; // sin conexión
  }
}

function showLyricsMessage(text) {
  const body = $("lyricsBody");
  body.textContent = "";
  lyricsLines = [];
  lyricsActive = -1;
  const p = document.createElement("p");
  p.className = "msg";
  p.textContent = text;
  body.append(p);
}

function lyricsPositionSec() {
  if (!lastState) return 0;
  const pos = lastState.paused ? lastState.position : lastState.position + (Date.now() - lastState.timestamp);
  return pos / 1000;
}

function tickLyrics(force = false) {
  if (!lyricsLines.length) return;
  const pos = lyricsPositionSec() + 0.25;
  let lo = 0;
  let hi = lyricsLines.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lyricsLines[mid].t <= pos) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  if (idx === lyricsActive && !force) return;
  const body = $("lyricsBody");
  const kids = body.children;
  kids[lyricsActive]?.classList.remove("active");
  lyricsActive = idx;
  // Distancia a la línea actual: las cercanas se ven más claras y las lejanas se apagan poco a poco.
  for (let i = 0; i < kids.length; i++) kids[i].style.setProperty("--d", String(Math.min(Math.abs(i - idx), 5)));
  const el = kids[idx];
  if (el) {
    el.classList.add("active");
    lyricsTarget = Math.max(0, el.offsetTop - body.clientHeight / 2 + el.offsetHeight / 2);
    if (force) { body.scrollTop = lyricsTarget; lyricsPos = lyricsTarget; }
  }
}

// Deslizamiento continuo hacia la línea actual (suavizado exponencial, independiente de los FPS).
function lyricsFrame(now) {
  lyricsRaf = 0;
  if ($("lyrics").hidden) return;
  const body = $("lyricsBody");
  const dt = Math.min(64, now - (lyricsLastFrame || now));
  lyricsLastFrame = now;
  if (Date.now() - lyricsUserScroll <= 4000) {
    lyricsPos = body.scrollTop; // si el usuario se desplaza, se respeta su posición
  } else if (lyricsTarget !== null) {
    const diff = lyricsTarget - lyricsPos;
    if (Math.abs(diff) >= 0.4) {
      lyricsPos += diff * (1 - Math.exp(-dt / 170));
      body.scrollTop = lyricsPos;
    }
  }
  lyricsRaf = requestAnimationFrame(lyricsFrame);
}

function startLyricsLoop() {
  if (lyricsRaf) return;
  lyricsLastFrame = 0;
  lyricsRaf = requestAnimationFrame(lyricsFrame);
}

function renderLyrics(res) {
  if (!res) return showLyricsMessage("No se pudo cargar la letra. Revisa tu conexión.");
  if (res.instrumental) return showLyricsMessage("Instrumental ♪");
  const body = $("lyricsBody");
  if (res.synced?.length) {
    body.textContent = "";
    lyricsActive = -1;
    lyricsLines = res.synced;
    res.synced.forEach((l) => {
      const p = document.createElement("p");
      p.textContent = l.text || "♪";
      p.title = "Ir a este punto";
      p.addEventListener("click", () => { lyricsUserScroll = 0; player?.seek(l.t * 1000); });
      body.append(p);
    });
    tickLyrics(true);
  } else if (res.plain) {
    body.textContent = "";
    lyricsLines = [];
    lyricsActive = -1;
    res.plain.split("\n").forEach((line) => {
      const p = document.createElement("p");
      p.className = "plain";
      p.textContent = line || " ";
      body.append(p);
    });
  } else {
    showLyricsMessage("No hay letra disponible para esta canción.");
  }
}

async function refreshLyrics() {
  const st = lastState;
  if (!st) return showLyricsMessage("Reproduce una canción para ver su letra.");
  const t = st.track_window.current_track;
  $("lyricsTitle").textContent = t.name;
  $("lyricsArtist").textContent = artistNames(t);
  const token = ++lyricsToken;
  showLyricsMessage("Buscando letra…");
  const res = await fetchLyrics(t, st.duration);
  if (token === lyricsToken) renderLyrics(res);
}



setInterval(() => { if (!$("lyrics").hidden) tickLyrics(); }, 250);

/* ---------- Cola de reproducción ---------- */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let queueToken = 0;

// Spotify solo permite añadir al final de la cola; su API no permite quitar ni reordenar elementos.
async function addToQueue(t) {
  try {
    const params = new URLSearchParams({ uri: t.uri });
    if (deviceId) params.set("device_id", deviceId);
    await api(`/me/player/queue?${params}`, { method: "POST" });
    setStatus(`Añadida a la cola: ${t.name}`);
    if (!$("queue").hidden) refreshQueue();
  } catch (e) {
    setStatus(/no active device|NO_ACTIVE_DEVICE/i.test(e.message)
      ? "Reproduce una canción primero para poder usar la cola."
      : e.message, true);
  }
}

function queueRows(ul, items, skipable) {
  ul.textContent = "";
  items.forEach((t, i) => {
    ul.append(makeRow({
      img: t.album?.images?.at(-1)?.url || t.images?.at(-1)?.url,
      title: t.name,
      subtitle: t.artists ? artistNames(t) : (t.show?.name || ""),
      onClick: skipable ? () => skipToQueueItem(i) : () => {},
    }));
  });
}

function renderQueue(data) {
  const now = data?.currently_playing ? [data.currently_playing] : [];
  const next = (data?.queue || []).filter(Boolean);
  queueRows($("queueNow"), now, false);
  queueRows($("queueNext"), next, true);
  $("queueNowTitle").hidden = !now.length;
  $("queueNextTitle").hidden = !next.length;
  $("queueEmpty").hidden = next.length > 0;
  $("queueSub").textContent = next.length ? `${next.length} canciones a continuación` : "";
}

async function refreshQueue() {
  const token = ++queueToken;
  try {
    const data = await api("/me/player/queue");
    if (token === queueToken) renderQueue(data);
  } catch (e) {
    if (token === queueToken) {
      $("queueSub").textContent = "";
      $("queueEmpty").hidden = false;
      $("queueEmpty").textContent = `No se pudo cargar la cola: ${e.message}`;
    }
  }
}

// Spotify no permite saltar a un punto de la cola: se avanza canción por canción hasta llegar a ella.
async function skipToQueueItem(i) {
  try {
    for (let k = 0; k <= i; k++) {
      await player?.nextTrack();
      await sleep(350);
    }
  } catch (e) {
    setStatus(e.message, true);
  }
  refreshQueue();
}

// Solo un panel a la vez (letras o cola); cualquiera de ellos sustituye a la vista normal.
function setPanel(name) {
  const lyricsOpen = name === "lyrics";
  const queueOpen = name === "queue";
  $("lyrics").hidden = !lyricsOpen;
  $("queue").hidden = !queueOpen;
  $("app").hidden = !!name;
  $("lyricsBtn").classList.toggle("on", lyricsOpen);
  $("queueBtn").classList.toggle("on", queueOpen);
  if (lyricsOpen) {
    refreshLyrics();
    startLyricsLoop();
  }
  if (queueOpen) refreshQueue();
}

function toggleLyrics(force) {
  setPanel((force ?? $("lyrics").hidden) ? "lyrics" : null);
}

function toggleQueue(force) {
  setPanel((force ?? $("queue").hidden) ? "queue" : null);
}

/* ---------- Overlay para OBS ---------- */

// Servidor local (solo 127.0.0.1, apagado por defecto) que sirve una página para la "Fuente de navegador" de OBS.
// La app ya le envía la canción actual con media_update; aquí solo se enciende y se muestra la dirección.
const OBS_PORT = 8899;

// Tamaños recomendados, calculados para un lienzo de 1440p y escalados a la resolución elegida.
// Medidas de la fuente de navegador: ancho = (94 + w) × size, alto = 80 × size.
const OBS_PRESETS = {
  small: { size: 1.4, w: 340 },
  medium: { size: 1.8, w: 320 },
  large: { size: 2.2, w: 260 }, // portada de unos 140 px en 1440p
  xlarge: { size: 2.6, w: 300 },
};
let obsBase = "";

function renderObsInfo() {
  if (!obsBase) return;
  const p = OBS_PRESETS[$("obsPreset").value] || OBS_PRESETS.large;
  const factor = (Number($("obsRes").value) || 1440) / 1440;
  const size = Math.round(p.size * factor * 10) / 10;
  const width = Math.ceil(((94 + p.w) * size) / 5) * 5;
  const height = Math.ceil((80 * size) / 5) * 5;
  $("obsUrl").value = `${obsBase}?size=${size}&w=${p.w}`;
  $("obsSize").textContent = `Tamaño de la fuente: ancho ${width} × alto ${height} (déjala al 100 % de escala en OBS).`;
  ls.set("obs_preset", $("obsPreset").value);
  ls.set("obs_res", $("obsRes").value);
}

async function setObsOverlay(on) {
  try {
    if (on) {
      const port = await invoke("overlay_start", { port: OBS_PORT });
      obsBase = `http://127.0.0.1:${port}/overlay`;
      renderObsInfo();
    } else {
      await invoke("overlay_stop");
      obsBase = "";
      $("obsUrl").value = "";
    }
    ls.set("obs_overlay", on ? "1" : "0");
  } catch (e) {
    on = false;
    ls.set("obs_overlay", "0");
    setStatus(`No se pudo activar el overlay: ${e?.message || e}`, true);
  }
  $("obsToggle").checked = on;
  $("obsInfo").hidden = !on;
  $("obsBtn").classList.toggle("on", on);
}

/* ---------- Aviso de nueva versión ---------- */

// Se consulta el último release publicado en GitHub y, si es más nuevo que esta versión,
// se muestra un aviso con un enlace para descargarlo. No instala nada por sí solo.
// Si haces un fork, cambia estas dos URL por las de tu repositorio.
const UPDATE_API = "https://api.github.com/repos/Diegoutfv/Spotify-Inmortalizado/releases/latest";
const RELEASES_PAGE = "https://github.com/Diegoutfv/Spotify-Inmortalizado/releases/latest";
const UPDATE_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

function parseVer(v) {
  return String(v).replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
}

function isNewer(a, b) {
  const x = parseVer(a);
  const y = parseVer(b);
  for (let i = 0; i < 3; i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

async function checkForUpdate() {
  try {
    const current = await window.__TAURI__.app.getVersion();
    let latest = null;
    const cached = JSON.parse(ls.get("update_cache") || "null");
    if (cached && Date.now() - cached.at < UPDATE_CHECK_EVERY_MS) {
      latest = cached.tag;
    } else {
      const res = await fetch(UPDATE_API, { headers: { Accept: "application/vnd.github+json" } });
      if (!res.ok) return;
      latest = (await res.json()).tag_name;
      ls.set("update_cache", JSON.stringify({ tag: latest, at: Date.now() }));
    }
    if (!latest || !isNewer(latest, current) || ls.get("update_dismissed") === latest) return;
    $("updateText").textContent = `Hay una nueva versión: ${latest} (tienes ${current})`;
    $("updateBar").hidden = false;
    $("updateGo").onclick = () => openUrl(RELEASES_PAGE);
    $("updateClose").onclick = () => { ls.set("update_dismissed", latest); $("updateBar").hidden = true; };
  } catch {
    // Sin conexión o límite de GitHub: se ignora en silencio.
  }
}

/* ---------- Arranque ---------- */

function startApp() {
  $("login").hidden = true;
  $("app").hidden = false;
  $("player").hidden = false;
  initPlayer();
  setupThumbButtons();
  selectTab("playlists");
  checkForUpdate();
  if (ls.get("obs_overlay") === "1") setObsOverlay(true);
}

$("loginBtn").addEventListener("click", login);
$("logout").addEventListener("click", logout);
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => selectTab(b.dataset.tab)));
$("back").addEventListener("click", () => navGo(-1));
$("searchForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (q) search(q);
});
$("more").addEventListener("click", () => search(searchQuery, true));
$("newPlForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("newPl").value.trim();
  if (name) createPlaylist(name);
});
$("pickerClose").addEventListener("click", () => { $("picker").hidden = true; });
$("like").addEventListener("click", toggleLike);
$("obsBtn").addEventListener("click", () => { $("obsDialog").hidden = false; });
$("obsClose").addEventListener("click", () => { $("obsDialog").hidden = true; });
$("obsDialog").addEventListener("click", (e) => { if (e.target === $("obsDialog")) $("obsDialog").hidden = true; });
$("obsToggle").addEventListener("change", (e) => setObsOverlay(e.target.checked));
$("obsPreset").value = OBS_PRESETS[ls.get("obs_preset")] ? ls.get("obs_preset") : "large";
$("obsRes").value = ["1080", "1440", "2160"].includes(ls.get("obs_res")) ? ls.get("obs_res") : "1440";
$("obsPreset").addEventListener("change", renderObsInfo);
$("obsRes").addEventListener("change", renderObsInfo);
$("obsCopy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("obsUrl").value); $("obsCopy").textContent = "¡Copiado!"; } catch { $("obsUrl").select(); $("obsCopy").textContent = "Cópialo a mano"; }
  setTimeout(() => { $("obsCopy").textContent = "Copiar"; }, 1500);
});
$("lyricsBtn").addEventListener("click", () => toggleLyrics());
$("queueBtn").addEventListener("click", () => toggleQueue());
$("queueClose").addEventListener("click", () => toggleQueue(false));
$("lyricsClose").addEventListener("click", () => toggleLyrics(false));
$("lyricsBody").addEventListener("wheel", () => { lyricsUserScroll = Date.now(); }, { passive: true });
$("lyricsBody").addEventListener("pointerdown", () => { lyricsUserScroll = Date.now(); });
window.addEventListener("keydown", (e) => { if (e.key === "Escape" && (!$("lyrics").hidden || !$("queue").hidden)) setPanel(null); });
$("shuffle").addEventListener("click", () => setShuffle(!shuffleOn));
$("repeat").addEventListener("click", cycleRepeat);
$("plPlay").addEventListener("click", async () => {
  if (!openPl) return;
  await setShuffle(false);
  play([], null, openPl.uri);
});
$("plShuffle").addEventListener("click", async () => {
  if (!openPl) return;
  await setShuffle(true);
  play([], null, openPl.uri);
});
$("toggle").addEventListener("click", ctl.toggle);
$("prev").addEventListener("click", ctl.prev);
$("next").addEventListener("click", ctl.next);
$("vol").addEventListener("input", (e) => {
  setFill(e.target);
  const v = Number(e.target.value) / 100;
  player?.setVolume(v);
});
$("seek").addEventListener("input", (e) => { seeking = true; setFill(e.target); });
$("seek").addEventListener("change", (e) => {
  const frac = Number(e.target.value) / 1000;
  if (lastState) player?.seek(frac * lastState.duration);

  seeking = false;
});

// Buscador dentro de listas.
$("plFilter").addEventListener("input", applyPlFilter);
$("libFilter").addEventListener("input", applyLibFilter);
for (const id of ["plFilter", "libFilter"]) {
  $(id).addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.target.value = ""; e.target.dispatchEvent(new Event("input")); }
  });
}

window.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey && e.key.toLowerCase() === "f")) return;
  const target = !$("view-playlist").hidden ? $("plFilter")
    : !$("view-library").hidden ? $("libFilter")
    : !$("view-search").hidden ? $("q") : null;
  if (target) { e.preventDefault(); target.focus(); target.select(); }
});

$("shuffle").innerHTML = ICON.shuffle;
$("prev").innerHTML = ICON.prev;
$("toggle").innerHTML = ICON.play;
$("next").innerHTML = ICON.next;
$("repeat").innerHTML = ICON.repeat;
$("like").innerHTML = ICON.heart;
$("logout").innerHTML = ICON.logout;
$("obsBtn").innerHTML = ICON.broadcast;
$("lyricsBtn").innerHTML = ICON.lyrics;
$("queueBtn").innerHTML = ICON.queue;
setFill($("vol"));
setFill($("seek"));

$("clientId").value = ls.get("client_id") || "";
if (ls.get("refresh_token") && ls.get("scopes") === SCOPES) {
  startApp();
} else {
  if (ls.get("refresh_token")) {
    clearTokens();
    setLoginMsg("Se añadieron permisos nuevos (playlists y biblioteca): vuelve a iniciar sesión.");
  }
  $("login").hidden = false;
}

// Botones laterales del mouse: 4.º = atrás, 5.º = adelante (e.button 3 y 4).
for (const type of ["mousedown", "mouseup"]) {
  window.addEventListener(type, (e) => {
    if (e.button !== 3 && e.button !== 4) return;
    e.preventDefault();
    if (type === "mouseup") navGo(e.button === 3 ? -1 : 1);
  });
}

// Guía de bienvenida: abrir dashboard y copiar el Redirect URI
$("openDash").addEventListener("click", (e) => { e.preventDefault(); openUrl("https://developer.spotify.com/dashboard"); });
$("copyUri").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(REDIRECT_URI); $("copyUri").textContent = "¡Copiado!"; } catch { $("copyUri").textContent = "Cópialo a mano"; }
  setTimeout(() => { $("copyUri").textContent = "Copiar"; }, 1500);
});