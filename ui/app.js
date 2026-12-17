// Team Quiz's screen: a person's quizzes and the games they host; a player's
// view of a game, a person's or a guest's by a link. The game itself runs in
// the room's referee (worker/referee.go); this screen sends what its person
// does and draws what the referee tells the room. Its words are
// ui/locales/<language>.json, one a language Leafen speaks, read in its
// person's language (the SDK's words()).
import { context, guestLink, joinRoom, on, run, words } from "./leafen.js";

const app = document.getElementById("app");
let say = (key) => key;
let me = null; // the context: { person?, guest?, room?, language }
let connection = null;
let state = null;
let tick = 0;

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (value !== false && value !== undefined) node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child);
  return node;
};
const show = (...nodes) => app.replaceChildren(...nodes.filter((node) => node !== null && node !== undefined));
const failed = (error) => app.prepend(el("p", { class: "error" }, say("failed", { reason: error?.message ?? error })));

Promise.all([context, words()]).then(([told, said]) => {
  me = told;
  say = said;
  if (told.theme) document.documentElement.dataset.theme = told.theme;
  document.title = say("title");
  if (told.guest) play(told.room, true);
  else if (told.open?.startsWith("game-")) play(told.open, false);
  else home();
});
on("context", (told) => { if (told.theme) document.documentElement.dataset.theme = told.theme; });

async function home() {
  leave();
  const body = [el("h1", {}, say("title")), el("div", { class: "row" }, el("button", { class: "main", onclick: () => editor(null) }, say("newQuiz")))];
  const code = el("input", { placeholder: say("roomCode"), size: 24, dir: "auto" });
  body.push(el("h2", {}, say("join")), el("div", { class: "row" }, code, el("button", { onclick: () => code.value.trim() && play(code.value.trim(), false) }, say("go"))));
  show(...body, el("p", { class: "muted" }, "…"));
  try {
    const { quizzes } = await run("quizzes");
    const list = quizzes.length ? quizzes.map((quiz) => el("div", { class: "card" },
      el("strong", { dir: "auto" }, quiz.title), el("span", { class: "muted" }, ` · ${say("questions", { count: quiz.questions.length })}`),
      el("div", { class: "row" },
        el("button", { class: "main", onclick: () => host(quiz) }, say("start")),
        el("button", { onclick: () => editor(quiz) }, say("edit")),
        // A sealed frame shows no browser dialogs: the second press removes it.
        el("button", { onclick: async (event) => {
          if (event.target.dataset.sure !== "1") { event.target.dataset.sure = "1"; event.target.textContent = say("removeAsk"); return; }
          await run("remove", { id: quiz.id }).catch(failed);
          home();
        } }, say("remove")))))
      : [el("p", { class: "muted" }, say("none"))];
    const { games } = await run("results");
    show(...body, ...list, ...(games.length ? [el("h2", {}, say("results")), ...games.map((game) => el("div", { class: "card" },
      el("strong", { dir: "auto" }, game.title), el("span", { class: "muted" }, ` · ${new Date(game.ended).toLocaleString(say.language)}`),
      el("ol", { class: "board" }, ...game.board.slice(0, 5).map((each) => el("li", {}, say("score", { name: each.name, count: each.score }))))))] : []));
  } catch (error) {
    failed(error);
  }
}

