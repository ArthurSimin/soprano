"use strict";

const { core, event: events } = window.__TAURI__;
const byId = id => document.getElementById(id);
const all = selector => document.querySelectorAll(selector);
const command = name => document.querySelector(`[data-command="${name}"]`);
const versions = byId("versions");
const notes = byId("notes");
const options = byId("options");
const confirmation = byId("confirm");
const primary = byId("primary");
const alternate = byId("alternate");
const tour = byId("tour");
const next = byId("next");
const lessons = ["choose", "install", "launch", "game"];
let step = Number(tour.dataset.step) || 1;
let restarting = false;
const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
let current;
let localError;
let pending = false;
let updatingLauncher = false;
let failedLauncher = null;
let lastList, lastWarnings, lastNotes, lastMods;

const messages = {
  network: "Couldn't connect. Check your internet connection and try again.",
  rate_limit: "GitHub has paused update checks. Try again in an hour.",
  bad_download: "The download failed a safety check. Nothing changed. Try again.",
  game_open: "Close Minecraft so Soprano can replace the file. Then try again.",
  launcher_open: "Soprano needs to close and reopen the Minecraft Launcher to add your profile. This can take up to 10 seconds. Your game stays open.",
  no_minecraft: "To play, you need the official Minecraft Launcher. Install it if you haven't already.",
  no_build: "There's no download for this choice. Choose another Minecraft version or check for updates.",
  file: "Couldn't save the file. Free up space or pick a folder you can save to in Settings.",
  unknown: "Something went wrong. Try again. If it keeps happening, share the error details on Discord."
};

function node(tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  return el;
}

