// lifesim desktop: the web app (apps/web) in a native window, with saves as files on disk instead of IndexedDB,
// and optional phone access (remote.rs) to the same saves.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod kv;
mod remote;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use kv::FileKv;
use tauri::{AppHandle, Manager, State};

/// The save folder, shared by the window's commands and the phone-access server.
struct Saves(Arc<Mutex<FileKv>>);

type Reply<T> = Result<T, String>;

fn with<T>(saves: &State<Saves>, f: impl FnOnce(&FileKv) -> std::io::Result<T>) -> Reply<T> {
    let kv = saves.0.lock().map_err(|_| "save storage is unavailable".to_string())?;
    f(&kv).map_err(|e| format!("couldn't access saves in {}: {e}", kv.dir().display()))
}

#[tauri::command]
fn kv_get(saves: State<Saves>, key: String) -> Reply<Option<String>> {
    with(&saves, |kv| kv.get(&key))
}

#[tauri::command]
fn kv_set_many(saves: State<Saves>, entries: Vec<(String, String)>) -> Reply<()> {
    with(&saves, |kv| kv.set_many(entries))
}

#[tauri::command]
fn kv_del_many(saves: State<Saves>, keys: Vec<String>) -> Reply<()> {
    with(&saves, |kv| kv.del_many(keys))
}

#[tauri::command]
fn kv_keys(saves: State<Saves>, prefix: String) -> Reply<Vec<String>> {
    with(&saves, |kv| kv.keys(&prefix))
}

#[tauri::command]
fn saves_dir(saves: State<Saves>) -> Reply<String> {
    with(&saves, |kv| Ok(kv.dir().display().to_string()))
}

// ---- phone access ----

/// Phone access: the running server, what was last asked for, and where the pairing code is kept.
struct Phone(Mutex<PhoneState>);

struct PhoneState {
    running: Option<remote::Running>,
    ai: Option<remote::Ai>,
    /// The ComfyUI address picture requests are relayed to (T-806).
    images: Option<String>,
    /// `<data dir>/lifesim/phone-pairing`: kept so a paired phone stays paired between runs.
    token_file: PathBuf,
}

#[derive(serde::Serialize, Clone)]
struct PhoneInfo {
    port: u16,
    links: Vec<remote::Link>,
}

/// The first free port from 5179 (or LIFESIM_PHONE_PORT).
fn phone_ports() -> Vec<u16> {
    match std::env::var("LIFESIM_PHONE_PORT").ok().and_then(|p| p.parse().ok()) {
        Some(p) => vec![p],
        None => (5179..5189).collect(),
    }
}

fn token(file: &PathBuf, fresh: bool) -> Reply<String> {
    if !fresh {
        if let Ok(t) = std::fs::read_to_string(file) {
            let t = t.trim().to_string();
            if t.len() == 32 && t.chars().all(|c| c.is_ascii_hexdigit()) {
                return Ok(t);
            }
        }
    }
    let t = remote::new_token();
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    write_private(file, &t).map_err(|e| format!("couldn't keep the pairing code: {e}"))?;
    Ok(t)
}

/// Readable by this user only.
fn write_private(file: &PathBuf, text: &str) -> std::io::Result<()> {
    use std::io::Write;
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    opts.open(file)?.write_all(text.as_bytes())
}

fn start_phone(app: &AppHandle, saves: &Saves, state: &mut PhoneState, fresh_token: bool) -> Reply<PhoneInfo> {
    if let Some(r) = state.running.take() {
        r.stop();
    }
    if clone_assets(app)("/index.html").is_none() {
        return Err("Phone access serves the built game: use the installed app (npm run desktop:build), not desktop:dev.".into());
    }
    let token = token(&state.token_file, fresh_token)?;
    let mut last = String::new();
    for port in phone_ports() {
        let host = remote::Host::new(saves.0.clone(), clone_assets(app), token.clone(), state.ai.clone(), state.images.clone());
        match remote::start(host, &format!("0.0.0.0:{port}")) {
            Ok(running) => {
                let info = PhoneInfo { port: running.port, links: remote::links(running.port, &token) };
                state.running = Some(running);
                return Ok(info);
            }
            Err(e) => last = e,
        }
    }
    Err(format!("Couldn't start phone access: {last}"))
}

