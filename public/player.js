let player, active, loading;
function youtube() {
  if (window.YT?.Player) return Promise.resolve();
  if (!loading)
    loading = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = resolve;
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = () => {
        loading = null;
        reject(Error("YouTube unavailable. Reload the stage to retry."));
      };
      document.head.append(script);
    });
  return loading;
}
export async function showPlayer(song, command, recover) {
  const uid = song?.uid;
  if (active === uid) return;
  active = uid;
  player?.destroy();
  player = null;
  const box = document.querySelector("#player"),
    status = document.querySelector("#status"),
    pause = document.querySelector("#pause");
  box.replaceChildren();
  pause.disabled = true;
  status.textContent = "";
  if (!song) return;
  status.textContent = "Loading video…";
  await youtube();
  if (active !== uid) return;
  const target = document.createElement("div");
  let recovering = false;
  box.append(target);
  player = new YT.Player(target, {
    host: "https://www.youtube-nocookie.com",
    videoId: song.id,
    playerVars: {
      origin: location.origin,
      autoplay: 1,
      playsinline: 1,
      rel: 0,
      fs: 0,
    },
    events: {
      onReady: (e) => {
        if (active !== uid || recovering) return;
        status.textContent = "Press play if the video does not start.";
        pause.disabled = false;
        pause.textContent = "Play";
        pause.onclick = () =>
          e.target.getPlayerState() === 1
            ? e.target.pauseVideo()
            : e.target.playVideo();
        e.target
          .getIframe?.()
          .setAttribute(
            "allow",
            "autoplay; encrypted-media; fullscreen; picture-in-picture",
          );
        e.target.playVideo();
      },
      onAutoplayBlocked: () => {
        if (active === uid)
          status.textContent =
            "Browser blocked sound. Press Play once on the TV to enable playback.";
      },
      onStateChange: (e) => {
        if (active !== uid || recovering) return;
        pause.textContent = e.data === 1 ? "Pause" : "Play";
        if (e.data === 1) status.textContent = "";
        if (e.data === 0) command("finished", uid);
      },
      onError: (event) => {
        if (active !== uid || recovering) return;
        if ([100, 101, 150].includes(event.data)) {
          recovering = true;
          pause.disabled = true;
          status.textContent =
            "Video unavailable. Looking for another karaoke version…";
          recover(song).catch(() => {
            if (active === uid)
              status.textContent = "Recovery failed. Choose Next to skip.";
          });
          return;
        }
        if (active === uid) {
          status.textContent =
            "This video cannot play here (" +
            event.data +
            "). Choose Next to skip it.";
          const link = document.createElement("a");
          link.href = "https://www.youtube.com/watch?v=" + song.id;
          link.target = "_blank";
          link.rel = "noopener";
          link.textContent = "Open on YouTube ↗";
          status.append(link);
        }
      },
    },
  });
}
export function progress() {
  if (player?.getPlayerState?.() === 1)
    return { id: active, duration: Math.floor(player.getCurrentTime()) };
}
