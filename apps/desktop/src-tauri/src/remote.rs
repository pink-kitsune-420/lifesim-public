//! Phone access (T-804): while it's switched on, the desktop app serves the game to other devices on the home
//! network or the tailnet. A phone gets:
//!
//! - the game itself (the same built web app the window shows, marked as a remote copy);
//! - `/api/kv/*`: the PC's save folder, through the same `FileKv` the window uses, so both play the same lives;
//! - `/ai/v1/*`: the model server the PC's game is set up with, relayed (the phone can't reach `127.0.0.1` on the
//!   PC, and nothing else can be reached this way).
//! - `/img/<token>/*`: the PC's ComfyUI, for scene pictures and portraits (T-806): only queueing a picture, asking
//!   about it, fetching it and uploading a style picture.
//!
//! Saves and AI need the pairing token (`Authorization: Bearer <token>`), which travels in the link's `#pair=`
//! fragment (never sent over the network by the browser) and is kept by the phone. Picture requests come from a
//! ComfyUI client that can't add a header, so they carry the token in the path instead. The page itself is the open
//! source game and needs no token.

use std::io::{self, Read};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde_json::{json, Value};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

use crate::kv::FileKv;

/// A save batch (a log chunk, the world state) is well under this; anything bigger is refused.
const MAX_BODY: usize = 32 * 1024 * 1024;

/// Looks up one of the built web app's files: bytes and MIME type.
pub type Assets = dyn Fn(&str) -> Option<(Vec<u8>, String)> + Send + Sync;

/// The model server the PC's game uses: where AI requests are relayed, with the PC's API key (if any).
#[derive(Clone, Debug)]
pub struct Ai {
    pub endpoint: String,
    pub key: String,
}

pub struct Host {
    kv: Arc<Mutex<FileKv>>,
    assets: Box<Assets>,
    token: String,
    ai: Option<Ai>,
    /// The PC's ComfyUI address, for pictures (T-806).
    images: Option<String>,
    agent: ureq::Agent,
    /// For pictures: an sdapi server answers when the picture is done, and may have to start up first.
    slow: ureq::Agent,
}

impl Host {
    pub fn new(kv: Arc<Mutex<FileKv>>, assets: Box<Assets>, token: String, ai: Option<Ai>, images: Option<String>) -> Self {
        let agent = ureq::AgentBuilder::new().timeout_connect(Duration::from_secs(5)).timeout_read(Duration::from_secs(120)).build();
        let slow = ureq::AgentBuilder::new().timeout_connect(Duration::from_secs(5)).timeout_read(Duration::from_secs(15 * 60)).build();
        Host { kv, assets, token, ai, images, agent, slow }
    }

    fn handle(&self, mut req: Request) {
        let url = req.url().to_string();
        let path = url.split(['?', '#']).next().unwrap_or("/").to_string();
        let reply = if path.starts_with("/api/") {
            self.api(&mut req, &path)
        } else if path.starts_with("/ai/v1/") || path == "/ai/v1" {
            self.relay(&mut req, &url)
        } else if path.starts_with("/img/") {
            self.images(&mut req, &url)
        } else {
            self.asset(&path)
        };
        let _ = req.respond(reply);
    }

    fn authorized(&self, req: &Request) -> bool {
        let want = format!("Bearer {}", self.token);
        req.headers().iter().any(|h| h.field.equiv("Authorization") && h.value.as_str() == want)
    }

    // ---- the game ----

    fn asset(&self, path: &str) -> Reply {
        let name = if path == "/" { "/index.html" } else { path };
        let Some((mut bytes, mime)) = (self.assets)(name) else {
            return text(404, "Not found.");
        };
        if name == "/index.html" {
            // Tells the page it's a remote copy: saves and AI go through this host.
            let html = String::from_utf8_lossy(&bytes).replacen("</head>", "  <meta name=\"lifesim-remote\" content=\"1\" />\n  </head>", 1);
            bytes = html.into_bytes();
        }
        // Built files have content hashes in their names and never change; the page itself must be fresh.
        let cache = if name.starts_with("/assets/") { "public, max-age=31536000, immutable" } else { "no-cache" };
        reply(200, &mime, bytes, cache)
    }

    // ---- saves ----