function put(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

// Only create formatting elements we own. A link contributes its label, never a URL.
function inline(parent, text) {
  const tokens = /`([^`]+)`|\*\*([^*]+)\*\*|!?\[([^\]]*)\]\([^)]*\)/g;
  let start = 0;
  for (const match of text.matchAll(tokens)) {
    parent.append(text.slice(start, match.index));
    const [, code, bold, label] = match;
    if (code) parent.append(node("code", code));
    else if (bold) {
      const strong = node("strong");
      inline(strong, bold);
      parent.append(strong);
    } else parent.append(label);
    start = match.index + match[0].length;
  }
  parent.append(text.slice(start));
}

function renderNotes(markdown) {
  if (markdown === lastNotes) return;
  lastNotes = markdown;
  const content = document.createDocumentFragment();
  let group;
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = line.match(/^#{1,6}\s+(.+)/);
    const bullet = line.match(/^[-*+]\s+(.+)/);
    if (!line || heading) {
      group = null;
      if (!heading) continue;
      const title = node("h3");
      inline(title, heading[1]);
      content.append(title);
    } else if (bullet) {
      if (group?.localName !== "ul") {
        group = node("ul");
        content.append(group);
      }
      const item = node("li");
      inline(item, bullet[1]);
      group.append(item);
    } else {
      if (group?.localName !== "p") {
        group = node("p");
        content.append(group);
      } else group.append(" ");
      inline(group, line);
    }
  }
  notes.replaceChildren(content);
  notes.scrollTop = 0;
}

function mb(bytes) {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

function renderChoices(lines, selected, locked) {
  const build = byId("build");
  build.hidden = !lines.length;
  build.disabled = locked;
  for (const role of ["main", "any"]) {
    const line = lines.find(item => item.role === role);
    const input = byId(role + "-choice");
    input.parentElement.hidden = !line;
    input.checked = Boolean(line && line.id === selected);
    if (!line) continue;
    input.value = line.id;
    put(byId(role + "-caption"), role === "main"
      ? `Singleplayer and servers on Minecraft ${line.minecraft}`
      : `Any Version · Minecraft ${line.minecraft} on your PC`);
  }

  // Keep the supported versions ahead of retired ones, preserving Rust's order in each group.
  const older = lines.filter(line => line.role === "older");
  const retired = lines.filter(line => line.role === "retired");
  const key = JSON.stringify([...older, ...retired].map(({ id, role, minecraft, anyVersion }) => [id, role, minecraft, anyVersion]));
  if (lastList !== key) {
    lastList = key;
    const placeholder = new Option("Older versions", "");
    placeholder.disabled = placeholder.hidden = true;
    versions.replaceChildren(placeholder);
    for (const group of [older, retired]) {
      if (!group.length) continue;
      const menu = node("optgroup");
      menu.label = group === older ? "Older versions" : "Retired versions";
      for (const line of group) {
        const name = line.anyVersion ? `${line.minecraft} Any Version` : `Minecraft ${line.minecraft}`;
        menu.append(new Option(name + (line.role === "retired" ? " (retired)" : ""), line.id));
      }
      versions.append(menu);
    }
    versions.parentElement.hidden = !older.length && !retired.length;
  }
  const selectedOlder = [...older, ...retired].some(line => line.id === selected);
  versions.value = selectedOlder ? selected : "";
  versions.parentElement.classList.toggle("selected", selectedOlder);
}

function installedLabel(installed) {
  if (!installed) return "Not installed";
  const name = { baritone: "Baritone ", dev: "Dev build ", release: "" }[installed.kind];
  return name + installed.version;
}

function renderChannels({ channels, target, settings }, locked) {
  const group = byId("channels");
  group.hidden = !target;
  if (!target) return;
  group.disabled = locked;
  for (const key of ["stable", "nightly"]) {
    const radio = byId(key);
    radio.checked = target.nightly === (key === "nightly");
    radio.disabled = !channels[key];
    radio.parentElement.querySelector("small").hidden = Boolean(channels[key]);
  }
  // The selected segment always describes the download. A separate preference
  // controls what to do when the release that is missing today comes out.
  const future = byId("when-ready");
  future.hidden = Boolean(channels.stable && channels.nightly);
  byId("prefer-other").checked = target.nightly !== settings.nightly;
  put(future.querySelector("span"), target.nightly
    ? "Switch to Stable automatically when it comes out"
    : "Use Nightly when it's available");
}

function canPlay(installed) {
  return installed && installed.kind !== "baritone" && !installed.wrongMinecraft;
}

const play = { title: "Play", icon: "play", name: "play" };
const retry = { title: "Try again", icon: "refresh", name: "check" };
const install = { title: "Install", icon: "download", name: "install" };
const update = { ...install, title: "Update" };

function actionFor(state, line) {
  const { phase, target, installed, settings, waitingForGame, action, offline, progress } = state;
  const playing = `Play opens the Minecraft Launcher. Choose ${line?.profileName} and click Play there.`;
  const playable = canPlay(installed);
  if (phase !== "idle") {
    const busy = {
      checking: ["Checking for updates", "Looking for the latest version of Soprano.", "Checking…"],
      installing: ["Installing Soprano", "Keep this window open while Soprano installs.", "Installing…"],
      launching: [restarting ? "Restarting launcher" : "Opening launcher", `In the Minecraft Launcher, choose ${line?.profileName} and click Play again.`, restarting ? "Restarting…" : "Opening…"],
      downloading: ["Downloading", "Starting the download…", "Downloading…"]
    }[phase];
    if (phase === "downloading" && progress) {
      const { done, total } = progress;
      busy[1] = total ? `${mb(done)} of ${mb(total)}` : `${mb(done)} downloaded`;
      if (total) busy[2] = `${Math.min(100, Math.floor(done / total * 100))}%`;
    }
    return [busy[0], busy[1], { title: busy[2], icon: "refresh" }];
  }
  if (waitingForGame) {
    return ["Close Minecraft", "Leave this window open. Installation will finish when you close the game.", { title: "Waiting for game", icon: "info" }];
  }
  if (!line && state.lines.length) return ["How do you play?", "Choose an option below.", { title: "Install", icon: "download" }];
  if (!line) return ["You're offline", "Connect to the internet to set up Soprano.", retry];
  if ((localError || state.error)?.code === "launcher_open" && playable && state.minecraftFound) {
    return ["Launcher already open", `When it reopens, choose ${line.profileName} and click Play.`, { title: "Restart Minecraft Launcher", icon: "refresh", name: "restart" }];
  }
  if (!state.minecraftFound && playable && (offline || action === "none" || !target)) {
    return ["Minecraft not found", "Open the official Minecraft Launcher once. Close it, then click Check again.", { ...retry, title: "Check again" }];
  }
  if (offline) {
    if (playable) return ["You're offline", playing, play];
    return ["You're offline", "Reconnect to download Soprano.", retry];
  }
  if (!target) {
    if (playable) return ["Ready to play", playing, play];
    return ["Not available", "Choose another option below.", { title: "Unavailable", icon: "info" }];
  }
  if ((action === "switch" || installed?.wrongMinecraft) && installed.kind !== "baritone") {
    const change = { ...install, title: target.nightly ? "Use nightly build" : "Use stable release" };
    if (installed.wrongMinecraft) return ["Wrong version", `Replace your copy of Soprano with one that works on Minecraft ${line.minecraft}.`, { ...install, title: "Replace Soprano" }];
    if (!state.minecraftFound || !playable) return ["Switch builds", "Switching replaces your copy of Soprano and keeps a backup.", change];
    return [installed.kind === "dev" ? "Dev build installed" : "Different build installed", playing, play, change];
  }
  if (installed?.kind === "baritone") {
    return ["Baritone installed", "Soprano and Baritone can't run together. Install backs up and replaces Baritone.", install];
  }
  if (action === "update") {
    if (!state.minecraftFound) return ["Update available", "You can update Soprano before you set up Minecraft.", update];
    if (settings.autoUpdate) return ["Update available", playing, { ...play, title: "Update and play" }];
    return ["Update available", playing, update, playable ? play : null];
  }
  if (action === "install") {
    if (line.role === "main") return ["How do you play?", "Not sure? Click Install. You can switch later.", install];
    if (line.role === "any") return ["How do you play?", "Your game and the server can run different versions.", install];
    return ["Install Soprano", `Click Install to use Soprano with Minecraft ${line.minecraft}.`, install];
  }
  return ["Ready to play", playing, play];
}

function showAction(button, action, locked) {
  button.hidden = !action;
  if (!action) return;
  button.dataset.action = action.name || "";
  button.disabled = locked || !action.name;
  button.querySelector("use").setAttribute("href", "#" + action.icon);
  put(button.querySelector("span"), action.title);
}

function renderStatus(state, line, locked) {
  const [status, hint, main, second] = actionFor(state, line);
  put(byId("status"), status);
  const description = byId("hint");
  if (line?.profileName && hint.includes(line.profileName)) {
    const [before, after] = hint.split(line.profileName);
    description.replaceChildren(before, node("strong", line.profileName), after);
  } else put(description, hint);
  showAction(primary, main, locked);
  showAction(alternate, second, locked);
  primary.toggleAttribute("data-busy", state.phase !== "idle");
  const terrain = byId("terrain");
  const downloading = state.phase === "downloading";
  const progress = state.progress;
  const fraction = progress?.total ? Math.min(1, progress.done / progress.total) : 0;
  const route = downloading ? fraction : state.settings.tutorial ? step / lessons.length : 1;
  byId("travel").style.strokeDashoffset = 100 * (1 - route);
  if (downloading) {
    terrain.setAttribute("role", "progressbar");
    terrain.setAttribute("aria-label", "Downloading Soprano");
    terrain.setAttribute("aria-valuetext", hint);
    if (progress?.total) terrain.setAttribute("aria-valuenow", Math.floor(100 * fraction));
    else terrain.removeAttribute("aria-valuenow");
  } else {
    for (const attr of ["role", "aria-label", "aria-valuetext", "aria-valuenow"]) terrain.removeAttribute(attr);
  }
  // Read milestones instead of interrupting the player on every network packet.
  const milestone = progress?.total ? ` ${Math.floor(fraction * 10) * 10}%` : "";
  const summary = status.endsWith("?") ? status : status + ".";
  let describe = `${summary} ${hint}`;
  if (state.settings.tutorial && state.phase === "idle" && !state.waitingForGame) {
    describe = step === 2 && state.minecraftFound && canPlay(state.installed) ? "Soprano is installed. Click Next to continue." : "";
  }
  put(byId("announcer"), downloading ? status + milestone : describe);
}

function renderWarnings(state, line) {
  const { offline, minecraftFound, mods, error, target, checkedAt } = state;
  const warnings = [];
  const guiding = state.settings.tutorial;
  if (!guiding && !minecraftFound && line && error?.code !== "no_minecraft" && primary.dataset.action !== "check") {
    warnings.push("Before you play, open the official Minecraft Launcher once, then close it.");
  }
  if (!guiding && offline && line) {
    const saved = checkedAt ? ` from ${date.format(checkedAt)}` : "";
    warnings.push(`Showing saved versions${saved}. Check for updates when you're back online.`);
  }
  if (line?.role === "retired" && (!guiding || step === 1)) warnings.push("This version of Soprano is retired. It won't get more updates.");
  const serverTip = "In the game, open Multiplayer and pick your server's version. Singleplayer works too.";
  if (!guiding && line?.anyVersion) warnings.push(serverTip);
  if (line && !target && !offline && state.installed && state.phase === "idle" && error?.code !== "no_build") {
    warnings.push(messages.no_build);
  }
  const incompatible = guiding ? 0 : mods.wrongVersion.length;
  if (incompatible) {
    warnings.unshift(`${incompatible === 1 ? "One mod doesn't" : `${incompatible} mods don't`} support Minecraft ${line?.minecraft}. Remove or update ${incompatible === 1 ? "it" : "them"} before playing.`);
  }
  const key = JSON.stringify(warnings);
  if (key === lastWarnings) return;
  lastWarnings = key;
  const list = byId("warnings");
  list.replaceChildren();
  warnings.forEach((text, index) => {
    const notice = node("div");
    notice.className = "notice";
    if (text === serverTip) notice.classList.add("server-tip");
    const warning = incompatible && index === 0;
    const icon = document.querySelector("#error .icon").cloneNode(true);
    if (!warning) icon.querySelector("use").setAttribute("href", "#info");
    const body = node("div");
    body.append(node("p", text));
    if (warning) {
      const button = node("button", "Review mods");
      button.className = "text-btn";
      button.addEventListener("click", openFolders);
      body.append(button);
    }
    notice.append(icon, body);
    list.append(notice);
  });
}

