# AI PING PONG – Human vs AI

A modern, browser-based Pong game where you play against an intelligent AI opponent. Built with **HTML5**, **CSS3**, and **vanilla JavaScript** using the **Canvas API** — no external game libraries.

![Tech](https://img.shields.io/badge/HTML5-Canvas-orange) ![Tech](https://img.shields.io/badge/CSS3-Neon%20UI-blue) ![Tech](https://img.shields.io/badge/JavaScript-Vanilla-yellow)

## Features

- **Professional arcade UI**: Dark neon theme, glowing paddles/ball, polished scoreboard, and smooth animations.
- **Human vs AI gameplay**: You control the left paddle, the AI controls the right paddle.
- **4 AI difficulty levels**:
  - **Easy** – Slower reactions and more mistakes (great for beginners).
  - **Medium** – Balanced and adaptive.
  - **Hard** – Fast, accurate prediction.
  - **Impossible** – Near-perfect tracking and defense.
- **Realistic game physics**:
  - Ball bounces off walls and paddles.
  - Bounce angle depends on where the ball hits the paddle.
  - Ball speed increases gradually after paddle hits.
  - Collision handling prevents the ball from getting stuck inside paddles.
- **Complete game controls**: Start, Pause/Resume, Restart, and Difficulty selection.
- **Score & win condition**: First player to reach **5 points** wins, with a win screen and replay option.
- **Responsive layout**: Plays nicely on desktop and smaller screens.

## Project Structure

```text
AI-PING-PONG/
├── index.html      # Main page and UI structure
├── style.css       # Styling (neon arcade theme, responsive layout)
├── game.js         # Main game loop, rendering, input, UI/state management
├── ai.js           # AI paddle controller (prediction + difficulty logic)
├── physics.js      # Ball/paddle physics and collision helpers
├── assets/         # Folder for future assets (sounds/images)
└── README.md       # Project documentation
```

## How to Run

No build step or dependencies are required.

### Option 1: Open directly (simplest)
1. Download or clone/copy this project folder.
2. Double-click `index.html` to open it in your browser.

### Option 2: Run with a local server (recommended)
Using a local server avoids any browser restrictions and is good practice.

**With VS Code (Live Server extension):**
- Right-click `index.html` → "Open with Live Server"

**With Python (if installed):**
```bash
# From the project folder
python -m http.server 8000
```
Then open: `http://localhost:8000`

**With Node.js (if installed):**
```bash
npx serve .
```

## Controls

| Action | Control |
|---|---|
| Move paddle up | `W` or `Arrow Up` |
| Move paddle down | `S` or `Arrow Down` |
| Start / Pause / Resume | `Space` |
| Restart match | `R` |
| Start game (UI) | `Start` button |
| Pause / Resume (UI) | `Pause` / `Resume` button |
| Restart (UI) | `Restart` button |
| Change difficulty | Difficulty dropdown |

## Gameplay Rules

- You are the **left paddle** (cyan).
- The **AI** is the **right paddle** (magenta).
- The ball speeds up slightly after each paddle hit.
- A point is scored when the ball passes the opponent's side.
- **First to 5 points wins** the match.

## AI Difficulty Overview

The AI uses ball position/velocity observation and predicts where the ball will reach the paddle line (including wall bounces). Difficulty is controlled by:

- Reaction speed
- Movement speed cap
- Prediction accuracy (intentional error)
- Reaction delay after serves
- Occasional mistakes (on easier levels)

This makes the AI feel more natural at lower levels and very challenging at higher levels.

## Code Organization

The code is split by responsibility to keep it clean and beginner-friendly:

- `physics.js` – Pure physics/collision math (no DOM, no AI decisions)
- `ai.js` – AI decision-making and paddle movement logic
- `game.js` – Game state, rendering, input handling, UI updates, and main loop

## Browser Compatibility

Works in modern browsers that support HTML5 Canvas:
- Chrome / Edge
- Firefox
- Safari

## Customization Ideas

You can easily tweak the game in `game.js` (`CONFIG` section):

- `winningScore` – change the match length
- `paddleSpeed` – make the player paddle faster/slower
- `ballServeSpeed` / `ballMaxSpeed` – adjust game pace
- `ballSpeedIncrease` – change how quickly rallies intensify

## Notes

- This project uses only vanilla web technologies.
- No build tools or package installs are required.
- The `assets/` folder is included for future enhancements (sounds, images, etc.).

Enjoy the game! 🎮
