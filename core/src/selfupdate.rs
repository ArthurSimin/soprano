// swapping the exe we're running from. windows won't let you overwrite a running program but renaming it is fine, so the
// old one steps aside and gets deleted by the next start
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use crate::error::{Code, Error, Result};

fn beside(exe: &Path, what: &str) -> PathBuf {
    let name = exe.file_name().unwrap_or_default().to_string_lossy();
    exe.with_file_name(format!("{name}.{what}"))
}

pub fn clean_up(exe: &Path) {
    let _ = fs::remove_file(beside(exe, "old"));
    let _ = fs::remove_file(beside(exe, "new"));
}

pub fn swap(new: &Path, exe: &Path) -> Result<()> {
    let mut magic = [0; 2];
    let program = fs::File::open(new).and_then(|mut f| f.read_exact(&mut magic)).is_ok() && &magic == b"MZ";
    if !program {
        return Err(Error::new(Code::BadDownload, "the new launcher isn't a program"));
    }
    let (staged, old) = (beside(exe, "new"), beside(exe, "old"));
    let done = fs::copy(new, &staged).map(|_| ()).and_then(|()| {
        // left from an update earlier today that nobody restarted for
        let _ = fs::remove_file(&old);
        fs::rename(exe, &old)?;
        fs::rename(&staged, exe).inspect_err(|_| {
            let _ = fs::rename(&old, exe);
        })
    });
    done.map_err(|e| {
        let _ = fs::remove_file(&staged);
        Error::file(exe, e)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn swaps_and_cleans_up() {
        let t = tempfile::tempdir().unwrap();
        let (exe, new) = (t.path().join("SopranoLauncher.exe"), t.path().join("download"));
        fs::write(&exe, "MZ one").unwrap();
        fs::write(&new, "<html>").unwrap();
        assert!(swap(&new, &exe).is_err());
        assert_eq!(fs::read(&exe).unwrap(), b"MZ one");
        fs::write(&new, "MZ two").unwrap();
        swap(&new, &exe).unwrap();
        fs::write(&new, "MZ three").unwrap();
        swap(&new, &exe).unwrap();
        assert_eq!(fs::read(&exe).unwrap(), b"MZ three");
        clean_up(&exe);
        assert_eq!(fs::read_dir(t.path()).unwrap().count(), 2);
    }
}