function showError(error) {
  const problem = Object.hasOwn(messages, error?.code) ? messages[error.code] : messages.unknown;
  byId("alerts").hidden = !error && !byId("warnings").children.length;
  byId("error").hidden = !error;
  byId("restart").hidden = error?.code !== "launcher_open" || tour.hidden || primary.dataset.action !== "restart";
  byId("restart").disabled = primary.disabled;
  const dialogError = options.querySelector(".dialog-error");
  dialogError.hidden = !error;
  put(byId("problem"), error ? problem : "");
  put(dialogError, error ? problem : "");
  if (error) {
    put(byId("error-text"), problem);
    put(byId("technical"), `${error.code || "unknown"}\n${error.detail || ""}`.trim());
    byId("alerts").scrollTop = 0;
  } else byId("diagnostic").close();
}

function renderSettings(state, line, locked) {
  const { mods, settings, launcherVersion } = state;
  byId("preferences").disabled = false;
  put(byId("launcher-version"), `Soprano Launcher ${launcherVersion}`);
  byId("autoUpdate").disabled = locked;
  byId("autoUpdate").setAttribute("aria-checked", String(settings.autoUpdate));
  byId("replay").disabled = locked;
  const bad = mods.wrongVersion.length;
  byId("manage").hidden = !line;
  byId("manage").disabled = !line;
  byId("manage").toggleAttribute("data-warning", Boolean(bad));
  put(byId("manage"), `${mods.others} other mod${mods.others === 1 ? "" : "s"}`);
  options.querySelector(".folders").hidden = !line;
  for (const button of all('[data-command="open_mods"]')) button.disabled = !line || state.phase !== "idle";
  command("choose_folder").disabled = locked;
  command("reset_folder").hidden = !mods.custom;
  command("reset_folder").disabled = locked;
  if (!line) return;
  put(byId("folder-heading"), `Mods folder for ${line.minecraft}`);
  put(byId("path-label"), mods.custom
    ? "This profile uses the custom game folder for all its files, including mods, worlds and settings."
    : "If you change the game folder, this profile will use everything in the new folder, including mods, worlds and settings.");
  put(byId("location"), mods.path);
  byId("incompatible").hidden = !bad;
  put(byId("unsupported"), `These mods don't support Minecraft ${line.minecraft}`);
  const key = JSON.stringify(mods.wrongVersion);
  if (lastMods !== key) {
    lastMods = key;
    byId("files").replaceChildren(...mods.wrongVersion.map(file => node("li", file)));
  }
}

