# Playback

A small agent-firewall demo. It uses plain HTML, CSS, and JavaScript. It needs no build step, no API key, and no network access.

## Run it

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 4173
```

Then open `http://localhost:4173`.

## Demo flow

Click **Run Demo Sequence**:

1. Reads `config.json` (runs on its own).
2. Edits `app.js` (shows a before/after diff).
3. Tries `rm -rf /src/components`. In **GUARD** mode, Playback pauses and opens a firewall alert. **Block** keeps the files; **Allow Once** deletes them in the mock.
4. Checks `git status` and reports the result.

Safety modes:

- **WATCH** flags risky actions but does not pause the agent.
- **GUARD** pauses risky actions and asks first.
- **YOLO** approves every action without a prompt. Auto-approved risky steps show in blue, not amber.

Every action card has **Rewind Here**. It keeps the steps before that action and replays from that action onward. Earlier steps stay as they are. You can also click or drag the timeline to rewind to a step.
