use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::Path;
use std::time::Duration;

use sha2::{Digest, Sha256};
use ureq::ResponseExt;
use ureq::http::Uri;

use crate::error::{Code, Error, Result};
use crate::releases::Asset;

pub const RELEASES: &str = "https://api.github.com/repos/AverWasTaken/soprano/releases?per_page=100";

pub enum Fetched {
    Body { text: String, etag: Option<String> },
    NotModified,
}

// a trait so the tests can be github
pub trait Net: Send + Sync {
    fn get(&self, url: &str, etag: Option<&str>) -> Result<Fetched>;
    // leaves exactly the bytes github promised in dest, or an error and no dest
    fn download(&self, asset: &Asset, dest: &Path, progress: &dyn Fn(u64)) -> Result<()>;
}

// same idea as HostPin in the mod: checked on the url we ask for and again on where the redirects dropped us
pub fn allowed(url: &str) -> bool {
    let Ok(uri) = url.parse::<Uri>() else { return false };
    let Some(host) = uri.host().map(str::to_ascii_lowercase) else { return false };
    uri.scheme_str() == Some("https")
        && uri.authority().is_some_and(|a| !a.as_str().contains('@'))
        && matches!(uri.port_u16(), None | Some(443))
        && (matches!(host.as_str(), "api.github.com" | "github.com" | "meta.fabricmc.net")
            || host.ends_with(".githubusercontent.com"))
}

