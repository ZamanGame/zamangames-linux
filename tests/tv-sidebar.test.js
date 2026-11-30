'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../src/app.js'), 'utf8');

test('TV mode: the sidebar has no separate devices entry (library merged)', () => {
  assert.ok(!src.includes("grpHtml('sys'"));
});