function editor(quiz) {
  const draft = quiz ? structuredClone(quiz) : { title: "", questions: [{ text: "", choices: ["", ""], answer: 0, seconds: 20 }] };
  const draw = () => {
    const title = el("input", { value: draft.title, placeholder: say("quizTitle"), size: 40, dir: "auto", oninput: (event) => { draft.title = event.target.value; } });
    const questions = draft.questions.map((question, index) => el("div", { class: "card" },
      el("div", { class: "row" }, el("strong", {}, say("questionNumber", { number: index + 1 })),
        el("button", { onclick: () => { draft.questions.splice(index, 1); draw(); }, disabled: draft.questions.length < 2 }, say("removeQuestion"))),
      el("div", { class: "row" }, el("input", { value: question.text, placeholder: say("question"), size: 50, dir: "auto", oninput: (event) => { question.text = event.target.value; } })),
      ...question.choices.map((choice, which) => el("div", { class: "row" },
        el("input", { type: "radio", name: `right-${index}`, checked: question.answer === which, onchange: () => { question.answer = which; }, title: say("right") }),
        el("input", { value: choice, placeholder: say("choiceNumber", { number: which + 1 }), dir: "auto", oninput: (event) => { question.choices[which] = event.target.value; } }))),
      el("div", { class: "row" },
        el("button", { onclick: () => { question.choices.push(""); draw(); }, disabled: question.choices.length > 3 }, "+"),
        el("button", { onclick: () => { question.choices.pop(); question.answer = Math.min(question.answer, question.choices.length - 1); draw(); }, disabled: question.choices.length < 3 }, "−"),
        el("input", { type: "number", min: 5, max: 120, value: question.seconds, style: "width:5em", oninput: (event) => { question.seconds = Number(event.target.value); } }),
        el("span", { class: "muted" }, say("seconds")))));
    show(el("h1", {}, quiz ? say("edit") : say("newQuiz")), el("div", { class: "row" }, title), ...questions,
      el("div", { class: "row" },
        el("button", { onclick: () => { draft.questions.push({ text: "", choices: ["", ""], answer: 0, seconds: 20 }); draw(); } }, say("addQuestion")),
        el("button", { class: "main", onclick: async () => {
          const problem = unfit(draft);
          if (problem) return failed(problem);
          try { await run("save", draft); home(); } catch (error) { failed(error); }
        } }, say("save")),
        el("button", { onclick: home }, say("cancel"))));
  };
  draw();
}

// The worker's rules for a quiz (worker/main.go save), said in the person's
// language before it is asked: its own refusal is in English.
function unfit(draft) {
  const title = draft.title.trim();
  if (!title || [...title].length > 120 || !draft.questions.length || draft.questions.length > 50) return say("quizRule");
  const index = draft.questions.findIndex((question) => !question.text.trim());
  return index < 0 ? "" : say("questionRule", { number: index + 1 });
}

async function host(quiz) {
  try {
    const { room } = await run("start", { id: quiz.id });
    await connect(room);
    // One link at a time: a second press makes a new one in its place.
    const shared = el("div", {});
    const invite = el("div", { class: "card" }, el("p", { class: "muted" }, say("code")), el("p", { class: "link" }, room),
      el("button", { onclick: async () => {
        try {
          const link = await guestLink(room, 120);
          const address = el("p", { class: "link" }, link.url);
          shared.replaceChildren(el("p", { class: "muted" }, say("inviteNote")), address,
            el("button", { onclick: (event) => copy(link.url, address, event.target) }, say("copy")));
        } catch (error) { failed(error); }
      } }, say("invite")), shared);
    drawHost = () => hostView(invite);
    drawHost();
  } catch (error) {
    failed(error);
  }
}
let drawHost = null;

function hostView(invite) {
  const s = state;
  if (!s) return show(el("p", { class: "muted" }, "…"));
  const send = (message) => connection?.send(JSON.stringify(message));
  const top = [el("h1", {}, s.title)];
  if (s.phase === "lobby") {
    return show(...top, invite, el("h2", {}, say("players", { number: s.board.length })),
      el("p", {}, s.board.map((each) => each.name).join(", ") || "—"),
      el("button", { class: "main", onclick: () => send({ t: "start" }), disabled: !s.board.length }, say("begin")));
  }
  if (s.phase === "question" || s.phase === "reveal") {
    return show(...top, el("p", { class: "muted" }, say("questionOf", { number: s.q + 1, total: s.count })), el("p", { class: "big", dir: "auto" }, s.text),
      el("div", { class: "choices" }, ...s.choices.map((choice, index) => el("button", { class: s.phase === "reveal" ? (index === s.answer ? "right" : "wrong") : "" },
        `${choice}${s.phase === "reveal" ? ` · ${s.counts[index]}` : ""}`))),
      s.phase === "question" ? el("p", { class: "timer" }, say("hostTimer", { seconds: Math.ceil(timeLeft(s) / 1000), answered: s.answered, players: s.board.length })) : boardOf(s),
      el("button", { class: "main", onclick: () => send({ t: "next" }) }, s.phase === "question" ? say("reveal") : say("next")));
  }
  return show(...top, el("h2", {}, say("over")), boardOf(s), el("button", { onclick: home }, say("back")));
}

