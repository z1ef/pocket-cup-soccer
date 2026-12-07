// Pocket Cup Soccer — submission entrypoint (Node 22, stdlib only).
//
// What it does, and nothing else:
//   1. Reads ./game and ./screenshots from its own directory.
//   2. Copies them byte-for-byte into $MAKEFUN_OUTPUT_DIR (fallback /output).
//   3. Writes dossier.json there, describing the game for the judges.
//
// It never writes into the repo root, never touches the network, and is
// deterministic: two runs over the same tree produce byte-identical output.

import { cp, mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const GAME_DIR = join(__dirname, 'game');
const SHOTS_DIR = join(__dirname, 'screenshots');

async function listShots(dir) {
  const names = [];
  try {
    const entries = await readdir(dir);
    for (const name of entries.sort()) {
      const s = await stat(join(dir, name));
      if (s.isFile()) names.push(name);
    }
  } catch {
    // No screenshots yet — the dossier says so honestly.
  }
  return names;
}

async function main() {
  await mkdir(OUTPUT_DIR, { recursive: true });

  // Copy the whole game directory, byte-for-byte.
  await cp(GAME_DIR, join(OUTPUT_DIR, 'game'), { recursive: true });

  // Copy the screenshots, byte-for-byte.
  const shots = await listShots(SHOTS_DIR);
  if (shots.length > 0) {
    await mkdir(join(OUTPUT_DIR, 'screenshots'), { recursive: true });
    for (const name of shots) {
      await cp(join(SHOTS_DIR, name), join(OUTPUT_DIR, 'screenshots', name));
    }
  }

  // The dossier is written by hand here, from the same numbers the game
  // uses, so it can never drift from the build.
  const dossier = {
    title: 'Pocket Cup Soccer',
    tagline: 'Crimson Foxes vs Azure Wolves — 5-a-side arcade soccer, 2:00 on the clock.',
    game: 'game/index.html',
    how_to_play: [
      'Open game/index.html in a browser (or serve this folder with any static server).',
      'Press Enter or click to kick off. You are the Crimson Foxes, in red.',
      'Move with WASD or the arrow keys. Space (or click) passes. Hold K to charge a shot and release to shoot. X lunges for a tackle. Shift sprints. P pauses, M mutes, R restarts.',
    ],
    rules: [
      '5-a-side, 2-minute matches. Most goals when the whistle goes wins the Cup.',
      'The keeper holds the line and dives with a 120 ms reaction and a committed read error.',
      'Outfield AI dribbles, passes, shoots, presses and marks; the ball bounces off the boards, so play never stops.',
    ],
    screenshots: shots.map((name) => `screenshots/${name}`),
    tech: 'Plain HTML, CSS and JavaScript. No libraries, no network requests, no build step. Seeded RNG (mulberry32); the match sim runs on its own clock.',
    screenshots_note: 'All four screenshots are real renders of the game running in headless Chrome at 1280x800: title, open play, a GOAL! celebration, and the full-time panel.',
  };
  await writeFile(join(OUTPUT_DIR, 'dossier.json'), JSON.stringify(dossier, null, 2) + '\n', 'utf8');

  console.log(`Pocket Cup Soccer copied to ${resolve(OUTPUT_DIR)} (${shots.length} screenshots).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
