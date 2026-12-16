//go:build wasip1

package main

import (
	"encoding/json"
	"sort"
	"strings"
	"time"
)

// player is someone in a game: a person, or a guest by the link.
type player struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Score int    `json:"score"`
}

// game is a room's game as its referee keeps it, in its memory and the
// app's store (so a referee started again goes on where it was).
type game struct {
	Room     string             `json:"room"`
	Host     string             `json:"host"`
	Title    string             `json:"title"`
	Quiz     []question         `json:"quiz"`
	Players  map[string]*player `json:"players"`
	Phase    string             `json:"phase"` // lobby, question, reveal, end
	Q        int                `json:"q"`
	Deadline int64              `json:"deadline"`
	Answers  map[string]int     `json:"answers"`
	Ended    bool               `json:"ended"`
}

// referee runs a room's game while people are in it.
//
//go:wasmexport referee
func referee() int32 {
	t := readTold()
	in := struct {
		Room string `json:"room"`
	}{}
	_ = json.Unmarshal(mustInput(), &in)
	_ = t
	g := findGame(in.Room)
	if g == nil {
		return output(map[string]any{"ok": false})
	}
	for {
		wait := 1000
		if g.Phase == "question" {
			if left := g.Deadline - time.Now().UnixMilli(); left < int64(wait) {
				wait = int(max(left, 0))
			}
		}
		next, err := roomNext(wait)
		if err != nil || next.Stop {
			keepGame(g)
			return output(map[string]any{"ok": true})
		}
		changed := false
		for index, text := range next.Messages {
			if handle(g, text, next.Senders[index]) {
				changed = true
			}
		}
		if g.Phase == "question" && time.Now().UnixMilli() >= g.Deadline {
			reveal(g)
			changed = true
		}
		if changed {
			keepGame(g)
		}
	}
}

func mustInput() []byte {
	data := make([]byte, inputLength())
	for index := range data {
		data[index] = byte(inputLoadU8(uint64(index)))
	}
	return data
}

// findGame finds the room's game: in the store when a referee kept it, else from the app's file.
func findGame(room string) *game {
	if kept, err := kv(map[string]any{"command": "GET", "key": "game:" + room}); err == nil {
		var text string
		if json.Unmarshal(kept, &text) == nil && text != "" {
			g := &game{}
			if json.Unmarshal([]byte(text), g) == nil {
				return g
			}
		}
	}
	found, err := rows(`SELECT g.host, q.title, q.questions, g.ended FROM games g JOIN quizzes q ON q.id = g.quiz WHERE g.room = ?`, room)
	if err != nil || len(found) == 0 {
		return nil
	}
	g := &game{Room: room, Players: map[string]*player{}, Answers: map[string]int{}, Phase: "lobby"}
	var questions, ended string
	_ = json.Unmarshal(found[0][0], &g.Host)
	_ = json.Unmarshal(found[0][1], &g.Title)
	_ = json.Unmarshal(found[0][2], &questions)
	_ = json.Unmarshal(found[0][3], &ended)
	_ = json.Unmarshal([]byte(questions), &g.Quiz)
	if ended != "" {
		g.Phase, g.Ended = "end", true
	}
	return g
}

func keepGame(g *game) {
	body, _ := json.Marshal(g)
	_, _ = kv(map[string]any{"command": "SET", "key": "game:" + g.Room, "value": string(body), "ttl": 86400})
}

func tellRoom(message map[string]any) {
	body, _ := json.Marshal(message)
	_ = roomSend(string(body))
}

