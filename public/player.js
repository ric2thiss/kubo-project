let player, active, loading, cleanup;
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
  cleanup?.();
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
  let recovering = false,
    playing = false,
    manual = false,
    blocked = false;
  let timer,
    wake,
    requesting = false,
    lastRetry = -Infinity;
  const current = () => active === uid && !recovering;
  async function keepAwake() {
    if (!navigator.wakeLock || requesting || wake || document.hidden) return;
    requesting = true;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!current() || !playing || document.hidden)
        return void lock.release().catch(() => {});
      wake = lock;
      lock.addEventListener("release", () => {
        if (wake === lock) wake = null;
      });
    } catch {
      // Optional on TVs and unavailable on insecure LAN origins.
    } finally {
      requesting = false;
    }
  }
  function release() {
    wake?.release().catch(() => {});
    wake = null;
  }
  function resume() {
    clearTimeout(timer);
    if (!current() || manual || blocked || document.hidden) return;
    if (playing) return void keepAwake();
    if (player?.getPlayerState?.() !== 2) return;
    timer = setTimeout(() => {
      if (
        !current() ||
        manual ||
        blocked ||
        document.hidden ||
        player.getPlayerState() !== 2
      )
        return;
      if (performance.now() - lastRetry < 30000) {
        status.textContent = "Playback paused. Press Play to continue.";
        return;
      }
      lastRetry = performance.now();
      status.textContent = "Press Play if playback stays paused.";
      player.playVideo();
    }, 1500);
  }
  document.addEventListener("visibilitychange", resume);
  cleanup = () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", resume);
    release();
  };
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
        pause.onclick = () => {
          clearTimeout(timer);
          manual = e.target.getPlayerState() === 1;
          blocked = false;
          if (manual) e.target.pauseVideo();
          else e.target.playVideo();
        };
        e.target
          .getIframe?.()
          .setAttribute(
            "allow",
            "autoplay; encrypted-media; fullscreen; picture-in-picture",
          );
        e.target.playVideo();
      },
      onAutoplayBlocked: () => {
        blocked = true;
        if (current())
          status.textContent =
            "Browser blocked sound. Press Play once on the TV to enable playback.";
      },
      onStateChange: (e) => {
        if (active !== uid || recovering) return;
        pause.textContent = e.data === 1 ? "Pause" : "Play";
        clearTimeout(timer);
        playing = e.data === 1;
        if (playing) {
          manual = blocked = false;
          status.textContent = "";
          keepAwake();
        } else release();
        if (e.data === 2) {
          // A focused YouTube frame may have received a direct pause click.
          if (
            !document.hidden &&
            document.activeElement === e.target?.getIframe?.() &&
            document.activeElement
          )
            manual = true;
          resume();
        }
        if (e.data === 0) {
          recovering = true;
          cleanup();
          command("finished", uid).catch(() => {
            if (active === uid)
              status.textContent = "Could not advance. Choose Next.";
          });
        }
      },
      onError: (event) => {
        if (active !== uid || recovering) return;
        clearTimeout(timer);
        playing = false;
        release();
        if ([2, 5, 100, 101, 150].includes(event.data)) {
          recovering = true;
          cleanup();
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
