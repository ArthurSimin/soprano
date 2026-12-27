# Soprano Launcher

Soprano Launcher installs and updates [Soprano](https://soprano.jusjcb.xyz) for Minecraft Java Edition on Windows 10 and 11. It supports Fabric only.

## Play with Soprano

1. Open the official Minecraft Launcher and sign in there. Soprano Launcher never asks for your Minecraft login.
2. Close the Minecraft Launcher and open `SopranoLauncher.exe`. Windows SmartScreen may show a warning because the app isn't signed.
3. Pick how you want to play, then click **Install**.
   - Leave **Play solo or with friends** selected for singleplayer or a server that uses the Minecraft version shown there.
   - If your server runs a different version, choose **Join a server on another version**. This installs **Any Version**. In the game, open **Multiplayer** and pick the version your server uses. You can play singleplayer with Any Version too.
   - If you need a specific older Minecraft version, open **Older versions**. Retired versions no longer get updates. Select either of the two main choices to switch back.
4. Click **Play**. Soprano Launcher installs Fabric Loader for your version, adds a profile to the official Minecraft Launcher and opens it.
5. In the Minecraft Launcher, choose the profile shown in Soprano Launcher, such as **Soprano 26.4** or **Soprano Any Version**, and click **Play** again.

## Updates

Soprano Launcher checks for updates when you open it and every 30 minutes while it's open. Checks stop when you close it. Click **Check for updates** to check at any time.

**Auto-update** is on by default and installs updates after each check and before you play. With it off, click **Update** to install a new build or **Play** to keep using your current one. If Minecraft is using the file, close the game to finish the update.

Turn on **Nightly builds** to try changes before the next stable release. Nightly builds may have bugs.

## Files on your PC

Soprano Launcher downloads Soprano from [GitHub Releases](https://github.com/AverWasTaken/soprano/releases). Before installing a file, it checks that the file's SHA-256 checksum matches the one GitHub lists.

- The first Minecraft version you set up uses `.minecraft\mods` unless that folder already contains mods for a different Minecraft version. In that case, Soprano uses `.minecraft\soprano\<version>\mods` instead. Other versions use `.minecraft\soprano\<version>\mods`. Worlds and settings stay in `.minecraft`.
- Select a version and click **Open mods folder** to see its mods. If you choose a different game folder in **Settings**, that version's profile uses everything in it, including mods, worlds and settings. Click **Reset folder** to go back to the default.
- Soprano and Baritone can't run together. Installing Soprano replaces Baritone if it's in that mods folder.
- The launcher keeps the last two jars it replaced for each version in `%LOCALAPPDATA%\xyz.jusjcb.soprano-launcher\backups`.

## Build on Windows

Install Rust and the Microsoft C++ build tools for MSVC. From the project folder, run the core tests and build the launcher.

```powershell
cargo test
cargo build --release -p soprano-launcher
```

The executable is `target\release\SopranoLauncher.exe`. The window uses Microsoft Edge WebView2 Runtime.

## License

LGPL-3.0