    fn api(&self, req: &mut Request, path: &str) -> Reply {
        // Lets a page tell "not paired" from "not reachable" without a token.
        if path == "/api/hello" {
            return json_reply(200, json!({ "lifesim": true }));
        }
        if !self.authorized(req) {
            return json_reply(401, json!({ "error": "This device isn't paired with the PC." }));
        }
        if *req.method() != Method::Post {
            return json_reply(405, json!({ "error": "POST only." }));
        }
        let body = match read_body(req) {
            Ok(b) => b,
            Err(r) => return r,
        };
        match self.kv_call(path, &body) {
            Ok(v) => json_reply(200, v),
            Err((status, msg)) => json_reply(status, json!({ "error": msg })),
        }
    }

    fn kv_call(&self, path: &str, body: &[u8]) -> Result<Value, (u16, String)> {
        let v: Value = serde_json::from_slice(body).map_err(|e| (400, format!("bad request: {e}")))?;
        let field = |name: &str| v.get(name).cloned().ok_or((400, format!("missing \"{name}\"")));
        let kv = self.kv.lock().map_err(|_| (500, "save storage is unavailable".to_string()))?;
        let io = |e: io::Error| (500, format!("couldn't access saves: {e}"));
        let parse = |e: serde_json::Error| (400, format!("bad request: {e}"));
        match path {
            "/api/kv/get" => {
                let key: String = serde_json::from_value(field("key")?).map_err(parse)?;
                Ok(json!({ "value": kv.get(&key).map_err(io)? }))
            }
            "/api/kv/set" => {
                let entries: Vec<(String, String)> = serde_json::from_value(field("entries")?).map_err(parse)?;
                kv.set_many(entries).map_err(io)?;
                Ok(json!({}))
            }
            "/api/kv/del" => {
                let keys: Vec<String> = serde_json::from_value(field("keys")?).map_err(parse)?;
                kv.del_many(keys).map_err(io)?;
                Ok(json!({}))
            }
            "/api/kv/keys" => {
                let prefix: String = serde_json::from_value(field("prefix")?).map_err(parse)?;
                Ok(json!({ "keys": kv.keys(&prefix).map_err(io)? }))
            }
            _ => Err((404, "no such call".to_string())),
        }
    }

    // ---- the AI relay ----

    fn relay(&self, req: &mut Request, url: &str) -> Reply {
        if !self.authorized(req) {
            return json_reply(401, json!({ "error": { "message": "This device isn't paired with the PC." } }));
        }
        let Some(ai) = &self.ai else {
            return json_reply(503, json!({ "error": { "message": "The AI isn't set up in the game on the PC." } }));
        };
        // Only paths under the configured endpoint: no "..", nothing that could change the host.
        let rest = &url["/ai/v1".len()..];
        let path_part = rest.split('?').next().unwrap_or("");
        // No percent-encoding either: "%2e%2e" would get past the check and could be decoded upstream.
        let safe = rest.chars().all(|c| c.is_ascii_alphanumeric() || "/-_.?=&".contains(c));
        if !safe || path_part.split('/').any(|seg| seg == ".." || seg == ".") {
            return json_reply(400, json!({ "error": { "message": "That isn't an AI request." } }));
        }
        let target = format!("{}{}", ai.endpoint.trim_end_matches('/'), rest);
        // The phone's token stays here; the server gets the PC's own key, if it has one.
        let key = (!ai.key.is_empty()).then(|| ai.key.clone());
        self.forward(req, &target, key.as_deref(), "The PC couldn't reach its AI server")
    }

    // ---- the picture relay (T-806) ----

