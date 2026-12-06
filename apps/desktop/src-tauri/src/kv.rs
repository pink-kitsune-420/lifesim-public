//! Save storage for the desktop app: the web app's key-value store (`apps/web/src/lib/saves.ts`, interface `KV`)
//! as one file per key in a folder (`~/.local/share/lifesim/saves` on Linux).
//!
//! A batch of writes lands together or not at all: it is first written to a journal file, which is renamed into
//! place (atomic), then applied file by file (each a temp file renamed over the old one), then removed. If the app
//! dies part way, the next start finds the journal and applies it again.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

const EXT: &str = "kv";
const JOURNAL: &str = "journal.batch";
const JOURNAL_TMP: &str = "journal.batch.tmp";

#[derive(serde::Serialize, serde::Deserialize)]
struct Batch {
    set: Vec<(String, String)>,
    del: Vec<String>,
}

pub struct FileKv {
    dir: PathBuf,
}

impl FileKv {
    /// Opens (and creates) the folder, finishing a batch an earlier run didn't.
    pub fn open(dir: impl Into<PathBuf>) -> io::Result<Self> {
        let kv = FileKv { dir: dir.into() };
        fs::create_dir_all(&kv.dir)?;
        let _ = fs::remove_file(kv.dir.join(JOURNAL_TMP));
        let journal = kv.dir.join(JOURNAL);
        if journal.exists() {
            let batch: Batch = serde_json::from_slice(&fs::read(&journal)?).map_err(io::Error::other)?;
            kv.apply(&batch)?;
            fs::remove_file(journal)?;
        }
        Ok(kv)
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn get(&self, key: &str) -> io::Result<Option<String>> {
        match fs::read_to_string(self.path(key)) {
            Ok(text) => Ok(Some(text)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }

    /// Values are JSON text written by the web app.
    pub fn set_many(&self, entries: Vec<(String, String)>) -> io::Result<()> {
        self.commit(Batch { set: entries, del: vec![] })
    }

    pub fn del_many(&self, keys: Vec<String>) -> io::Result<()> {
        self.commit(Batch { set: vec![], del: keys })
    }

    /// Keys starting with `prefix`, sorted.
    pub fn keys(&self, prefix: &str) -> io::Result<Vec<String>> {
        let mut out = vec![];
        for entry in fs::read_dir(&self.dir)? {
            let name = entry?.file_name();
            let Some(stem) = name.to_str().and_then(|n| n.strip_suffix(&format!(".{EXT}"))) else { continue };
            if let Some(key) = decode(stem) {
                if key.starts_with(prefix) {
                    out.push(key);
                }
            }
        }
        out.sort();
        Ok(out)
    }

    fn commit(&self, batch: Batch) -> io::Result<()> {
        if batch.set.is_empty() && batch.del.is_empty() {
            return Ok(());
        }
        // A one-file batch is already atomic (temp file + rename); bigger ones go through the journal.
        if batch.set.len() + batch.del.len() == 1 {
            return self.apply(&batch);
        }
        write_synced(&self.dir.join(JOURNAL_TMP), &serde_json::to_vec(&batch).map_err(io::Error::other)?)?;
        fs::rename(self.dir.join(JOURNAL_TMP), self.dir.join(JOURNAL))?;
        self.apply(&batch)?;
        fs::remove_file(self.dir.join(JOURNAL))
    }

    fn apply(&self, batch: &Batch) -> io::Result<()> {
        for (key, value) in &batch.set {
            let path = self.path(key);
            let tmp = path.with_extension("tmp");
            write_synced(&tmp, value.as_bytes())?;
            fs::rename(tmp, path)?;
        }
        for key in &batch.del {
            match fs::remove_file(self.path(key)) {
                Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e),
                _ => {}
            }
        }
        Ok(())
    }

    fn path(&self, key: &str) -> PathBuf {
        self.dir.join(format!("{}.{EXT}", encode(key)))
    }
}

fn write_synced(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut f = fs::File::create(path)?;
    f.write_all(bytes)?;
    f.sync_all()
}

/// A key as a safe file name: letters, digits, `-` and `_` stay; every other byte becomes `%XX`
/// (`log:abc:2` → `log%3Aabc%3A2`). No dots, slashes or `..` can reach the file system.
pub fn encode(key: &str) -> String {
    let mut out = String::with_capacity(key.len());
    for b in key.bytes() {
        if b.is_ascii_alphanumeric() || b == b'-' || b == b'_' {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

pub fn decode(name: &str) -> Option<String> {
    let bytes = name.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            let hex = std::str::from_utf8(bytes.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lifesim-kv-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn s(v: &str) -> String {
        v.to_string()
    }

    #[test]
    fn round_trip_list_and_delete() {
        let dir = temp_dir("round-trip");
        let kv = FileKv::open(&dir).unwrap();
        assert_eq!(kv.get("slot:a").unwrap(), None);
        kv.set_many(vec![
            (s("slot:a"), s(r#"{"name":"First"}"#)),
            (s("state:a"), s("{}")),
            (s("log:a:0"), s("[1,2]")),
            (s("log:a:1"), s("[3]")),
            (s("slot:b"), s(r#"{"name":"Second"}"#)),
        ])
        .unwrap();
        assert_eq!(kv.get("slot:a").unwrap().as_deref(), Some(r#"{"name":"First"}"#));
        assert_eq!(kv.keys("log:a:").unwrap(), vec![s("log:a:0"), s("log:a:1")]);
        assert_eq!(kv.keys("slot:").unwrap(), vec![s("slot:a"), s("slot:b")]);
        // Overwrite, delete (including a key that isn't there).
        kv.set_many(vec![(s("slot:a"), s(r#"{"name":"Renamed"}"#))]).unwrap();
        kv.del_many(vec![s("log:a:1"), s("never-there")]).unwrap();
        assert_eq!(kv.get("slot:a").unwrap().as_deref(), Some(r#"{"name":"Renamed"}"#));
        assert_eq!(kv.keys("log:").unwrap(), vec![s("log:a:0")]);
        // Survives a restart: a new FileKv on the same folder sees the same data.
        let again = FileKv::open(&dir).unwrap();
        assert_eq!(again.keys("").unwrap().len(), 4);
        // No journal or temp files left behind.
        let names: Vec<String> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        assert!(names.iter().all(|n| n.ends_with(".kv")), "{names:?}");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn an_unfinished_batch_is_finished_on_the_next_start() {
        let dir = temp_dir("journal");
        let kv = FileKv::open(&dir).unwrap();
        kv.set_many(vec![(s("slot:a"), s("old")), (s("log:a:0"), s("[]"))]).unwrap();
        // The app died after writing the journal but before applying it.
        let batch = Batch { set: vec![(s("slot:a"), s("new")), (s("log:a:1"), s("[9]"))], del: vec![s("log:a:0")] };
        fs::write(dir.join(JOURNAL), serde_json::to_vec(&batch).unwrap()).unwrap();
        // ...and a half-written journal from another attempt is thrown away.
        fs::write(dir.join(JOURNAL_TMP), b"{broken").unwrap();
        let kv = FileKv::open(&dir).unwrap();
        assert_eq!(kv.get("slot:a").unwrap().as_deref(), Some("new"));
        assert_eq!(kv.keys("log:").unwrap(), vec![s("log:a:1")]);
        assert!(!dir.join(JOURNAL).exists() && !dir.join(JOURNAL_TMP).exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn keys_cannot_escape_the_folder() {
        for key in ["../../etc/passwd", "/abs", "a.b", "slot:x y", "ünïcode", "%41"] {
            let name = encode(key);
            assert!(name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '%'), "{name}");
            assert_eq!(decode(&name).as_deref(), Some(key));
        }
        let dir = temp_dir("escape");
        let kv = FileKv::open(&dir).unwrap();
        kv.set_many(vec![(s("../outside"), s("x"))]).unwrap();
        assert!(!dir.parent().unwrap().join("outside.kv").exists());
        assert_eq!(kv.keys("").unwrap(), vec![s("../outside")]);
        fs::remove_dir_all(dir).unwrap();
    }
}
