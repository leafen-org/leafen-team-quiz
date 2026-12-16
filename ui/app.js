// Team Quiz's screen: a person's quizzes and the games they host; a player's
// view of a game, a person's or a guest's by a link. The game itself runs in
// the room's referee (worker/referee.go); this screen sends what its person
// does and draws what the referee tells the room.
import { context, guestLink, joinRoom, on, run } from "./leafen.js";

const words = {
  en: {
    title: "Team Quiz", newQuiz: "New quiz", edit: "Edit", start: "Start a game", remove: "Remove", none: "No quizzes yet.",
    join: "Join a game", roomCode: "Game code", go: "Join", results: "Past games", quizTitle: "Title", question: "Question",
    choice: "Choice", right: "Right answer", seconds: "Seconds", addQuestion: "Add a question", save: "Save", cancel: "Cancel",
    removeQuestion: "Remove the question", invite: "Invite guests", inviteNote: "Anyone with this link joins for two hours, no account needed:",
    copy: "Copy the link", copied: "Copied",
    code: "Game code for people in Leafen:", players: "Players", begin: "Begin", next: "Next", reveal: "Show the answer",
    yourName: "Your name", enter: "Enter", waiting: "Waiting for the host to begin…", answered: "Answered", of: "of",
    correct: "Right!", wrong: "Not this time.", board: "Scores", over: "The game is over", back: "Back", points: "points",
    left: "left", removeAsk: "Remove this quiz?", failed: "That didn't work: ",
    questions: (count) => `${count} ${count === 1 ? "question" : "questions"}`,
  },
  ko: {
    title: "팀 퀴즈", newQuiz: "새 퀴즈", edit: "편집", start: "게임 시작", remove: "지우기", none: "아직 퀴즈가 없습니다.",
    join: "게임에 참가", roomCode: "게임 코드", go: "참가", results: "지난 게임", quizTitle: "제목", question: "문제",
    choice: "보기", right: "정답", seconds: "초", addQuestion: "문제 더하기", save: "저장", cancel: "취소",
    removeQuestion: "문제 지우기", invite: "게스트 초대", inviteNote: "이 링크가 있으면 계정 없이 두 시간 동안 참가합니다:",
    copy: "링크 복사", copied: "복사됨",
    code: "리펜 사용자용 게임 코드:", players: "참가자", begin: "시작", next: "다음", reveal: "정답 보기",
    yourName: "이름", enter: "들어가기", waiting: "진행자가 시작하기를 기다리는 중…", answered: "답함", of: "/",
    correct: "정답!", wrong: "아쉬워요.", board: "점수", over: "게임이 끝났습니다", back: "돌아가기", points: "점",
    left: "남음", removeAsk: "이 퀴즈를 지울까요?", failed: "되지 않았습니다: ",
    questions: (count) => `문제 ${count}개`,
  },
};

const app = document.getElementById("app");
let say = words.en;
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
const failed = (error) => app.prepend(el("p", { class: "error" }, say.failed + (error?.message ?? error)));

context.then((told) => {
  me = told;
  say = words[(told.language ?? "en").split("-")[0]] ?? words.en;
  if (told.theme) document.documentElement.dataset.theme = told.theme;
  document.title = say.title;
  if (told.guest) play(told.room, true);
  else if (told.open?.startsWith("game-")) play(told.open, false);
  else home();
});
on("context", (told) => { if (told.theme) document.documentElement.dataset.theme = told.theme; });

