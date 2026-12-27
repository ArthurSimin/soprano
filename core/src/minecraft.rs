// everything we touch in .minecraft that isn't a mod: the fabric version json and our launcher profile. same steps as
// fabric's own installer, minus downloading the libraries, the minecraft launcher does that by itself
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use crate::error::{Code, Error, Result};
use crate::net::{Fetched, Net};
use crate::version;

const META: &str = "https://meta.fabricmc.net/v2/versions/loader";
// the store version of the launcher sometimes keeps its own copy, fabric's installer writes both too
const PROFILE_FILES: [&str; 2] = ["launcher_profiles.json", "launcher_profiles_microsoft_store.json"];
const MODS_ARG: &str = "-Dfabric.modsFolder=";
// what the launcher uses when a profile has no javaArgs. having our one argument in there replaces the lot
const JAVA_DEFAULTS: &str = "-Xmx4G -XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20 \
    -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M";
const ICON: &[u8] = include_bytes!("../../app/icons/profile.png");

pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let tmp = path.with_extension("soprano-tmp");
    fs::write(&tmp, bytes).map_err(|e| Error::file(&tmp, e))?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        Error::file(path, e)
    })
}

pub fn found(dir: &Path) -> bool {
    PROFILE_FILES.iter().any(|f| dir.join(f).is_file())
}

// returns the version id to put in the profile, "fabric-loader-0.20.1-26.4"
pub fn ensure_fabric(net: &dyn Net, dir: &Path, minecraft: &str) -> Result<String> {
    match install_fabric(net, dir, minecraft) {
        // offline, but fabric is already there from last time. that's enough to play
        Err(e) if matches!(e.code, Code::Network | Code::RateLimit) => installed_fabric(dir, minecraft).ok_or(e),
        other => other,
    }
}

fn install_fabric(net: &dyn Net, dir: &Path, minecraft: &str) -> Result<String> {
    let get = |url: String| -> Result<Value> {
        let Fetched::Body { text, .. } = net.get(&url, None)? else {
            return Err(Error::new(Code::Network, "empty answer from fabric"));
        };
        serde_json::from_str(&text).map_err(|e| Error::new(Code::Network, format!("{url}: {e}")))
    };
    let list = get(format!("{META}/{minecraft}"))?;
    // newest first. stable, unless this minecraft version only has betas so far
    let loaders = list.as_array().map(Vec::as_slice).unwrap_or_default();
    let loader = loaders
        .iter()
        .find(|l| l["loader"]["stable"] == true)
        .or(loaders.first())
        .and_then(|l| l["loader"]["version"].as_str())
        .ok_or_else(|| Error::new(Code::Unknown, format!("fabric has nothing for {minecraft}")))?;
    let id = format!("fabric-loader-{loader}-{minecraft}");
    let folder = dir.join("versions").join(&id);
    let file = folder.join(format!("{id}.json"));
    if file.is_file() {
        return Ok(id);
    }
    let profile = get(format!("{META}/{minecraft}/{loader}/profile/json"))?;
    if profile["id"] != id.as_str() || profile["inheritsFrom"] != minecraft {
        return Err(Error::new(Code::BadDownload, "fabric sent a different version than we asked for"));
    }
    fs::create_dir_all(&folder).map_err(|e| Error::file(&folder, e))?;
    write_atomic(&file, profile.to_string().as_bytes())?;
    Ok(id)
}

fn installed_fabric(dir: &Path, minecraft: &str) -> Option<String> {
    let mut best: Option<(Vec<u32>, String)> = None;
    for e in fs::read_dir(dir.join("versions")).ok()?.flatten() {
        let id = e.file_name().into_string().ok()?;
        let loader = id.strip_prefix("fabric-loader-").and_then(|r| r.strip_suffix(minecraft)?.strip_suffix('-'));
        let Some(v) = loader.and_then(version::minecraft) else { continue };
        if e.path().join(format!("{id}.json")).is_file() && best.as_ref().is_none_or(|b| version::compare(&v, &b.0).is_gt()) {
            best = Some((v, id));
        }
    }
    best.map(|b| b.1)
}

