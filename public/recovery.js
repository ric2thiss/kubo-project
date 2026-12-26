// Keep title and artist words, independent of their order in the upload title.
function words(title) {
  return (
    title
      .normalize("NFKD")
      .toLowerCase()
      .replace(/\p{M}/gu, "")
      .replace(/['’]/g, "")
      .replace(
        /\b(atomic karaoke|sing king|karaoke|version|instrumental|videoke|hd|hq|4k|(?:with )?lyrics?|official|video|on screen)\b/g,
        " ",
      )
      .match(/[\p{L}\p{N}]+/gu) || []
  );
}

export async function replacement(song, queue, search) {
  const failed = new Set([...(song.failed || []), song.id]);
  if (failed.size > 4) return;
  const terms = words(song.originalTitle || song.title);
  if (!terms.length) return;
  const candidates = await search(terms.join(" "));
  const sortedTerms = [...terms].sort().join(" ");
  return candidates
    .filter((item) => {
      if (
        !/^[\w-]{11}$/.test(item.id) ||
        !item.title?.trim() ||
        item.title.length > 160 ||
        !Number.isInteger(item.duration) ||
        item.duration < 1 ||
        item.duration > 86400
      )
        return false;
      if (failed.has(item.id) || queue.some((s) => s.id === item.id))
        return false;
      if (!/\b(karaoke|videoke|instrumental)\b/i.test(item.title)) return false;
      if (
        /\b(medley|playlist|nonstop|mashup|reaction|tutorial)\b/i.test(
          item.title,
        )
      )
        return false;
      const tokens = words(item.title);
      const exactSegment = item.title
        .split(/\s+[-–—|]\s+|[()]/)
        .some((part) => words(part).join(" ") === terms.join(" "));
      return exactSegment || tokens.sort().join(" ") === sortedTerms;
    })
    .sort((a, b) => words(a.title).length - words(b.title).length)[0];
}