async function play(room, guest) {
  try {
    await connect(room);
  } catch (error) {
    return show(el("p", { class: "error" }, say("failed", { reason: error?.message ?? error })), guest ? null : el("button", { onclick: home }, say("back")));
  }
  let joined = false, choice = null, shownQ = -1;
  const name = el("input", { placeholder: say("yourName"), size: 24, maxlength: 24, dir: "auto" });
  drawHost = null;
  drawPlayer = () => {
    const s = state;
    if (!joined) {
      return show(el("h1", {}, s?.title ?? say("title")), el("div", { class: "row" }, name,
        el("button", { class: "main", onclick: () => { if (!name.value.trim()) return; joined = true; connection.send(JSON.stringify({ t: "join", name: name.value.trim() })); drawPlayer(); } }, say("enter"))));
    }
    if (!s || s.phase === "lobby") return show(el("h1", {}, s?.title ?? say("title")), el("p", { class: "muted" }, say("waiting")));
    if (s.q !== shownQ) { shownQ = s.q; choice = null; }
    if (s.phase === "question") {
      return show(el("p", { class: "muted" }, say("questionOf", { number: s.q + 1, total: s.count })), el("p", { class: "big", dir: "auto" }, s.text),
        el("div", { class: "choices" }, ...s.choices.map((text, index) => el("button", {
          class: choice === index ? "main" : "", disabled: choice !== null,
          onclick: () => { choice = index; connection.send(JSON.stringify({ t: "answer", q: s.q, choice: index })); drawPlayer(); },
        }, text))),
        el("p", { class: "timer" }, say("playerTimer", { seconds: Math.ceil(timeLeft(s) / 1000) })));
    }
    if (s.phase === "reveal") {
      return show(el("p", { class: "big" }, choice === s.answer ? say("correct") : say("wrong")), el("p", { dir: "auto" }, s.choices[s.answer]), boardOf(s));
    }
    return show(el("h1", {}, say("over")), boardOf(s), guest ? null : el("button", { onclick: home }, say("back")));
  };
  drawPlayer();
}
let drawPlayer = null;

// copy puts the link on the clipboard (the manifest's device lets the frame);
// where the browser won't, it selects the link for the person to copy.
async function copy(text, shown, button) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = say("copied");
  } catch {
    getSelection()?.selectAllChildren(shown);
  }
}

function boardOf(s) {
  return el("div", {}, el("h2", {}, say("board")), el("ol", { class: "board" }, ...s.board.slice(0, 10).map((each) => el("li", {}, say("score", { name: each.name, count: each.score })))));
}

function timeLeft(s) {
  return Math.max(0, s.left - (Date.now() - s.heardAt));
}

async function connect(room) {
  leave();
  connection = await joinRoom(room);
  connection.onMessage((text) => {
    let message;
    try { message = JSON.parse(text); } catch { return; }
    if (message.t === "state") state = { ...message, heardAt: Date.now() };
    else if (message.t === "answered" && state) state = { ...state, answered: message.count };
    else return;
    redraw();
  });
  connection.send(JSON.stringify({ t: "hello" }));
  // The timer counts down on its own between what the referee tells.
  tick = setInterval(() => { if (state?.phase === "question") redraw(); }, 500);
}

function redraw() {
  if (drawHost) drawHost();
  else if (drawPlayer) drawPlayer();
}

function leave() {
  clearInterval(tick);
  connection?.close();
  connection = null;
  state = null;
}
