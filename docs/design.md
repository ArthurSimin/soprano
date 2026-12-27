# Soprano Launcher

Players choose how they want to play, see what will change, and install or play from one 880 × 560 logical pixel window.

## Layout

The first version asked players to pick a build before they knew what the numbers meant.

    [Soprano Launcher]                         [Settings] [−] [×]
    Minecraft version              | What's new
    [26.4                    ▾]    | Release and date
    Installed             …        |
    Available             …        |

Two short tabs labeled with release names would still ask players to know what Any Version means. Two full-width radio buttons leave room for a second line. Put the activity first, keep the normal choice first, and put supported older versions and then retired versions in one dropdown. The release pane holds build numbers, with both numbers visible for updates and replacements.

    [Soprano Launcher]                         [Settings] [−] [×]
    · block path ·                 | What's new          GitHub ↗
    How do you play?               | Release and date
    (•) Play solo or with friends  | Changes
        Singleplayer and servers   |
    ( ) Join a server on another version
        Any Version · Minecraft 26.4.1 on your PC
    [Older versions          ▾]    |
    [        Install        ]      |
    Open mods folder   3 other mods           Check for updates

At 200% zoom the title bar stays put, the two columns stack and the window scrolls vertically. Settings opens over the current view.

## Tokens

Use the site's black #000000 canvas, graphite #1d1d1f pane, raised #272729 controls, white #f5f5f7 type, gray #a1a1a6 supporting text and system blue #0071e3 action. Light mode uses the site's white and pale gray surfaces. Use Inter Variable at 28/650 for status, 14/420 for reading, 12–13/500 with tabular digits for data and Consolas for commands. Keep 8 px control corners, a 16 px reading pane and 4 px spacing increments.

The mark's green start and red goal sit on a short route across blocks. The blue line follows actual bytes received. Leave the path still and show byte counts underneath when the size is unknown.

## References

- [affectUI Segmented Control](https://www.affectui.com/components/segmented-control) keeps every primary option visible and marks the active choice with a different fill. Stack the choices so the server explanation fits. Keep both visible even after choosing an older version.
- [affectUI Toggle Group](https://www.affectui.com/components/toggle-group) groups related choices into one keyboard stop. Use native radios for arrow keys and a single selected option.
- [affectUI Select](https://www.affectui.com/components/select) puts a leading icon and trailing chevron inside one labeled control. Keep the native select for older versions.
- [affectUI Progress Tracker](https://www.affectui.com/components/progress-tracker) pairs a proportional line with a numeric count. Use the block route and show both downloaded and total MB.
- [affectUI Switch](https://www.affectui.com/components/switch) pairs a short description with an end-aligned switch. Use the whole row as its click target, with the in-game panel's blue track.

## Browser checks

The [screenshots](shots/) show the browser mock at 880 × 560. The built app uses Rust state. In a plain browser, open `ui/index.html?mock=first` and press Install to see the download, installation and Play states. Use `?mock=update` for automatic updates, `?mock=manual` for separate Update and Play buttons, or an error code such as `?mock=bad_download`. The other scenarios are listed in [mock.js](../ui/mock.js).

The first review showed the release pane repeating the offline message without a saved list. That view now has one retry button. If the official Minecraft Launcher is missing, the player can check again after opening it. The profile name and version stay together on a line. Keyboard focus returns to the control after a command finishes.

In the first pass on the new choices, selecting an older version moved both rows up. The dropdown now reserves the same space in either state. The Any Version caption identifies the number as the version on the player's PC. Selecting it shows where to choose the server version in the game. The Play instructions highlight the exact profile name supplied by the launcher.

Use `?mock=any`, `?mock=older`, `?mock=retired`, `?mock=no-any`, `?mock=no-main` and `?mock=no-older` for the choices. `?mock=wrong-minecraft` shows an incompatible copy of Soprano, and `?mock=wrong-version` shows incompatible mods.

Chromium checks covered both themes under the app's content security policy, keyboard navigation, simulated downloads, warnings, errors and notes containing HTML. The tests used a fixed viewport and scaled layouts at 125%, 150% and 200%. Windows display scaling, the WebView2 window controls, Explorer and Minecraft integration need a Windows run.
