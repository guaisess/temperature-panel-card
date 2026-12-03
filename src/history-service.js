/**
 * Servicio de histórico: consulta la API WebSocket de HA y cachea los resultados.
 * Versión: 2026.12.2
 */
class HistoryService {
  constructor() {
    this._cache = new Map(); // clave: entidad|horas -> {time, points}
  }

  /**
   * Obtiene puntos [{t:ms, v:número}] de la entidad en las últimas `hours` horas.
   * @param {object} hass objeto hass
   * @param {string} entityId entidad
   * @param {number} hours horas
   * @param {number} refreshMinutes minutos de validez de la caché
   */
  async get(hass, entityId, hours, refreshMinutes) {
    const key = `${entityId}|${hours}`;
    const hit = this._cache.get(key);
    if (hit && Date.now() - hit.time < refreshMinutes * 60000) return hit.points;

    const end = new Date();
    const start = new Date(end.getTime() - hours * 3600000);
    let points = [];
    if (hours >= TPC_CONFIG.statisticsFromHours) {
      // Si no hay estadísticas (sensor sin state_class) o fallan, se usa el histórico
      points = await this._statistics(hass, entityId, start, end).catch(() => []);
    }
    if (!points.length) points = await this._changes(hass, entityId, start, end);
    this._cache.set(key, { time: Date.now(), points });
    return points;
  }

  /** Estadísticas por hora del recorder: puntos [{t, v, min, max}]. */
  async _statistics(hass, entityId, start, end) {
    const res = await hass.callWS({
      type: 'recorder/statistics_during_period',
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      statistic_ids: [entityId],
      period: 'hour',
      types: ['mean', 'min', 'max'],
    });
    return ((res && res[entityId]) || [])
      .filter((r) => typeof r.mean === 'number')
      .map((r) => ({ t: (r.start + r.end) / 2, v: r.mean, min: r.min, max: r.max }));
  }

  /** Todos los cambios de estado del periodo: puntos [{t, v}]. */
  async _changes(hass, entityId, start, end) {
    const res = await hass.callWS({
      type: 'history/history_during_period',
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      entity_ids: [entityId],
      minimal_response: true,
      no_attributes: true,
      significant_changes_only: false,
    });
    const rows = (res && res[entityId]) || [];
    const points = [];
    for (const r of rows) {
      const v = parseFloat(r.s !== undefined ? r.s : r.state);
      const raw = r.lu !== undefined ? r.lu : (r.lc !== undefined ? r.lc : r.last_updated);
      // lu/lc vienen en segundos (epoch); last_updated en ISO
      const t = typeof raw === 'number' ? raw * 1000 : Date.parse(raw);
      if (!isNaN(v) && !isNaN(t)) points.push({ t, v });
    }
    return points;
  }
}
