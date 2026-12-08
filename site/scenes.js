/* Landscape selections saved with a look and rendered by its house controller. */
(function () {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  let sections = window.TL_SERVER_STATE?.sceneSections || [];
  const previewCache = new Map();

  function preview(bindings, side, width, height) {
    const key = JSON.stringify([bindings, side, width, height]);
    if (previewCache.has(key)) return previewCache.get(key);
    const previewPoints = [];
    for (const binding of bindings || []) {
      const section = sections.find(item => item.id === binding.section);
      if (!section || section.side !== side || !section.points.length) continue;
      const wires = new Set(section.wireSegments || []);
      const spans = section.points.slice(1).map((point, i) => ({
        a: section.points[i], b: point,
        length: wires.has(i) ? 0 : Math.hypot((point[0] - section.points[i][0]) * width, (point[1] - section.points[i][1]) * height),
      })).filter(span => span.length > 0);
      const length = spans.reduce((sum, span) => sum + span.length, 0);
      const count = section.stop - section.start;
      for (let index = 0; index < count; index++) {
        let distance = (index + 0.5) * length / count;
        let span = spans[0];
        for (const part of spans) {
          span = part;
          if (distance <= part.length) break;
          distance -= part.length;
        }
        const point = section.points[0];
        const fraction = span ? distance / span.length : 0;
        previewPoints.push({
          x: (span ? span.a[0] + (span.b[0] - span.a[0]) * fraction : point[0]) * width / 100,
          y: (span ? span.a[1] + (span.b[1] - span.a[1]) * fraction : point[1]) * height / 100,
          source: binding.sourceStart + Math.min(binding.sourceStop - binding.sourceStart - 1,
            Math.floor((index + 0.5) * (binding.sourceStop - binding.sourceStart) / count)),
        });
      }
    }
    if (previewCache.size >= 100) previewCache.clear();
    previewCache.set(key, previewPoints);
    return previewPoints;
  }

  async function open(host) {
    const dialog = document.createElement('dialog');
    dialog.className = 'scene-dialog';
    dialog.setAttribute('aria-label', 'Landscape lighting for ' + host.name);
    dialog.innerHTML = '<form method="dialog"><header><h2>Landscape lighting</h2><button class="btn" value="cancel" aria-label="Close landscape lighting">Close</button></header><p>Choose landscape sections and the house lighting each should match. The house controller streams the combined look over your local network.</p><div data-scene-sections>Loading controller sections…</div><p data-scene-status role="status"></p><footer><button class="btn push" type="button" data-scene-save>Save with this look</button></footer></form>';
    document.body.append(dialog);
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.showModal();
    const status = dialog.querySelector('[data-scene-status]');
    const saveButton = dialog.querySelector('[data-scene-save]');
    saveButton.disabled = true;
    try {
      const response = await fetch(window.TLApi('/api/scene/catalog'), { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load the other controllers.');
      const catalog = await response.json();
      if (!Array.isArray(catalog.sections)) throw new Error(catalog.error || 'Could not load landscape sections.');
      sections = catalog.sections;
      previewCache.clear();
      if (Object.keys(catalog.outputs || {}).length) {
        const disconnect = document.createElement('button');
        disconnect.type = 'button'; disconnect.className = 'btn'; disconnect.textContent = 'Stop streaming & pause scheduler';
        disconnect.addEventListener('click', async () => {
          disconnect.disabled = true;
          try {
            const response = await fetch(window.TLApi('/api/scene/disconnect'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Could not disconnect landscape streaming.');
            status.textContent = 'Landscape streaming stopped and the calendar scheduler paused. Pushing a combined look reconnects the landscape controller. Resume the calendar scheduler when ready.';
          } catch (error) { status.textContent = error.message; disconnect.disabled = false; }
        });
        dialog.querySelector('footer').prepend(disconnect);
      }
      const selected = new Map((host.bindings || []).map(binding => [binding.section, binding]));
      const available = [...sections, ...[...selected.keys()].filter(id => !sections.some(section => section.id === id))
        .map(id => ({ id, name: 'Removed section', controllerName: id.split(':')[0], missing: true }))];
      dialog.querySelector('[data-scene-sections]').innerHTML = available.length ? available.map(section => {
        const binding = selected.get(section.id);
        const sources = host.sources.slice();
        if (binding && !sources.some(source => source.start === binding.sourceStart && source.stop === binding.sourceStop)) {
          sources.push({ name: `Bulbs ${binding.sourceStart + 1}–${binding.sourceStop}`, start: binding.sourceStart, stop: binding.sourceStop });
        }
        const preferred = binding || sources.find(source => section.side && source.name.toLowerCase().includes(section.side)) || sources[0];
        const range = binding ? `${binding.sourceStart}:${binding.sourceStop}` : `${preferred.start}:${preferred.stop}`;
        return '<div class="scene-section"><label><input type="checkbox" data-scene-section="' + escape(section.id) + '"' + (binding ? ' checked' : '') + '><span><b>' + escape(section.name) + '</b><small>' + escape(section.controllerName) + (section.side ? ' · ' + escape(section.side) : '') + (section.missing ? ' · uncheck to remove' : ' · ' + (section.stop - section.start) + ' bulbs') + '</small></span></label><label>Match house section<select data-scene-source>' + sources.map(source => '<option value="' + source.start + ':' + source.stop + '"' + (`${source.start}:${source.stop}` === range ? ' selected' : '') + '>' + escape(source.name) + '</option>').join('') + '</select></label></div>';
      }).join('') : '<p>Add the landscape controller under Wiring &amp; setup, then map its landscape sections. They will appear here.</p>';
      status.textContent = 'Included sections run with this look’s brightness, colors and timing. Other bulbs on a linked landscape controller are off. Map sections on the matching elevation photo to position them in the preview.';
      saveButton.disabled = false;
    } catch (error) { status.textContent = error.message; }
    saveButton.addEventListener('click', async () => {
      const bindings = [...dialog.querySelectorAll('[data-scene-section]:checked')].map(input => {
        const [sourceStart, sourceStop] = input.closest('.scene-section').querySelector('[data-scene-source]').value.split(':').map(Number);
        return { section: input.dataset.sceneSection, sourceStart, sourceStop };
      });
      saveButton.disabled = true;
      try { await host.save(bindings); dialog.close(); }
      catch (error) { status.textContent = error.message; saveButton.disabled = false; }
    });
  }
  window.TLScenes = { open, preview };
})();
