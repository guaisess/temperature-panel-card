# Changelog

Formato de versión: `AAAA.MM.V`.

## 2026.12.4 — 2026-12-16
- Corregido en el editor: al vaciar la temperatura de un umbral ya no reaparece el valor anterior mientras se escribe el nuevo.

## 2026.12.3 — 2026-12-16
- Corregido: entre 96 y 119 horas la gráfica salía aplastada si había picos.
- Las opciones numéricas no válidas toman el valor por defecto (antes podían insertar HTML o impedir que se pintara la tarjeta); `decimals` se limita a 0-3.
- Si falla la petición del histórico, se reintenta al minuto y se avisa en la consola.
- Ya no se muestra «-0,0».
- Documentado que máx/mín requiere `show_graph`.
- Eliminada la lectura de formatos de histórico que Home Assistant no envía.

## 2026.12.2 — 2026-12-03
- Corregido: al cambiar de entidad u horas ya no se muestran datos de la petición anterior.
- Un sensor sin cambios en el periodo ya muestra gráfica y máx/mín.
- Un fallo al pedir el histórico ya no borra la gráfica.
- El editor ya no estropea los colores con nombre; en `color_stops` la tarjeta los rechaza con un aviso.
- Los campos vacíos toman el valor por defecto, `color_stops: []` ya no falla y `refresh_minutes` tiene un mínimo de 1.
- El punto actual coincide con el valor actual en series reducidas.
- Los umbrales por defecto se convierten en sensores en °F.
- Periodos de 96 h o más usan las estadísticas por hora (si el sensor las tiene).

## 2026.12.1 — 2026-12-03
- Rendimiento: la tarjeta solo se redibuja si cambian sus entidades (temperatura, humedad, batería) o el idioma.
- Corregida la versión mostrada en la consola.
- El editor visual respeta cualquier número de umbrales en `color_stops` y ya no guarda los valores por defecto.
- `humidity_color` / `battery_color` admiten RGB `[r,g,b]` en YAML.
- Los textos (nombre, unidades, estado) se escapan antes de insertarse en el HTML.
- Prueba automática (`npm test`).

## 2026.11.6 — 2026-11-14
- El relleno bajo la línea usa el degradado de color de la línea, más visible y con desvanecido hacia abajo (`area_opacity` 0.5 por defecto, `area_fade`).
- Imágenes de la documentación regeneradas con el diseño actual.

## 2026.11.5 — 2026-11-14
- Iconos de humedad y batería coloreados (`meta_colors`, `humidity_color`, `battery_color`), configurables en YAML y en el editor visual. La batería baja sigue en rojo.

## 2026.11.4 — 2026-11-14
- Estados `unknown`/`unavailable`: texto traducido ("No disponible"/"Desconocido") pequeño y atenuado, sin unidad ni solapes; gráfica atenuada y sin punto actual.

## 2026.11.3 — 2026-11-14
- Nuevo diseño: el nombre ocupa todo el ancho y la gráfica va debajo, hasta el borde inferior (respetando el padding).
- La gráfica empieza siempre en la misma posición, independientemente de la longitud del nombre (`info_width`).

## 2026.11.2 — 2026-11-12
- Temperatura en negrita; humedad y batería en una línea y máx/mín en otra.
- Colores parametrizables también desde el editor visual; `color_stops` admite hex o RGB.
- Imágenes ilustrativas en la documentación (`docs/images`).
- Eliminada la referencia a otros proyectos del README.

## 2026.11.1 — 2026-11-12
- Primera versión: diseño horizontal, gráfica con degradado por temperatura, humedad, batería, máx/mín del periodo, editor visual y YAML.
