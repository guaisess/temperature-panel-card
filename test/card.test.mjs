// Pruebas de la tarjeta (sobre el dist compilado, con HTMLElement simulado).
// Versión: 2026.12.4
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

test('un umbral vaciado sigue vacío en el formulario y conserva su valor en la configuración', () => {
  const editor = new registro['temperature-panel-card-editor']();
  /** Simula a HA: el cambio del formulario vuelve al editor como configuración. */
  const cambiar = (cambios) => { editor._config = editor._fromForm({ ...editor._toForm(editor._config), ...cambios }); };
  const temps = () => editor._config.color_stops.map((s) => s.temp);
  editor._config = { entity: 'sensor.t', color_stops: [{ temp: 10, color: '#0000ff' }, { temp: 20, color: '#ff0000' }] };
  cambiar({ temp_1: undefined });
  assert.equal(editor._toForm(editor._config).temp_1, undefined);
  cambiar({ name: 'x' });
  assert.equal(editor._toForm(editor._config).temp_1, undefined);
  assert.deepEqual(temps(), [10, 20]);
  cambiar({ temp_1: 21.5 });
  assert.equal(editor._toForm(editor._config).temp_1, 21.5);
  assert.deepEqual(temps(), [10, 21.5]);
  // Si el umbral cambia por otra vía (p. ej. en YAML), se muestra el valor nuevo
  cambiar({ temp_1: '' });
  editor._config = { ...editor._config, color_stops: [{ temp: 10, color: '#0000ff' }, { temp: 25, color: '#ff0000' }] };
  assert.equal(editor._toForm(editor._config).temp_1, 25);
});

