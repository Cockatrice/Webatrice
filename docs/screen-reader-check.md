# Screen reader check

This check finds out whether someone using a screen reader can sign in to Webatrice, play a turn and always know where they are. It takes about 10 minutes plus setup if you use a screen reader every day, or 15 to 20 if it's your first time. You don't need to know Magic or the code.

Our automated tests confirm that each control has a name and that messages are marked to be read out. They can't tell us what a person hears, or whether it makes sense. Nobody has checked that yet ([#112](https://github.com/Cockatrice/Webatrice/issues/112)).

The steps use NVDA on Windows with Firefox, Chrome or Edge. [On a Mac](#on-a-mac) covers VoiceOver.

## Before you start

1. **Get NVDA.** [Download it free](https://www.nvaccess.org/download/) and run the installer. It starts talking straight away. To try it without installing, choose the option to continue running. If you already use NVDA, keep your own settings and tell us about unusual ones.
2. **Open Webatrice** at the address you were given. To run your own copy, see [Getting started](../README.md#getting-started).
3. **Have an account** on the server you'll use, so you know the username and password. You can make one with **Create an account** on the sign-in page.
4. **Save this deck file:** [forest-60.cod](https://raw.githubusercontent.com/Cockatrice/Webatrice/master/packages/webatrice/e2e/fixtures/decks/forest-60.cod). It holds 60 Forests. If it opens as text, press Ctrl+S and keep the name `forest-60.cod`.

**New to NVDA?** These keys are enough. The NVDA key is Insert, or Caps Lock if you chose that.

- **Ctrl** stops the speech.
- **Tab** and **Shift+Tab** move between controls. **H** jumps to the next heading and **B** to the next button.
- **NVDA+Tab** repeats where you are. **NVDA+T** reads the page title.
- **NVDA+Space** switches between reading the page and using a control. If H or B types a letter, or the arrow keys read text when they should move between cards, press it once.
- **NVDA+F2** passes the next key to Webatrice. Use it if NVDA takes one of the game's shortcuts, and tell us which one.
- **NVDA+Q** quits.

If you can see the screen, open the NVDA menu with **NVDA+N** and choose Tools, then Speech viewer. It shows everything NVDA says. Then turn away from the Webatrice window or switch off the monitor for the check itself. It's easy to miss a problem when you can see the answer.

## The check

Use only the keyboard. After each step, ask whether you know where you are and what just happened. NVDA may word things a little differently from the quotes. What matters is that you hear the same information.

If you get stuck, note the step and what you heard. Try your usual way around it, or ask someone to help. If you can't go on, mark the remaining steps "not tested" and send us what you have. Stopping early is a useful result too.

### 1. Sign in

1. Press H on the sign-in page. **Listen for** the heading "Play Magic online, free, with anyone."
2. Tab to "Username" and type your username. Tab to "Password". **Listen for** the name of each field.
3. Type a wrong password and press Enter. **Listen for** "Incorrect username or password", without having to look for it.
4. Go back to "Password" if you aren't there. Press Ctrl+A, type the right password and press Enter. **Listen for** anything that tells you it worked. Then press NVDA+T, which should read "Lobby · Webatrice".

### 2. Open a room and create a game

1. Go to the button for a room, such as "Open General room" or "Join General room", and press Enter. **Listen for** anything that tells you the page changed. Press H, which should lead to "Games in" and the room's name.
2. Go to "Create game" and press Enter. **Listen for** a dialog named "Create a game in" and the room, starting on "Description".
3. Tab to "Seats", select what's there with Ctrl+A and type 1. This gives you a game to yourself. **Listen for** each control's name and value on the way.
4. Tab to "Create game" and press Enter.

### 3. Load a deck and start

1. Tab to "Choose .cod file", press Enter and pick `forest-60.cod`. **Listen for** a message that you loaded a deck.
2. Tab to "Ready to start". **Listen for** whether it's pressed. Press Space.
3. The game starts. **Listen for** your name and "battlefield, 0 cards", followed by help with the keys.

### 4. Take a turn

1. Press Ctrl+D twice. **Listen for** "draws 1 card" each time.
2. Press Tab. On the battlefield and in your hand, Tab moves to the next phase of the turn, as in desktop Cockatrice. **Listen for** "It is now the upkeep step."
3. Press F6 to leave the battlefield, then Tab three times. You pass "Sort", "Reveal" and "Hand, 2 cards" and land on a card. **Listen for** "Forest".
4. Press Right Arrow. **Listen for** the other Forest and "1 card selected".
5. Press Enter to play it. **Listen for** "puts Forest into play from their hand".
6. Go back to the battlefield: Shift+F6 once, then Shift+Tab three times. **Listen for** "Forest" and anything that tells you it's on the battlefield now.
7. Press Enter to tap it. **Listen for** "taps Forest". Then press NVDA+Tab, which should say "Forest, tapped".
8. Press Ctrl+Enter to end the turn. **Listen for** "It is now the untap step."

### 5. Open and close windows

1. Press Ctrl+I. **Listen for** a dialog named "Roll Dice", starting on "Number of sides".
2. Press Ctrl+A, type 0 and press Enter. **Listen for** the error "Enter an integer ≥ 1".
3. Press Escape. **Listen for** your Forest again, so you know you're back on the battlefield.
4. Press F3. **Listen for** your library opening on "Search the cards". Press Escape and check that you return to the Forest.

### 6. Chat and leave

1. Press Shift+Enter. **Listen for** "Game chat message".
2. Type hello and press Enter. **Listen for** your message being read back.
3. Tab to "Leave" and press Enter. **Listen for** a dialog named "Leave game" and the question whether you're sure.
4. Press Enter on "Yes". **Listen for** anything that tells you you've left the game. NVDA+T should read "Lobby · Webatrice".

## Tell us what you found

Copy this, fill it in and send it to whoever asked you to do the check, or post it on [#112](https://github.com/Cockatrice/Webatrice/issues/112). That page is public, so leave out your password and email address. If everything worked, send it anyway, because that's a result we need.

```text
Screen reader and version:
Browser and version:
Webatrice version (at the bottom of the sign-in page):
How often I use a screen reader: daily / sometimes / first time

1. Sign in:                 fine / problem / not tested
2. Room and create a game:  fine / problem / not tested
3. Load a deck and start:   fine / problem / not tested
4. Take a turn:             fine / problem / not tested
5. Windows:                 fine / problem / not tested
6. Chat and leave:          fine / problem / not tested

For each problem: the step, what I heard, and what I needed to hear.

Was there a moment when I didn't know where I was?
Did it talk too much anywhere?
```

If you have more time, play a few turns against someone else. Hearing what an opponent does matters as much as your own moves, and this check doesn't cover it.

It also helps to have them send you a private message while a window such as Roll Dice (Ctrl+I) is open. **Listen for** their name and the message, without closing the window.

Then ask them to reveal their hand to you. **Listen for** their name and anything that tells you a window has opened. Focus stays where it was, so note whether you could find the window.

## On a Mac

VoiceOver is built in. Use Safari, and press Cmd+F5 to turn VoiceOver on and off. On some keyboards you also need to hold fn. The steps are the same, with these differences:

- The VoiceOver keys are Ctrl+Option, written VO here. **VO+Cmd+H** jumps to the next heading and **VO+Cmd+J** to the next control.
- Where the steps say NVDA+Tab, press **VO+F4** to hear what has keyboard focus. Where they say NVDA+T, press **VO+F2** to hear about the current window.
- In Safari, Tab skips buttons and links. To include them, turn on "Press Tab to highlight each item on a webpage" in Safari's settings, under Advanced.
- Use Ctrl, not Cmd, for the game's own keys, such as Ctrl+D. In text fields, select everything with Cmd+A.
- The function keys need fn on most Mac keyboards, so F6 is fn+F6.
- VoiceOver shows what it says in a panel at the bottom of the screen.