    fn images(&self, req: &mut Request, url: &str) -> Reply {
        let refused = |status: u16, msg: &str| json_reply(status, json!({ "error": msg }));
        let rest = &url["/img/".len()..];
        let (token, call) = rest.split_once('/').unwrap_or((rest, ""));
        if token != self.token {
            return refused(401, "This device isn't paired with the PC.");
        }
        let Some(base) = &self.images else {
            return refused(503, "Pictures aren't set up in the game on the PC.");
        };
        // The calls a picture needs (ComfyUI's four, or sdapi's one), and nothing else those servers offer: no
        // settings, no models, no shutdown.
        let safe = call.chars().all(|c| c.is_ascii_alphanumeric() || "/-_.?=&".contains(c)) && !call.contains("..");
        let path = call.split('?').next().unwrap_or("");
        let method = req.method().clone();
        let allowed = safe
            && match (&method, path) {
                (Method::Post, "prompt") | (Method::Post, "upload/image") | (Method::Post, "sdapi/v1/txt2img") => true,
                (Method::Get, "view") => true,
                (Method::Get, p) => p.strip_prefix("history/").is_some_and(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')),
                _ => false,
            };
        if !allowed {
            return refused(400, "That isn't a picture request.");
        }
        let target = format!("{}/{}", base.trim_end_matches('/'), call);
        self.forward_with(&self.slow, req, &target, None, "The PC couldn't reach its picture server")
    }

    /// Send the request on to `target` and stream the answer back.
    fn forward(&self, req: &mut Request, target: &str, bearer: Option<&str>, unreachable: &str) -> Reply {
        self.forward_with(&self.agent, req, target, bearer, unreachable)
    }

    fn forward_with(&self, agent: &ureq::Agent, req: &mut Request, target: &str, bearer: Option<&str>, unreachable: &str) -> Reply {
        let content_type = req.headers().iter().find(|h| h.field.equiv("Content-Type")).map(|h| h.value.as_str().to_string());
        let body = match read_body(req) {
            Ok(b) => b,
            Err(r) => return r,
        };
        let mut call = agent.request(req.method().as_str(), target);
        if let Some(key) = bearer {
            call = call.set("Authorization", &format!("Bearer {key}"));
        }
        if let Some(ct) = &content_type {
            call = call.set("Content-Type", ct);
        }
        let result = if body.is_empty() && *req.method() == Method::Get { call.call() } else { call.send_bytes(&body) };
        match result {
            Ok(resp) | Err(ureq::Error::Status(_, resp)) => {
                let status = resp.status();
                let ct = resp.content_type().to_string();
                // Streamed through as it arrives (replies can stream token by token).
                Response::new(
                    StatusCode(status),
                    vec![header("Content-Type", &ct), header("Cache-Control", "no-store")],
                    Box::new(resp.into_reader()) as Box<dyn Read + Send>,
                    None,
                    None,
                )
            }
            Err(e) => json_reply(502, json!({ "error": { "message": format!("{unreachable}: {e}") } })),
        }
    }
}

/// A running phone-access server; `stop` closes it.
pub struct Running {
    server: Arc<Server>,
    thread: Option<thread::JoinHandle<()>>,
    pub port: u16,
}

impl Running {
    pub fn stop(mut self) {
        self.server.unblock();
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

/// Serve `host` on `addr` ("0.0.0.0:5179"; port 0 picks a free one). Each request gets its own thread, so a slow
/// AI reply doesn't hold up saving.
pub fn start(host: Host, addr: &str) -> Result<Running, String> {
    let server = Arc::new(Server::http(addr).map_err(|e| format!("couldn't open {addr}: {e}"))?);
    let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(0);
    let host = Arc::new(host);
    let accept = server.clone();
    let thread = thread::spawn(move || {
        for req in accept.incoming_requests() {
            let host = host.clone();
            thread::spawn(move || host.handle(req));
        }
    });
    Ok(Running { server, thread: Some(thread), port })
}

/// A way to reach this PC: "Tailscale", "Wi-Fi" or "Ethernet", and the link with the pairing code.
#[derive(serde::Serialize, Clone, Debug)]
pub struct Link {
    pub label: String,
    pub url: String,
}

/// Links for the PC's Tailscale, Wi-Fi and wired addresses (other interfaces, such as other VPNs, are left out).
pub fn links(port: u16, token: &str) -> Vec<Link> {
    let mut out: Vec<(u8, Link)> = vec![];
    for iface in if_addrs::get_if_addrs().unwrap_or_default() {
        let std::net::IpAddr::V4(ip) = iface.ip() else { continue };
        if ip.is_loopback() {
            continue;
        }
        let (rank, label) = match iface.name.as_str() {
            n if n.starts_with("tailscale") => (0, "Tailscale"),
            n if n.starts_with("wl") => (1, "Wi-Fi"),
            n if n.starts_with("en") || n.starts_with("eth") => (2, "Ethernet"),
            _ => continue,
        };
        out.push((rank, Link { label: label.to_string(), url: format!("http://{ip}:{port}/#pair={token}") }));
    }
    out.sort_by_key(|(rank, _)| *rank);
    out.into_iter().map(|(_, l)| l).collect()
}

/// A new pairing code: 128 random bits as hex.
pub fn new_token() -> String {
    let mut buf = [0u8; 16];
    getrandom::getrandom(&mut buf).expect("the system has no random source");
    buf.iter().map(|b| format!("{b:02x}")).collect()
}

// ---- replies ----

type Reply = Response<Box<dyn Read + Send>>;

fn header(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).expect("valid header")
}

fn reply(status: u16, content_type: &str, body: Vec<u8>, cache: &str) -> Reply {
    let len = body.len();
    Response::new(
        StatusCode(status),
        vec![header("Content-Type", content_type), header("Cache-Control", cache)],
        Box::new(io::Cursor::new(body)) as Box<dyn Read + Send>,
        Some(len),
        None,
    )
}

fn json_reply(status: u16, v: Value) -> Reply {
    reply(status, "application/json", v.to_string().into_bytes(), "no-store")
}

fn text(status: u16, msg: &str) -> Reply {
    reply(status, "text/plain; charset=utf-8", msg.as_bytes().to_vec(), "no-store")
}

fn read_body(req: &mut Request) -> Result<Vec<u8>, Reply> {
    if req.body_length().is_some_and(|n| n > MAX_BODY) {
        return Err(json_reply(413, json!({ "error": "too big" })));
    }
    let mut body = vec![];
    req.as_reader().take(MAX_BODY as u64 + 1).read_to_end(&mut body).map_err(|e| json_reply(400, json!({ "error": e.to_string() })))?;
    if body.len() > MAX_BODY {
        return Err(json_reply(413, json!({ "error": "too big" })));
    }
    Ok(body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    const TOKEN: &str = "0123456789abcdef0123456789abcdef";

    fn temp_kv(name: &str) -> Arc<Mutex<FileKv>> {
        let dir = std::env::temp_dir().join(format!("lifesim-remote-test-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        Arc::new(Mutex::new(FileKv::open(dir).unwrap()))
    }

    fn assets() -> Box<Assets> {
        let files: HashMap<&str, (&str, &str)> = HashMap::from([
            ("/index.html", ("<html><head><title>x</title></head><body></body></html>", "text/html")),
            ("/assets/app-1234.js", ("console.log(1)", "text/javascript")),
        ]);
        Box::new(move |p| files.get(p).map(|(b, m)| (b.as_bytes().to_vec(), m.to_string())))
    }

    fn serve(name: &str, ai: Option<Ai>) -> (Running, String, Arc<Mutex<FileKv>>) {
        serve_with(name, ai, None)
    }

    fn serve_with(name: &str, ai: Option<Ai>, images: Option<String>) -> (Running, String, Arc<Mutex<FileKv>>) {
        let kv = temp_kv(name);
        let running = start(Host::new(kv.clone(), assets(), TOKEN.to_string(), ai, images), "127.0.0.1:0").unwrap();
        let base = format!("http://127.0.0.1:{}", running.port);
        (running, base, kv)
    }

    /// (status, body) for a request, whatever the status.
    fn call(method: &str, url: &str, token: Option<&str>, body: Option<Value>) -> (u16, String) {
        let mut r = ureq::request(method, url);
        if let Some(t) = token {
            r = r.set("Authorization", &format!("Bearer {t}"));
        }
        let res = match body {
            Some(b) => r.send_json(b),
            None => r.call(),
        };
        match res {
            Ok(resp) | Err(ureq::Error::Status(_, resp)) => (resp.status(), resp.into_string().unwrap()),
            Err(e) => panic!("{e}"),
        }
    }

    #[test]
    fn serves_the_game_marked_as_remote() {
        let (running, base, _) = serve("assets", None);
        let (status, html) = call("GET", &format!("{base}/"), None, None);
        assert_eq!(status, 200);
        assert!(html.contains(r#"<meta name="lifesim-remote" content="1" />"#), "{html}");
        assert_eq!(call("GET", &format!("{base}/assets/app-1234.js"), None, None), (200, "console.log(1)".to_string()));
        assert_eq!(call("GET", &format!("{base}/../../etc/passwd"), None, None).0, 404);
        assert_eq!(call("GET", &format!("{base}/api/hello"), None, None).0, 200);
        running.stop();
    }

    #[test]
    fn saves_need_the_pairing_token_and_share_the_pcs_folder() {
        let (running, base, kv) = serve("kv", None);
        let set = json!({ "entries": [["slot:a", "{\"name\":\"Alex\"}"], ["log:a:0", "[]"]] });
        assert_eq!(call("POST", &format!("{base}/api/kv/set"), None, Some(set.clone())).0, 401);
        assert_eq!(call("POST", &format!("{base}/api/kv/set"), Some("wrong"), Some(set.clone())).0, 401);
        assert_eq!(call("POST", &format!("{base}/api/kv/set"), Some(TOKEN), Some(set)).0, 200);
        // The desktop window's side sees what the phone wrote.
        assert_eq!(kv.lock().unwrap().get("slot:a").unwrap().as_deref(), Some("{\"name\":\"Alex\"}"));
        let (status, body) = call("POST", &format!("{base}/api/kv/get"), Some(TOKEN), Some(json!({ "key": "slot:a" })));
        assert_eq!((status, body), (200, json!({ "value": "{\"name\":\"Alex\"}" }).to_string()));
        let (_, body) = call("POST", &format!("{base}/api/kv/keys"), Some(TOKEN), Some(json!({ "prefix": "" })));
        assert_eq!(body, json!({ "keys": ["log:a:0", "slot:a"] }).to_string());
        assert_eq!(call("POST", &format!("{base}/api/kv/del"), Some(TOKEN), Some(json!({ "keys": ["log:a:0"] }))).0, 200);
        let (_, body) = call("POST", &format!("{base}/api/kv/get"), Some(TOKEN), Some(json!({ "key": "log:a:0" })));
        assert_eq!(body, json!({ "value": null }).to_string());
        assert_eq!(call("POST", &format!("{base}/api/kv/get"), Some(TOKEN), Some(json!({}))).0, 400);
        assert_eq!(call("GET", &format!("{base}/api/kv/get"), Some(TOKEN), None).0, 405);
        running.stop();
    }

    /// Status of a GET sent byte for byte, with the token.
    fn raw_get(port: u16, path: &str) -> u16 {
        use std::io::Write;
        let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(s, "GET {path} HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer {TOKEN}\r\nConnection: close\r\n\r\n").unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out.split(' ').nth(1).unwrap().parse().unwrap()
    }

    /// A stand-in model server: answers every request with its path and the Authorization header it got.
    fn fake_model() -> (Arc<Server>, String) {
        let server = Arc::new(Server::http("127.0.0.1:0").unwrap());
        let port = server.server_addr().to_ip().unwrap().port();
        let s = server.clone();
        thread::spawn(move || {
            for mut req in s.incoming_requests() {
                let auth = req.headers().iter().find(|h| h.field.equiv("Authorization")).map(|h| h.value.to_string()).unwrap_or_default();
                let mut body = String::new();
                req.as_reader().read_to_string(&mut body).unwrap();
                let out = json!({ "path": req.url(), "auth": auth, "body": body }).to_string();
                let status = if req.url().contains("missing") { 404 } else { 200 };
                let _ = req.respond(reply(status, "application/json", out.into_bytes(), "no-store"));
            }
        });
        (server, format!("http://127.0.0.1:{port}/v1"))
    }

    #[test]
    fn ai_requests_go_to_the_pcs_model_server_only() {
        let (model, endpoint) = fake_model();
        let (running, base, _) = serve("ai", Some(Ai { endpoint, key: "pc-secret".into() }));
        let req = json!({ "model": "m", "messages": [] });
        assert_eq!(call("POST", &format!("{base}/ai/v1/chat/completions"), None, Some(req.clone())).0, 401);
        let (status, body) = call("POST", &format!("{base}/ai/v1/chat/completions"), Some(TOKEN), Some(req.clone()));
        assert_eq!(status, 200);
        let got: Value = serde_json::from_str(&body).unwrap();
        assert_eq!(got["path"], "/v1/chat/completions");
        // The PC's key, never the phone's pairing code.
        assert_eq!(got["auth"], "Bearer pc-secret");
        assert_eq!(serde_json::from_str::<Value>(got["body"].as_str().unwrap()).unwrap(), req);
        // GET (the model list) and the server's own errors pass through.
        assert_eq!(call("GET", &format!("{base}/ai/v1/models"), Some(TOKEN), None).0, 200);
        assert_eq!(call("GET", &format!("{base}/ai/v1/missing"), Some(TOKEN), None).0, 404);
        // Nothing outside the endpoint (sent raw: an HTTP client would tidy the dots away first).
        let port = running.port;
        assert_eq!(raw_get(port, "/ai/v1/../../admin"), 400);
        assert_eq!(raw_get(port, "/ai/v1/%2e%2e/admin"), 400);
        assert_eq!(raw_get(port, "/ai/v1/models"), 200);
        running.stop();
        model.unblock();
    }

    #[test]
    fn without_an_ai_setting_the_relay_says_so() {
        let (running, base, _) = serve("no-ai", None);
        assert_eq!(call("POST", &format!("{base}/ai/v1/chat/completions"), Some(TOKEN), Some(json!({}))).0, 503);
        running.stop();
    }

    #[test]
    fn picture_requests_reach_only_comfyuis_picture_calls() {
        let (comfy, endpoint) = fake_model();
        let (running, base, _) = serve_with("img", None, Some(endpoint.trim_end_matches("/v1").to_string()));
        let img = format!("{base}/img/{TOKEN}");
        // The pairing code is in the path (ComfyUI's client can't add a header), and it stays here.
        assert_eq!(call("POST", &format!("{base}/img/{}/prompt", "f".repeat(32)), None, Some(json!({}))).0, 401);
        assert_eq!(call("POST", &format!("{base}/img/prompt"), None, Some(json!({}))).0, 401);
        let (status, body) = call("POST", &format!("{img}/prompt"), None, Some(json!({ "prompt": { "a": 1 } })));
        assert_eq!(status, 200);
        let echoed: Value = serde_json::from_str(&body).unwrap();
        assert_eq!(echoed["path"], "/prompt");
        assert_eq!(echoed["auth"], "");
        assert!(echoed["body"].as_str().unwrap().contains("\"a\":1"));
        assert_eq!(call("GET", &format!("{img}/history/3f2a-77"), None, None).0, 200);
        let (status, body) = call("GET", &format!("{img}/view?filename=ComfyUI_temp_x_00001_.png&subfolder=&type=temp"), None, None);
        assert_eq!(status, 200);
        assert!(body.contains("/view?filename=ComfyUI_temp_x_00001_.png"));
        assert_eq!(call("POST", &format!("{img}/sdapi/v1/txt2img"), None, Some(json!({ "prompt": "x" }))).0, 200);
        // A style picture upload keeps its multipart boundary.
        let r = ureq::post(&format!("{img}/upload/image"))
            .set("Content-Type", "multipart/form-data; boundary=XyZ")
            .send_bytes(b"--XyZ\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--XyZ--\r\n")
            .unwrap();
        assert!(r.into_string().unwrap().contains("name=\\\"overwrite\\\""));
        // Nothing else ComfyUI offers: settings, models, the queue, shutting it down.
        for (m, p) in [("GET", "system_stats"), ("POST", "interrupt"), ("GET", "object_info"), ("POST", "free"), ("GET", "history"), ("GET", "prompt"), ("POST", "view"), ("GET", "userdata/x"), ("POST", "history/1"), ("POST", "sdapi/v1/options"), ("GET", "sdapi/v1/sd-models"), ("POST", "sdapi/v1/img2img")] {
            let body = (m == "POST").then(|| json!({}));
            assert_eq!(call(m, &format!("{img}/{p}"), None, body).0, 400, "{m} {p}");
        }
        assert_eq!(raw_get(running.port, &format!("/img/{TOKEN}/history/../system_stats")), 400);
        assert_eq!(raw_get(running.port, &format!("/img/{TOKEN}/view?filename=%2e%2e%2fx")), 400);
        running.stop();
        comfy.unblock();
    }

    #[test]
    fn without_a_picture_server_the_relay_says_so() {
        let (running, base, _) = serve("img-off", None);
        assert_eq!(call("POST", &format!("{base}/img/{TOKEN}/prompt"), None, Some(json!({}))).0, 503);
        running.stop();
    }

    #[test]
    fn stopping_closes_the_port() {
        let (running, base, _) = serve("stop", None);
        running.stop();
        assert!(ureq::get(&format!("{base}/api/hello")).timeout(Duration::from_secs(2)).call().is_err());
    }

    #[test]
    fn tokens_are_random_and_long() {
        let a = new_token();
        assert_eq!(a.len(), 32);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, new_token());
    }
}
