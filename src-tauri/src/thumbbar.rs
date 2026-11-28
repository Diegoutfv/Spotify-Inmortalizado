//! Botones en la miniatura de la barra de tareas de Windows:
//! me gusta, anterior, play/pausa y siguiente.
//!
//! Los clics llegan al frontend como el evento `thumb-click` ("like", "prev", "playpause", "next").
//! Todo se ejecuta en el hilo de la interfaz (el que posee la ventana).
use std::{
    cell::RefCell,
    ffi::c_void,
    mem::size_of,
    ptr,
    sync::{
        atomic::{AtomicU32, Ordering},
        OnceLock,
    },
};

use tauri::{AppHandle, Emitter};
use windows::{
    core::w,
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        Graphics::Gdi::{
            CreateBitmap, CreateDIBSection, DeleteObject, GetDC, ReleaseDC, BITMAPINFO,
            BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ,
        },
        System::Com::{
            CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
        },
        UI::{
            Shell::{
                DefSubclassProc, ITaskbarList3, SetWindowSubclass, TaskbarList, THBF_ENABLED,
                THBN_CLICKED, THB_FLAGS, THB_ICON, THB_TOOLTIP, THUMBBUTTON,
            },
            WindowsAndMessaging::{
                CreateIconIndirect, RegisterWindowMessageW, HICON, ICONINFO, WM_COMMAND,
            },
        },
    },
};

const SIZE: usize = 32;
const ID_LIKE: u32 = 1;
const ID_PREV: u32 = 2;
const ID_PLAY: u32 = 3;
const ID_NEXT: u32 = 4;

struct Icons {
    heart: HICON,
    heart_fill: HICON,
    prev: HICON,
    next: HICON,
    play: HICON,
    pause: HICON,
}

struct Ui {
    taskbar: ITaskbarList3,
    hwnd: HWND,
    icons: Icons,
    playing: bool,
    liked: bool,
}

thread_local! {
    static UI: RefCell<Option<Ui>> = const { RefCell::new(None) };
}

static APP: OnceLock<AppHandle> = OnceLock::new();
static BUTTON_MSG: AtomicU32 = AtomicU32::new(0);

/* ---------- Dibujo de los iconos (32x32, antialias por supermuestreo) ---------- */

fn in_tri(px: f32, py: f32, a: (f32, f32), b: (f32, f32), c: (f32, f32)) -> bool {
    let side = |p1: (f32, f32), p2: (f32, f32)| (px - p2.0) * (p1.1 - p2.1) - (p1.0 - p2.0) * (py - p2.1);
    let (d1, d2, d3) = (side(a, b), side(b, c), side(c, a));
    let neg = d1 < 0.0 || d2 < 0.0 || d3 < 0.0;
    let pos = d1 > 0.0 || d2 > 0.0 || d3 > 0.0;
    !(neg && pos)
}

fn in_rect(px: f32, py: f32, x0: f32, y0: f32, x1: f32, y1: f32) -> bool {
    px >= x0 && px <= x1 && py >= y0 && py <= y1
}

/// Corazón: curva implícita (x²+y²-1)³ - x²y³ <= 0, centrada en (16, cy).
fn in_heart(px: f32, py: f32, cy: f32, scale: f32) -> bool {
    let u = (px - 16.0) / (9.5 * scale);
    let v = (cy - py) / (9.5 * scale);
    let a = u * u + v * v - 1.0;
    a * a * a - u * u * v * v * v <= 0.0
}

fn raster(shape: impl Fn(f32, f32) -> bool, rgb: (u8, u8, u8)) -> Vec<u8> {
    const SS: usize = 4;
    let mut buf = vec![0u8; SIZE * SIZE * 4];
    for y in 0..SIZE {
        for x in 0..SIZE {
            let mut hits = 0usize;
            for sy in 0..SS {
                for sx in 0..SS {
                    let px = x as f32 + (sx as f32 + 0.5) / SS as f32;
                    let py = y as f32 + (sy as f32 + 0.5) / SS as f32;
                    if shape(px, py) {
                        hits += 1;
                    }
                }
            }
            let i = (y * SIZE + x) * 4;
            buf[i] = rgb.2;
            buf[i + 1] = rgb.1;
            buf[i + 2] = rgb.0;
            buf[i + 3] = (hits * 255 / (SS * SS)) as u8;
        }
    }
    buf
}

unsafe fn make_icon(bgra: &[u8]) -> Option<HICON> {
    let hdc = unsafe { GetDC(None) };
    let bi = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: SIZE as i32,
            biHeight: -(SIZE as i32),
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut bits: *mut c_void = ptr::null_mut();
    let color = unsafe { CreateDIBSection(Some(hdc), &bi, DIB_RGB_COLORS, &mut bits, None, 0) }.ok();
    unsafe { ReleaseDC(None, hdc) };
    let color = color?;
    if bits.is_null() {
        let _ = unsafe { DeleteObject(HGDIOBJ(color.0)) };
        return None;
    }
    unsafe { ptr::copy_nonoverlapping(bgra.as_ptr(), bits as *mut u8, bgra.len()) };
    let mask = unsafe { CreateBitmap(SIZE as i32, SIZE as i32, 1, 1, None) };
    let info = ICONINFO {
        fIcon: true.into(),
        xHotspot: 0,
        yHotspot: 0,
        hbmMask: mask,
        hbmColor: color,
    };
    let icon = unsafe { CreateIconIndirect(&info) }.ok();
    let _ = unsafe { DeleteObject(HGDIOBJ(color.0)) };
    let _ = unsafe { DeleteObject(HGDIOBJ(mask.0)) };
    icon
}

