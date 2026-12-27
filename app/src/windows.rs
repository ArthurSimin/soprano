use std::path::PathBuf;
use std::process::Command;

use soprano_launcher_core::{Code, Error, Host, Result};
use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};

const STORE_PACKAGE: &str = "Microsoft.4297127D64EC6_8wekyb3d8bbwe";

pub struct Windows;

fn running(names: &[&str]) -> bool {
    // SAFETY: plain toolhelp loop. the entry is zeroed with its size set, and the handle is checked and closed
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return false;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut more = Process32FirstW(snapshot, &mut entry) != 0;
        let mut found = false;
        while more && !found {
            let len = entry.szExeFile.iter().position(|c| *c == 0).unwrap_or(entry.szExeFile.len());
            let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
            found = names.iter().any(|n| n.eq_ignore_ascii_case(&name));
            more = Process32NextW(snapshot, &mut entry) != 0;
        }
        CloseHandle(snapshot);
        found
    }
}

fn env(key: &str) -> PathBuf {
    std::env::var_os(key).unwrap_or_default().into()
}

impl Host for Windows {
    fn launcher_running(&self) -> bool {
        // bedrock is Minecraft.Windows.exe, that one can stay open
        running(&["MinecraftLauncher.exe", "Minecraft.exe"])
    }

    fn open_minecraft(&self) -> Result<()> {
        let go = |cmd: &mut Command| match cmd.spawn() {
            Ok(_) => Ok(()),
            Err(e) => Err(Error::new(Code::NoMinecraft, e.to_string())),
        };
        // the store version can't be started by path, windows wants to do that itself
        if env("LOCALAPPDATA").join("Packages").join(STORE_PACKAGE).is_dir() {
            return go(Command::new("explorer.exe").arg(format!("shell:AppsFolder\\{STORE_PACKAGE}!Minecraft")));
        }
        let exe = ["ProgramFiles(x86)", "ProgramFiles"]
            .iter()
            .map(|p| env(p).join("Minecraft Launcher").join("MinecraftLauncher.exe"))
            .find(|p| p.is_file())
            .ok_or_else(|| Error::new(Code::NoMinecraft, "no minecraft launcher on this pc"))?;
        go(&mut Command::new(exe))
    }
}
