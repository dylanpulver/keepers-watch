# Keeper's Watch

Six nights of fog. The fishing boats can't see a thing, and you have the lamp. Talk them home, one heading at a time, and mind the rocks.

**Play it free in your browser: https://dylanpulver.github.io/keepers-watch/** (desktop or phone, headphones recommended)

Gameplay video (3:25): https://youtu.be/914Z4t3XmRQ

![Keeper's Watch](assets/img/cover.jpg)

## How to play

You keep the lighthouse at Saltmere harbor. Boats come in out of the fog, and each one must tie up at the berth that matches its flag.

- **Pick a boat**: click or tap it, or press `1` to `5` (`Tab` cycles).
- **Give it a heading**: arrow keys or `WASD`, or click the sea on the side you want it to go. On a phone, use the buttons.
- **Drop or lift anchor**: `Space`. Two boats heading for the same water? Anchor one and let the other pass.
- **Rocks** sink boats. They hide in the fog: you see them only when the lamp's beam sweeps over them, when a boat's own light is on them, or when a captain shouts that there are rocks ahead. Every rock you see stays pencilled on your chart, even if you retry the night.
- The shore and other boats' berths just make a captain stop. Boats crashing into each other sink both.
- Each night allows one wreck; a collision sinks both boats, which ends the night. No wrecks earns two stars, and no wrecks inside par earns three. Par is the test bot's time plus 35%.

The nights build up: crossing traffic, a narrow channel, a busy market night, fog so thick the lamp reaches half as far, and a last night when the lamp's motor fails and you have only the boats' lights and their voices.

## How to run

- **In a browser**: open https://dylanpulver.github.io/keepers-watch/ (free, no sign-in).
- **From source**: clone this repo and serve the folder with any static server, for example `npx serve .` or `python3 -m http.server`, then open the printed address. There is no build step and no dependencies.
- **Tests**: `node tools/check.mjs` (Node 18 or later) plays every night with the test bot and fails if any night cannot be won without a wreck, or if a player who does nothing could win.

## How AI was used

Keeper's Watch is an entry by Dylan Pulver for the Starfield Labs Ultimate AI Game Hackathon (main prize and Best Project Built with ElevenLabs). AI tools did the making. Every tool and model, and what each one did:

| Tool or model | What it did |
| --- | --- |
| **Claude Opus 5.5 (Anthropic, `claude-opus-5-5`), in Claude Code** | Designed the game and its rules, wrote all of the code (simulation, rendering, sound engine, input, test bot), designed the six nights, and wrote the script: five captains and the harbor master. |
| **ElevenLabs Text to Speech** (`eleven_multilingual_v2`, stock voices) | Every spoken line: 68 lines for five captains and the harbor master, made through the API by `tools/voices.py` from `src/script.json`. |
| **ElevenLabs Sound Effects** | All six sound effects: the foghorn, the looping harbor ambience, the radio click, a hull on rock, the ship's bell and a rope creak. |
| **OpenAI GPT Image** (`gpt-image-2.6-flare`, Images API) | The title-screen key art (`assets/img/keyart.jpg`) and the cover image. The harbor itself is drawn live in code. |
| **whisper.cpp** (Whisper large-v3-turbo, run locally) | Checks that every voice file says its script line (`tools/verify-voices.py`); five lines that came out clipped or unclear were rewritten and made again. |

The music is generated live in the browser by code Claude wrote (Web Audio API): a low drone and bell notes placed by a seeded random walk. No recorded music is used.

### ElevenLabs in the game

The voices carry the game. Each captain has a voice and a temper: Moss is gruff, Petra is quick, Tomas is nervous in his first season, Odile is calm and exact, Bran is loud. They answer every order ("East it is"), and they warn you of what they see two lengths ahead ("Breakers ahead, Keeper! Rocks!"), which matters most on the last night, when the lamp is out and their calls are all you have. Between nights the harbor master tells the story.

In the game, captains speak through a radio built in Web Audio (band-pass filter, light saturation, a push-to-talk click) on a single channel: urgent calls cut in, a reply to your order cuts in over chatter, and arrival and thank-you calls wait their turn, so the radio never piles up behind the action. Every line is also shown as text in the radio log.

## How it is built

Plain JavaScript modules on an HTML canvas, no framework, no build step.

- `src/sim.js`: the rules, pure and deterministic, in 100 ms ticks. No DOM, so the game, the test bot and the planner run the same code. It emits events (a captain speaks, a boat docks, a rock is charted) that the game turns into sound and captions.
- `src/planner.js`: the test bot. A cooperative space-time A* search: as each boat arrives it gets the fastest route to its berth that keeps clear of every boat planned before it, waiting at anchor when it must. It knows where every rock is, which the player does not. It proves each night winnable, sets par (its time plus 35%), and drives the gameplay video.
- `src/levels.js`: the six nights, captains and berth colours.
- `src/render.js`: sea, fog (one value per tile, drawn small and scaled up so it blurs, with drifting mist), the beam, charted rocks, berths and boats.
- `src/audio.js`: loading, the radio channel, narration with music ducking, and the generated score.
- `src/main.js`: screens, input, the fixed-step loop and saved progress.
- `tools/`: `voices.py` (makes all speech and sound effects with the ElevenLabs API), `verify-voices.py`, `check.mjs`, `try.mjs` (plays a night in headless Chrome and screenshots it), `record.mjs` (records the gameplay video), `img.py` (key art). `art-src/` holds the key art source, the cover and the deck pages.

## Built for this hackathon

Built from December 31st, 2026, for the Starfield Labs Ultimate AI Game Hackathon. Reused: two small tool scripts adapted from an earlier game on this account, Wick & Wing (github.com/dylanpulver/wick-and-wing) (`tools/img.py`, and the approach of `tools/record.mjs`: recording the page with Playwright while capturing the game's own sound output). No game code, art, sound or levels were reused. Outside pieces: three Google Fonts (Fraunces, IBM Plex Mono, Nunito) and Playwright for the recorder.

Voices and sound effects: ElevenLabs (elevenlabs.io).

© 2026 Dylan Pulver. All rights reserved.
