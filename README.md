# MMM-YouTubeLive

A MagicMirror² module for one or more embeddable YouTube cameras. It uses the YouTube IFrame API inside the mirror. No npm install, API key, external browser or separate HTTP server is needed.

## Install

Place this directory at ~/MagicMirror/modules/MMM-YouTubeLive. From a GitHub checkout, use the following commands.

```sh
cd ~/MagicMirror/modules
git clone https://github.com/kryzbell2/MMM-YouTubeLive.git
```

Back up config/config.js and add this complete entry inside the modules array.

```js
{
  module: "MMM-YouTubeLive",
  position: "bottom_right",
  config: {
    width: 480,
    height: 270,
    muted: true,
    showControls: false,
    rotationInterval: 60000,
    videos: [
      { id: "nkMzeg5QbgY", name: "Beech Mountain Entrance" }
    ]
  }
},
```

Choose a position with enough room. To rotate, append more entries with 11-character video IDs and optional descriptive names. Rotation starts after playback begins. The interval is in milliseconds with a five-second minimum. Zero disables timed rotation. A single feed stays active. Each dimension has a 200 px minimum.

## Validate and start

Run the syntax and configuration checks below. If they pass, restart MagicMirror using your usual process manager.

```sh
cd ~/MagicMirror
node --check modules/MMM-YouTubeLive/MMM-YouTubeLive.js &&
node --check config/config.js &&
npm run config:check
```

Confirm automatic playback and check the layout. If using a carousel, verify that hiding and showing the module stops and restarts playback.

## Operational notes

- The player is destroyed on suspend or when less than half visible. Resume starts a fresh player. Use a carousel that calls suspend/resume. Opacity alone does not signal visibility.
- A failed or ended feed advances after 5 seconds, with repeated failures backing off up to 2 minutes. A watchdog checks for stalled playback. The module cannot discover a replacement broadcast ID. Update the list if the broadcaster changes it.
- Keep muted playback enabled for unattended use. Browser autoplay rules may block audio. YouTube may show its own overlays or ads. Error 101 or 150 indicates restricted embedding. For 153 check whether the HTTP referrer reaches YouTube.
- [YouTube player API](https://developers.google.com/youtube/iframe_api_reference)

## Testing

The example stream played in a standalone Chromium iframe on a Raspberry Pi 4 with an autoplay override. Playback in Electron still needs hardware verification.

Run `node --test` from this directory with Node 22 or newer. Tests mock the browser and YouTube.
