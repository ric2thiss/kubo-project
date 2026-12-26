const guides = {
  lobby: [
    "How it works",
    [
      "Start the stage",
      "On the TV, choose Launch TV stage. Keep that page open.",
    ],
    [
      "Join on your phone",
      "Use the same Wi-Fi as the TV. Scan the QR code or enter the room code, then enter your table number.",
    ],
    [
      "Choose a song",
      "Search by title or artist. Choose All videos to include original recordings.",
    ],
    [
      "Join the queue",
      "Tap + Queue. Confirm if the video may include lead vocals.",
    ],
    [
      "Watch for your turn",
      "Tables take turns. Open Queue to see who’s next or My songs to manage your requests.",
    ],
  ],
  host: [
    "Your TV stage is ready",
    [
      "Invite singers",
      "Show the QR code. Guests join on the same Wi-Fi and enter their table number.",
    ],
    [
      "Set the table limit",
      "Choose how many requests each table can have waiting. Kubo rotates between tables.",
    ],
    [
      "Control playback",
      "Press Play if the TV blocks sound. Pause keeps your place. Next advances to the next singer.",
    ],
    [
      "Take a break",
      "Stop ends the song and holds the queue. Choose Resume to continue.",
    ],
    [
      "Keep this page open",
      "Choose End room when you’re done. Everyone will disconnect.",
    ],
  ],
  guest: [
    "Ready to sing?",
    [
      "Find your song",
      "Search by title or artist. Choose All videos for original recordings, or paste a YouTube link.",
    ],
    [
      "Tap + Queue",
      "If the video may include lead vocals, confirm that you want it or cancel to choose another.",
    ],
    [
      "Follow the queue",
      "Tables take turns. Tap Queue to see your estimated wait and watch the TV for your table number.",
    ],
    [
      "Manage your requests",
      "Open My songs to remove a request. Stop my song ends your turn and starts the next song.",
    ],
  ],
};
const marker = (role) => "kubo.guide." + role;
const navigation = performance.getEntriesByType("navigation")[0];
const forced =
  navigation?.type === "reload" &&
  navigation.serverTiming?.some((entry) => entry.name === "kubo-refresh");
if (forced && !new URLSearchParams(location.search).has("room")) {
  for (const role of ["host", "guest"]) localStorage.removeItem(marker(role));
}

export function showGuide(role, automatic = false) {
  if (automatic && !forced && localStorage.getItem(marker(role))) return;
  const [title, ...steps] = guides[role] || guides.lobby;
  const dialog = document.querySelector("#guide");
  dialog.querySelector("small").textContent =
    role === "host"
      ? "Host guide"
      : role === "guest"
        ? "Singer guide"
        : "Kubo Karaoke";
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector("ol").replaceChildren(
    ...steps.map(([label, text]) => {
      const item = document.createElement("li");
      const heading = document.createElement("strong");
      heading.textContent = label;
      item.append(heading, text);
      return item;
    }),
  );
  dialog.querySelector("button").textContent = automatic ? "Got it" : "Close";
  dialog.showModal();
  dialog.scrollTop = 0;
  if (automatic) localStorage.setItem(marker(role), "seen");
}