/// The built web app embedded in this binary, by path.
fn clone_assets(app: &AppHandle) -> Box<remote::Assets> {
    let handle = app.clone();
    Box::new(move |path: &str| {
        let resolver = handle.asset_resolver();
        resolver
            .get(path.to_string())
            .or_else(|| resolver.get(path.trim_start_matches('/').to_string()))
            .map(|a| (a.bytes().to_vec(), a.mime_type().to_string()))
    })
}

/// Turn phone access on (or restart it), relaying AI requests to `ai_endpoint` with `ai_key`, and picture requests
/// to the ComfyUI at `img_endpoint` (T-806; empty for none).
#[tauri::command]
fn phone_start(app: AppHandle, saves: State<Saves>, phone: State<Phone>, ai_endpoint: String, ai_key: String, img_endpoint: Option<String>) -> Reply<PhoneInfo> {
    let mut state = phone.0.lock().map_err(|_| "phone access is unavailable".to_string())?;
    state.ai = ai_endpoint.starts_with("http").then(|| remote::Ai { endpoint: ai_endpoint, key: ai_key });
    state.images = img_endpoint.filter(|e| e.starts_with("http"));
    start_phone(&app, &saves, &mut state, false)
}

#[tauri::command]
fn phone_stop(phone: State<Phone>) -> Reply<()> {
    let mut state = phone.0.lock().map_err(|_| "phone access is unavailable".to_string())?;
    if let Some(r) = state.running.take() {
        r.stop();
    }
    Ok(())
}

#[tauri::command]
fn phone_status(phone: State<Phone>) -> Reply<Option<PhoneInfo>> {
    let state = phone.0.lock().map_err(|_| "phone access is unavailable".to_string())?;
    let token = std::fs::read_to_string(&state.token_file).unwrap_or_default();
    Ok(state.running.as_ref().map(|r| PhoneInfo { port: r.port, links: remote::links(r.port, token.trim()) }))
}

/// A new pairing code: phones paired before have to scan the new one.
#[tauri::command]
fn phone_forget(app: AppHandle, saves: State<Saves>, phone: State<Phone>) -> Reply<Option<PhoneInfo>> {
    let mut state = phone.0.lock().map_err(|_| "phone access is unavailable".to_string())?;
    if state.running.is_some() {
        return start_phone(&app, &saves, &mut state, true).map(Some);
    }
    token(&state.token_file, true)?;
    Ok(None)
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            // ~/.local/share/lifesim/saves on Linux. LIFESIM_SAVES_DIR overrides it (for testing).
            let dir: PathBuf = match std::env::var_os("LIFESIM_SAVES_DIR") {
                Some(dir) => dir.into(),
                None => app.path().data_dir()?.join("lifesim").join("saves"),
            };
            let token_file = dir.parent().map(|p| p.join("phone-pairing")).unwrap_or_else(|| dir.join("phone-pairing"));
            let saves = Saves(Arc::new(Mutex::new(FileKv::open(&dir)?)));
            let mut phone = PhoneState { running: None, ai: None, images: None, token_file };
            // LIFESIM_PHONE=1: phone access on from the start, relaying AI to the default local server and pictures
            // to LIFESIM_PHONE_IMAGES (default: ComfyUI's address), for testing without clicking through the window.
            // Prints the links.
            if std::env::var("LIFESIM_PHONE").as_deref() == Ok("1") {
                phone.ai = Some(remote::Ai { endpoint: "http://127.0.0.1:8080/v1".into(), key: String::new() });
                phone.images = Some(std::env::var("LIFESIM_PHONE_IMAGES").unwrap_or_else(|_| "http://127.0.0.1:8188".into()));
                match start_phone(app.handle(), &saves, &mut phone, false) {
                    Ok(info) => info.links.iter().for_each(|l| println!("phone access: {} {}", l.label, l.url)),
                    Err(e) => eprintln!("phone access: {e}"),
                }
            }
            app.manage(saves);
            app.manage(Phone(Mutex::new(phone)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            kv_get,
            kv_set_many,
            kv_del_many,
            kv_keys,
            saves_dir,
            phone_start,
            phone_stop,
            phone_status,
            phone_forget
        ])
        .run(tauri::generate_context!())
        .expect("lifesim failed to start");
}
