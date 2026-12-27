import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScripts, plain } from "./load.mjs";

const framesOf = loadScripts(["lib/real-frames.js"])("unplugFramesOf");
const at = (id, ...names) => names.map((name) => `https://i.ytimg.com/vi/${id}/${name}.jpg`);

test("a thumbnail leads to stills of the same video, as big as it is", () => {
  const big = at("cZXBHWljH-Q", "hq720_2", "hq2");
  assert.deepEqual(plain(framesOf("https://i.ytimg.com/vi/cZXBHWljH-Q/hq720.jpg?sqp=-oaymwE&rs=AOn4CL")), big);
  assert.deepEqual(plain(framesOf("https://i.ytimg.com/vi/cZXBHWljH-Q/hq720_custom_3.jpg?sqp=-oaymwE")), big);
  assert.deepEqual(plain(framesOf("https://i9.ytimg.com/vi_webp/cZXBHWljH-Q/maxresdefault.webp")), big);
  assert.deepEqual(plain(framesOf("https://i.ytimg.com/vi/Jf75I9LKhvg/hqdefault.jpg?sqp=-oaymwE")), at("Jf75I9LKhvg", "hq2"));
});

test("other pictures are left alone, stills above all", () => {
  for (const src of [
    ...at("cZXBHWljH-Q", "hq720_2", "hq2", "hq1", "mq3", "oar2", "movieposter"),
    "https://i.ytimg.com/vi/11qg-cjWDGM/hq720_live.jpg?sqp=x", // live streams have none
    "https://i.ytimg.com/vi/KQhNZQ_Uag8/hq720.jpg?v=6adc223c&sqp=-oaymwE",
    "https://i.ytimg.com/vi/KQhNZQ_Uag8/hqdefault.jpg?sqp=-oaymwE&v=6adc223c",
    "https://i.ytimg.com/an_webp/cZXBHWljH-Q/mqdefault_6s.webp",
    "https://yt3.ggpht.com/somebody=s68-c-k-c0x00ffffff-no-rj",
    "https://www.youtube.com/watch?v=cZXBHWljH-Q",
    "",
  ]) assert.equal(framesOf(src), null, src);
});