pub struct Profile<'a> {
    pub key: String,
    pub name: String,
    pub version_id: String,
    // both None: plain .minecraft with its normal mods folder
    pub game_dir: Option<&'a Path>,
    // relative to the game folder, which is where the launcher starts java. relative also means a windows user
    // name with a space in it can't cut the argument in half
    pub mods_folder: Option<String>,
}

fn icon() -> String {
    use base64::Engine;
    format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(ICON))
}

fn apply(profile: &mut Value, p: &Profile, now: &str) {
    if !profile.is_object() {
        *profile = json!({ "created": now, "icon": icon(), "lastUsed": now });
    }
    let o = profile.as_object_mut().expect("made sure of that right above");
    o.insert("name".into(), json!(p.name));
    o.insert("type".into(), json!("custom"));
    o.insert("lastVersionId".into(), json!(p.version_id));
    match p.game_dir {
        Some(d) => o.insert("gameDir".into(), json!(d.to_string_lossy())),
        None => o.shift_remove("gameDir"),
    };
    // people set their ram in here, so only ever touch our own argument
    let had = o.get("javaArgs").and_then(Value::as_str).unwrap_or_default().to_owned();
    let mut args: Vec<&str> = had.split(' ').filter(|a| !a.is_empty() && !a.starts_with(MODS_ARG)).collect();
    let ours = p.mods_folder.as_ref().map(|m| format!("{MODS_ARG}{m}"));
    if let Some(ours) = &ours {
        if args.is_empty() {
            args.extend(JAVA_DEFAULTS.split_whitespace());
        }
        args.push(ours);
    }
    let args = args.join(" ");
    if args.is_empty() || (ours.is_none() && args == JAVA_DEFAULTS) {
        o.shift_remove("javaArgs");
    } else {
        o.insert("javaArgs".into(), json!(args));
    }
}

// adds or fixes our profile in every profile file there is. launcher_running because the minecraft launcher writes
// its own copy back when it closes, which would quietly throw ours away
pub fn write_profile(dir: &Path, backup_dir: &Path, p: &Profile, now: &str, launcher_running: bool) -> Result<()> {
    let files: Vec<PathBuf> = PROFILE_FILES.iter().map(|f| dir.join(f)).filter(|f| f.is_file()).collect();
    if files.is_empty() {
        return Err(Error::new(Code::NoMinecraft, format!("no launcher_profiles.json in {}", dir.display())));
    }
    for file in files {
        let text = fs::read_to_string(&file).map_err(|e| Error::file(&file, e))?;
        // if it doesn't parse, leave it alone. it has everyone's profiles in it
        let mut root: Value = serde_json::from_str(&text)
            .map_err(|e| Error::new(Code::File, format!("{} isn't readable: {e}", file.display())))?;
        if !root.is_object() || !(root["profiles"].is_object() || root["profiles"].is_null()) {
            return Err(Error::new(Code::File, format!("{} has no profiles", file.display())));
        }
        let old = root["profiles"][&p.key].clone();
        let mut new = old.clone();
        apply(&mut new, p, now);
        if launcher_running {
            if old == new {
                continue;
            }
            return Err(Error::new(Code::LauncherOpen, "the profile needs changing"));
        }
        // the launcher puts the last played profile up front
        new["lastUsed"] = json!(now);
        // a newer logo is nice to have but not worth making anyone close the launcher for, so it's not part of apply
        if new["icon"].as_str().is_some_and(|i| i.starts_with("data:")) {
            new["icon"] = json!(icon());
        }
        root["profiles"][&p.key] = new;
        let backup = backup_dir.join(file.file_name().unwrap_or_default());
        if !backup.exists() {
            fs::create_dir_all(backup_dir).map_err(|e| Error::file(backup_dir, e))?;
            fs::copy(&file, &backup).map_err(|e| Error::file(&backup, e))?;
        }
        let pretty = serde_json::to_string_pretty(&root).map_err(|e| Error::new(Code::Unknown, e.to_string()))?;
        write_atomic(&file, pretty.as_bytes())?;
    }
    Ok(())
}