async function home() {
  leave();
  const body = [el("h1", {}, say.title), el("div", { class: "row" }, el("button", { class: "main", onclick: () => editor(null) }, say.newQuiz))];
  const code = el("input", { placeholder: say.roomCode, size: 24 });
  body.push(el("h2", {}, say.join), el("div", { class: "row" }, code, el("button", { onclick: () => code.value.trim() && play(code.value.trim(), false) }, say.go)));
  show(...body, el("p", { class: "muted" }, "…"));
  try {
    const { quizzes } = await run("quizzes");
    const list = quizzes.length ? quizzes.map((quiz) => el("div", { class: "card" },
      el("strong", {}, quiz.title), el("span", { class: "muted" }, ` · ${say.questions(quiz.questions.length)}`),
      el("div", { class: "row" },
        el("button", { class: "main", onclick: () => host(quiz) }, say.start),
        el("button", { onclick: () => editor(quiz) }, say.edit),
        // A sealed frame shows no browser dialogs: the second press removes it.
        el("button", { onclick: async (event) => {
          if (event.target.dataset.sure !== "1") { event.target.dataset.sure = "1"; event.target.textContent = say.removeAsk; return; }
          await run("remove", { id: quiz.id }).catch(failed);
          home();
        } }, say.remove))))
      : [el("p", { class: "muted" }, say.none)];
    const { games } = await run("results");
    show(...body, ...list, ...(games.length ? [el("h2", {}, say.results), ...games.map((game) => el("div", { class: "card" },
      el("strong", {}, game.title), el("span", { class: "muted" }, ` · ${new Date(game.ended).toLocaleString()}`),
      el("ol", { class: "board" }, ...game.board.slice(0, 5).map((each) => el("li", {}, `${each.name} — ${each.score} ${say.points}`)))))] : []));
  } catch (error) {
    failed(error);
  }
}

function editor(quiz) {
  const draft = quiz ? structuredClone(quiz) : { title: "", questions: [{ text: "", choices: ["", ""], answer: 0, seconds: 20 }] };
  const draw = () => {
    const title = el("input", { value: draft.title, placeholder: say.quizTitle, size: 40, oninput: (event) => { draft.title = event.target.value; } });
    const questions = draft.questions.map((question, index) => el("div", { class: "card" },
      el("div", { class: "row" }, el("strong", {}, `${say.question} ${index + 1}`),
        el("button", { onclick: () => { draft.questions.splice(index, 1); draw(); }, disabled: draft.questions.length < 2 }, say.removeQuestion)),
      el("div", { class: "row" }, el("input", { value: question.text, placeholder: say.question, size: 50, oninput: (event) => { question.text = event.target.value; } })),
      ...question.choices.map((choice, which) => el("div", { class: "row" },
        el("input", { type: "radio", name: `right-${index}`, checked: question.answer === which, onchange: () => { question.answer = which; }, title: say.right }),
        el("input", { value: choice, placeholder: `${say.choice} ${which + 1}`, oninput: (event) => { question.choices[which] = event.target.value; } }))),
      el("div", { class: "row" },
        el("button", { onclick: () => { question.choices.push(""); draw(); }, disabled: question.choices.length > 3 }, "+"),
        el("button", { onclick: () => { question.choices.pop(); question.answer = Math.min(question.answer, question.choices.length - 1); draw(); }, disabled: question.choices.length < 3 }, "−"),
        el("input", { type: "number", min: 5, max: 120, value: question.seconds, style: "width:5em", oninput: (event) => { question.seconds = Number(event.target.value); } }),
        el("span", { class: "muted" }, say.seconds))));
    show(el("h1", {}, quiz ? say.edit : say.newQuiz), el("div", { class: "row" }, title), ...questions,
      el("div", { class: "row" },
        el("button", { onclick: () => { draft.questions.push({ text: "", choices: ["", ""], answer: 0, seconds: 20 }); draw(); } }, say.addQuestion),
        el("button", { class: "main", onclick: async () => { try { await run("save", draft); home(); } catch (error) { failed(error); } } }, say.save),
        el("button", { onclick: home }, say.cancel)));
  };
  draw();
}

