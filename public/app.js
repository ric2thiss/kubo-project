const el = (s) => document.querySelector(s);
const bars = [
  2, 4, 6, 10, 18, 10, 25, 34, 17, 9, 19, 41, 28, 13, 25, 57, 32, 16, 26, 46,
  23, 12, 6, 3,
];
el("#bars").setAttribute(
  "d",
  bars
    .map((h, i) =>
      [i * 8 + 4, 516 - i * 8]
        .map((x) => "M" + x + " " + (84 - h) + "v" + 2 * h)
        .join(""),
    )
    .join(""),
);
lucide.createIcons();
let code = new URLSearchParams(location.search).get("room") || "";
let base = "/api/" + encodeURIComponent(code);
let key = localStorage.getItem(code);
el("#code").value = code;
import { showPlayer, progress } from "./player.js";
import { replacement } from "./recovery.js";
import { songbook, row, node, button } from "./songbook.js";
let timer,
  version = 0,
  started = false,
  tab = "songs",
  state,
  signature;
function message(text) {
  const out = el("output");
  out.hidden = false;
  out.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => (out.hidden = true), 4000);
}
window.onunhandledrejection = (e) => message(e.reason.message);
function modal(...nodes) {
  el("#info").replaceChildren(...nodes);
  el("dialog").showModal();
}
el("#help").onclick = () =>
  modal(
    "Launch a stage on the TV. Guests scan the QR code, enter their table number and join immediately. You can remove your requests or stop your own song to advance to the next singer. Requests rotate between tables. Staff can pause, stop or pick any song. Stop holds the queue until staff resume.",
  );
let leaving = false,
  inFlight = 0;
