import assert from "node:assert/strict";
import test from "node:test";
import {
  canPlayTrailerBackground,
  getPrimaryGameTrailer,
  getTrailerPlaybackPolicy,
  isHlsSource,
  scheduleTrailerPlayback,
} from "../src/utils/consoleTrailerPlayback.ts";

const game = {
  id: "game-1",
  title: "Example Game",
  source: "Steam",
  is_installed: true,
  is_favorite: false,
  genres: [],
  features: [],
  platforms: [],
  playtime_seconds: 0,
  links: [],
  screenshots: [],
};

test("defaults to panel playback with a three-second wait", () => {
  assert.deepEqual(getTrailerPlaybackPolicy({}), {
    mode: "grid_panel",
    delayMs: 3000,
  });
});

test("reads the fullscreen mode and clamps the wait to one through ten seconds", () => {
  assert.deepEqual(
    getTrailerPlaybackPolicy({
      trailer_playback_location: "Fullscreen Background",
      trailer_playback_wait_seconds: 4,
    }),
    { mode: "fullscreen", delayMs: 4000 }
  );
  assert.deepEqual(
    getTrailerPlaybackPolicy({
      trailer_playback_location: "fullscreen",
      trailer_playback_wait_seconds: 0,
    }),
    { mode: "fullscreen", delayMs: 1000 }
  );
  assert.deepEqual(
    getTrailerPlaybackPolicy({
      trailer_playback_location: "Fullscreen Background",
      trailer_playback_wait_seconds: 99,
    }),
    { mode: "fullscreen", delayMs: 10000 }
  );
});

test("falls back safely for unknown modes and invalid wait values", () => {
  assert.deepEqual(
    getTrailerPlaybackPolicy({
      trailer_playback_location: "unknown",
      trailer_playback_wait_seconds: "invalid",
    }),
    { mode: "grid_panel", delayMs: 3000 }
  );
  assert.deepEqual(
    getTrailerPlaybackPolicy({ trailer_playback_location: "Disabled" }),
    { mode: "disabled", delayMs: 3000 }
  );
  assert.deepEqual(
    getTrailerPlaybackPolicy({ trailer_playback_wait_seconds: "" }),
    { mode: "grid_panel", delayMs: 3000 }
  );
  assert.deepEqual(
    getTrailerPlaybackPolicy({ trailer_playback_wait_seconds: true }),
    { mode: "grid_panel", delayMs: 3000 }
  );
});

test("allows fullscreen playback only while the home is visible and idle", () => {
  assert.equal(canPlayTrailerBackground("fullscreen", false, null, null), true);
  assert.equal(canPlayTrailerBackground("fullscreen", true, null, null), false);
  assert.equal(canPlayTrailerBackground("fullscreen", false, "game-1", null), false);
  assert.equal(canPlayTrailerBackground("fullscreen", false, null, "game-1"), false);
  assert.equal(canPlayTrailerBackground("grid_panel", false, null, null), false);
  assert.equal(canPlayTrailerBackground("disabled", false, null, null), false);
});

test("prefers store trailers and skips YouTube links", () => {
  const storeTrailer = {
    name: "Store",
    thumbnail: "",
    url: "https://example.com/hls_264_master.m3u8",
  };
  assert.equal(
    getPrimaryGameTrailer({
      ...game,
      trailers: [
        { name: "YT", thumbnail: "", url: "https://www.youtube.com/watch?v=abc" },
        { name: "Youtu.be", thumbnail: "", url: "https://youtu.be/abc" },
        storeTrailer,
      ],
    }),
    storeTrailer
  );
  assert.equal(
    getPrimaryGameTrailer({
      ...game,
      trailers: [{ name: "YT", thumbnail: "", url: "https://youtu.be/abc" }],
    }),
    null
  );
});

test("recognizes HLS trailer sources with query strings", () => {
  assert.equal(
    isHlsSource("https://example.com/hls_264_master.m3u8?t=123"),
    true
  );
  assert.equal(isHlsSource("https://example.com/trailer.mp4"), false);
});

test("uses the first trailer that has a playable URL", () => {
  const trailer = {
    name: "Trailer",
    thumbnail: "thumbnail.jpg",
    url: "https://example.com/trailer.mp4",
  };
  assert.equal(
    getPrimaryGameTrailer({
      ...game,
      trailers: [
        { name: "Empty", thumbnail: "", url: "  " },
        trailer,
      ],
    }),
    trailer
  );
  assert.equal(getPrimaryGameTrailer({ ...game, trailers: [] }), null);
});

test("starts fullscreen trailer playback only after the configured wait", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const trailer = {
    name: "Trailer",
    thumbnail: "thumbnail.jpg",
    url: "https://example.com/trailer.mp4",
  };
  const started: string[] = [];

  scheduleTrailerPlayback(
    { mode: "fullscreen", delayMs: 3000 },
    game.id,
    trailer,
    (gameId) => started.push(gameId)
  );

  t.mock.timers.tick(2999);
  assert.deepEqual(started, []);
  t.mock.timers.tick(1);
  assert.deepEqual(started, [game.id]);
});

test("cancels pending playback when the selection changes", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const firstTrailer = {
    name: "First",
    thumbnail: "",
    url: "https://example.com/first.mp4",
  };
  const secondTrailer = {
    name: "Second",
    thumbnail: "",
    url: "https://example.com/second.mp4",
  };
  const started: string[] = [];
  const policy = { mode: "fullscreen" as const, delayMs: 3000 };

  const cancelFirst = scheduleTrailerPlayback(
    policy,
    "game-1",
    firstTrailer,
    (gameId) => started.push(gameId)
  );
  t.mock.timers.tick(1000);
  cancelFirst();
  scheduleTrailerPlayback(policy, "game-2", secondTrailer, (gameId) =>
    started.push(gameId)
  );

  t.mock.timers.tick(2999);
  assert.deepEqual(started, []);
  t.mock.timers.tick(1);
  assert.deepEqual(started, ["game-2"]);
});

test("does not schedule playback when disabled or when no trailer exists", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const started: string[] = [];
  const trailer = {
    name: "Trailer",
    thumbnail: "",
    url: "https://example.com/trailer.mp4",
  };

  scheduleTrailerPlayback(
    { mode: "disabled", delayMs: 3000 },
    game.id,
    trailer,
    (gameId) => started.push(gameId)
  );
  scheduleTrailerPlayback(
    { mode: "fullscreen", delayMs: 3000 },
    game.id,
    null,
    (gameId) => started.push(gameId)
  );

  t.mock.timers.tick(10000);
  assert.deepEqual(started, []);
});
