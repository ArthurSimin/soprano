(() => {
  "use strict";
  if (window.__TAURI__) return;

  // ?mock=first, install, checking, offline, offline-empty, current, update, manual, downloading,
  // installing, launching, waiting, dev, switch, baritone, any, older, retired,
  // no-any, no-main, no-older, no-minecraft, wrong-minecraft, wrong-version,
  // custom, offline-install, both, nightly, only-nightly, only-stable,
  // launcher-ready, launcher-update, launcher-failed (click Update and restart),
  // tutorial-1 through tutorial-4, any of the cases below or a contract error code.
  const fixture = new URLSearchParams(location.search).get("mock") || "current";
  const guides = {
    first: [1, "first"], "first-run": [1, "first"], tutorial: [1, "first"], "tutorial-1": [1, "first"],
    "tutorial-2": [2, "first"], "tutorial-3": [3, "current"], "tutorial-4": [4, "current"],
    "tutorial-any": [3, "any"], "tutorial-game-any": [4, "any"],
    "tutorial-offline": [2, "offline-install"], "tutorial-empty": [1, "offline-empty"],
    "tutorial-no-minecraft": [2, "no-minecraft"], "tutorial-installed": [2, "current"],
    "tutorial-error": [2, "bad_download"], "tutorial-download": [2, "downloading"],
    "tutorial-checking": [1, "checking"], "tutorial-waiting": [2, "waiting"],
    "tutorial-baritone": [2, "baritone"], "tutorial-update": [3, "downloading"],
    "tutorial-launcher": [3, "launcher_open"]
  };
  const [step, scenario] = guides[fixture] || [0, fixture];
  if (step) document.getElementById("tour").dataset.step = step;
  const notes = [
    "### Cadence-1 can jump to offset ledges",
    "",
    "Cadence can now take a direct jump across a ravine when the landing is off to one side.",
    "",
    "- On level, dry blocks, Cadence can land three blocks forward and two or three sideways.",
    "- For a gap with four blocks of air and a landing one block to the side, Cadence can back up and take a setup hop.",
    "",
    "**Settings**",
    "",
    "Use `#allowParkour true` for parkour and `#allowMomentumJumps true` for the setup hop. Both are off by default.",
    "",
    "[Cadence-1 Distilled](https://soprano.jusjcb.xyz/models/cadence-1) is included. Existing [optional models](https://huggingface.co/SopranoMC/Cadence-1) still work."
  ].join("\n");
  const olderNotes = [
    "### Tasks and travel",
    "",
    "- Press Right Shift to open Soprano. Open **Go to** to preview a route before moving. Markers show jumps, drops, block placements and your destination.",
    "- Choose a movement profile on the welcome screen. During a task, you can follow the bot with the optional third-person camera.",
    "- Smooth Look now eases into turns. Use `smoothLookCorrection` to adjust how much the camera corrects after a big turn."
  ].join("\n");
  const errors = {
    network: "Failed to connect to api.github.com",
    rate_limit: "HTTP 403. API rate limit exceeded.",
    bad_download: "Expected SHA-256 did not match the downloaded file.",
    game_open: "The process cannot access the file because it is being used by another process. (os error 32)",
    launcher_open: "Close MinecraftLauncher.exe before updating launcher_profiles.json.",
    no_minecraft: "Could not find launcher_profiles.json.",
    no_build: "No matching build in the release list.",
    file: "Access is denied. (os error 5)",
    unknown: "Unexpected response while checking for updates."
  };
  const demoError = scenario.replace(/^error-/, "");
  const pendingUpdate = ["update", "manual", "downloading", "installing", "waiting", "bad_download", "game_open", "file"].includes(scenario);
  const settings = { nightly: scenario === "nightly", autoUpdate: !["manual", "launcher-update", "launcher-failed"].includes(scenario), tutorial: Boolean(step) };
  const installed = {};
  const folders = {};
  const lines = [
    ["26.4.1-any", "any", "Soprano Any Version"],
    ["26.4", "main", "Soprano 26.4"],
    ["26.4-any", "retired", "Soprano 26.4 Any Version"],
    ["26.3", "retired", "Soprano 26.3"],
    ["26.3-any", "retired", "Soprano 26.3 Any Version"],
    ["26.2", "older", "Soprano 26.2"],
    ["1.21.11", "older", "Soprano 1.21.11"],
    ["1.21.4", "older", "Soprano 1.21.4"]
  ].filter(([, role]) => scenario !== "no-" + role && !(scenario === "no-older" && role === "retired"))
    .map(([id, role, profileName]) => ({
      id,
      role,
      profileName,
      minecraft: id.split("-")[0],
      anyVersion: id.endsWith("-any")
    }));
  const selection = lines.find(line => scenario === "only-stable" && line.id === "1.21.11")
    || lines.find(line => line.role === scenario)
    || lines.find(line => line.role === "main") || lines[0];
  const savedAt = Date.now() - 86400000;
  const state = {
    launcherVersion: "1.0.0", phase: "idle", progress: null, error: null,
    launcherUpdate: ["launcher-ready", "launcher-update", "launcher-failed"].includes(scenario)
      ? { version: "1.0.1", ready: scenario === "launcher-ready" } : null,
    offline: scenario.startsWith("offline"), checkedAt: Date.now(), lines,
    selected: selection.id,
    installed: null, target: null, action: "install",
    waitingForGame: scenario === "waiting",
    mods: { path: "", custom: false, others: 0, wrongVersion: [] },
    settings, minecraftFound: !["no-minecraft", "no_minecraft"].includes(scenario)
  };

  const offerBoth = ["both", "nightly", "switch", "stable"].includes(scenario);
  function release(line, nightly) {
    const recent = line.role === "main" || line.role === "any";
    const stableVersion = recent ? "1.3.0" : line.role === "retired" ? "1.1.7" : "1.0.1";
    const nightlyVersion = recent ? (offerBoth ? "1.3.1-nightly.8" : "1.3.0-nightly.8") : "1.1.8-nightly.3";
    return {
      version: nightly ? nightlyVersion : stableVersion, nightly,
      size: line.anyVersion ? 77495500 : recent ? 6829000 : 3076000,
      publishedAt: recent ? "2026-12-22T17:00:00Z" : "2026-12-09T17:00:00Z",
      notes: recent ? notes : olderNotes,
      url: "https://github.com/AverWasTaken/soprano/releases"
    };
  }

  function channelsFor(line) {
    if (!line || (demoError === "no_build" && line.role === "main")) return { stable: null, nightly: null };
    const recent = line.role === "main" || line.role === "any";
    return {
      stable: recent && !offerBoth ? null : release(line, false),
      nightly: line.minecraft.startsWith("1.") ? null : release(line, true)
    };
  }

  function profile(version, kind = "release") {
    return { version, kind, wrongMinecraft: false, file: `${kind === "baritone" ? "baritone" : "soprano"}-api-fabric-${version}.jar` };
  }

  function refresh() {
    for (const line of state.lines) {
      const { stable, nightly } = channelsFor(line);
      line.target = settings.nightly ? nightly || stable : stable || nightly;
      line.installedVersion = installed[line.id]?.version || null;
    }
    const line = state.lines.find(item => item.id === state.selected);
    state.channels = channelsFor(line);
    state.installed = installed[state.selected] || null;
    state.target = line?.target || null;
    const build = state.installed;
    state.action = !state.target ? "none" : !build ? "install" : build.wrongMinecraft ? "switch" : build.version === state.target.version ? "none"
      : build.kind !== "release" || !state.target.nightly ? "switch" : "update";
    const base = "C:\\Users\\Alex\\AppData\\Roaming\\.minecraft";
    const custom = folders[state.selected];
    const game = custom || (line?.minecraft === "26.4" ? base : `${base}\\soprano\\${line?.minecraft}`);
    state.mods = {
      path: line ? `${game}\\mods` : "", custom: Boolean(custom),
      others: line && !["first", "install"].includes(scenario) && !custom ? 4 : 0,
      wrongVersion: scenario === "wrong-version" && !custom && line?.minecraft === "26.4"
        ? ["sodium-fabric-26.3.jar", "iris-26.3.jar"] : []
    };
  }

  if (state.offline) state.checkedAt = savedAt;
  if (["offline-empty", "offline-first"].includes(scenario)) {
    state.checkedAt = null;
    state.lines = [];
    state.selected = null;
  }
  if (Object.hasOwn(errors, demoError)) state.error = { code: demoError, detail: errors[demoError] };
  if (["checking", "downloading", "installing", "launching"].includes(scenario)) state.phase = scenario;
  refresh();
  const newPlayer = ["tutorial-error", "tutorial-no-minecraft", "tutorial-download", "tutorial-checking"].includes(fixture)
    || ["first", "install", "offline-install"].includes(scenario);
  if (scenario === "dev") installed[state.selected] = profile("1.3.0-local", "dev");
  else if (scenario === "wrong-minecraft") installed[state.selected] = { ...profile("1.1.7"), wrongMinecraft: true };
  else if (scenario === "baritone") installed[state.selected] = profile("1.15.0", "baritone");
  else if (!newPlayer && (pendingUpdate || scenario === "switch")) {
    installed[state.selected] = profile(scenario === "switch" ? state.channels.nightly.version : "1.3.0-nightly.7");
  } else if (!newPlayer && state.target) {
    installed[state.selected] = profile(state.target.version);
  }
  if (scenario === "custom") folders[state.selected] = "D:\\Games\\Minecraft\\Soprano";
  refresh();
  if (state.phase === "downloading") state.progress = { done: 3960820, total: state.target.size };

  const listeners = new Set();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  function emit(changes) {
    Object.assign(state, changes);
    refresh();
    for (const listener of listeners) listener({ payload: structuredClone(state) });
  }

  async function install() {
    const total = state.target.size;
    for (let step = 0; step <= 40; step++) {
      emit({ phase: "downloading", progress: { done: Math.round(total * step / 40), total } });
      await pause(95);
    }
    emit({ phase: "installing", progress: null });
    await pause(650);
    installed[state.selected] = profile(state.target.version);
  }

  let launcherOpen = demoError === "launcher_open";
  async function invoke(name, args = {}) {
    if (name === "get_state") return structuredClone(state);
    if (["win_minimize", "win_close", "open_link", "open_mods"].includes(name)) return;
    if (name === "dismiss_error") return emit({ error: null });
    if (name === "set_setting" && args.key === "tutorial") {
      settings.tutorial = args.value;
      return emit({});
    }
    if (state.phase !== "idle" || state.waitingForGame) return;
    state.error = null;
    switch (name) {
      case "update_launcher":
        await pause(750);
        if (scenario === "launcher-failed") throw { code: "file", detail: errors.file };
        state.launcherVersion = state.launcherUpdate.version;
        state.launcherUpdate = null;
        break;
      case "select_line":
        state.selected = args.id;
        break;
      case "set_setting":
        settings[args.key] = args.value;
        break;
      case "choose_folder":
        folders[state.selected] = "D:\\Games\\Minecraft\\Soprano";
        break;
      case "reset_folder":
        delete folders[state.selected];
        break;
      case "check":
        emit({ phase: "checking" });
        await pause(900);
        state.lines = lines;
        state.selected ||= selection.id;
        state.checkedAt = Date.now();
        state.offline = false;
        state.minecraftFound = true;
        refresh();
        if (state.action === "update" && settings.autoUpdate && state.target) await install();
        break;
      case "install":
        await install();
        break;
      case "play":
        if (!state.minecraftFound) {
          emit({ error: { code: "no_minecraft", detail: errors.no_minecraft } });
          throw state.error;
        }
        if (!state.installed || (state.action === "update" && settings.autoUpdate)) await install();
        emit({ phase: "launching" });
        if (launcherOpen && !args.closeLauncher) {
          emit({ phase: "idle", error: { code: "launcher_open", detail: errors.launcher_open } });
          throw state.error;
        }
        launcherOpen = false;
        await pause(1700);
        break;
      default:
        throw { code: "unknown", detail: `Unknown command: ${name}` };
    }
    emit({ phase: "idle" });
  }

  window.__TAURI__ = {
    core: { invoke },
    event: {
      async listen(name, handler) {
        if (name === "state") listeners.add(handler);
        return () => listeners.delete(handler);
      }
    }
  };
})();