async function api(path = "", data, root = base) {
  const res = await fetch(root + path, {
    method: data ? "POST" : "GET",
    headers: { Authorization: key || "", "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (res.status === 403 && root === "/api" && !data?.password) {
    const password = await new Promise((resolve) => {
      const form = document.createElement("form");
      const input = Object.assign(document.createElement("input"), {
        type: "password",
        placeholder: "Stage password",
        required: true,
        autocomplete: "current-password",
      });
      const submit = Object.assign(document.createElement("button"), {
        textContent: "Launch stage",
      });
      form.append(input, submit);
      form.onsubmit = (e) => {
        e.preventDefault();
        resolve(input.value);
        el("dialog").close();
      };
      el("dialog").addEventListener("close", () => resolve(""), { once: true });
      modal(form);
      input.focus();
    });
    if (!password) throw Error("Stage launch cancelled.");
    return api(path, { ...data, password }, root);
  }
  if (res.status === 429)
    throw Error("Too many requests. Please wait a minute.");
  const json = await res.json();
  if (!leaving && key && root === base && [401, 404].includes(res.status)) {
    localStorage.removeItem(code);
    leaving = true;
    location.replace("/?closed=1");
  }
  if (!res.ok) throw Error(json.error);
  return json;
}
async function enter(url, data) {
  const target = url.split("/")[2];
  if (target && localStorage.getItem(target)) {
    location.href = "/?room=" + target;
    return;
  }
  el("#create").disabled = el("#join button").disabled = true;
  try {
    const session = await api("", data, url);
    localStorage.setItem(session.code, session.key);
    if (url === "/api") {
      // Keep the host's launch gesture in this document for audible playback.
      code = session.code;
      key = session.key;
      base = "/api/" + code;
      history.replaceState(null, "", "/?room=" + code);
      refresh();
    } else location.href = "/?room=" + session.code;
  } finally {
    el("#create").disabled = el("#join button").disabled = false;
  }
}
el("#join").onsubmit = (e) => {
  e.preventDefault();
  enter("/api/" + el("#code").value + "/join", { table: el("#table").value });
};
el("#create").onclick = () => enter("/api", {});
function leave() {
  leaving = true;
  localStorage.removeItem(code);
  location.replace("/");
}
async function pairing() {
  const { image, url, wifi } = await api("/qr");
  if (wifi)
    el("#wifi").textContent = "Connect to the same Wi-Fi as the TV: " + wifi;
  el("#qr").src = image;
  el("#number").textContent = code;
  el("#share").onclick = () =>
    modal(
      "Room " + code,
      Object.assign(new Image(), { src: image, alt: "Room QR code" }),
      node("p", el("#wifi").textContent),
      url,
    );
}
async function recover(song) {
  let alternative;
  try {
    alternative = await replacement(song, state.queue, (q) =>
      api("/search?q=" + encodeURIComponent(q)),
    );
  } catch {
    // Search is best effort. Do not leave the rest of the room waiting.
  }
  if (leaving || state.current?.uid !== song.uid) return;
  if (alternative && !state.queue.some((s) => s.id === alternative.id)) {
    await command("replace", song.uid, {
      video: alternative.id,
      title: alternative.title,
      duration: alternative.duration,
    });
    message("Playing another karaoke version");
  } else {
    await command("unavailable", song.uid);
    message("No playable match found. Skipped " + song.title);
  }
}
async function command(action, id, extra = {}) {
  const n = ++version;
  if (action === "end") leaving = true;
  inFlight++;
  let next;
  try {
    next = await api("", { action, id, ...extra });
  } catch (e) {
    if (action === "end") leaving = false;
    throw e;
  } finally {
    inFlight--;
  }
  if (next.ended) return leave();
  if (n === version) render(next);
  if (action === "add") {
    message("Request added");
    if (next.user === "Host") window.scrollTo(0, 0);
  }
}
el("#full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
el("#end").onclick = () =>
  modal(
    "End this room and disconnect everyone?",
    button("End stage session", () => command("end")),
  );
el("#next").onclick = () => command("next");
el("#stop").onclick = () => command(state.auto ? "stop" : "resume");
for (let i = 1; i <= 10; i++) el("#limit").append(new Option(i, i));
el("#limit").onchange = (e) => command("limit", Number(e.target.value));
for (const id of ["songs", "list", "mine"])
  el("#" + id).onclick = () => {
    tab = id;
    render(state);
    window.scrollTo(0, 0);
  };
function render(next) {
  state = next;
  for (const item of document.querySelectorAll("#results [data-video]"))
    if (state.blocked?.includes(item.dataset.video)) item.remove();
  const { user, queue, current, auto, limit, elapsed } = state;
  el("#home").hidden = true;
  const host = user === "Host";
  if (!started) {
    started = true;
    document.body.className = host ? "host" : "guest";
    el("#room").hidden = false;
    el("nav").hidden = host;
    el("#heading").textContent =
      (host ? "TV stage" : user) + "  ·  Room " + code;
    if (host) {
      el("#art").append(el(".art").cloneNode(true));
      pairing();
      window.addEventListener("pagehide", () => {
        if (!leaving)
          fetch(base + "/depart", {
            method: "POST",
            headers: { Authorization: key },
            keepalive: true,
          }).catch(() => {});
      });
      window.addEventListener("pageshow", (event) => {
        if (event.persisted) location.reload();
      });
      setInterval(() => {
        const p = progress();
        if (p) api("", { action: "progress", ...p }).catch(() => {});
      }, 10000);
    }
    songbook(api, command, () => state.blocked || [], message);
  }
  el("#book").hidden = !host && tab !== "songs";
  el("aside").hidden = !host && tab === "songs";
  for (const b of document.querySelectorAll("nav button"))
    b.classList.toggle("selected", b.id === tab);
  el("#list").lastChild.textContent = "Queue " + queue.length;
  el("#current").textContent =
    current?.title || (auto ? "Ready for requests" : "Playback stopped");
  el("#singer").textContent = current?.user || "";
  if (host) {
    el("#idle").hidden = !!current;
    el("#idle h2").textContent = auto ? "Stage is ready" : "Stage on hold";
    if (!current) el("#pause").disabled = true;
    el("#stop").textContent = auto ? "Stop" : "Resume";
    el("#limit").value = limit;
    showPlayer(current, command, recover);
  }
  const stopMine = el("#stopMine");
  stopMine.hidden = host || !current?.mine;
  stopMine.onclick = () => command("stopMine", current.uid);
  el("#allowance").textContent = host
    ? "Staff requests"
    : queue.filter((s) => s.user === user).length +
      " / " +
      limit +
      " waiting for your table";
  const stamp = JSON.stringify([
    queue,
    current,
    tab,
    Math.floor(elapsed / 10),
    auto,
  ]);
  if (stamp === signature) return;
  signature = stamp;
  let seconds = current ? Math.max(0, (current.duration || 240) - elapsed) : 0;
  const rows = [];
  queue.forEach((song, index) => {
    const eta = auto ? "~" + Math.ceil(seconds / 60) + " min" : "On hold";
    seconds += song.duration || 240;
    if (tab === "mine" && !song.mine) return;
    const actions = [];
    if (host) actions.push(button("Play", () => command("play", song.uid)));
    if (host || song.mine)
      actions.push(button("Remove", () => command("remove", song.uid)));
    rows.push(
      row(song, "#" + (index + 1) + " · " + song.user + " · " + eta, actions),
    );
  });
  el("#line h2").textContent = tab === "mine" ? "My requests" : "Up next";
  el("#summary").textContent =
    queue.length +
    " waiting · " +
    (auto ? "~" + Math.ceil(seconds / 60) + " min total" : "On hold");
  el("#queue").replaceChildren(...(rows.length ? rows : ["No songs waiting"]));
}
async function refresh() {
  const n = version;
  try {
    if (leaving || inFlight) return;
    const result = await api();
    if (n === version) render(result);
  } catch (error) {
    message(error.message);
  } finally {
    setTimeout(
      refresh,
      location.protocol === "https:"
        ? state?.user === "Host"
          ? 2500
          : 5000
        : 1200,
    );
  }
}
if (/^\d{6}$/.test(code)) {
  el("#create").hidden = el("#divider").hidden = true;
  if (key) refresh();
}
if (location.search.includes("closed=1"))
  message("The host disconnected or ended the room.");
