# Fuelier — Vista de Mapa Interactiva

**Fecha:** 2026-12-25  
**Estado:** Pendiente de aprobación

## Intención y motivo
Permitir a los usuarios explorar visualmente en un mapa las gasolineras más cercanas a su posición actual, respetando los filtros activos, y consultar un resumen de precios (y navegación directa) al pulsar sobre cada marcador.

## Objetivos
- Añadir un modo de vista **Mapa** junto a **Cuadrícula** y **Lista** en `#results-header` (en escritorio: `Cuadrícula | Lista | Mapa`; en móvil `<= 768px`: `Lista | Mapa`).
- Mostrar la posición actual del usuario en el mapa y las gasolineras filtradas que encajen en los filtros actuales (combustible, distancia máxima, precio máximo y ordenación).
- Permitir pulsar en cualquier marcador para abrir un popup seguro con nombre, distancia, dirección, precios disponibles (Gasolina 95 / Diésel según filtro) y botones de navegación adaptados a la plataforma (Android: Google Maps y Waze con `intent://`; iPhone y PC: Google Maps, Waze y Apple Maps).
- Mantener soporte completo bilingüe (`es` / `en`), accesibilidad por teclado (`aria-pressed`, labels traducidos) y la arquitectura actual sin bundler ni claves de API.
- Proteger la carga de Leaflet con Subresource Integrity (`integrity="sha384-..."`), `crossorigin="anonymous"` y `referrerpolicy="no-referrer"`, manteniendo `<meta name="referrer" content="strict-origin-when-cross-origin">` en el documento para que las teselas de OpenStreetMap reciban la cabecera `Referer` exigida por su política de uso.

## No objetivos
- No añadir una segunda barra de búsqueda manual ni botones extra junto a `#btn-location`.
- No añadir clustering avanzado de librerías adicionales ni cálculo de rutas dentro de la propia web.
- No introducir bundler, `package.json` ni backend propio.
- No modificar `deploy-pages.yml` ni publicar `docs/` o `tests/` en GitHub Pages.

## Anti-objetivos
- Nunca inyectar datos de la API del Ministerio mediante `innerHTML` en marcadores ni popups (evitar XSS / violaciones de Trusted Types).
- No degradar la vista de tarjetas/lista ni bloquear la carga inicial si la librería del mapa tarda o falla al cargar.
- No congelar el navegador en móvil dibujando miles de pines a la vez si el usuario amplía el radio al máximo.

## Restricciones del proyecto
- Sitio estático desplegado en GitHub Pages desde `main` con scripts clásicos `defer` (`fuelier-core.js`, `app.js`).
- Política de un solo botón principal de búsqueda (`#btn-location`).
- Pruebas automatizadas con `node --test` sin dependencias externas.
- Código JS/DOM compatible con `tests/app-ui.test.js` y sin alertas CodeQL.

## Enfoques evaluados
1. **Leaflet 1.9.4 + OpenStreetMap desde CDN con SRI** *(elegido)*: ligero (~40 KB gzip), sin API key, sin bundler, funciona con `<link>`/`<script>` clásicos con `sha384-`, `crossorigin="anonymous"` y `referrerpolicy="no-referrer"`. Trade-off: depende de CDN externo para la librería y de `tile.openstreetmap.org` para el mapa base.
2. **Leaflet 1.9.4 autoalojado en `vendor/`**: elimina la dependencia del CDN para JS/CSS, pero añade ~150 KB de archivos de terceros al repo y exige mantener `vendor/` actualizado manualmente y añadirlo a `deploy-pages.yml`.
3. **MapLibre GL JS + teselas vectoriales**: renderizado vectorial más nítido, pero bundle mucho mayor (>250 KB gzip), exige WebGL y configuración de estilo externo; innecesario para pines con precios.

*(Google Maps JS API descartada por requerir clave de API y facturación en un sitio público sin backend.)*

