/* global Module */
"use strict";

Module.register("MMM-YouTubeLive", {
  defaults: {
    width: 480, height: 270, muted: true, showControls: false,
    rotationInterval: 60000,
    quietHours: { start: 23, end: 7 },
    videos: [{ id: "nkMzeg5QbgY", name: "Beech Mountain Entrance" }]
  },

  start() {
    this.feeds = Array.isArray(this.config.videos)
      ? this.config.videos.filter(v => typeof v?.id === "string" && /^[\w-]{11}$/.test(v.id))
      : [];
    this.index = 0;
    this.generation = 0;
    this.visible = false;
    this.suspended = false;
    this.failures = 0;
    this.box = document.createElement("div");
    this.box.style.width = Math.max(200, Number(this.config.width) || 480) + "px";
    this.box.style.height = Math.max(200, Number(this.config.height) || 270) + "px";
    this.box.style.background = "black";
    if (!this.feeds.length) {
      this.box.textContent = "Check YouTube video IDs";
      return;
    }
    const hours = this.config.quietHours;
    if (hours && [hours.start, hours.end].every(h => Number.isInteger(h) && h >= 0 && h <= 23)
        && hours.start !== hours.end) {
      this.hours = hours;
      // Recheck at minute boundaries so clock changes don't shift the local schedule.
      const checkClock = () => {
        this.syncPlayback();
        this.clockTimer = setTimeout(checkClock, 60000 - Date.now() % 60000);
      };
      checkClock();
    } else if (hours) {
      console.warn("[MMM-YouTubeLive] Invalid quietHours, scheduling disabled");
    }
    this.observer = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting && entry.intersectionRatio >= 0.5;
      this.syncPlayback();
    }, { threshold: [0, 0.5] });
    this.observer.observe(this.box);
    document.addEventListener("visibilitychange", () => this.syncPlayback());
  },

  getDom() { return this.box; },

  suspend() {
    this.suspended = true;
    this.syncPlayback();
  },

  resume() {
    this.suspended = false;
    this.syncPlayback();
  },

  isQuiet() {
    if (!this.hours) return false;
    const { start, end } = this.hours;
    const hour = new Date().getHours();
    return start > end ? hour >= start || hour < end : hour >= start && hour < end;
  },

  syncPlayback() {
    const active = this.visible && !this.suspended && !document.hidden && !this.isQuiet();
    if (active && !this.running) this.playFeed();
    if (!active && this.running) this.releaseFeed();
  },

  releaseFeed() {
    this.running = false;
    this.generation++;
    clearTimeout(this.nextTimer);
    clearInterval(this.monitor);
    this.player?.destroy();
    this.player = null;
    this.box.replaceChildren();
  },

  playFeed() {
    this.releaseFeed();
    if (this.isQuiet()) return;
    this.running = true;
    const token = this.generation;
    const current = () => token === this.generation;
    const feed = this.feeds[this.index];
    const advance = () => {
      if (!current()) return;
      this.index = (this.index + 1) % this.feeds.length;
      this.playFeed();
    };
    const fail = reason => {
      if (!current()) return;
      console.warn("[MMM-YouTubeLive]", feed.id, reason);
      this.releaseFeed();
      this.running = true;
      const delay = Math.min(120000, 5000 * 2 ** Math.min(this.failures++, 5));
      this.box.textContent = "Camera unavailable · retrying";
      this.nextTimer = setTimeout(() => {
        if (this.running) {
          this.index = (this.index + 1) % this.feeds.length;
          this.playFeed();
        }
      }, delay);
    };
    let lastProgress = Date.now();
    let lastTime;
    let started = false;
    this.monitor = setInterval(() => {
      if (!current()) return;
      const time = this.player?.getCurrentTime?.();
      if (Number.isFinite(time) && time !== lastTime) {
        lastProgress = Date.now();
        lastTime = time;
      }
      if (Date.now() - lastProgress > 45000) fail("Playback stalled");
    }, 5000);

    const attach = () => {
      if (!current()) return;
      if (this.isQuiet()) return this.releaseFeed();
      const frame = document.createElement("iframe");
      frame.title = feed.name || feed.id;
      frame.width = this.box.style.width.slice(0, -2);
      frame.height = this.box.style.height.slice(0, -2);
      frame.style.border = "0";
      frame.style.display = "block";
      frame.allow = "autoplay; encrypted-media; picture-in-picture";
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      const params = new URLSearchParams({
        origin: location.origin, enablejsapi: 1, playsinline: 1,
        mute: Number(this.config.muted), controls: Number(this.config.showControls)
      });
      frame.src = "https://www.youtube.com/embed/" + feed.id + "?" + params;
      this.box.replaceChildren(frame);
      this.player = new window.YT.Player(frame, { events: {
        onReady: ({ target }) => {
          if (!current()) return;
          if (this.config.muted) target.mute();
          target.playVideo();
        },
        onStateChange: ({ data }) => {
          if (!current()) return;
          if (data === 0) return fail("Stream ended");
          if (data !== 1 || started) return;
          started = true;
          this.failures = 0;
          lastProgress = Date.now();
          const duration = Number(this.config.rotationInterval);
          if (this.feeds.length > 1 && duration > 0 && Number.isFinite(duration)) {
            this.nextTimer = setTimeout(advance, Math.max(5000, duration));
          }
        },
        onError: ({ data }) => fail("YouTube error " + data),
        onAutoplayBlocked: () => fail("Autoplay blocked")
      } });
    };
    // Share the API without replacing another module's global ready callback.
    if (window.YT?.Player) return attach();
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.onerror = () => { script.remove(); fail("Player API unavailable"); };
      document.head.appendChild(script);
    }
    const wait = () => {
      if (!current()) return;
      if (window.YT?.Player) attach();
      else setTimeout(wait, 250);
    };
    wait();
  }
});
