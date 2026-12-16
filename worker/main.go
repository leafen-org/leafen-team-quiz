//go:build wasip1

// Team Quiz's worker: a person's quizzes, the games they start, and each
// game's referee — the room's loop, which runs the game for everyone in it.
package main

import (
	"encoding/json"
	"fmt"
	"strings"
)

// question is one of a quiz's questions: its text, two to four choices, the
// right one, and how many seconds it stands.
type question struct {
	Text    string   `json:"text"`
	Choices []string `json:"choices"`
	Answer  int      `json:"answer"`
	Seconds int      `json:"seconds"`
}

type quiz struct {
	ID        int64      `json:"id"`
	Title     string     `json:"title"`
	Questions []question `json:"questions"`
}

func me() (told, string, bool) {
	t := readTold()
	if t.Person == nil || t.Person.ID == "" {
		return t, "", false
	}
	return t, t.Person.ID, true
}

//go:wasmexport quizzes
func quizzes() int32 {
	_, person, ok := me()
	if !ok {
		return fail("Log in to see your quizzes.")
	}
	kept, err := rows(`SELECT id, title, questions FROM quizzes WHERE owner = ? ORDER BY updated DESC`, person)
	if err != nil {
		return fail("Your quizzes couldn't be read.")
	}
	list := []quiz{}
	for _, row := range kept {
		one := quiz{}
		_ = json.Unmarshal(row[0], &one.ID)
		_ = json.Unmarshal(row[1], &one.Title)
		var text string
		_ = json.Unmarshal(row[2], &text)
		_ = json.Unmarshal([]byte(text), &one.Questions)
		list = append(list, one)
	}
	return output(map[string]any{"quizzes": list})
}

//go:wasmexport save
func save() int32 {
	t, person, ok := me()
	if !ok {
		return fail("Log in to keep a quiz.")
	}
	given := quiz{}
	if err := json.Unmarshal(t.Input, &given); err != nil {
		return fail("A quiz is a title and its questions.")
	}
	given.Title = strings.TrimSpace(given.Title)
	if given.Title == "" || len([]rune(given.Title)) > 120 || len(given.Questions) == 0 || len(given.Questions) > 50 {
		return fail("A quiz has a title of up to 120 characters and 1 to 50 questions.")
	}
	for index, each := range given.Questions {
		if strings.TrimSpace(each.Text) == "" || len(each.Choices) < 2 || len(each.Choices) > 4 || each.Answer < 0 || each.Answer >= len(each.Choices) {
			return fail(fmt.Sprintf("Question %d needs its text, 2 to 4 choices and the right one.", index+1))
		}
		if each.Seconds < 5 || each.Seconds > 120 {
			given.Questions[index].Seconds = 20
		}
	}
	body, _ := json.Marshal(given.Questions)
	if given.ID > 0 {
		changed, err := change(`UPDATE quizzes SET title = ?, questions = ?, updated = ? WHERE id = ? AND owner = ?`, given.Title, string(body), t.Now, given.ID, person)
		if err != nil || changed == 0 {
			return fail("The quiz wasn't saved.")
		}
		return output(map[string]any{"id": given.ID})
	}
	if err := exec(`INSERT INTO quizzes (owner, title, questions, updated) VALUES (?, ?, ?, ?)`, person, given.Title, string(body), t.Now); err != nil {
		return fail("The quiz wasn't saved.")
	}
	kept, _ := rows(`SELECT max(id) FROM quizzes WHERE owner = ?`, person)
	var id int64
	if len(kept) > 0 {
		_ = json.Unmarshal(kept[0][0], &id)
	}
	return output(map[string]any{"id": id})
}

//go:wasmexport remove
func remove() int32 {
	t, person, ok := me()
	if !ok {
		return fail("Log in first.")
	}
	given := struct {
		ID int64 `json:"id"`
	}{}
	_ = json.Unmarshal(t.Input, &given)
	if err := exec(`DELETE FROM quizzes WHERE id = ? AND owner = ?`, given.ID, person); err != nil {
		return fail("The quiz wasn't removed.")
	}
	return output(map[string]any{"ok": true})
}

// start opens a game of one of the person's quizzes, in a room of its own.
//
//go:wasmexport start
func start() int32 {
	t, person, ok := me()
	if !ok {
		return fail("Log in to start a game.")
	}
	given := struct {
		ID int64 `json:"id"`
	}{}
	_ = json.Unmarshal(t.Input, &given)
	kept, err := rows(`SELECT id FROM quizzes WHERE id = ? AND owner = ?`, given.ID, person)
	if err != nil || len(kept) == 0 {
		return fail("No such quiz of yours.")
	}
	room := fmt.Sprintf("game-%d-%s", given.ID, strings.NewReplacer(":", "", "-", "", "+", "", "T", "").Replace(t.Now)[:14])
	if err := exec(`INSERT INTO games (quiz, host, room, started) VALUES (?, ?, ?, ?)`, given.ID, person, room, t.Now); err != nil {
		return fail("The game didn't start.")
	}
	return output(map[string]any{"room": room})
}

//go:wasmexport results
func results() int32 {
	_, person, ok := me()
	if !ok {
		return fail("Log in first.")
	}
	kept, err := rows(`SELECT g.room, q.title, g.started, g.ended, g.board FROM games g JOIN quizzes q ON q.id = g.quiz
		WHERE g.host = ? AND g.ended <> '' ORDER BY g.id DESC LIMIT 20`, person)
	if err != nil {
		return fail("The results couldn't be read.")
	}
	list := []map[string]any{}
	for _, row := range kept {
		var room, title, started, ended, board string
		_ = json.Unmarshal(row[0], &room)
		_ = json.Unmarshal(row[1], &title)
		_ = json.Unmarshal(row[2], &started)
		_ = json.Unmarshal(row[3], &ended)
		_ = json.Unmarshal(row[4], &board)
		list = append(list, map[string]any{"room": room, "title": title, "started": started, "ended": ended, "board": json.RawMessage(board)})
	}
	return output(map[string]any{"games": list})
}

func main() {}
