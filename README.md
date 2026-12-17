# Team Quiz

A live quiz for a team, as an app on [Leafen](https://github.com/leafen-org/leafen)'s
app platform. Someone hosts a quiz and everyone answers on their own screen:
people in Leafen by the game's code, and guests with no account by a link the
host makes. A referee on the server keeps the time and the scores, and the
quick and the right score most.

![The host's list of quizzes and past games](screenshots/desktop-1.png)

| A question on a phone | The answer and the scores |
|---|---|
| ![A guest's question on a phone](screenshots/mobile-1.png) | ![A guest's answer and the scores on a phone](screenshots/mobile-2.png) |

![The host's question, with time left and how many answered](screenshots/desktop-3.png)

## Install

Only a server's administrator installs an app. In Leafen, go to Server admin ›
Apps › Add app, then ⋯ and either:

- **Install from GitHub** — give `leafen-org/leafen-team-quiz`; Leafen reads the
  newest release, shows what the app asks for, and installs it when you say
  so. Later releases install the same way, from the app's row.
- **Install from file** — download `team-quiz-<version>.zip` from this
  repository's releases, check it against the release's `SHA256SUMS`, and
  choose the file.

Team Quiz uses none of Leafen's other services and reaches nothing outside
Leafen. Its screen asks the browser only to copy a guest link.

It speaks the 58 languages Leafen does, each person's own
([TRANSLATIONS.md](TRANSLATIONS.md) says where the words come from).

To let hosts bring guests with no account, turn on "Let people bring guests"
in the app's "Reaching outside and secrets" window (Server admin › Apps, the
app's ⋯). Turning it off ends every guest's visit at once.

## Playing

1. **New quiz** — a title, then questions of two to four choices, each with the
   right one marked and its seconds (5–120).
2. **Start a game** on a quiz. People in Leafen join by the game's code (Join a
   game); **Invite guests** makes a link anyone may open for two hours, and
   **Copy the link** copies it.
3. Each player gives a name. When everyone is in, **Begin**. A question shows on
   every screen with its time; the answer shows once everyone answered, the
   time ran out or the host shows it. **Next** goes on to the next question, and the last ends the
   game with its scores, kept under Past games.

## Build

```sh
LEAFEN=/path/to/leafen ./scripts/build.sh   # dist/team-quiz-<version>.zip
```

Needs Leafen's command (`leafen`) and Go 1.24 or later; `worker/go.mod` names
the toolchain the package is built with, so the same source builds the same
package. `leafen app build` builds the Go worker (`worker/`) to WebAssembly and
packs it with the screen (`ui/`) and the manifest (`leafen-service-app.json`).
See [Building an app for Leafen's app
platform](https://github.com/leafen-org/leafen/blob/main/docs/platform-apps.md).

## Release

```sh
git tag v1.0.0 && git checkout v1.0.0
LEAFEN=/path/to/leafen KEY=/path/to/signing.key ./scripts/release.sh v1.0.0
```

It builds the package from the tag, signs it with the key the manifest names
(`developer.keyFingerprint`), and writes `dist/team-quiz-<version>.zip` and
`dist/SHA256SUMS` — the release's two assets. The key stays outside the
repository.

## How it works

- `worker/main.go` keeps each person's quizzes and the games they started in
  the app's own SQLite file.
- `ui/locales/<language>.json` are the screen's words, read in each person's
  language by the SDK's `words()` (`ui/leafen.js`).
- `worker/referee.go` is each game room's loop (`realtime.loop`): it hears who
  joins and what they answer (`roomNext`), tells everyone where the game is
  (`roomSend`), scores the quick and the right, and keeps the game in the
  app's temporary store, so a referee started again goes on.
- `ui/app.js` is the screen: the host's quizzes and game, and a player's view.
- `worker/host.go` and `ui/leafen.js` are copies of Leafen's app platform SDK,
  as `leafen app init` writes them.

## License

Apache-2.0 (see `LICENSE` and `NOTICE`). Report problems in this repository's
issues.