// Move the working controls when the view changes. A state event during an
// install must never rebuild the current step or steal keyboard focus.
function showTour(show) {
  byId("home").hidden = show;
  tour.hidden = !show;
  byId("preferences").hidden = show;
  document.querySelector("header .divider").hidden = show;
  if (show) {
    byId("tour-path").append(byId("terrain"));
    byId("tour-choices").append(byId("build"));
    byId("tour-channels").append(byId("channels"));
    byId("tour-alerts").append(byId("alerts"));
  } else {
    step = 1;
    document.querySelector(".summary").before(byId("terrain"));
    document.querySelector(".summary").after(byId("build"));
    document.querySelector(".release").before(byId("alerts"), byId("channels"));
  }
}

function focusStep() {
  byId("tour-body").scrollTop = 0;
  byId("tour-title").focus({ preventScroll: true });
}

function goToStep(number) {
  step = number;
  render(current);
  focusStep();
}

function renderTour(state, line, locked) {
  const { phase, installed, target, waitingForGame, offline, minecraftFound } = state;
  const busy = phase !== "idle" || waitingForGame;
  const playable = canPlay(installed);
  const [status, hint, main] = actionFor(state, line);
  const progress = phase === "downloading" ? `${status} · ${hint}` : status;
  const statusInLesson = step === 2 || (step === 1 && !line);
  put(byId("tour-state"), statusInLesson ? "" : busy ? progress : offline ? "You're offline" : "");
  put(byId("step-count"), `Step ${step} of ${lessons.length}`);
  for (const [i, item] of [...byId("steps").children].entries()) {
    if (i + 1 === step) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
    item.classList.toggle("complete", i + 1 < step);
    put(item.firstElementChild, i + 1 < step ? "✓" : String(i + 1));
    byId(lessons[i] + "-lesson").hidden = i + 1 !== step;
  }
  byId("back").hidden = step === 1;
  let title = ["How do you play?", "Install Soprano", "Start Minecraft", "Try Soprano"][step - 1];
  let action = step === lessons.length
    ? { name: "finish", title: "Finish", icon: "tick" }
    : { name: "next", title: "Next", icon: "arrow" };
  if (step === 1) {
    byId("no-list").hidden = Boolean(line);
    if (!line) {
      title = status;
      put(byId("no-list"), hint);
      action = main;
    }
  } else if (step === 2) {
    let copy;
    let showChannels = false;
    if (busy || !line) {
      title = status;
      copy = hint;
      action = main;
    } else if (!minecraftFound) {
      title = "Set up Minecraft first";
      copy = "Get the official Minecraft Launcher and open it once. Sign in there, then close it and click Check again.";
      action = { ...retry, title: "Check again" };
    } else if (playable) {
      title = "Soprano is installed";
      copy = `You're ready to use Soprano with Minecraft ${line.minecraft}. Click Next to see how to start the game.`;
    } else if (offline || !target || installed) {
      title = status;
      copy = !offline && !target ? "Click Back and choose another Minecraft version." : hint;
      action = main;
    } else {
      copy = line.anyVersion
        ? `Click Install to add Any Version to Minecraft ${line.minecraft}. You'll pick the server's version in the game.`
        : `Click Install to add Soprano to the mods folder for Minecraft ${line.minecraft}.`;
      action = install;
      showChannels = true;
    }
    byId("tour-channels").hidden = !showChannels;
    put(byId("install-hint"), copy);
  } else if (step === 3) {
    put(byId("profile"), line?.profileName || "your Soprano profile");
    put(byId("profile-sketch"), line?.profileName || "Soprano");
  } else byId("server-help").hidden = !line?.anyVersion;
  put(byId("tour-title"), title);
  showAction(next, action, !["finish", "next"].includes(action.name) && locked);
}