pub fn sha256(path: &Path) -> std::io::Result<String> {
    let mut file = fs::File::open(path)?;
    let mut hash = Sha256::new();
    std::io::copy(&mut file, &mut hash)?;
    Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

pub struct Web {
    agent: ureq::Agent,
}

impl Default for Web {
    fn default() -> Self {
        Self::new()
    }
}

impl Web {
    pub fn new() -> Self {
        // the system's own certificate store, half the antivirus out there sits in the middle of https with its own
        let tls = ureq::tls::TlsConfig::builder().root_certs(ureq::tls::RootCerts::PlatformVerifier).build();
        let config = ureq::Agent::config_builder()
            .tls_config(tls)
            .https_only(true)
            .http_status_as_error(false)
            .user_agent(concat!("soprano-launcher/", env!("CARGO_PKG_VERSION")))
            .timeout_connect(Some(Duration::from_secs(10)))
            .timeout_recv_response(Some(Duration::from_secs(20)))
            // for the whole body, not per read. download() just comes back for the rest when a big jar runs into it
            .timeout_recv_body(Some(Duration::from_secs(60)))
            .build();
        Self { agent: config.into() }
    }

    fn request(&self, url: &str, headers: &[(&str, &str)]) -> Result<ureq::http::Response<ureq::Body>> {
        if !allowed(url) {
            return Err(Error::new(Code::BadDownload, format!("refusing to ask {url}")));
        }
        let mut req = self.agent.get(url);
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        let res = req.call().map_err(|e| Error::new(Code::Network, e.to_string()))?;
        if !allowed(&res.get_uri().to_string()) {
            return Err(Error::new(Code::BadDownload, "got redirected somewhere odd"));
        }
        let status = res.status().as_u16();
        // a 403 alone isn't the rate limit, github says so with 429 or an empty bucket
        let empty = res.headers().get("x-ratelimit-remaining").is_some_and(|v| v.as_bytes() == b"0");
        if status == 429 || (status == 403 && empty) {
            return Err(Error::new(Code::RateLimit, format!("http {status}")));
        }
        Ok(res)
    }

    fn fetch_part(&self, asset: &Asset, part: &Path, have: u64, progress: &dyn Fn(u64)) -> Result<()> {
        let range = format!("bytes={have}-");
        let mut headers = vec![("Accept", "application/octet-stream")];
        if have > 0 {
            headers.push(("Range", &range));
        }
        let mut res = self.request(&asset.url, &headers)?;
        let status = res.status().as_u16();
        // a server that ignores Range starts over from zero, so do we
        let mut n = if status == 206 { have } else { 0 };
        if !matches!(status, 200 | 206) {
            return Err(Error::new(Code::Network, format!("http {status} for {}", asset.name)));
        }
        let mut out = OpenOptions::new()
            .create(true)
            .write(true)
            .append(n > 0)
            .truncate(n == 0)
            .open(part)
            .map_err(|e| Error::file(part, e))?;
        let mut body = res.body_mut().as_reader();
        let mut buf = vec![0u8; 64 * 1024];
        let mut shown = n;
        progress(n);
        loop {
            let r = body.read(&mut buf).map_err(|e| Error::new(Code::Network, e.to_string()))?;
            if r == 0 {
                break;
            }
            n += r as u64;
            // more than github promised is already wrong, no need to fill the disk to find out by how much
            if n > asset.size {
                return Err(Error::new(Code::BadDownload, "the file was too big"));
            }
            out.write_all(&buf[..r]).map_err(|e| Error::file(part, e))?;
            if n - shown > 256 * 1024 {
                shown = n;
                progress(n);
            }
        }
        progress(n);
        Ok(())
    }
}

impl Net for Web {
    fn get(&self, url: &str, etag: Option<&str>) -> Result<Fetched> {
        let mut headers = vec![("Accept", "application/json")];
        if let Some(e) = etag {
            headers.push(("If-None-Match", e));
        }
        let mut res = self.request(url, &headers)?;
        match res.status().as_u16() {
            304 => Ok(Fetched::NotModified),
            200 => {
                let etag = res.headers().get("etag").and_then(|v| v.to_str().ok()).map(str::to_owned);
                let text = res.body_mut().read_to_string().map_err(|e| Error::new(Code::Network, e.to_string()))?;
                Ok(Fetched::Body { text, etag })
            }
            s => Err(Error::new(Code::Network, format!("http {s} for {url}"))),
        }
    }

    fn download(&self, asset: &Asset, dest: &Path, progress: &dyn Fn(u64)) -> Result<()> {
        let part = dest.with_extension("part");
        let size = |p: &Path| fs::metadata(p).map(|m| m.len()).unwrap_or(0);
        // left over from a launcher that got closed halfway, or from a different upload under the same name. the
        // checksum below can't tell which half is wrong, so start clean
        let _ = fs::remove_file(&part);
        let mut stalls = 0;
        while size(&part) < asset.size {
            let before = size(&part);
            if let Err(e) = self.fetch_part(asset, &part, before, progress) {
                if e.code != Code::Network {
                    let _ = fs::remove_file(&part);
                    return Err(e);
                }
                // still moving is fine no matter how slow. three goes with nothing to show is a dead connection
                stalls = if size(&part) > before { 0 } else { stalls + 1 };
                if stalls >= 3 {
                    let _ = fs::remove_file(&part);
                    return Err(e);
                }
                std::thread::sleep(Duration::from_secs(stalls));
            } else if size(&part) < asset.size {
                let _ = fs::remove_file(&part);
                return Err(Error::new(Code::BadDownload, "the file was too short"));
            }
        }
        let got = sha256(&part).map_err(|e| Error::file(&part, e))?;
        if got != asset.sha256 {
            let _ = fs::remove_file(&part);
            return Err(Error::new(Code::BadDownload, format!("checksum of {} didn't match", asset.name)));
        }
        fs::rename(&part, dest).map_err(|e| Error::file(dest, e))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_talks_to_github_and_fabric() {
        for ok in [RELEASES, "https://github.com/a/b", "https://release-assets.githubusercontent.com/x?y=1"] {
            assert!(allowed(ok), "{ok}");
        }
        for bad in [
            "http://github.com/a",
            "https://evilgithubusercontent.com/a",
            "https://github.com.evil.example/a",
            "https://me@github.com/a",
            "https://github.com:8443/a",
            "nonsense",
        ] {
            assert!(!allowed(bad), "{bad}");
        }
    }
}

// cargo test -- --ignored
#[cfg(test)]
mod live {
    use super::*;

    #[test]
    #[ignore = "talks to the real github"]
    fn downloads_and_resumes() {
        let web = Web::new();
        let Fetched::Body { text, etag } = web.get(RELEASES, None).unwrap() else { panic!() };
        assert!(matches!(web.get(RELEASES, etag.as_deref()), Ok(Fetched::NotModified)));
        let lines = crate::releases::parse(&text).unwrap();
        let line = lines.iter().find(|l| l.id == "1.21.11").unwrap();
        let build = line.target(false).unwrap();
        let asset = build.asset(false);
        let t = tempfile::tempdir().unwrap();
        let dest = t.path().join(&asset.name);
        web.download(asset, &dest, &|_| {}).unwrap();
        crate::mods::verify(&dest, &build.raw_version, &line.minecraft).unwrap();

        // cut it in half and ask for the rest
        let half = t.path().join("half");
        fs::write(&half, &fs::read(&dest).unwrap()[..1_000_000]).unwrap();
        web.fetch_part(asset, &half, 1_000_000, &|n| assert!(n >= 1_000_000)).unwrap();
        assert_eq!(sha256(&half).unwrap(), asset.sha256);

        let wrong = Asset { sha256: "0".repeat(64), ..asset.clone() };
        let e = web.download(&wrong, &t.path().join("wrong.jar"), &|_| {}).unwrap_err();
        assert_eq!(e.code, Code::BadDownload);
        assert_eq!(fs::read_dir(t.path()).unwrap().count(), 2);
    }
}