test('colores RGB desde YAML y textos escapados', () => {
  const card = new registro['temperature-panel-card']();
  card.setConfig({ entity: 'sensor.t', humidity: 'sensor.h', humidity_color: [56, 189, 248], name: '<img src=x>', show_graph: false });
  card.hass = { language: 'es', states: { 'sensor.t': { state: '20', attributes: {} }, 'sensor.h': { state: '50', attributes: {} } } };
  assert.match(card.shadowRoot.innerHTML, /color:#38bdf8/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /<img/);
});

const Card = registro['temperature-panel-card'];
const espera = () => new Promise((r) => setImmediate(r));
const ahora = () => Date.now() / 1000;
const estados = (v = '20', attributes = {}) => ({ 'sensor.a': { state: v, attributes }, 'sensor.b': { state: '5', attributes: {} } });
const fila = (s, hace) => ({ s, lu: ahora() - hace });
/** Crea una tarjeta, le entrega un hass y espera al histórico. */
async function montar(config, callWS, states = estados()) {
  const card = new Card();
  card.setConfig({ entity: 'sensor.a', ...config });
  card.hass = { language: 'es', states, callWS };
  await espera();
  return card;
}

test('descarta el histórico de una configuración anterior', async () => {
  const pendientes = [];
  const card = new Card();
  card.setConfig({ entity: 'sensor.a' });
  const hass = { language: 'es', states: estados(), callWS: (m) => new Promise((r) => pendientes.push([m.entity_ids[0], r])) };
  card.hass = hass;
  card.setConfig({ entity: 'sensor.b' });
  pendientes[0][1]({ 'sensor.a': [fila('99', 60)] });
  await espera();
  assert.equal(pendientes[1][0], 'sensor.b');
  pendientes[1][1]({ 'sensor.b': [fila('4', 60)] });
  await espera();
  assert.deepEqual(card._points.map((p) => p.v), [4]);
});

test('un solo punto pinta gráfica y un fallo posterior no la borra', async () => {
  let falla = false;
  const callWS = async () => { if (falla) throw new Error('red'); return { 'sensor.a': [fila('20', 86400)] }; };
  const card = await montar({}, callWS);
  assert.match(card.shadowRoot.innerHTML, /<svg/);
  falla = true;
  card._nextFetch = 0;
  card._history._cache.clear();
  card.hass = card._hass;
  await espera();
  assert.match(card.shadowRoot.innerHTML, /<svg/);
});

test('convierte las fechas a milisegundos y filtra estados no numéricos', async () => {
  const rows = [{ s: '1', lu: 1 }, { s: 'unavailable', lu: 5 }, { s: '2', lu: 10 }];
  const card = await montar({}, async () => ({ 'sensor.a': rows }));
  assert.deepEqual(card._points, [{ t: 1000, v: 1 }, { t: 10000, v: 2 }]);
});

test('periodos largos usan estadísticas y, si no hay, el histórico', async () => {
  const tipos = [];
  const con = await montar({ hours: 720 }, async (m) => {
    tipos.push(m.type);
    return { 'sensor.a': [{ start: 0, end: 3600000, mean: 10, min: 2, max: 33 }] };
  });
  assert.deepEqual(tipos, ['recorder/statistics_during_period']);
  assert.match(con.shadowRoot.innerHTML, /33,0°/);
  assert.match(con.shadowRoot.innerHTML, /2,0°/);
  for (const sinDatos of [async () => ({}), async () => { throw new Error('sin recorder'); }]) {
    const card = await montar({ hours: 720 }, async (m) => (m.type.startsWith('recorder') ? sinDatos() : { 'sensor.a': [fila('7', 60)] }));
    assert.deepEqual(card._points.map((p) => p.v), [7]);
  }
});

test('el punto actual y el color coinciden con el valor actual tras reducir', async () => {
  const rows = Array.from({ length: 1440 }, (_, i) => fila('10', 86400 - i * 59.9));
  const card = await montar({}, async () => ({ 'sensor.a': rows }), estados('30'));
  // El máximo de la escala es el valor actual: el punto queda en el margen superior
  assert.match(card.shadowRoot.innerHTML, /class="dot" style="top:6%;background:#ef4444/);
});

test('valores vacíos o raros no rompen la tarjeta', async () => {
  let n = 0;
  const card = await montar({ color_stops: [], info_width: undefined, graph_height: '', refresh_minutes: 0 }, async () => { n++; return {}; });
  for (let i = 0; i < 5; i++) { card.hass = { ...card._hass }; await espera(); }
  assert.equal(n, 1);
  assert.match(card.shadowRoot.innerHTML, /--tpc-info-w:110px/);
  assert.match(card.shadowRoot.innerHTML, /min-height:70px/);
});

test('colores con nombre: la tarjeta los rechaza en color_stops y el editor no los estropea', () => {
  const cfg = { entity: 'sensor.a', color_stops: [{ temp: 1, color: 'red' }], humidity_color: 'blue' };
  assert.throws(() => new Card().setConfig(cfg), /red/);
  const editor = new registro['temperature-panel-card-editor']();
  editor._config = cfg;
  assert.deepEqual(editor._fromForm({ ...editor._toForm(cfg), name: 'x' }), { ...cfg, name: 'x' });
});

test('sensores en °F: umbrales por defecto convertidos, también en el editor', async () => {
  const f = estados('68', { unit_of_measurement: '°F' });
  const card = await montar({ show_graph: false }, null, f);
  assert.match(card.shadowRoot.innerHTML, /class="temp" style="color:rgb\(34,197,94\)/);
  const editor = new registro['temperature-panel-card-editor']();
  editor._config = { entity: 'sensor.a' };
  editor._hass = { states: f };
  assert.equal(editor._toForm(editor._config).temp_2, 68);
  assert.deepEqual(editor._fromForm(editor._toForm(editor._config)), { entity: 'sensor.a' });
});

test('un pico horario no aplasta la línea en periodos con pocas estadísticas', async () => {
  const rows = Array.from({ length: 110 }, (_, i) => ({ start: i * 3600000, end: (i + 1) * 3600000, mean: 20 + 2 * Math.sin(i / 4), min: 19, max: i === 50 ? 45 : 21 }));
  const card = await montar({ hours: 110 }, async () => ({ 'sensor.a': rows }));
  const linea = /<path d="(M[^"]*)" fill="none"/.exec(card.shadowRoot.innerHTML)[1];
  const alturas = [...linea.matchAll(/,([\d.]+)/g)].map((m) => Number(m[1]));
  assert.ok(Math.max(...alturas) - Math.min(...alturas) > 80);
  assert.match(card.shadowRoot.innerHTML, /45,0°/);
});

test('opciones numéricas no válidas: ni HTML ajeno ni errores', async () => {
  const malo = '1"><img src=x>';
  const filas = async () => ({ 'sensor.a': [fila('19', 60)] });
  const card = await montar({ info_width: malo, graph_height: malo, area_opacity: malo, line_width: malo, decimals: malo }, filas);
  assert.match(card.shadowRoot.innerHTML, /<svg/);
  assert.doesNotMatch(card.shadowRoot.innerHTML, /<img/);
  assert.match((await montar({ decimals: -1 }, filas)).shadowRoot.innerHTML, />20<small>/);
  assert.match((await montar({ decimals: 200 }, filas)).shadowRoot.innerHTML, />20,000<small>/);
});

test('tras un fallo reintenta al minuto; tras un acierto espera refresh_minutes', async (t) => {
  const avisos = t.mock.method(console, 'warn', () => {});
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let n = 0;
  const card = await montar({}, async () => { n++; if (n === 1) throw new Error('arranque'); return { 'sensor.a': [fila('19', 60)] }; });
  /** Avanza el reloj, entrega un hass y devuelve las peticiones hechas hasta ahora. */
  const avanzar = async (segundos) => { t.mock.timers.tick(segundos * 1000); card.hass = { ...card._hass }; await espera(); return n; };
  assert.equal(avisos.mock.callCount(), 1);
  assert.equal(await avanzar(59), 1);
  assert.equal(await avanzar(2), 2);
  assert.equal(await avanzar(9 * 60), 2);
  assert.equal(await avanzar(61), 3);
});

test('no muestra -0,0', async () => {
  const card = await montar({ show_graph: false }, null, estados('-0.04'));
  assert.match(card.shadowRoot.innerHTML, />0,0<small>/);
});
