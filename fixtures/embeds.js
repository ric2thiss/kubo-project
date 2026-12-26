const original = globalThis.fetch;
globalThis.fetch = (url, options) => {
  if (String(url).startsWith("https://www.youtube.com/oembed?")) {
    if (String(url).includes("blocked0001"))
      return Promise.resolve(new Response(null, { status: 401 }));
    return Promise.resolve(
      Response.json({ type: "video", html: "<iframe></iframe>",
        title: String(url).includes("regular0001") ? "Original recording" : "Test Karaoke" }),
    );
  }
  return original(url, options);
};
