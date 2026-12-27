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
const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
let current;
let localError;
let pending = false;
let lastList, lastWarnings, lastNotes, lastMods;

const messages = {
  network: "Couldn't reach GitHub or Fabric. Check your connection and try again.",
  rate_limit: "GitHub has paused update checks. Try again in an hour.",
  bad_download: "The download didn't pass the file check. Nothing changed. Download it again.",
  game_open: "Minecraft is using this mod. Close the game and try again.",
  launcher_open: "Close the Minecraft Launcher, then press Play again so Soprano can add its profile.",
  no_minecraft: "Install the official Minecraft Launcher and open it once. Then close it and check for updates here.",
  no_build: "There's no Soprano build for this version. Choose another Minecraft version or change Nightly builds in Settings.",
  file: "Couldn't save the file. Check your free space and folder permissions, or change the folder in Settings.",
  unknown: "Something went wrong. Try again. If it happens again, share the error details on Discord."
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

function lineLabel(line) {
  return line.minecraft + (line.anyVersion ? " Any Version" : "") + (line.retired ? " (retired)" : "");
}

function installedLabel(installed) {
  if (!installed) return "Not installed";
  const name = { baritone: "Baritone ", dev: "Dev build ", release: "" }[installed.kind];
  return name + installed.version;
}

const play = { title: "Play", icon: "play", name: "play" };
const retry = { title: "Try again", icon: "refresh", name: "check" };
const install = { title: "Install", icon: "download", name: "install" };
const update = { ...install, title: "Update" };

function actionFor(state, line) {
  const { phase, target, installed, settings, waitingForGame, action, offline, progress } = state;
  const profile = `Soprano ${line?.minecraft}${line?.anyVersion ? " Any Version" : ""}`;
  const playing = `Play opens the Minecraft Launcher. Choose ${profile} and press Play.`;
  const playable = installed && installed.kind !== "baritone" && !installed.wrongMinecraft;
  if (phase !== "idle") {
    const busy = {
      checking: ["Checking for updates", "Looking for new releases on GitHub.", "Checking…"],
      installing: ["Installing Soprano", "Keep this window open until the install finishes.", "Installing…"],
      launching: ["Opening launcher", playing, "Opening…"],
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
    return ["Waiting for Minecraft", "Close the game to finish installing. Leave Soprano Launcher open.", { title: "Waiting for game", icon: "info" }];
  }
  if (!line && state.lines.length) return ["Choose a version", "Select your Minecraft version below.", { title: "Install", icon: "download" }];
  if (!line) return ["You're offline", "Connect to the internet to load Minecraft versions.", retry];
  if (!state.minecraftFound && playable && (offline || action === "none" || !target)) {
    return ["Minecraft not found", "Open the official Minecraft Launcher once, then close it and check again.", { ...retry, title: "Check again" }];
  }
  if (offline) {
    if (playable) return ["You're offline", playing, play];
    return ["You're offline", "Reconnect to download Soprano.", retry];
  }
  if (!target) {
    if (playable) return ["Installed build", playing, play];
    return ["No build available", "Pick a different Minecraft version below.", { title: "Unavailable", icon: "info" }];
  }
  if (action === "switch" && installed.kind !== "baritone") {
    const change = { ...install, title: "Switch build" };
    if (!state.minecraftFound || !playable) return ["Switch builds", "Switching replaces the installed file and keeps a backup.", change];
    return [installed.kind === "dev" ? "Dev build installed" : "Different build installed", playing, play, change];
  }
  if (installed?.kind === "baritone") {
    return ["Baritone installed", "Installing Soprano backs up and replaces Baritone. They can't run together.", install];
  }
  if (action === "update") {
    if (!state.minecraftFound) return ["Update available", "Update Soprano now and set up Minecraft before playing.", update];
    if (settings.autoUpdate) return ["Update available", playing, { ...play, title: "Update and play" }];
    return ["Update available", playing, update, playable ? play : null];
  }
  if (action === "install") return ["Install Soprano", "Choose a Minecraft version to install Soprano in its mods folder.", install];
  return ["Up to date", playing, play];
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
  put(byId("hint"), hint);
  showAction(primary, main, locked);
  showAction(alternate, second, locked);
  primary.toggleAttribute("data-busy", state.phase !== "idle");
  const terrain = byId("terrain");
  const downloading = state.phase === "downloading";
  const progress = state.progress;
  const fraction = progress?.total ? Math.min(1, progress.done / progress.total) : 0;
  byId("travel").style.strokeDashoffset = downloading ? 100 * (1 - fraction) : 0;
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
  put(byId("announcer"), downloading ? status + milestone : `${status}. ${hint}`);
}

function renderWarnings(state, line) {
  const { offline, minecraftFound, mods, error, target, checkedAt } = state;
  const warnings = [];
  if (!minecraftFound && line && error?.code !== "no_minecraft" && primary.dataset.action !== "check") warnings.push(messages.no_minecraft);
  if (offline && line) {
    const saved = checkedAt ? ` from ${date.format(checkedAt)}` : "";
    warnings.push(`Showing saved releases${saved}. Check for updates when you're back online.`);
  }
  if (line?.retired) warnings.push(`Soprano for Minecraft ${line.minecraft} is retired. It won't get more updates.`);
  if (line?.anyVersion) warnings.push(`Any Version runs on Minecraft ${line.minecraft} and can join servers on other versions.`);
  if (line && !target && !offline && state.installed && state.phase === "idle" && error?.code !== "no_build") {
    warnings.push(messages.no_build);
  }
  const incompatible = mods.wrongVersion.length;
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
  for (const key of ["autoUpdate", "nightly"]) {
    byId(key).disabled = locked;
    byId(key).setAttribute("aria-checked", String(settings[key]));
  }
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

function render(state) {
  current = state;
  const { phase, lines, selected, installed, target, waitingForGame, checkedAt } = state;
  const line = lines.find(item => item.id === selected);
  const locked = pending || phase !== "idle" || waitingForGame;
  const labels = lines.map(item => [lineLabel(item), item.id]);
  const key = JSON.stringify(labels);
  if (lastList !== key) {
    lastList = key;
    versions.replaceChildren(...labels.map(([text, id]) => new Option(text, id)));
  }
  if (versions.value !== selected) versions.value = selected || "";
  versions.disabled = locked || !lines.length;
  byId("build").hidden = !lines.length;
  document.body.toggleAttribute("data-empty", !lines.length);
  put(byId("installed"), installedLabel(installed));
  byId("installed").title = installed?.file || "";
  put(byId("available"), target?.version || "None");
  renderStatus(state, line, locked);
  renderSettings(state, line, locked);
  renderWarnings(state, line);
  showError(localError || state.error);

  const published = Date.parse(target?.publishedAt);
  const stamp = Number.isFinite(published) ? ` · ${date.format(published)}` : "";
  const size = target?.size ? ` · ${mb(target.size)}` : "";
  put(byId("meta"), target ? `Soprano ${target.version}${stamp}${size}` : "");
  byId("meta").hidden = !target;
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
  const writes = ["select_line", "check", "install", "play", "choose_folder", "reset_folder", "set_setting"].includes(name);
  if (writes && (pending || current.phase !== "idle" || current.waitingForGame)) return;
  const trigger = document.activeElement;
  if (writes || name === "dismiss_error") localError = null;
  if (writes) {
    pending = true;
    render(current);
  }
  try {
    await core.invoke(name, args);
    if (name === "dismiss_error") showError(current?.error);
  } catch (error) {
    report(error);
  } finally {
    if (writes) {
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
  if (button.dataset.action === "install" && installed && action === "switch") {
    const old = installed.kind === "baritone" ? "Baritone" : `your ${installed.kind === "dev" ? "dev build" : "installed build"}`;
    put(byId("replace-heading"), installed.kind === "baritone" ? "Replace Baritone?" : "Switch builds?");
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
versions.addEventListener("change", () => invoke("select_line", { id: versions.value }));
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
