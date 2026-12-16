/**
 * Editor visual de la tarjeta (basado en ha-form).
 * Versión: 2026.12.4
 */
class TemperaturePanelCardEditor extends HTMLElement {
  /** Umbrales cuyo campo de temperatura está vacío en pantalla: índice -> temperatura que conserva la configuración. */
  _emptyTemps = new Map();

  setConfig(config) { this._config = config; this._draw(); }
  set hass(hass) { this._hass = hass; this._draw(); }

  /** Umbrales que edita el formulario: todos los configurados o, si no hay, los de por defecto. */
  _stops(config) {
    return config.color_stops && config.color_stops.length ? config.color_stops : this._defaultStops(config);
  }

  /** Umbrales por defecto según la unidad del sensor elegido. */
  _defaultStops(config) {
    const st = this._hass && this._hass.states[config.entity];
    return ColorScale.defaultStops(st && st.attributes.unit_of_measurement);
  }

  /** Esquema del formulario (los colores van en una sección desplegable). */
  _schema() {
    const stops = this._stops(this._config);
    const colorFields = [];
    stops.forEach((_, i) => {
      colorFields.push({ name: `temp_${i}`, selector: { number: { mode: 'box', step: 0.5 } } });
      colorFields.push({ name: `color_${i}`, selector: { color_rgb: {} } });
    });
    colorFields.push({ name: 'humidity_color', selector: { color_rgb: {} } });
    colorFields.push({ name: 'battery_color', selector: { color_rgb: {} } });
    return [
      { name: 'entity', required: true, selector: { entity: { domain: 'sensor', device_class: 'temperature' } } },
      { name: 'name', selector: { text: {} } },
      { name: 'humidity', selector: { entity: { domain: 'sensor', device_class: 'humidity' } } },
      { name: 'battery', selector: { entity: { domain: 'sensor', device_class: 'battery' } } },
      {
        type: 'grid', name: '', schema: [
          { name: 'hours', selector: { number: { min: 1, max: 720, mode: 'box' } } },
          { name: 'decimals', selector: { number: { min: 0, max: TPC_CONFIG.maxDecimals, mode: 'box' } } },
          { name: 'info_width', selector: { number: { min: 60, max: 300, mode: 'box' } } },
          { name: 'graph_height', selector: { number: { min: 20, max: 300, mode: 'box' } } },
        ],
      },
      {
        type: 'grid', name: '', schema: [
          { name: 'show_graph', selector: { boolean: {} } },
          { name: 'show_minmax', selector: { boolean: {} } },
          { name: 'show_humidity', selector: { boolean: {} } },
          { name: 'show_battery', selector: { boolean: {} } },
          { name: 'show_current_dot', selector: { boolean: {} } },
          { name: 'area_fade', selector: { boolean: {} } },
          { name: 'meta_colors', selector: { boolean: {} } },
        ],
      },
      { type: 'expandable', name: '', title: tpcT(this._hass, 'colors'), schema: [{ type: 'grid', name: '', schema: colorFields }] },
    ];
  }

  /** Convierte la configuración (color_stops) a campos planos del formulario. */
  _toForm(config) {
    const data = { ...TPC_CONFIG.defaults, ...config };
    this._stops(config).forEach((s, i) => {
      // Si el usuario lo ha vaciado, sigue vacío: rellenarlo mezclaría el valor anterior con lo que escribe
      data[`temp_${i}`] = this._emptyTemps.get(i) === s.temp ? undefined : s.temp;
      data[`color_${i}`] = this._toPicker(s.color);
    });
    data.humidity_color = this._toPicker(data.humidity_color);
    data.battery_color = this._toPicker(data.battery_color);
    delete data.color_stops;
    return data;
  }

  /** Color para el selector RGB; los que no son hex ni RGB (p. ej. con nombre) quedan vacíos. */
  _toPicker(c) {
    return ColorScale.isHex(c) ? ColorScale._rgb(ColorScale.toHex(c)) : undefined;
  }

  /** Convierte los campos planos del formulario de nuevo a configuración, sin añadir valores por defecto. */
  _fromForm(value) {
    const out = { ...value };
    const orig = this._config;
    // Un campo vaciado conserva el valor anterior en la configuración para no perder el umbral
    const stops = this._stops(orig).map((s, i) => {
      const typed = out[`temp_${i}`];
      const empty = typed === undefined || typed === null || typed === '';
      const temp = Number(empty ? s.temp : typed);
      if (empty) this._emptyTemps.set(i, temp);
      else this._emptyTemps.delete(i);
      const color = out[`color_${i}`];
      delete out[`temp_${i}`];
      delete out[`color_${i}`];
      return { temp, color: ColorScale.toHex(color || s.color) };
    });
    ['humidity_color', 'battery_color'].forEach((k) => {
      if (out[k]) out[k] = ColorScale.toHex(out[k]);
      else if (k in orig) out[k] = orig[k];
    });
    Object.entries(TPC_CONFIG.defaults).forEach(([k, v]) => { if (!(k in orig) && out[k] === v) delete out[k]; });
    if (orig.color_stops || JSON.stringify(stops) !== JSON.stringify(this._defaultStops(orig))) out.color_stops = stops;
    return out;
  }

  _draw() {
    if (!this._config || !this._hass) return;
    if (!this._form) {
      this._form = document.createElement('ha-form');
      this._form.computeLabel = (s) => {
        const m = /^(temp|color)_(\d+)$/.exec(s.name);
        return m ? `${tpcT(this._hass, m[1])} ${Number(m[2]) + 1}` : tpcT(this._hass, s.name);
      };
      this._form.addEventListener('value-changed', (ev) => {
        this.dispatchEvent(new CustomEvent('config-changed', {
          detail: { config: this._fromForm(ev.detail.value) }, bubbles: true, composed: true,
        }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = this._toForm(this._config);
  }
}
