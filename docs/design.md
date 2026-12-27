# Soprano Launcher

Players choose a Minecraft version, see what will change, and install or play from one 880 × 560 logical pixel window.

## Layout

An early sketch used a permanent list of versions, like the in-game panel's navigation.

    [Soprano Launcher]                         [Settings] [−] [×]
    26.4             | Version and actions
    26.4 Any Version | Release notes
    26.3             |

That gave retired versions the same weight as the one the player uses. Separate cards for installed and available builds also made the numbers harder to compare. Use one field, two aligned rows and a single reading pane instead.

    [Soprano Launcher]                         [Settings] [−] [×]
    · block path ·                 | What's new          GitHub ↗
    Update available               | Release and date
    Download size                  |
    Minecraft version              | Changes
    [cube  26.4              ▾]    |
    Installed             …        |
    Available             …        |
    [      Update      ] [Play]    |
    Open mods folder   3 other mods           Check for updates

At 200% zoom the title bar stays put, the two columns stack and the window scrolls vertically. Settings opens over the current view.

## Tokens

Use the site's black #000000 canvas, graphite #1d1d1f pane, raised #272729 controls, white #f5f5f7 type, gray #a1a1a6 supporting text and system blue #0071e3 action. Light mode uses the site's white and pale gray surfaces. Use Inter Variable at 28/650 for status, 14/420 for reading, 12–13/500 with tabular digits for data and Consolas for commands. Keep 8 px control corners, a 16 px reading pane and 4 px spacing increments.

The mark's green start and red goal sit on a short route across blocks. The blue line follows actual bytes received. Leave the path still and show byte counts underneath when the size is unknown.

## References

- [affectUI Select](https://www.affectui.com/components/select) puts a leading icon and trailing chevron inside one labeled control. Use a cube and a native select to retain Windows keyboard behavior.
- [affectUI Progress Tracker](https://www.affectui.com/components/progress-tracker) pairs a proportional line with a numeric count. Use the block route and show both downloaded and total MB.
- [affectUI Switch](https://www.affectui.com/components/switch) pairs a short description with an end-aligned switch. Use the whole row as its click target, with the in-game panel's blue track.

## Browser checks

The [screenshots](shots/) show the browser mock at 880 × 560. The built app uses Rust state. In a plain browser, open `ui/index.html?mock=first` and press Install to see the download, installation and Play states. Use `?mock=update` for automatic updates, `?mock=manual` for separate Update and Play buttons, or an error code such as `?mock=bad_download`. The other scenarios are listed in [mock.js](../ui/mock.js).

The first review showed the release pane repeating the offline message without a saved list. That view now has one retry button. If the official Minecraft Launcher is missing, the player can check again after opening it. The profile name and version stay together on a line. Keyboard focus returns to the control after a command finishes.

Chromium checks covered both themes under the app's content security policy, keyboard navigation, simulated downloads, warnings, errors and notes containing HTML. The tests used a fixed viewport and scaled layouts at 125%, 150% and 200%. Windows display scaling, the WebView2 window controls, Explorer and Minecraft integration need a Windows run.
