/**
 * Unplug - Real frames
 *
 * YouTube keeps stills of every video next to its thumbnail: 1, 2 and 3 are
 * from a quarter, half and three quarters of the way in. They show what the
 * video looks like, instead of what somebody made to get it clicked.
 *
 * Older videos only have small ones, and one that hasn't started yet has none.
 * YouTube answers those with a gray placeholder, 120 pixels wide. A live stream
 * has none either, but its thumbnail says so itself: only those have a v= in
 * their address, for when they were last changed.
 */

/* exported unplugFramesOf, UNPLUG_NO_FRAME_WIDTH */

const UNPLUG_NO_FRAME_WIDTH = 120;

// The addresses to try for a thumbnail's, best first. Null for anything else,
// such as a still: some pictures on YouTube already are one.
function unplugFramesOf(src) {
  if (/[?&]v=/.test(src)) return null;
  const m = /^https:\/\/[\w.]+\/vi(?:_webp|_lc)?\/([\w-]{11})\/(hq720|maxresdefault|sddefault|hqdefault|mqdefault)(?:_custom_\d+)?\.(?:jpg|webp)(?:\?|$)/.exec(src);
  if (!m) return null;
  const small = m[2] === "hqdefault" || m[2] === "mqdefault";
  return (small ? ["hq2"] : ["hq720_2", "hq2"]).map((name) => `https://i.ytimg.com/vi/${m[1]}/${name}.jpg`);
}
