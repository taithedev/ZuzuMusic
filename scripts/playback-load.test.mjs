import { test } from "node:test";
import assert from "node:assert/strict";
import { startTrackLoad } from "../src/lib/playback-load.ts";

const flush = () => new Promise(resolve => setImmediate(resolve));
test("late local file after switching does not allocate an object URL", async (t) => {
  const create = t.mock.method(URL, "createObjectURL");
  let complete;
  let signal;
  const source = (s) => { signal = s; return new Promise(resolve => { complete = resolve; }); };
  const audio = { src: "", pause() {}, load() {}, removeAttribute() {}, async play() {} };
  const stop = startTrackLoad(audio, source, () => {}, assert.fail);
  stop();
  complete(new Blob(["late"]));
  await flush();
  assert.equal(signal.aborted, true);
  assert.equal(create.mock.callCount(), 0);
});

test("stale play rejection cannot stop a newer track in the UI", async () => {
  let rejectFirst;
  const updates = [];
  const audio = {
    src: "", pause() {}, load() {}, removeAttribute() { this.src = ""; },
    play() { return this.src === "old" ? new Promise((_, reject) => { rejectFirst = reject; }) : Promise.resolve(); },
  };
  const stop = startTrackLoad(audio, async () => "old", x => updates.push(x), assert.fail);
  await flush();
  stop();
  const stopNext = startTrackLoad(audio, async () => "new", x => updates.push(x), assert.fail);
  await flush();
  rejectFirst(new Error("old play cancelled"));
  await flush();
  assert.equal(audio.src, "new");
  assert.deepEqual(updates, [false, false, true]);
  stopNext();
});