async function host(quiz) {
  try {
    const { room } = await run("start", { id: quiz.id });
    await connect(room);
    // One link at a time: a second press makes a new one in its place.
    const shared = el("div", {});
    const invite = el("div", { class: "card" }, el("p", { class: "muted" }, say.code), el("p", { class: "link" }, room),
      el("button", { onclick: async () => {
        try {
          const link = await guestLink(room, 120);
          const address = el("p", { class: "link" }, link.url);
          shared.replaceChildren(el("p", { class: "muted" }, say.inviteNote), address,
            el("button", { onclick: (event) => copy(link.url, address, event.target) }, say.copy));
        } catch (error) { failed(error); }
      } }, say.invite), shared);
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
    return show(...top, invite, el("h2", {}, `${say.players} (${s.board.length})`),
      el("p", {}, s.board.map((each) => each.name).join(", ") || "—"),
      el("button", { class: "main", onclick: () => send({ t: "start" }), disabled: !s.board.length }, say.begin));
  }
  if (s.phase === "question" || s.phase === "reveal") {
    return show(...top, el("p", { class: "muted" }, `${say.question} ${s.q + 1} ${say.of} ${s.count}`), el("p", { class: "big" }, s.text),
      el("div", { class: "choices" }, ...s.choices.map((choice, index) => el("button", { class: s.phase === "reveal" ? (index === s.answer ? "right" : "wrong") : "" },
        `${choice}${s.phase === "reveal" ? ` · ${s.counts[index]}` : ""}`))),
      s.phase === "question" ? el("p", { class: "timer" }, `${Math.ceil(timeLeft(s) / 1000)}s · ${say.answered} ${s.answered}/${s.board.length}`) : boardOf(s),
      el("button", { class: "main", onclick: () => send({ t: "next" }) }, s.phase === "question" ? say.reveal : say.next));
  }
  return show(...top, el("h2", {}, say.over), boardOf(s), el("button", { onclick: home }, say.back));
}

async function play(room, guest) {
  try {
    await connect(room);
  } catch (error) {
    return show(el("p", { class: "error" }, say.failed + (error?.message ?? error)), guest ? null : el("button", { onclick: home }, say.back));
  }
  let joined = false, choice = null, shownQ = -1;
  const name = el("input", { placeholder: say.yourName, size: 24, maxlength: 24 });
  drawHost = null;
  drawPlayer = () => {
    const s = state;
    if (!joined) {
      return show(el("h1", {}, s?.title ?? say.title), el("div", { class: "row" }, name,
        el("button", { class: "main", onclick: () => { if (!name.value.trim()) return; joined = true; connection.send(JSON.stringify({ t: "join", name: name.value.trim() })); drawPlayer(); } }, say.enter)));
    }
    if (!s || s.phase === "lobby") return show(el("h1", {}, s?.title ?? say.title), el("p", { class: "muted" }, say.waiting));
    if (s.q !== shownQ) { shownQ = s.q; choice = null; }
    if (s.phase === "question") {
      return show(el("p", { class: "muted" }, `${say.question} ${s.q + 1} ${say.of} ${s.count}`), el("p", { class: "big" }, s.text),
        el("div", { class: "choices" }, ...s.choices.map((text, index) => el("button", {
          class: choice === index ? "main" : "", disabled: choice !== null,
          onclick: () => { choice = index; connection.send(JSON.stringify({ t: "answer", q: s.q, choice: index })); drawPlayer(); },
        }, text))),
        el("p", { class: "timer" }, `${Math.ceil(timeLeft(s) / 1000)}s ${say.left}`));
    }
    if (s.phase === "reveal") {
      return show(el("p", { class: "big" }, choice === s.answer ? say.correct : say.wrong), el("p", {}, s.choices[s.answer]), boardOf(s));
    }
    return show(el("h1", {}, say.over), boardOf(s), guest ? null : el("button", { onclick: home }, say.back));
  };
  drawPlayer();
}
let drawPlayer = null;

// copy puts the link on the clipboard (the manifest's device lets the frame);
// where the browser won't, it selects the link for the person to copy.
async function copy(text, shown, button) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = say.copied;
  } catch {
    getSelection()?.selectAllChildren(shown);
  }
}

function boardOf(s) {
  return el("div", {}, el("h2", {}, say.board), el("ol", { class: "board" }, ...s.board.slice(0, 10).map((each) => el("li", {}, `${each.name} — ${each.score} ${say.points}`))));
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
