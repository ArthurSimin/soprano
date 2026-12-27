# builds the exe people download, from the tag on github and nothing else. launcher-release.yml does
# this and the linux one when actions are on, this is for doing it by hand. a release made this way has no linux file
#   powershell -File scripts\release.ps1 1.0.1
# then: gh release create launcher-v1.0.1 --verify-tag --latest --title "Soprano Launcher 1.0.1" `
#         --notes-file docs\release-notes\1.0.1.md C:\soprano-release\target\release\SopranoLauncher.exe
param([Parameter(Mandatory)][string]$Version, [string]$Dir = "C:\soprano-release")

New-Item -ItemType Directory -Force $Dir | Out-Null
Remove-Item "$Dir\src", "$Dir\target" -Recurse -Force -ErrorAction SilentlyContinue
git clone -q --depth 1 --branch "launcher-v$Version" https://github.com/AverWasTaken/soprano.git "$Dir\src"
Set-Location "$Dir\src"

# the exe remembers the folders it was built in, and those have your windows user name in them. rust can be told to
# leave that out, the c libraries can't, so those get downloaded somewhere boring
$env:CARGO_HOME = "$Dir\cargo"
$env:CARGO_TARGET_DIR = "$Dir\target"
$env:RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE=home --remap-path-prefix=$Dir\src=src --remap-path-prefix=$Dir\cargo=cargo"
cargo build --release --locked -p soprano-launcher

$exe = "$Dir\target\release\SopranoLauncher.exe"
$bytes = [IO.File]::ReadAllBytes($exe)
$me = "\$env:USERNAME\"
if ([Text.Encoding]::ASCII.GetString($bytes).Contains($me) -or [Text.Encoding]::Unicode.GetString($bytes).Contains($me)) {
    throw "your user name is in the exe, don't ship this"
}
if ((Get-Item $exe).VersionInfo.FileVersion -ne $Version) { throw "Cargo.toml doesn't say $Version" }
(Get-FileHash $exe).Hash.ToLower()
