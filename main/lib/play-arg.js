// Desktop shortcut support: the shortcut starts the app with --play=<game id>. Only a plain hex id is accepted.
const parsePlayArg = (argv) => { const a = (argv || []).find((x) => typeof x === 'string' && x.startsWith('--play=')); const id = a && a.slice(7); return id && /^[a-f0-9]{6,40}$/i.test(id) ? id : null; };
const safeShortcutName = (title) => String(title || 'Game').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Game';
module.exports = { parsePlayArg, safeShortcutName };
