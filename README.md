# Color Camouflage Escape

A browser hide-and-seek game. Cross the bay block by block, pick each block's color before the mist hides it, and camouflage yourself before the Seeker finds you.

**Play it:** https://abdaggubati.github.io/color-camouflage-escape/

## How to play
- Watch the next block's color as your Hider walks toward it - then the mist rolls in.
- Choose the matching color before the decision timer ends (tap a button or press 1-6).
- Right color: you jump on and take its shape and color. Wrong or too slow: the Seeker catches you.
- Finish before the level timer runs out. Three levels: 10, 15 and 20 blocks.

## Power-ups
- Time Freeze - stops timers for 5 seconds
- Color Hint - highlights the correct answer
- Extra Time - adds 15 seconds
- Shield - forgives one wrong answer

## Files
- `index.html` - page structure and screens
- `styles.css` - layout, responsive design, dark mode
- `script.js` - canvas rendering, game logic, AI Seeker, sound, local-storage high scores

Pure HTML5, CSS3 and JavaScript. No backend, no build step. To play offline, download the three files into one folder and open `index.html`.

## Hosting
Every push to `main` deploys to GitHub Pages through `.github/workflows/pages.yml`.
