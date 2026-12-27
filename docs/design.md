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
    · block path ·                 | [ Stable | Nightly ]
    How do you play?               | Future preference if needed
    (•) Play solo or with friends  | What's new          GitHub ↗
        Singleplayer and servers   | Release and date
    ( ) Join a server on another version
        Any Version · Minecraft 26.4.1 on your PC
    [Older versions          ▾]    |
    [        Install        ]      |
    Open mods folder   3 other mods           Check for updates

At 200% zoom the title bar stays put, the two columns stack and the window scrolls vertically. Settings opens over the current view.

## First run

    [Soprano Launcher]                                      [−] [×]
    · block path ·         | How do you play?
    1  How you play        | What Soprano does
    2  Install Soprano     | (•) Play solo or with friends
    3  Start Minecraft     | ( ) Join a server on another version
    4  In the game         | [Older versions               ▾]
    [Skip tutorial]                               [Back] [Next →]

A row of four cards would compete with the actual choices. Keep one active task, a short list of steps and a fixed bottom bar. Reuse the real controls. The path advances with the steps and shows bytes received during a download. A line drawing on the third step pairs the player's actual profile name with the Play button in the other launcher.

The release selector sits above the release notes, away from the main play choices. Its two segments show the available builds and mark the one Rust picked. If only one is available, a separate checkbox records what the player wants when the other one is available.

## Tokens

Use the site's black #000000 canvas, graphite #1d1d1f pane, raised #272729 controls, white #f5f5f7 type, gray #a1a1a6 supporting text and system blue #0071e3 action. Light mode uses the site's white and pale gray surfaces. Use Inter Variable at 28/650 for status, 14/420 for reading, 12–13/500 with tabular digits for data and Consolas for commands. Keep 8 px control corners, a 16 px reading pane and 4 px spacing increments.

The title bar uses the white Soprano mark on a black tile from [app-icon.png](../ui/assets/app-icon.png) at 22 px. The green start and red goal stay on the route across blocks. The blue line follows actual bytes received. Leave the path still and show byte counts underneath when the size is unknown.

    [Soprano Launcher]     Launcher update ready    [Restart]  [Settings] [−] [×]
                           This window reopens automatically.

Keep launcher updates in the title bar, separate from the mod's Install, Update and Play actions. Use the existing 12 px supporting text and 13 px blue text button. Hide this notice throughout the tutorial.

## References

- [affectUI Notification Stack](https://www.affectui.com/components/notification-stack) pairs one short announcement with a single action. Keep one persistent notice in the available title bar space so it never covers the controls.
- [affectUI Onboarding](https://www.affectui.com/screens/onboarding) keeps a short list of steps beside the current task and separates Skip from Back and Continue. Keep those actions in reach when text scrolls.
- [affectUI Stepper Form](https://www.affectui.com/components/stepper-form) uses a short heading, one instruction and a single next action for each task. Show the install action in the same place as Next.
- [affectUI Segmented Control](https://www.affectui.com/components/segmented-control) keeps all choices visible with a different fill on the active one. Use a shared track for Stable and Nightly with a short explanation directly under each name.
- [affectUI Toggle Group](https://www.affectui.com/components/toggle-group) groups related choices into one keyboard stop. Use native radios for arrow keys and a single selected option.
- [affectUI Select](https://www.affectui.com/components/select) puts a leading icon and trailing chevron inside one labeled control. Keep the native select for older versions.
- [affectUI Progress Tracker](https://www.affectui.com/components/progress-tracker) pairs a proportional line with a numeric count. Use the block route and show both downloaded and total MB.
- [affectUI Switch](https://www.affectui.com/components/switch) pairs a short description with an end-aligned switch. Use the whole row as its click target, with the in-game panel's blue track.

## Browser checks

Try `?mock=launcher-ready` for Restart or `?mock=launcher-update` for Update and restart. In `?mock=launcher-failed`, click Update and restart to see the download link. The mock simulates the change to a newer version without closing the browser.

The [screenshots](shots/) show the browser mock at 880 × 560. The built app uses Rust state. In a plain browser, open `ui/index.html?mock=first` to start the tutorial or `?mock=install` to go straight to the main window. Use `?mock=update` for automatic updates, `?mock=manual` for separate Update and Play buttons, or an error code such as `?mock=bad_download`. The other scenarios are listed in [mock.js](../ui/mock.js).

Use `?mock=tutorial-1` through `?mock=tutorial-4` to open each step. Try `tutorial-offline`, `tutorial-empty`, `tutorial-no-minecraft`, `tutorial-installed`, `tutorial-error` and `tutorial-download` for setup and recovery. The release examples are `both`, `nightly`, `only-nightly` and `only-stable`. The `launcher_open` example needs an explicit restart to continue.

In the first pass, the second step repeated the download count in two places. Keep the count beside the heading and the percentage in the button. When an error needs space on the main screen, tighten the release heading so the notes still scroll independently.

The first review showed the release pane repeating the offline message without a saved list. That view now has one retry button. If the official Minecraft Launcher is missing, the player can check again after opening it. The profile name and version stay together on a line. Keyboard focus returns to the control after a command finishes.

In the first pass on the new choices, selecting an older version moved both rows up. The dropdown now reserves the same space in either state. The Any Version caption identifies the number as the version on the player's PC. Selecting it shows where to choose the server version in the game. The Play instructions highlight the exact profile name supplied by the launcher.

Use `?mock=any`, `?mock=older`, `?mock=retired`, `?mock=no-any`, `?mock=no-main` and `?mock=no-older` for the choices. `?mock=wrong-minecraft` shows an incompatible copy of Soprano, and `?mock=wrong-version` shows incompatible mods.

Chromium checks covered both themes under the app's content security policy, keyboard navigation, simulated downloads, warnings, errors and notes containing HTML. The tests used a fixed viewport and scaled layouts at 125%, 150% and 200%. Windows display scaling, the WebView2 window controls, Explorer and Minecraft integration need a Windows run.
