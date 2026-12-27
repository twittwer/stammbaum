const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), {createHash} = require('node:crypto');
const root = path.join(__dirname, '..'), html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
test('Versionen in index.html sind aktuell (sonst: sh version.sh)', () => { const l = [...html.matchAll(/src="([\w]+\.js)\?v=(\w+)"/g)]; assert.equal(l.length, 10); for (const [, f, v] of l) assert.equal(v, createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex').slice(0, 8), f); });