## Diseño aprobado / propuestas por defecto
- **Vista y selector (`index.html`, `styles.css`, `app.js`):**
  - El botón `#btn-view-map` se añade a `.view-toggle` (`role="group"`).
  - En `<= 768px`, `.view-toggle` pasa a ser visible mostrando `#btn-view-list` y `#btn-view-map`, mientras `#btn-view-grid` se oculta solo en móvil.
  - Al cambiar de vista, se muestra `#map-section` (con `#stations-map` de altura responsive `clamp(380px, 65vh, 640px)`) o `#results`.
  - Si cambia el tamaño de ventana entre móvil y escritorio estando en modo `map`, se conserva la vista `map`.
- **Datos y límite de marcadores (`fuelier-core.js`, `app.js`):** *(decisión propuesta)*
  - `filterAndSortStations` se mantiene sin cambios incompatibles; la vista de mapa pide hasta `DEFAULT_MAP_LIMIT = 200` gasolineras filtradas para mostrar todo el entorno cercano sin colapsar el rendimiento si el radio es muy grande.
  - El contador `#results-count` refleja los resultados visibles en el modo activo (p. ej. `Mostrando 79 de 79` / `Mostrando 200 de 412` en mapa, o `Mostrando 30 de 79` en tarjetas).
- **Marcadores y popup seguro (`app.js`):** *(decisión propuesta)*
  - Inicialización perezosa (`ensureMapInitialized`): Leaflet se instancia la primera vez que el usuario activa la vista Mapa, evitando descargar teselas si solo usa Lista o Cuadrícula.
  - Cada vez que se actualiza la vista Mapa (búsqueda o cambio de filtros), se limpia la capa de marcadores, se pinta un marcador de posición del usuario (círculo/pin azul distinto) + un círculo sutil de radio (`maxDistance` km) opcional si es útil, y pines de gasolinera (`L.divIcon` con texto seguro mostrando el precio del combustible seleccionado o el menor disponible, destacando la más barata).
  - El popup se construye con un helper puro DOM (`createStationPopupElement`, reutilizando `createPriceListItem` y `createNavButtonsElement`, nunca `innerHTML`) y se pasa como nodo a `marker.bindPopup(node)`.
  - Se ejecuta `map.invalidateSize()` y `map.fitBounds(...)` (con `maxZoom` razonable) al mostrar el contenedor oculto o actualizar la ubicación.
- **Carga resiliente y seguridad (`index.html`, `app.js`):** *(decisión propuesta)*
  - Se añade `<meta name="referrer" content="strict-origin-when-cross-origin">` en `<head>`.
  - `leaflet.css` y `leaflet.js` (1.9.4) se cargan desde CDN con `integrity="sha384-..."`, `crossorigin="anonymous"` y `referrerpolicy="no-referrer"`.
  - Si `window.L` no está disponible al entrar en vista Mapa, `#map-section` muestra un mensaje de estado localizado indicando que el mapa no pudo cargarse sin romper Lista ni Cuadrícula.
  - Atribución visible obligatoria de OpenStreetMap (`© OpenStreetMap contributors`).
- **Tests (`tests/fuelier-core.test.js`, `tests/app-ui.test.js`):**
  - Helper puro para etiqueta de precio del marcador (`getStationMarkerPriceLabel`) y cálculo de límites/resumen de mapa, más prueba de `createStationPopupElement` verificando ausencia de `innerHTML`, renderizado de precios `0`, y botones filtrados por plataforma (Android = 2 con `intent://`, iOS/PC = 3).

## Qué queda a criterio de implementación
- Proveedor de CDN exacto (jsDelivr vs unpkg) verificando los hashes `sha384-` desde la publicación oficial `leaflet@1.9.4`.
- Colores concretos y sombras de las píldoras de precio en el mapa integrados con las variables CSS existentes (`--primary-color`, etc.).
- Lógica exacta de `fitBounds` cuando solo hay 1 gasolinera o 0 resultados (centrar en la ubicación del usuario).
