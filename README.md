# Team Quiz

A live quiz for a team, as an app on [Leafen](https://github.com/leafen-org/leafen)'s
app platform: someone hosts a quiz, everyone answers on their own screen — people
in Leafen by the game's code, and guests with no account by a link the host
makes — and a referee in the server keeps the time and the scores.

## Install

Download `team-quiz-<version>.zip` from this repository's releases. In Leafen:
Server admin › Apps › Add app › ⋯ › Install from file (or by this repository's
address on GitHub). To let hosts bring guests, turn on "Let people bring
guests" in the app's "Reaching outside and secrets" window. The app's screen
asks the browser only to copy the guest link (`device`: `clipboard-write`).

## Build

```sh
LEAFEN=/path/to/leafen ./scripts/build.sh   # dist/team-quiz-<version>.zip
```

`leafen app build` builds the Go worker (`worker/`) to WebAssembly and packs it
with the screen (`ui/`) and the manifest (`leafen-service-app.json`). See
[Building an app for Leafen's app platform](https://github.com/leafen-org/leafen/blob/main/docs/platform-apps.md).

## How it works

- `worker/main.go` keeps each person's quizzes and the games they start in the
  app's own SQLite file.
- `worker/referee.go` is each game room's loop (`realtime.loop`): it hears who
  joins and what they answer (`roomNext` in `worker/host.go`), tells everyone
  where the game is (`roomSend`), scores the quick and the right, and keeps the
  game in the app's store so a referee started again goes on.
- `worker/host.go` and `ui/leafen.js` are copies of Leafen's app platform
  SDK, as `leafen app init` writes them.
- `ui/app.js` is the screen: the host's quizzes and game, and a player's view.

## License

Apache-2.0.
