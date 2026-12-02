const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

function referencedFiles(m) {
  const files = [m.background.service_worker, m.action.default_popup, ...Object.values(m.icons || {})];
  for (const cs of m.content_scripts || []) files.push(...(cs.js || []), ...(cs.css || []));
  return files;
}

test('manifest is MV3 and has required permissions', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.permissions.includes('storage'));
  assert.ok(manifest.permissions.includes('tabs'));
  assert.ok(manifest.permissions.includes('scripting'));
  assert.ok(manifest.permissions.includes('contextMenus'));
});

test('every referenced manifest file exists', () => {
  for (const file of referencedFiles(manifest)) {
    assert.ok(fs.existsSync(path.join(root, file)), `missing ${file}`);
  }
});

test('icons are PNGs with expected dimensions', () => {
  for (const [size, file] of Object.entries(manifest.icons)) {
    const buf = fs.readFileSync(path.join(root, file));
    assert.equal(buf.slice(1, 4).toString(), 'PNG');
    assert.equal(buf.readUInt32BE(16), Number(size));
    assert.equal(buf.readUInt32BE(20), Number(size));
  }
});

test('worker injection files exist and match the synthid.com content script', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../src/background/worker-tab.js'), 'utf8');
  const list = /INJECT_FILES = \[([\s\S]*?)\]/.exec(src)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  for (const file of list) assert.ok(fs.existsSync(path.join(__dirname, '..', file)), file);
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '../manifest.json'), 'utf8'));
  const synthid = m.content_scripts.find((c) => c.matches.includes('https://synthid.com/*') && !c.world);
  assert.deepEqual(list, synthid.js);
  const main = m.content_scripts.find((c) => c.matches.includes('https://synthid.com/*') && c.world === 'MAIN');
  assert.deepEqual(main.js, ['src/content/synthid-main.js']);
  assert.ok(src.includes("MAIN_WORLD_FILE = 'src/content/synthid-main.js'"));
});
