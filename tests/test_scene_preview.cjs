const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function preview(sections) {
  const window = { TL_SERVER_STATE: { sceneSections: sections } };
  vm.runInNewContext(readFileSync(join(__dirname, '..', 'site', 'scenes.js'), 'utf8'), { window });
  return window.TLScenes.preview;
}

test('combined previews place each controller section on its elevation and sample its selected roof range', () => {
  const draw = preview([
    { id: 'landscape:front:path', side: 'front', start: 0, stop: 8, points: [[10, 80], [90, 80]], wireSegments: [] },
    { id: 'landscape:left:path', side: 'left', start: 8, stop: 17, points: [[10, 85], [90, 85]], wireSegments: [] },
  ]);
  const bindings = [
    { section: 'landscape:front:path', sourceStart: 0, sourceStop: 326 },
    { section: 'landscape:left:path', sourceStart: 326, sourceStop: 597 },
  ];
  const front = draw(bindings, 'front', 2000, 1500);
  const side = draw(bindings, 'left', 2000, 1500);
  assert.equal(front.length, 8);
  assert.equal(side.length, 9);
  assert.ok(front.every(point => point.source >= 0 && point.source < 326 && point.y === 1200));
  assert.ok(side.every(point => point.source >= 326 && point.source < 597 && point.y === 1275));
  assert.equal(draw(bindings, 'rear', 2000, 1500).length, 0);
});

test('landscape previews handle single fixtures and exclude wire-only spans', () => {
  const draw = preview([
    { id: 'spot', side: 'front', start: 0, stop: 1, points: [[50, 75]] },
    { id: 'path', side: 'front', start: 1, stop: 5, points: [[0, 80], [10, 80], [90, 80], [100, 80]], wireSegments: [1] },
  ]);
  const points = draw([
    { section: 'spot', sourceStart: 20, sourceStop: 21 },
    { section: 'path', sourceStart: 100, sourceStop: 200 },
  ], 'front', 100, 100);
  assert.equal(points[0].x, 50);
  assert.equal(points[0].source, 20);
  assert.ok(points.slice(1).every(point => point.x <= 10 || point.x >= 90));
});
