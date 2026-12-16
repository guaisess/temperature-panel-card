/** Escapa texto antes de insertarlo en el HTML de la tarjeta. */
const tpcEsc = (v) => String(v).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * Tarjeta principal: lee configuración y estados, pide histórico y pinta el resultado.
 * Versión: 2026.12.3
 */
class TemperaturePanelCard extends HTMLElement {
  static getConfigElement() { return document.createElement(TPC_CONFIG.editorTag); }

  static getStubConfig(hass) {
    const e = Object.keys(hass.states).find(
      (k) => k.startsWith('sensor.') && hass.states[k].attributes.device_class === 'temperature'
    );
    return { entity: e || 'sensor.temperatura' };
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._history = new HistoryService();
    this._points = null;
    this._loading = false;
    this._nextFetch = 0; // momento (ms) a partir del cual se vuelve a pedir el histórico
    this._uid = Math.random().toString(36).slice(2, 8);
  }

  /** Valida y combina la configuración con los valores por defecto. */
  setConfig(config) {
    if (!config || !config.entity) throw new Error(tpcT(this._hass, 'entity_required'));
    // Los campos vacíos (p. ej. borrados en el editor) toman el valor por defecto
    const set = Object.fromEntries(Object.entries(config).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    const stops = set.color_stops && set.color_stops.length ? set.color_stops : null;
    const bad = stops && stops.find((s) => !ColorScale.isHex(s.color));
    if (bad) throw new Error(`${tpcT(this._hass, 'bad_color')}: ${bad.color}`);
    this._config = { ...TPC_CONFIG.defaults, ...set };
    // Las opciones numéricas acaban en el HTML: lo que no sea un número toma el valor por defecto
    for (const [k, def] of Object.entries(TPC_CONFIG.defaults)) {
      if (typeof def !== 'number') continue;
      const n = Number(this._config[k]);
      this._config[k] = Number.isFinite(n) ? n : def;
    }
    this._config.refresh_minutes = Math.max(TPC_CONFIG.minRefreshMinutes, this._config.refresh_minutes);
    this._config.decimals = Math.min(TPC_CONFIG.maxDecimals, Math.max(0, this._config.decimals));
    this._stops = stops;
    this._points = null;
    this._nextFetch = 0;
    this._render();
  }

  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    this._maybeFetch();
    // HA entrega un hass nuevo con cada cambio de cualquier entidad: solo se redibuja si afecta a esta tarjeta
    if (this._needsRender(prev, hass)) this._render();
  }

  /** Indica si han cambiado el idioma o alguna de las entidades que muestra la tarjeta. */
  _needsRender(prev, hass) {
    if (!prev || prev.language !== hass.language) return true;
    const c = this._config;
    return !c || [c.entity, c.humidity, c.battery].some((id) => id && prev.states[id] !== hass.states[id]);
  }

  getCardSize() { return 2; }

  /** Pide el histórico si procede (sin solapar peticiones). */
  async _maybeFetch() {
    const c = this._config;
    if (!c || !c.show_graph || this._loading) return;
    if (this._points && Date.now() < this._nextFetch) return;
    this._loading = true;
    let points;
    let wait = c.refresh_minutes;
    try {
      points = await this._history.get(this._hass, c.entity, c.hours, c.refresh_minutes);
    } catch (e) {
      points = this._points || []; // un fallo no borra los datos que ya había
      wait = TPC_CONFIG.minRefreshMinutes;
      console.warn(`${TPC_CONFIG.cardTag}: no se pudo leer el histórico de ${c.entity}`, e);
    }
    this._loading = false;
    // La configuración cambió mientras se esperaba: la respuesta ya no vale
    if (c !== this._config) return this._maybeFetch();
    this._points = points;
    this._nextFetch = Date.now() + wait * 60000;
    this._render();
  }

