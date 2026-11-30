// Creates fake (empty) game files + settings for screenshots/tests only. No real games.
const fs = require('fs'), path = require('path');
const root = process.argv[2] || '/tmp/gh-demo';
const games = {
  atari: ['Combat', 'Pitfall', 'River Raid', 'Space Invaders', 'Adventure'].map(n => n + '.a26'),
  genesis: ['Sonic The Hedgehog (USA)', 'Streets of Rage 2 (Europe)', 'Mortal Kombat 3', 'Aladdin', 'Golden Axe', 'Contra Hard Corps'].map(n => n + '.md'),
  ps1: ['Crash Bandicoot', 'Tekken 3', 'Metal Gear Solid', 'Gran Turismo 2', 'Spyro the Dragon'].map(n => n + '.cue'),
  ps2: ['God of War', 'Pro Evolution Soccer 6', 'Shadow of the Colossus', 'GTA San Andreas'].map(n => n + '.iso'),
  psp: ['God of War Chains of Olympus', 'Tekken Dark Resurrection', 'Ridge Racer'].map(n => n + '.iso'),
  ps3: ['Minecraft'].map(n => n + '.iso'),
  switch: ['Mario Kart 8 Deluxe', 'Zelda Breath of the Wild', 'Hollow Knight'].map(n => n + '.nsp'),
};
const systems = {};
for (const [s, files] of Object.entries(games)) {
  const d = path.join(root, 'roms', s); fs.mkdirSync(d, { recursive: true });
  files.forEach((f, i) => fs.writeFileSync(path.join(d, f), 'x'.repeat(1000 * (i + 1))));
  systems[s] = { romsDir: d };
}
const bios = path.join(root, 'bios'); fs.mkdirSync(bios, { recursive: true });
fs.writeFileSync(path.join(bios, 'scph5501.bin'), 'x'); systems.ps1.biosDir = bios;
// fake emulator that logs its arguments (Linux test only)
const emu = path.join(root, 'fake-emu.sh');
fs.writeFileSync(emu, '#!/bin/sh\necho "$@" > ' + path.join(root, 'last-launch.txt') + '\nsleep 6\n', { mode: 0o755 });
const ud = path.join(root, 'userdata'); fs.mkdirSync(ud, { recursive: true });
fs.writeFileSync(path.join(ud, 'data.json'), JSON.stringify({ settings: { lang: 'ar', systems, emulators: { duckstation: { path: emu } } }, meta: {} }));
console.log('ok', root);
