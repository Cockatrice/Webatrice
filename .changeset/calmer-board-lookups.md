---
'@cockatrice/webatrice': patch
---

When Scryfall can't be reached during a game, the board now waits a little longer after each failed try before asking again. Before, every board update asked for the same cards again, which used more and more memory in a long game. Card details still load once Scryfall answers.
