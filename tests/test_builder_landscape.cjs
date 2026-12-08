const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function settingsClient(settings, { controller = 'primary', reject = false } = {}) {
  const requests = [];
  const window = {
    TL_SERVER_STATE: { controller, has_settings: true, settings },
    TLApi: path => `${path}?controller=${controller}`,
  };
  const context = vm.createContext({
    window,
    document: { readyState: 'loading', addEventListener() {} },
    fetch: async (path, options) => {
      requests.push({ path, settings: JSON.parse(options.body) });
      return { ok: !reject, status: reject ? 400 : 200, json: async () => ({ error: 'Landscape bulb ranges must be within a configured output.' }) };
    },
  });
  vm.runInContext(readFileSync(join(__dirname, '..', 'site', 'wled-settings.js'), 'utf8'), context);
  return { window, requests };
}

function mappedSettings() {
  return {
    mode: 'wled', host: '10.1.50.250', channelCount: 4,
    outputs: [326, 271, 127, 14].map((leds, i) => ({ leds, pin: [2, 4, 12, 16][i] })),
    houseViews: {
      front: { photo: 'front photo', lines: [
        { id: 'roof', kind: 'edge', points: [[0, 0], [100, 100]] },
        { id: 'front-landscape', kind: 'landscape', output: 4, first: 8, last: 14 },
      ] },
      left: { photo: 'left photo', lines: [
        { id: 'left-landscape', kind: 'landscape', output: 4, first: 1, last: 7 },
      ] },
    },
  };
}

test('saving after output four is removed clears its landscape mappings across elevations', async () => {
  const saved = mappedSettings(), original = structuredClone(saved);
  const { window, requests } = settingsClient(saved);
  await window.TLSettings.saveSettings({ outputs: saved.outputs.slice(0, 3) });
  const next = requests[0].settings;
  assert.equal(next.outputs.length, 3);
  assert.deepEqual(next.houseViews.front.lines, [original.houseViews.front.lines[0]]);
  assert.deepEqual(next.houseViews.left.lines, []);
  assert.equal(next.houseViews.front.photo, original.houseViews.front.photo);
  assert.equal(next.houseViews.left.photo, original.houseViews.left.photo);
  assert.deepEqual(saved, original);
  assert.equal(window.TLSettings.read().outputs.length, 3);
});

test('landscape mappings follow GPIO pins when a middle output is removed', async () => {
  const saved = mappedSettings();
  saved.houseViews.front.lines.push({ id: 'removed', kind: 'landscape', output: 2, first: 1, last: 2 });
  const { window, requests } = settingsClient(saved, { controller: 'landscape' });
  const outputs = [saved.outputs[0], saved.outputs[2], saved.outputs[3]].map(bus => ({ ...bus, pin: [bus.pin] }));
  await window.TLSettings.saveSettings({ outputs });
  const next = requests[0].settings;
  assert.equal(next.houseViews.front.lines[1].output, 3);
  assert.equal(next.houseViews.left.lines[0].output, 3);
  assert.equal(next.houseViews.front.lines.length, 2);
  assert.equal(requests[0].path, '/api/settings?controller=landscape');
  assert.equal(saved.houseViews.left.lines[0].output, 4);
});

test('older output records without GPIO pins can remove a trailing landscape output', async () => {
  const saved = mappedSettings();
  saved.outputs.forEach(bus => { delete bus.pin; });
  const { window, requests } = settingsClient(saved);
  await window.TLSettings.saveSettings({ outputs: saved.outputs.slice(0, 3) });
  assert.deepEqual(requests[0].settings.houseViews.left.lines, []);
});

test('a failed output resize keeps saved mappings and lets the API reject oversized ranges', async () => {
  const saved = mappedSettings(), original = structuredClone(saved);
  const { window, requests } = settingsClient(saved, { reject: true });
  const outputs = saved.outputs.map(bus => ({ ...bus, leds: 1 }));
  await assert.rejects(window.TLSettings.saveSettings({ outputs }), /within a configured output/);
  assert.equal(requests[0].settings.houseViews.front.lines[1].last, 14);
  assert.deepEqual(saved, original);
  assert.deepEqual(JSON.parse(JSON.stringify(window.TLSettings.read())), original);
});

test('Look Builder can resolve each mapped landscape button to its own WLED range', () => {
  const trace = (name, first, last) => ({
    id: 'line-1',
    kind: 'landscape',
    name,
    output: 4,
    first,
    last,
    points: [[20, 75], [80, 90]],
  });
  const settings = {
    channelCount: 4,
    outputs: [326, 271, 127, 14].map((leds, index) => ({
      leds,
      use: index === 3 ? 'landscape' : 'roof',
    })),
    previewSide: 'front',
    houseViews: {
      front: { lines: [trace('Front Landscape', 8, 14)] },
      left: { lines: [trace('Left Side Landscape Lighting', 1, 7)] },
    },
  };
  const window = { TL_SERVER_STATE: { has_settings: true, settings } };
  const context = vm.createContext({
    window,
    document: { readyState: 'loading', addEventListener() {} },
  });
  for (const name of ['demo-data.js', 'wled-settings.js', 'builder.js']) {
    vm.runInContext(readFileSync(join(__dirname, '..', 'site', name), 'utf8'), context, { filename: name });
  }

  const layout = window.TLSettings.layout();
  const runs = layout.runs.map(run => ({ ...run, stop: run.start + run.leds }));
  const roof = { id: 'roof-1', name: 'Left Side Roof', start: 0, stop: 82 };
  window.TLBuilder.init({
    N: 738,
    runs: () => runs,
    sections: () => [roof, ...layout.landscape],
  });

  const groups = window.TLBuilder.zoneGroups().filter(([, , range]) => range);
  const buttons = new Map(groups.map(([name, , range]) => [name, String(range.id)]));
  assert.equal(new Set(buttons.values()).size, 3);
  const resolve = name => groups.find(([, , range]) => range.id === buttons.get(name))[2];
  assert.equal(resolve('Left Side Roof').start, 0);
  assert.equal(resolve('Front Landscape').start, 731);
  assert.equal(resolve('Left Side Landscape Lighting').start, 724);
  assert.equal(resolve('Front Landscape').len, 7);
  assert.equal(resolve('Left Side Landscape Lighting').len, 7);
});
