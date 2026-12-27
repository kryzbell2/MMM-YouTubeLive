const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const code = require("node:fs").readFileSync("MMM-YouTubeLive.js", "utf8");

function setup(config = {}, hour = 12, minute = 0, second = 0) {
  let m, observe, now = new Date(2026, 11, 27, hour, minute, second).getTime(), count = 0;
  const timers = new Map(), players = [];
  const schedule = (fn, ms, repeat = false) => {
    timers.set(++count, { fn, ms, repeat });
    return count;
  };
  const clear = id => timers.delete(id);
  const run = (ms, idToRun) => {
    const match = [...timers].find(([key, t]) => t.ms === ms && (!idToRun || key === idToRun));
    assert.ok(match, "Missing timer " + ms);
    const [id, t] = match;
    if (!t.repeat) clear(id);
    now += ms;
    t.fn();
  };
  const document = {
    createElement: () => ({ style: {}, replaceChildren(child) { this.child = child; } }),
    addEventListener() {}
  };
  vm.runInNewContext(code, {
    Module: { register(name, mod) { m = mod; } }, document, URLSearchParams,
    Date: class extends Date { constructor() { super(now); } static now() { return now; } }, location: { origin: "http://localhost:8080" },
    setTimeout: schedule, setInterval: (fn, ms) => schedule(fn, ms, true),
    clearTimeout: clear, clearInterval: clear,
    IntersectionObserver: class { constructor(fn) { observe = fn; } observe() {} },
    window: { YT: { Player: class {
      constructor(frame, args) {
        assert.ok(players.every(p => p.dead));
        this.frame = frame;
        this.events = args.events;
        players.push(this);
      }
      destroy() { this.dead = true; }
      mute() { this.muted = true; }
      playVideo() { this.events.onStateChange({ data: 1 }); }
    } } }
  });
  m.config = { ...m.defaults, ...config };
  m.start();
  const show = ratio => observe([{ isIntersecting: !!ratio, intersectionRatio: ratio }]);
  if (observe) show(1);
  return { m, players, run, show, timers };
}
const videos = [{ id: "nkMzeg5QbgY" }, { id: "abcdefghijk" }];
test("single camera plays muted without rotation", () => {
  const { players: [p], timers } = setup();
  p.events.onReady({ target: p });
  assert.ok(p.muted);
  assert.match(p.frame.src, /embed\/nkMzeg5QbgY\?.*controls=0/);
  assert.equal(p.frame.width, "480");
  assert.equal(timers.size, 2);
});
test("rotation releases the previous player and ignores stale errors", () => {
  const { m, players, run } = setup({ videos });
  for (let i = 0; i < 2; i++) {
    players[i].events.onStateChange({ data: 1 });
    run(60000, m.nextTimer);
    players[i].events.onError({ data: 150 });
    assert.ok(!players[i + 1].dead);
  }
  assert.match(players[1].frame.src, /abcdefghijk/);
  assert.match(players[2].frame.src, /nkMzeg5QbgY/);
});
test("hide, suspend and resume", () => {
  const { m, players, show, timers } = setup();
  show(0);
  assert.equal(timers.size, 1);
  m.suspend();
  show(1);
  assert.equal(players.length, 1);
  m.resume();
  assert.equal(players.length, 2);
});
test("failure advances to next feed and suspension cancels retries", () => {
  const { m, players, run, timers } = setup({ videos });
  players[0].events.onError({ data: 101 });
  run(5000);
  assert.match(players[1].frame.src, /abcdefghijk/);
  players[1].events.onAutoplayBlocked();
  m.suspend();
  assert.equal(timers.size, 1);
});
test("stalled stream recovers", () => {
  const { players, run } = setup();
  for (let i = 0; i < 10; i++) run(5000);
  assert.ok(players[0].dead);
  run(5000);
  assert.equal(players.length, 2);
});
test("invalid IDs do not create players", () => {
  assert.equal(setup({ videos: [{ id: "bad" }] }).players.length, 0);
});
test("default 23:00 stop cancels rotation and 07:00 restarts once", () => {
  const { players, run, timers } = setup({ videos }, 22);
  const minutes = n => { for (let i = 0; i < n; i++) run(60000); };
  minutes(59);
  players[0].events.onStateChange({ data: 1 });
  assert.ok(!players[0].dead);
  minutes(1);
  assert.ok(players[0].dead);
  assert.equal(timers.size, 1);
  minutes(479);
  assert.equal(players.length, 1);
  minutes(1);
  assert.equal(players.length, 2);
});
test("overnight boot stays idle and morning respects carousel suspension", () => {
  const { m, players, run } = setup({}, 6);
  assert.equal(players.length, 0);
  m.suspend();
  for (let i = 0; i < 60; i++) run(60000);
  assert.equal(players.length, 0);
  m.resume();
  assert.equal(players.length, 1);
});
test("retry is cancelled at quiet hours", () => {
  const { players, run, timers } = setup({}, 22, 59, 58);
  players[0].events.onError({ data: 150 });
  run(2000);
  assert.equal(timers.size, 1);
  assert.equal([...timers.values()][0].ms, 60000);
});
test("custom daytime hours and opt out", () => {
  assert.equal(setup({ quietHours: { start: 10, end: 14 } }).players.length, 0);
  assert.equal(setup({ quietHours: false }, 1).players.length, 1);
});