function renderLauncherUpdate({ launcherUpdate: update, settings }, locked) {
  const notice = byId("launcher-notice");
  notice.hidden = settings.tutorial || !update;
  if (failedLauncher !== update?.version) failedLauncher = null;
  if (notice.hidden) return;
  const button = byId("update-launcher");
  const title = `Launcher ${update.version}`;
  put(byId("launcher-message"), failedLauncher ? "Couldn't update Soprano Launcher" :
    `${title} is ${update.ready ? "ready" : "available"}`);
  put(byId("launcher-hint"), failedLauncher ? "Download the new version from GitHub." : "This window will reopen automatically.");
  put(button.querySelector("span"), failedLauncher ? "Download page" : updatingLauncher
    ? (update.ready ? "Restarting…" : "Updating…") : (update.ready ? "Restart" : "Update and restart"));
  button.querySelector("svg").toggleAttribute("hidden", !failedLauncher);
  button.disabled = locked;
}

function render(state) {
  current = state;
  const guiding = state.settings.tutorial;
  const changed = guiding === tour.hidden;
  if (changed) showTour(guiding);
  const { phase, lines, selected, installed, target, waitingForGame, checkedAt } = state;
  const line = lines.find(item => item.id === selected);
  const locked = pending || phase !== "idle" || waitingForGame;
  renderLauncherUpdate(state, locked);
  renderChoices(lines, selected, locked);
  renderChannels(state, locked);
  document.body.toggleAttribute("data-empty", !lines.length);
  renderStatus(state, line, locked);
  renderSettings(state, line, locked);
  renderWarnings(state, line);
  showError(localError || state.error);
  if (guiding) {
    renderTour(state, line, locked);
    if (changed) focusStep();
    return;
  }
  if (changed) {
    byId("home").scrollTop = 0;
    byId("status").focus({ preventScroll: true });
  }

  const published = Date.parse(target?.publishedAt);
  const compare = installed && (state.action === "update" || state.action === "switch" || installed.wrongMinecraft || !target);
  byId("build-info").hidden = !compare;
  byId("installed-row").hidden = !compare;
  byId("available-row").hidden = !compare || !target;
  put(byId("installed"), installedLabel(installed));
  byId("installed").title = installed?.file || "";
  put(byId("available"), target?.version || "");
  const meta = [];
  if (target && !compare) meta.push(installed ? `Installed ${installedLabel(installed)}` : `Soprano ${target.version}`);
  if (Number.isFinite(published)) meta.push(date.format(published));
  if (target?.size) meta.push(mb(target.size));
  put(byId("meta"), meta.join(" · "));
  byId("meta").hidden = !meta.length;
  document.querySelector('[data-link="release"]').hidden = !target?.url;
  const empty = phase === "checking" ? "Looking for release notes…" : "No release notes for this version.";
  renderNotes(target?.notes?.trim() || empty);
  const check = command("check");
  check.disabled = locked;
  check.hidden = primary.dataset.action === "check";
  const stampFormat = state.offline ? date : time;
  put(byId("checked"), checkedAt ? `Last checked ${stampFormat.format(checkedAt)}` : "");
  byId("checked").title = checkedAt ? new Date(checkedAt).toLocaleString() : "";
}

