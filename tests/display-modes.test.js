'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(mode) {
  const attrs = {};
  const GH = { state: { settings: { display: mode === undefined ? {} : { mode } } }, esc: (x) => x, t: (k) => k, registerSettingsSection() {}, onRender() {}, patchSettings: async () => {} };
  const ctx = { GH, I18N: { ar: {}, en: {} }, window: { addEventListener() {} }, document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } }, body: { classList: { contains: () => false }, dataset: {} }, getElementById: () => null } };
  ctx.window.GH = GH;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/ui/modes.js'), 'utf8'), ctx);
  return GH.modes;
}

test('three modes: cards (rail), list, tv; default tv', () => {
  assert.deepStrictEqual([...load('list').MODES], ['rail', 'list', 'tv']);
  assert.strictEqual(load(undefined).current(), 'tv');
  assert.strictEqual(load('nonsense').current(), 'tv');
});

test('saved grid and rail become cards, list and tv stay', () => {
  assert.strictEqual(load('grid').current(), 'rail');
  assert.strictEqual(load('rail').current(), 'rail');
  assert.strictEqual(load('list').current(), 'list');
  assert.strictEqual(load('tv').current(), 'tv');
});

test('no daily switch markup; the picker has exactly three buttons', () => {
  const m = load('list');
  assert.strictEqual(m.controlHtml(), '');
  assert.strictEqual((m.pickerHtml().match(/data-dmode=/g) || []).length, 3);
});