fn build_icons() -> Option<Icons> {
    const WHITE: (u8, u8, u8) = (255, 255, 255);
    const RED: (u8, u8, u8) = (255, 66, 87);
    let play = raster(|x, y| in_tri(x, y, (11.0, 6.0), (11.0, 26.0), (26.0, 16.0)), WHITE);
    let pause = raster(
        |x, y| in_rect(x, y, 8.0, 7.0, 14.0, 25.0) || in_rect(x, y, 18.0, 7.0, 24.0, 25.0),
        WHITE,
    );
    let prev = raster(
        |x, y| in_rect(x, y, 7.0, 7.0, 10.0, 25.0) || in_tri(x, y, (25.0, 7.0), (25.0, 25.0), (11.0, 16.0)),
        WHITE,
    );
    let next = raster(
        |x, y| in_rect(x, y, 22.0, 7.0, 25.0, 25.0) || in_tri(x, y, (7.0, 7.0), (7.0, 25.0), (21.0, 16.0)),
        WHITE,
    );
    let heart = raster(|x, y| in_heart(x, y, 17.0, 1.0) && !in_heart(x, y, 16.2, 0.6), WHITE);
    let heart_fill = raster(|x, y| in_heart(x, y, 17.0, 1.0), RED);
    unsafe {
        Some(Icons {
            heart: make_icon(&heart)?,
            heart_fill: make_icon(&heart_fill)?,
            prev: make_icon(&prev)?,
            next: make_icon(&next)?,
            play: make_icon(&play)?,
            pause: make_icon(&pause)?,
        })
    }
}

/* ---------- Botones de la miniatura ---------- */

fn tip(text: &str) -> [u16; 260] {
    let mut t = [0u16; 260];
    for (i, c) in text.encode_utf16().take(259).enumerate() {
        t[i] = c;
    }
    t
}

fn button(id: u32, icon: HICON, text: &str) -> THUMBBUTTON {
    THUMBBUTTON {
        dwMask: THB_ICON | THB_TOOLTIP | THB_FLAGS,
        iId: id,
        iBitmap: 0,
        hIcon: icon,
        szTip: tip(text),
        dwFlags: THBF_ENABLED,
    }
}

fn buttons(ui: &Ui) -> [THUMBBUTTON; 4] {
    let i = &ui.icons;
    [
        button(ID_LIKE, if ui.liked { i.heart_fill } else { i.heart }, "Me gusta"),
        button(ID_PREV, i.prev, "Anterior"),
        button(
            ID_PLAY,
            if ui.playing { i.pause } else { i.play },
            if ui.playing { "Pausa" } else { "Reproducir" },
        ),
        button(ID_NEXT, i.next, "Siguiente"),
    ]
}

fn add_buttons(ui: &Ui) {
    let _ = unsafe { ui.taskbar.ThumbBarAddButtons(ui.hwnd, &buttons(ui)) };
}

/// Cambia el icono de play/pausa y el de me gusta (se llama desde el hilo de la interfaz).
pub fn update(playing: bool, liked: bool) {
    UI.with(|cell| {
        if let Some(ui) = cell.borrow_mut().as_mut() {
            ui.playing = playing;
            ui.liked = liked;
            let _ = unsafe { ui.taskbar.ThumbBarUpdateButtons(ui.hwnd, &buttons(ui)) };
        }
    });
}

unsafe extern "system" fn subclass_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _id: usize,
    _data: usize,
) -> LRESULT {
    let created = BUTTON_MSG.load(Ordering::Relaxed);
    if created != 0 && msg == created {
        // El botón de la barra de tareas se (re)creó: hay que añadir los botones de nuevo.
        UI.with(|cell| {
            if let Some(ui) = cell.borrow().as_ref() {
                add_buttons(ui);
            }
        });
    } else if msg == WM_COMMAND && ((wparam.0 >> 16) & 0xFFFF) as u32 == THBN_CLICKED {
        let name = match (wparam.0 & 0xFFFF) as u32 {
            ID_LIKE => "like",
            ID_PREV => "prev",
            ID_PLAY => "playpause",
            ID_NEXT => "next",
            _ => "",
        };
        if !name.is_empty() {
            if let Some(app) = APP.get() {
                let _ = app.emit("thumb-click", name);
            }
        }
    }
    unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
}

/// Debe llamarse desde el hilo de la interfaz (el `setup` de Tauri lo es).
pub fn start(app: AppHandle, hwnd: isize) {
    let _ = APP.set(app);
    let hwnd = HWND(hwnd as *mut c_void);
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        BUTTON_MSG.store(RegisterWindowMessageW(w!("TaskbarButtonCreated")), Ordering::Relaxed);

        let Ok(taskbar) = CoCreateInstance::<_, ITaskbarList3>(&TaskbarList, None, CLSCTX_INPROC_SERVER)
        else {
            return;
        };
        if taskbar.HrInit().is_err() {
            return;
        }
        let Some(icons) = build_icons() else {
            return;
        };
        let ui = Ui { taskbar, hwnd, icons, playing: false, liked: false };
        // Si el botón de la barra de tareas ya existe, se añaden ahora; si no, al recibir el aviso.
        add_buttons(&ui);
        UI.with(|cell| *cell.borrow_mut() = Some(ui));
        let _ = SetWindowSubclass(hwnd, Some(subclass_proc), 1, 0);
    }
}
