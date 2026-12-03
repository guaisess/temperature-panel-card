// Prueba del redibujado selectivo de la tarjeta (sobre el dist compilado, con HTMLElement simulado).
// Versión: 2026.12.1
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const registro = {};
globalThis.HTMLElement = class {
  attachShadow() {
    this.pintados = 0;
    const el = this;
    this.shadowRoot = { html: '', set innerHTML(v) { el.pintados++; this.html = v; }, get innerHTML() { return this.html; } };
  }
};
globalThis.customElements = { define: (n, c) => { registro[n] = c; } };
globalThis.window = globalThis;
new Function(readFileSync(new URL('../dist/temperature-panel-card.js', import.meta.url), 'utf8'))();

test('solo redibuja cuando cambia algo que muestra; pinta la gráfica al llegar el histórico', async () => {
  const card = new registro['temperature-panel-card']();
  card.setConfig({ entity: 'sensor.t', humidity: 'sensor.h', battery: 'sensor.b' });
  const st = (s) => ({ state: s, attributes: {} });
  const ahora = Date.now() / 1000;
  let hass = {
    language: 'es',
    states: { 'sensor.t': st('20'), 'sensor.h': st('50'), 'sensor.b': st('90'), 'sensor.otro': st('1') },
    callWS: async () => ({ 'sensor.t': [{ s: '19', lu: ahora - 3600 }, { s: '21', lu: ahora - 60 }] }),
  };
  card.hass = hass;
  await new Promise((r) => setImmediate(r));
  assert.match(card.shadowRoot.innerHTML, /<svg/);

  /** Entrega un hass nuevo y devuelve cuántas veces se ha redibujado. */
  const entregar = (cambio) => {
    const antes = card.pintados;
    hass = { ...hass, ...cambio, states: { ...hass.states, ...cambio.states } };
    card.hass = hass;
    return card.pintados - antes;
  };
  assert.equal(entregar({ states: { 'sensor.otro': st('2') } }), 0);
  for (const id of ['sensor.t', 'sensor.h', 'sensor.b']) assert.equal(entregar({ states: { [id]: st('15') } }), 1, id);
  assert.equal(entregar({ language: 'en' }), 1);

  const antes = card.pintados;
  card.setConfig({ entity: 'sensor.t' });
  assert.ok(card.pintados > antes);
});

test('el editor conserva los umbrales y no añade valores por defecto', () => {
  const editor = new registro['temperature-panel-card-editor']();
  const ida = (cfg, cambios = {}) => {
    editor._config = cfg;
    return editor._fromForm({ ...editor._toForm(cfg), ...cambios });
  };
  for (const n of [2, 7]) {
    const color_stops = Array.from({ length: n }, (_, i) => ({ temp: i * 5, color: '#ff0000' }));
    assert.deepEqual(ida({ entity: 'sensor.t', color_stops }).color_stops, color_stops);
    assert.deepEqual(ida({ entity: 'sensor.t', color_stops }, { temp_1: undefined }).color_stops, color_stops);
  }
  assert.deepEqual(ida({ entity: 'sensor.t' }), { entity: 'sensor.t' });
  assert.deepEqual(ida({ entity: 'sensor.t', hours: 24 }, { decimals: 2 }), { entity: 'sensor.t', hours: 24, decimals: 2 });
  assert.equal(ida({ entity: 'sensor.t' }, { temp_0: 5 }).color_stops[0].temp, 5);
});

test('colores RGB desde YAML y textos escapados', () => {
  const card = new registro['temperature-panel-card']();
  card.setConfig({ entity: 'sensor.t', humidity: 'sensor.h', humidity_color: [56, 189, 248], name: '<img src=x>', show_graph: false });
  card.hass = { language: 'es', states: { 'sensor.t': { state: '20', attributes: {} }, 'sensor.h': { state: '50', attributes: {} } } };
  assert.match(card.shadowRoot.innerHTML, /color:#38bdf8/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /<img/);
});
