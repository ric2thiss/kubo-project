export const el = (s) => document.querySelector(s);
export function node(tag, text) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  return element;
}
export function button(label, fn) {
  const b = node("button", label);
  b.onclick = fn;
  return b;
}
export function row(song, subtitle, actions) {
  const item = node("div");
  item.className = "row";
  const image = node("img");
  image.src = "https://i.ytimg.com/vi/" + song.id + "/mqdefault.jpg";
  image.alt = "";
  image.loading = "lazy";
  const title = node("div", song.title);
  title.append(node("em", subtitle));
  item.append(image, title, ...actions);
  return item;
}
export function songbook(api, command) {
  let sequence = 0;
  const results = el("#results");
  async function find(q) {
    const n = ++sequence;
    results.textContent = "Finding karaoke tracks…";
    try {
      const songs = await api("/search?q=" + encodeURIComponent(q));
      if (sequence !== n) return;
      results.replaceChildren(
        ...songs.map(({ id, title, duration }) => {
          const add = button("+ Queue", async () => {
            add.disabled = true;
            try {
              await command("add", id, { title, duration });
            } finally {
              add.disabled = false;
            }
          });
          return row(
            { id, title },
            Math.floor(duration / 60) +
              ":" +
              String(duration % 60).padStart(2, "0"),
            [add],
          );
        }),
      );
      if (!songs.length)
        results.textContent =
          "No songs found. Try another title or paste a YouTube link.";
    } catch (e) {
      if (sequence === n) results.textContent = e.message;
    }
  }
  el("#search").onsubmit = (e) => {
    e.preventDefault();
    find(e.target.elements[0].value);
  };
  for (const b of document.querySelectorAll("#genres button"))
    b.onclick = () => {
      el("#search input").value = b.textContent;
      find(b.textContent);
    };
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
    if (!id) throw Error("Paste a YouTube video link.");
    await command("add", id, { title: title.value });
    e.target.reset();
  };
  find("popular hits");
}