  /** Formatea un número con los decimales y el idioma de HA. */
  _fmt(v, dec) {
    const lang = (this._hass && this._hass.language) || 'es';
    // toFixed + 0: evita mostrar «-0,0»
    return (Number(Number(v).toFixed(dec)) + 0).toLocaleString(lang, { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }

  /** Construye los datos secundarios: humedad, batería. */
  _metaBase() {
    const c = this._config;
    const h = this._hass;
    const meta = [];
    const hum = c.humidity && h.states[c.humidity];
    if (c.show_humidity && hum && !isNaN(parseFloat(hum.state))) {
      const st = c.meta_colors ? ` style="color:${tpcEsc(ColorScale.toHex(c.humidity_color))}"` : '';
      meta.push(`<span><ha-icon icon="mdi:water-percent"${st}></ha-icon>${this._fmt(hum.state, 0)} ${tpcEsc(hum.attributes.unit_of_measurement || '%')}</span>`);
    }
    const bat = c.battery && h.states[c.battery];
    if (c.show_battery && bat && !isNaN(parseFloat(bat.state))) {
      const low = parseFloat(bat.state) <= c.battery_low;
      const st = c.meta_colors && !low ? ` style="color:${tpcEsc(ColorScale.toHex(c.battery_color))}"` : '';
      meta.push(`<span class="${low ? 'low' : ''}"><ha-icon icon="mdi:${low ? 'battery-alert' : 'battery'}"${st}></ha-icon>${this._fmt(bat.state, 0)}%</span>`);
    }
    return meta;
  }

  _render() {
    const c = this._config;
    const h = this._hass;
    if (!c || !h) return;
    const st = h.states[c.entity];
    if (!st) {
      this.shadowRoot.innerHTML = `<style>${TPC_STYLES}</style><ha-card><div class="msg">${tpcT(h, 'no_entity')}: ${tpcEsc(c.entity)}</div></ha-card>`;
      return;
    }
    const cur = parseFloat(st.state);
    const unit = st.attributes.unit_of_measurement || '°C';
    const name = c.name || st.attributes.friendly_name || c.entity;
    const off = isNaN(cur);
    const stateTxt = st.state === 'unavailable' ? tpcT(h, 'state_unavailable') : st.state === 'unknown' ? tpcT(h, 'state_unknown') : st.state;
    const scale = new ColorScale(this._stops || ColorScale.defaultStops(unit));
    const color = isNaN(cur) ? 'var(--primary-text-color)' : scale.colorAt(cur);
    const meta = this._metaBase();
    const range = [];

    let chart = '';
    const pts = this._points;
    if (c.show_graph) {
      chart = `<div class="chart" style="min-height:${c.graph_height}px"></div>`;
      const all = !pts || isNaN(cur) ? pts || [] : [...pts, { t: Date.now(), v: cur }];
      if (all.length > 1) {
        const mm = Stats.minMax(all);
        if (c.show_minmax) {
          range.push(`<span title="${tpcT(h, 'max')}"><ha-icon icon="mdi:arrow-up"></ha-icon>${this._fmt(mm.max, c.decimals)}°</span>`);
          range.push(`<span title="${tpcT(h, 'min')}"><ha-icon icon="mdi:arrow-down"></ha-icon>${this._fmt(mm.min, c.decimals)}°</span>`);
        }
        const r = new SparklineChart(scale, c).render(all, this._uid);
        const dot = c.show_current_dot && !off ? `<div class="dot" style="top:${r.lastY}%;background:${color}"></div>` : '';
        chart = `<div class="chart${off ? ' off' : ''}" style="min-height:${c.graph_height}px">${r.svg}${dot}</div>`;
      }
    }

    this.shadowRoot.innerHTML = `<style>${TPC_STYLES}</style>
      <ha-card><div class="row${c.show_graph ? '' : ' nograph'}" style="--tpc-info-w:${c.info_width}px">
        <div class="name">${tpcEsc(name)}</div>
        <div class="info">
          ${off
            ? `<div class="temp off" title="${tpcEsc(stateTxt)}">${tpcEsc(stateTxt)}</div>`
            : `<div class="temp" style="color:${color}">${this._fmt(cur, c.decimals)}<small>${tpcEsc(unit)}</small></div>`}
          ${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}
          ${range.length ? `<div class="meta">${range.join('')}</div>` : ''}
        </div>${chart}
      </div></ha-card>`;
  }
}