function report(error) {
  localError = error && typeof error.code === "string" ? error : { code: "unknown", detail: String(error) };
  showError(localError);
}

async function invoke(name, args) {
  // The tutorial preference is independent of file operations. Skip must work
  // even during a background check or a download that's still in progress.
  const tutorial = name === "set_setting" && args.key === "tutorial";
  const writes = !tutorial && ["select_line", "check", "install", "play", "choose_folder", "reset_folder", "set_setting", "update_launcher"].includes(name);
  if (writes && (pending || current.phase !== "idle" || current.waitingForGame)) return;
  const trigger = document.activeElement;
  if (writes || name === "dismiss_error") localError = null;
  if (writes) {
    updatingLauncher = name === "update_launcher";
    restarting = name === "play" && args?.closeLauncher === true;
    pending = true;
    render(current);
  }
  try {
    await core.invoke(name, args);
    if (name === "dismiss_error") showError(current?.error);
  } catch (error) {
    if (name === "update_launcher") failedLauncher = current.launcherUpdate?.version;
    else report(error);
  } finally {
    if (writes) {
      updatingLauncher = false;
      restarting = false;
      pending = false;
      render(current);
      // Disabling a focused control during a command drops keyboard focus.
      if (document.activeElement === document.body || document.activeElement === options) {
        const focus = trigger.hidden ? (options.open ? command("choose_folder") : primary) : trigger;
        focus.focus({ preventScroll: true });
      }
    }
  }
}