// handle takes one message from someone in the room; true when the game changed.
func handle(g *game, text string, from roomSender) bool {
	said := struct {
		T      string `json:"t"`
		Name   string `json:"name"`
		Q      int    `json:"q"`
		Choice int    `json:"choice"`
	}{}
	if json.Unmarshal([]byte(text), &said) != nil {
		return false
	}
	id := from.Person
	if id == "" {
		id = "guest:" + from.Guest
	}
	host := from.Person != "" && from.Person == g.Host
	switch said.T {
	case "hello":
		// Someone came, or came back: they hear where the game is.
		tellState(g)
		return false
	case "join":
		name := strings.TrimSpace(said.Name)
		if name == "" {
			name = from.Name
		}
		if runes := []rune(name); len(runes) > 24 {
			name = string(runes[:24])
		}
		if name == "" || g.Ended {
			return false
		}
		if existing := g.Players[id]; existing != nil {
			existing.Name = name
		} else {
			g.Players[id] = &player{ID: id, Name: name}
		}
		tellState(g)
		return true
	case "start":
		if !host || g.Phase != "lobby" || len(g.Quiz) == 0 {
			return false
		}
		ask1(g, 0)
		return true
	case "answer":
		if g.Phase != "question" || said.Q != g.Q || g.Players[id] == nil || said.Choice < 0 || said.Choice >= len(g.Quiz[g.Q].Choices) {
			return false
		}
		if _, answered := g.Answers[id]; answered {
			return false
		}
		g.Answers[id] = said.Choice
		left := g.Deadline - time.Now().UnixMilli()
		if said.Choice == g.Quiz[g.Q].Answer {
			// The quicker, the more: 500 for being right, up to 500 more for time left.
			g.Players[id].Score += 500 + int(500*max(left, 0)/int64(g.Quiz[g.Q].Seconds*1000))
		}
		tellRoom(map[string]any{"t": "answered", "q": g.Q, "count": len(g.Answers), "players": len(g.Players)})
		if len(g.Answers) >= len(g.Players) {
			reveal(g)
		}
		return true
	case "next":
		if !host {
			return false
		}
		switch g.Phase {
		case "question":
			reveal(g)
		case "reveal":
			if g.Q+1 < len(g.Quiz) {
				ask1(g, g.Q+1)
			} else {
				finish(g)
			}
		}
		return true
	}
	return false
}

func ask1(g *game, index int) {
	g.Phase, g.Q, g.Answers = "question", index, map[string]int{}
	g.Deadline = time.Now().UnixMilli() + int64(g.Quiz[index].Seconds*1000)
	tellState(g)
}

func reveal(g *game) {
	if g.Phase != "question" {
		return
	}
	g.Phase = "reveal"
	tellState(g)
}

func finish(g *game) {
	g.Phase, g.Ended = "end", true
	board, _ := json.Marshal(standings(g))
	_ = exec(`UPDATE games SET ended = ?, board = ? WHERE room = ?`, time.Now().UTC().Format(time.RFC3339), string(board), g.Room)
	tellState(g)
}

func standings(g *game) []player {
	board := []player{}
	for _, each := range g.Players {
		board = append(board, *each)
	}
	sort.Slice(board, func(a, b int) bool {
		if board[a].Score != board[b].Score {
			return board[a].Score > board[b].Score
		}
		return board[a].Name < board[b].Name
	})
	return board
}

// tellState tells everyone where the game is.
func tellState(g *game) {
	state := map[string]any{"t": "state", "phase": g.Phase, "title": g.Title, "host": g.Host, "count": len(g.Quiz), "board": standings(g)}
	if g.Phase == "question" || g.Phase == "reveal" {
		q := g.Quiz[g.Q]
		state["q"], state["text"], state["choices"], state["seconds"] = g.Q, q.Text, q.Choices, q.Seconds
		state["left"] = max(g.Deadline-time.Now().UnixMilli(), 0)
		state["answered"] = len(g.Answers)
	}
	if g.Phase == "reveal" {
		counts := make([]int, len(g.Quiz[g.Q].Choices))
		for _, choice := range g.Answers {
			counts[choice]++
		}
		state["answer"], state["counts"] = g.Quiz[g.Q].Answer, counts
	}
	tellRoom(state)
}
