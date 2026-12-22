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
const code = new URLSearchParams(location.search).get("room") || "";
const base = "/api/" + encodeURIComponent(code);
const key = localStorage.getItem(code);
el("#code").value = code;
let timer,
  previous,
  playing,
  busy = false,
  version = 0;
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
    "Hosts create a room on the playback screen and show the QR code. Guests scan it or type the six-digit code, enter their table number and request a karaoke video. The host chooses when to play each song.",
  );
async function api(url, data) {
  const res = await fetch(url, {
    method: data ? "POST" : "GET",
    headers: { Authorization: key || "", "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (key && url === base && [401, 404].includes(res.status)) {
    localStorage.removeItem(code);
    location.reload();
  }
  if (res.status === 429)
    throw Error("Too many requests. Please wait a minute.");
  const json = await res.json();
  if (!res.ok) throw Error(json.error);
  return json;
}
async function enter(url, data) {
  if (busy) return;
  busy = true;
  try {
    const session = await api(url, data);
    localStorage.setItem(session.code, session.key);
    location.href = "/?room=" + session.code;
  } finally {
    busy = false;
  }
}
el("#join").onsubmit = (e) => {
  e.preventDefault();
  enter("/api/" + el("#code").value + "/join", { table: el("#table").value });
};
el("#create").onclick = () => enter("/api", {});
el("#share").onclick = async () => {
  const image = new Image();
  image.alt = "Scan to join";
  const res = await fetch(base + "/qr", { headers: { Authorization: key } });
  if (!res.ok) throw Error("Unable to load QR code.");
  image.src = URL.createObjectURL(await res.blob());
  image.onload = () => URL.revokeObjectURL(image.src);
  modal("Room " + code, image, location.href);
};
function row(song, actions) {
  const item = document.createElement("div");
  item.className = "row";
  const name = document.createElement("div");
  name.textContent = song.title;
  if (song.user) {
    const table = document.createElement("small");
    table.textContent = song.user;
    name.append(table);
  }
  item.append(name);
  for (const [label, fn] of Object.entries(actions)) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = fn;
    item.append(button);
  }
  return item;
}
function render({ user, current, queue, search }) {
  el("#home").hidden = true;
  el("#room").hidden = false;
  el("#heading").textContent = "Room " + code + " · " + user;
  const host = user === "Host";
  el("#controls").hidden = !host;
  el("#search").hidden = !search;
  el("#current").textContent = current
    ? current.title + " · " + current.user
    : "Waiting for the host to start a song.";
  if (host && playing !== current?.uid) {
    playing = current?.uid;
    el("#player").replaceChildren();
    if (current) {
      const frame = document.createElement("iframe");
      frame.allow = "autoplay; fullscreen";
      frame.title = current.title;
      frame.src =
        "https://www.youtube.com/embed/" + current.id + "?autoplay=1&rel=0";
      el("#player").append(frame);
    }
  }
  const signature = JSON.stringify(queue);
  if (previous !== signature) {
    previous = signature;
    el("#queue").replaceChildren(
      ...queue.map((song) =>
        row(
          song,
          host
            ? {
                Play: () => command("play", song.uid),
                Remove: () => command("remove", song.uid),
              }
            : {},
        ),
      ),
    );
    if (!queue.length) el("#queue").textContent = "No songs queued yet.";
  }
}
async function command(action, id, title) {
  const n = ++version;
  const state = await api(base, { action, id, title });
  if (n === version) render(state);
  if (action === "add") message("Added to queue");
}
for (const action of ["stop", "next"])
  el("#" + action).onclick = () => command(action);
el("#request").onsubmit = async (e) => {
  e.preventDefault();
  const [link, title] = e.target.elements;
  let url;
  try {
    url = new URL(link.value.trim());
  } catch {}
  const id =
    url?.hostname === "youtu.be"
      ? url.pathname.slice(1)
      : /(^|\.)youtube\.com$/.test(url?.hostname)
        ? url.searchParams.get("v") || url.pathname.split("/").pop()
        : null;
  if (!id) return message("Paste a YouTube video link.");
  await command("add", id, title.value);
  e.target.reset();
};
el("#search").onsubmit = async (e) => {
  e.preventDefault();
  const songs = await api(
    base + "/search?q=" + encodeURIComponent(e.target.elements[0].value),
  );
  el("#results").replaceChildren(
    ...songs.map((song) =>
      row(song, { Add: () => command("add", song.id, song.title) }),
    ),
  );
  if (!songs.length) message("No songs found.");
};
async function refresh() {
  const n = version;
  try {
    const state = await api(base);
    if (n === version) render(state);
  } catch (error) {
    message(error.message);
  } finally {
    setTimeout(refresh, 2000);
  }
}
if (key && /^\d{6}$/.test(code)) refresh();