function openFolders() {
  options.showModal();
  const dest = current.mods.wrongVersion.length ? byId("incompatible") : byId("folder-heading");
  dest.scrollIntoView({ block: "nearest" });
  options.querySelector('[data-command="open_mods"]').focus({ preventScroll: true });
}

function runAction(button) {
  if (!current) {
    start();
    return;
  }
  const { installed, target, action } = current;
  if (button.dataset.action === "restart") return invoke("play", { closeLauncher: true });
  if (button.dataset.action === "install" && installed && (action === "switch" || installed.wrongMinecraft)) {
    const old = installed.kind === "baritone" ? "Baritone" : "your copy of Soprano";
    put(byId("replace-heading"), installed.kind === "baritone" ? "Replace Baritone?" : "Replace Soprano?");
    put(byId("replace-copy"), `Soprano Launcher will back up ${old} and replace it with Soprano ${target.version}.`);
    confirmation.showModal();
    return;
  }
  invoke(button.dataset.action);
}

for (const button of all("[data-command]")) {
  button.addEventListener("click", () => invoke(button.dataset.command));
}
for (const button of all("[data-link]")) {
  button.addEventListener("click", () => invoke("open_link", { which: button.dataset.link }));
}
for (const button of all("[data-close]")) {
  button.addEventListener("click", () => button.closest("dialog").close());
}
for (const button of all(".setting")) {
  const key = button.id;
  button.addEventListener("click", () => invoke("set_setting", { key, value: !current.settings[key] }));
}
for (const button of [primary, alternate]) button.addEventListener("click", () => runAction(button));
byId("restart").addEventListener("click", () => runAction(primary));
byId("update-launcher").addEventListener("click", () => {
  if (failedLauncher) invoke("open_link", { which: "launcher" });
  else invoke("update_launcher");
});
byId("channels").addEventListener("change", event => {
  const input = event.target;
  const value = input.id === "prefer-other" ? current.target.nightly !== input.checked : input.id === "nightly";
  invoke("set_setting", { key: "nightly", value });
});
byId("replay").addEventListener("click", () => {
  options.close();
  invoke("set_setting", { key: "tutorial", value: true });
});
const finishTour = () => invoke("set_setting", { key: "tutorial", value: false });
byId("skip").addEventListener("click", finishTour);
byId("back").addEventListener("click", () => goToStep(step - 1));
next.addEventListener("click", () => {
  if (next.dataset.action === "finish") finishTour();
  else if (next.dataset.action === "next") goToStep(step + 1);
  else runAction(next);
});
byId("build").addEventListener("change", event => {
  if (event.target.value) invoke("select_line", { id: event.target.value });
});
byId("replace").addEventListener("click", () => {
  confirmation.close();
  invoke("install");
});
byId("preferences").addEventListener("click", () => options.showModal());
byId("manage").addEventListener("click", openFolders);
byId("details").addEventListener("click", () => byId("diagnostic").showModal());

document.addEventListener("contextmenu", event => {
  if (getComputedStyle(event.target).userSelect !== "text") event.preventDefault();
});
document.addEventListener("keydown", event => {
  if (event.key === "F5" || (event.ctrlKey && ["r", "p", "f", "+", "=", "-", "0"].includes(event.key.toLowerCase()))) {
    event.preventDefault();
  }
});
document.addEventListener("wheel", event => {
  if (event.ctrlKey) event.preventDefault();
}, { passive: false });

let subscribed = false;
async function start() {
  primary.disabled = true;
  localError = null;
  try {
    if (!subscribed) {
      await events.listen("state", event => {
        localError = null;
        if (confirmation.open) confirmation.close();
        render(event.payload);
      });
      subscribed = true;
    }
    const initial = await core.invoke("get_state");
    if (!current) render(initial);
  } catch (error) {
    if (current) return;
    document.body.toggleAttribute("data-empty", true);
    byId("build").hidden = true;
    put(byId("status"), "Couldn't load Soprano");
    showAction(primary, retry, false);
    report(error);
  }
}

start();