// unix ms to 2026-12-26T00:52:37.521Z, the way the launcher writes it. days to date is the usual civil_from_days
pub fn iso(ms: u64) -> String {
    let (days, day_ms) = ((ms / 86_400_000) as i64, ms % 86_400_000);
    let z = days + 719_468;
    let era = z / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    let s = day_ms / 1000;
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{:03}Z", s / 3600, s / 60 % 60, s % 60, day_ms % 1000)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile(mods: Option<&str>) -> Profile<'static> {
        Profile {
            key: "soprano-26.4".into(),
            name: "Soprano 26.4".into(),
            version_id: "fabric-loader-0.20.1-26.4".into(),
            game_dir: None,
            mods_folder: mods.map(str::to_owned),
        }
    }

    #[test]
    fn formats_time() {
        assert_eq!(iso(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso(1_709_210_096_521), "2024-02-29T12:34:56.521Z");
    }

    #[test]
    fn adds_a_profile_and_leaves_the_rest_alone() {
        let t = tempfile::tempdir().unwrap();
        let (file, backups) = (t.path().join("launcher_profiles.json"), t.path().join("b"));
        assert_eq!(write_profile(t.path(), &backups, &profile(None), "now", false).unwrap_err().code, Code::NoMinecraft);
        let before = r#"{"zeta":1,"profiles":{"x":{"name":"mine","javaArgs":"-Xmx9G"}},"settings":{"a":true},"version":3}"#;
        fs::write(&file, before).unwrap();
        // launcher open and nothing of ours in there yet
        assert_eq!(write_profile(t.path(), &backups, &profile(None), "now", true).unwrap_err().code, Code::LauncherOpen);
        assert_eq!(fs::read_to_string(&file).unwrap(), before);

        write_profile(t.path(), &backups, &profile(None), "now", false).unwrap();
        let v: Value = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
        assert_eq!(v["profiles"]["x"]["javaArgs"], "-Xmx9G");
        assert_eq!(v["settings"]["a"], true);
        assert_eq!(v["profiles"]["soprano-26.4"]["lastVersionId"], "fabric-loader-0.20.1-26.4");
        assert!(v["profiles"]["soprano-26.4"]["javaArgs"].is_null());
        assert_eq!(fs::read_to_string(backups.join("launcher_profiles.json")).unwrap(), before);
        // already right, so an open launcher is no problem
        write_profile(t.path(), &backups, &profile(None), "later", true).unwrap();
    }

    #[test]
    fn keeps_the_players_java_args() {
        let mut v = Value::Null;
        apply(&mut v, &profile(Some("soprano/26.4/mods")), "now");
        assert_eq!(v["javaArgs"], format!("{JAVA_DEFAULTS} -Dfabric.modsFolder=soprano/26.4/mods"));
        apply(&mut v, &profile(None), "now");
        assert!(v["javaArgs"].is_null());
        v["javaArgs"] = json!("-Xmx12G");
        apply(&mut v, &profile(Some("a")), "now");
        apply(&mut v, &profile(Some("b")), "now");
        assert_eq!(v["javaArgs"], "-Xmx12G -Dfabric.modsFolder=b");
    }

    #[test]
    fn leaves_a_broken_file_alone() {
        let t = tempfile::tempdir().unwrap();
        fs::write(t.path().join("launcher_profiles.json"), "{oops").unwrap();
        assert_eq!(write_profile(t.path(), t.path(), &profile(None), "now", false).unwrap_err().code, Code::File);
        assert_eq!(fs::read_to_string(t.path().join("launcher_profiles.json")).unwrap(), "{oops");
    }
}
