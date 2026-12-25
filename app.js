(function (root, factory) {
    const core = typeof module === 'object' && module.exports
        ? require('./fuelier-core.js')
        : root.FuelierCore;

    const api = factory(core);
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.FuelierApp = api;
        if (typeof document !== 'undefined') {
            document.addEventListener('DOMContentLoaded', () => api.initFuelierApp());
        }
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (Core) {
    'use strict';

    const DEFAULT_RESULTS_LIMIT = 30;
    const DEFAULT_MAP_LIMIT = 200;
    const SELECT_OPTION_ICONS = {
        all: '⛽',
        gasolina: '🟢',
        diesel: '🟡'
    };

    const translations = {
        es: {
            pageTitle: 'Fuelier — Encuentra tu gasolinera ideal',
            subtitle: 'Encuentra tu gasolinera ideal',
            'btn-location': '📍 Buscar cerca de mi ubicación',
            filtersAriaLabel: 'Filtros de búsqueda',
            langSwitcherAriaLabel: 'Idioma',
            viewToggleAriaLabel: 'Vista de resultados',
            downloadProgressAriaLabel: 'Progreso de descarga',
            'label-fuel': '⛽ Combustible:',
            'label-distance': '📏 Distancia máxima (km):',
            'label-price': '💶 Precio máximo (€/l):',
            'label-sort': '↕️ Ordenar por:',
            'fuel-all': 'Cualquiera',
            'fuel-gasolina': 'Gasolina 95',
            'fuel-diesel': 'Diésel',
            'sort-price-asc': '💶 Precio: más baratas primero',
            'sort-price-desc': '💶 Precio: más caras primero',
            'sort-distance-asc': '📏 Distancia: más cercanas primero',
            'sort-distance-desc': '📏 Distancia: más lejanas primero',
            'btn-view-grid': '⊞ Cuadrícula',
            'btn-view-list': '☰ Lista',
            'btn-view-map': '🗺️ Mapa',
            viewGridTitle: 'Vista cuadrícula',
            viewListTitle: 'Vista lista',
            viewMapTitle: 'Vista mapa',
            mapSectionAriaLabel: 'Mapa de gasolineras',
            mapCanvasAriaLabel: 'Mapa interactivo de gasolineras',
            mapLoadError: '❌ No se pudo cargar el mapa. Comprueba tu conexión o utiliza la vista Lista o Cuadrícula.',
            mapUserLocation: 'Tu ubicación',
            statusNoGeolocation: '❌ Tu navegador no soporta la geolocalización.',
            statusGettingLocation: '📍 Obteniendo tu ubicación...',
            statusStartingDownload: '📡 Iniciando descarga de gasolineras...',
            statusFallbackDownload: '⚠️ El servicio en tiempo real no devolvió datos; consultando último histórico oficial...',
            statusDownloading: (percent, loadedMB, totalMB) => totalMB > 0
                ? `📡 Descargando datos: ${percent}% (${loadedMB} MB de ${totalMB} MB)...`
                : `📡 Descargando datos: ${loadedMB} MB descargados...`,
            statusProcessing: '⚙️ Procesando e interpretando datos descargados...',
            statusCalculating: '⚙️ Procesando coordenadas y calculando distancias...',
            statusSuccess: '✅ Resultados actualizados. Puedes usar los filtros.',
            statusSuccessHistorical: (dateLabel) => dateLabel
                ? `⚠️ Servicio en vivo sin datos; mostrando último histórico oficial (${dateLabel}).`
                : '⚠️ Servicio en vivo sin datos; mostrando último histórico oficial.',
            statusError: '❌ No se pudieron cargar los datos. Comprueba tu conexión o inténtalo de nuevo más tarde.',
            statusErrorTimeout: '⏱️ La consulta al Ministerio tardó demasiado. Inténtalo de nuevo.',
            statusErrorEmpty: '⚠️ La API del Ministerio no devolvió gasolineras disponibles en este momento.',
            statusErrorInvalid: '❌ Los datos recibidos del servicio oficial no tienen el formato esperado.',
            statusGeoError: '❌ Error al obtener tu ubicación.',
            statusGeoDenied: '❌ Permiso de ubicación denegado. Habilita la ubicación en tu navegador e inténtalo de nuevo.',
            statusGeoUnavailable: '❌ No se pudo determinar tu ubicación actual.',
            statusGeoTimeout: '⏱️ Tiempo de espera agotado al obtener tu ubicación. Inténtalo de nuevo.',
            noStationsFound: 'No se han encontrado gasolineras con estos filtros.',
            notAvailable: 'No disponible',
            unknownStation: 'Estación sin rótulo',
            kilometers: 'kilómetros',
            navGoogleMaps: 'Navegar con Google Maps',
            navWaze: 'Navegar con Waze',
            navAppleMaps: 'Navegar con Apple Maps',
            gasolina95Label: 'Gasolina 95:',
            dieselLabel: 'Diésel:'
        },
        en: {
            pageTitle: 'Fuelier — Find your ideal gas station',
            subtitle: 'Find your ideal gas station',
            'btn-location': '📍 Find near my location',
            filtersAriaLabel: 'Search filters',
            langSwitcherAriaLabel: 'Language',
            viewToggleAriaLabel: 'Results layout',
            downloadProgressAriaLabel: 'Download progress',
            'label-fuel': '⛽ Fuel Type:',
            'label-distance': '📏 Max Distance (km):',
            'label-price': '💶 Max Price (€/l):',
            'label-sort': '↕️ Sort by:',
            'fuel-all': 'Any',
            'fuel-gasolina': 'Gasoline 95',
            'fuel-diesel': 'Diesel',
            'sort-price-asc': '💶 Price: cheapest first',
            'sort-price-desc': '💶 Price: most expensive first',
            'sort-distance-asc': '📏 Distance: closest first',
            'sort-distance-desc': '📏 Distance: farthest first',
            'btn-view-grid': '⊞ Grid',
            'btn-view-list': '☰ List',
            'btn-view-map': '🗺️ Map',
            viewGridTitle: 'Grid view',
            viewListTitle: 'List view',
            viewMapTitle: 'Map view',
            mapSectionAriaLabel: 'Gas stations map',
            mapCanvasAriaLabel: 'Interactive gas stations map',
            mapLoadError: '❌ Could not load the map. Check your connection or switch to List or Grid view.',
            mapUserLocation: 'Your location',
            statusNoGeolocation: '❌ Your browser does not support geolocation.',
            statusGettingLocation: '📍 Obtaining your location...',
            statusStartingDownload: '📡 Starting download of gas stations...',
            statusFallbackDownload: '⚠️ Live feed unavailable; loading latest official historical snapshot...',
            statusDownloading: (percent, loadedMB, totalMB) => totalMB > 0
                ? `📡 Downloading data: ${percent}% (${loadedMB} MB of ${totalMB} MB)...`
                : `📡 Downloading data: ${loadedMB} MB downloaded...`,
            statusProcessing: '⚙️ Processing and parsing downloaded data...',
            statusCalculating: '⚙️ Processing coordinates and calculating distances...',
            statusSuccess: '✅ Results updated. You can use the filters.',
            statusSuccessHistorical: (dateLabel) => dateLabel
                ? `⚠️ Live feed returned no stations; showing latest official snapshot (${dateLabel}).`
                : '⚠️ Live feed returned no stations; showing latest official snapshot.',
            statusError: '❌ Could not load the data. Check your connection or try again later.',
            statusErrorTimeout: '⏱️ The Ministry API request timed out. Please try again.',
            statusErrorEmpty: '⚠️ The Ministry API returned no available gas stations right now.',
            statusErrorInvalid: '❌ The data returned by the official service had an unexpected format.',
            statusGeoError: '❌ Error obtaining your location.',
            statusGeoDenied: '❌ Location permission denied. Enable location access in your browser and try again.',
            statusGeoUnavailable: '❌ Your current location could not be determined.',
            statusGeoTimeout: '⏱️ Location request timed out. Please try again.',
            noStationsFound: 'No gas stations found with these filters.',
            notAvailable: 'Not available',
            unknownStation: 'Unnamed station',
            kilometers: 'kilometers',
            navGoogleMaps: 'Navigate with Google Maps',
            navWaze: 'Navigate with Waze',
            navAppleMaps: 'Navigate with Apple Maps',
            gasolina95Label: 'Gasoline 95:',
            dieselLabel: 'Diesel:'
        }
    };

    /**
     * Detects mobile/tablet devices expected to carry integrated GNSS/GPS hardware.
     */
    function isMobileGpsDevice(nav = typeof navigator !== 'undefined' ? navigator : null, matchMediaFn = typeof window !== 'undefined' ? window.matchMedia.bind(window) : null) {
        if (!nav) return false;
        if (nav.userAgentData?.mobile === true) return true;
        if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(nav.userAgent || '')) {
            return true;
        }
        if (typeof matchMediaFn === 'function' && matchMediaFn('(pointer: coarse)').matches && (nav.maxTouchPoints ?? 0) > 0) {
            return true;
        }
        return false;
    }

    /**
     * Formats the active detected location summary with resolved locality and precision badge.
     */
    function formatLocationSummaryText(loc, locality, lang) {
        const prefix = lang === 'en' ? '📍 Location:' : '📍 Ubicación:';
        let placeLabel = '';
        if (loc?.label) {
            placeLabel = loc.label;
        } else if (locality?.municipio) {
            placeLabel = locality.provincia
                ? `${locality.municipio} (${locality.provincia})`
                : locality.municipio;
        } else if (loc?.city) {
            placeLabel = loc.region ? `${loc.city} (${loc.region})` : loc.city;
        } else if (Number.isFinite(loc?.lat) && Number.isFinite(loc?.lon)) {
            placeLabel = `${loc.lat.toFixed(4)}, ${loc.lon.toFixed(4)}`;
        }

        const formatAccuracy = (acc) => {
            if (!Number.isFinite(acc) || acc <= 0) return '';
            if (acc >= 1000) return ` (±${(acc / 1000).toFixed(1)} km)`;
            return ` (±${Math.round(acc)} m)`;
        };

        let sourceBadge = 'Manual';
        if (loc?.source === 'gps') {
            sourceBadge = `GPS${formatAccuracy(loc.accuracy)}`;
        } else if (loc?.source === 'browser') {
            const label = lang === 'en' ? 'Browser' : 'Navegador';
            sourceBadge = `${label}${formatAccuracy(loc.accuracy)}`;
        } else if (loc?.source === 'ip') {
            sourceBadge = lang === 'en' ? 'Public IP' : 'IP pública';
        }

        return `${prefix} ${placeLabel} · ${sourceBadge}`;
    }

    /**
     * Maps GeolocationPositionError codes to localized status message keys.
     */
    function classifyGeolocationError(error) {
        if (!error || typeof error.code !== 'number') return 'statusGeoError';
        if (error.code === 1) return 'statusGeoDenied';
        if (error.code === 2) return 'statusGeoUnavailable';
        if (error.code === 3) return 'statusGeoTimeout';
        return 'statusGeoError';
    }

    /**
     * Formats the results counter with proper singular/plural forms and truncation disclosure.
     */
    function formatResultsCountText(shownCount, totalCount, lang) {
        if (lang === 'en') {
            if (totalCount > shownCount) {
                return `Showing ${shownCount} of ${totalCount} gas stations`;
            }
            return totalCount === 1
                ? 'Found 1 gas station'
                : `Found ${totalCount} gas stations`;
        }

        if (totalCount > shownCount) {
            return `Mostrando ${shownCount} de ${totalCount} gasolineras`;
        }
        return totalCount === 1
            ? 'Se ha encontrado 1 gasolinera'
            : `Se han encontrado ${totalCount} gasolineras`;
    }

    function createPriceListItem(doc, labelText, price, lang, unavailableLabel, highlighted) {
        const li = doc.createElement('li');
        li.className = 'price-item';

        const labelSpan = doc.createElement('span');
        labelSpan.className = 'price-label';
        labelSpan.textContent = labelText;

        const valueSpan = doc.createElement('span');
        valueSpan.className = highlighted ? 'price-value price-value--highlighted' : 'price-value';
        valueSpan.textContent = Core.formatStationPrice(price, lang, unavailableLabel);

        li.append(labelSpan, ' ', valueSpan);
        return li;
    }

    function createNavAnchor(doc, { href, openInNewTab, className, title, iconSrc, iconAlt, onClick }) {
        const anchor = doc.createElement('a');
        anchor.className = `btn-nav ${className}`;
        anchor.setAttribute('href', href);
        if (openInNewTab) {
            anchor.setAttribute('target', '_blank');
            anchor.setAttribute('rel', 'noopener noreferrer');
        }
        anchor.setAttribute('title', title);
        anchor.setAttribute('aria-label', title);

        const img = doc.createElement('img');
        img.className = 'nav-icon';
        img.setAttribute('src', iconSrc);
        img.setAttribute('alt', '');
        img.setAttribute('width', '32');
        img.setAttribute('height', '32');
        if (iconAlt) {
            img.setAttribute('aria-hidden', 'true');
        }

        anchor.appendChild(img);
        if (typeof onClick === 'function') {
            anchor.addEventListener('click', onClick);
        }
        return anchor;
    }

    const DESKTOP_PLATFORM = {
        deviceType: 'desktop',
        isIOS: false,
        isAndroid: false,
        isMobile: false,
        isApplePlatform: false
    };

    /**
     * Classifies the active device as android, ios (including iPadOS desktop mode), or desktop PC.
     */
    function detectDevicePlatform(
        nav = typeof navigator !== 'undefined' ? navigator : null,
        win = typeof window !== 'undefined' ? window : null
    ) {
        if (!nav) return { ...DESKTOP_PLATFORM };
        const ua = nav.userAgent || '';
        const platformHint = nav.userAgentData?.platform || '';
        const isAndroid = /^android$/i.test(platformHint) || /Android/i.test(ua);
        const isIPadOSDesktopMode = !isAndroid && /Macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
        const isIOS = !isAndroid && ((/iPad|iPhone|iPod/i.test(ua) && !win?.MSStream) || isIPadOSDesktopMode);
        const isApplePlatform = isIOS || /Mac/i.test(platformHint) || /Macintosh/i.test(ua);
        const deviceType = isAndroid ? 'android' : (isIOS ? 'ios' : 'desktop');
        return {
            deviceType,
            isIOS,
            isAndroid,
            isMobile: isIOS || isAndroid,
            isApplePlatform
        };
    }

    /**
     * Returns navigation provider keys available on the detected platform.
     */
    function getAvailableNavProviders(platform = DESKTOP_PLATFORM) {
        if (platform?.isAndroid || platform?.deviceType === 'android') {
            return ['google', 'waze'];
        }
        return ['google', 'waze', 'apple'];
    }

    function resolveNavHref(providerKey, links, platform) {
        if (platform?.isAndroid || platform?.deviceType === 'android') {
            if (providerKey === 'google') return links.google.androidIntent;
            if (providerKey === 'waze') return links.waze.androidIntent;
        }
        if (platform?.isIOS || platform?.deviceType === 'ios') {
            if (providerKey === 'google') return links.google.ios;
            if (providerKey === 'waze') return links.waze.app;
            if (providerKey === 'apple') return links.apple.app;
        }
        return links[providerKey].web;
    }

    function createPriceListElement(doc, station, { lang, selectedFuel, labels }) {
        const priceList = doc.createElement('ul');
        priceList.className = 'price-list';

        if (station.price95 !== null && (selectedFuel === 'all' || selectedFuel === 'gasolina')) {
            priceList.appendChild(createPriceListItem(
                doc,
                labels.gasolina95Label,
                station.price95,
                lang,
                labels.notAvailable,
                selectedFuel === 'gasolina'
            ));
        }

        if (station.priceDiesel !== null && (selectedFuel === 'all' || selectedFuel === 'diesel')) {
            priceList.appendChild(createPriceListItem(
                doc,
                labels.dieselLabel,
                station.priceDiesel,
                lang,
                labels.notAvailable,
                selectedFuel === 'diesel'
            ));
        }

        return priceList;
    }

    /**
     * Builds the platform-aware navigation buttons container shared by cards and map popups.
     */
    function createNavButtonsElement(doc, station, { labels, platform = DESKTOP_PLATFORM, onNavigate }) {
        const navButtons = doc.createElement('div');
        navButtons.className = 'nav-buttons';

        const links = Core.buildNavigationLinks(station.lat, station.lon);
        const providerMeta = {
            google: {
                key: 'google',
                className: 'btn-nav-google',
                title: labels.navGoogleMaps,
                iconSrc: 'assets/google-maps.svg',
                iconAlt: 'Google Maps'
            },
            waze: {
                key: 'waze',
                className: 'btn-nav-waze',
                title: labels.navWaze,
                iconSrc: 'assets/waze.svg',
                iconAlt: 'Waze'
            },
            apple: {
                key: 'apple',
                className: 'btn-nav-apple',
                title: labels.navAppleMaps,
                iconSrc: 'assets/apple-maps.svg',
                iconAlt: 'Apple Maps'
            }
        };

        const openInNewTab = !platform.isMobile;
        for (const key of getAvailableNavProviders(platform)) {
            const provider = providerMeta[key];
            if (!provider) continue;
            navButtons.appendChild(createNavAnchor(doc, {
                ...provider,
                href: resolveNavHref(key, links, platform),
                openInNewTab,
                onClick: (event) => {
                    if (typeof onNavigate === 'function') {
                        onNavigate(provider.key, station, event);
                    }
                }
            }));
        }

        return navButtons;
    }

    /**
     * Builds a station card DOM element using safe text nodes only (never innerHTML).
     */
    function createStationCardElement(doc, station, { lang, selectedFuel, labels, platform = DESKTOP_PLATFORM, onNavigate }) {
        const card = doc.createElement('article');
        card.className = 'card';

        const infoDiv = doc.createElement('div');
        infoDiv.className = 'card-info';

        const titleEl = doc.createElement('h2');
        titleEl.textContent = station.name || labels.unknownStation || '';

        const distanceEl = doc.createElement('div');
        distanceEl.className = 'distance';
        distanceEl.textContent = `${station.distance.toFixed(2)} ${labels.kilometers}`;

        const addressEl = doc.createElement('p');
        addressEl.className = 'address';
        addressEl.textContent = station.address || '';

        infoDiv.append(titleEl, distanceEl, addressEl);

        const pricesDiv = doc.createElement('div');
        pricesDiv.className = 'card-prices';
        pricesDiv.appendChild(createPriceListElement(doc, station, { lang, selectedFuel, labels }));

        const navDiv = doc.createElement('div');
        navDiv.className = 'card-nav';
        navDiv.appendChild(createNavButtonsElement(doc, station, { labels, platform, onNavigate }));

        card.append(infoDiv, pricesDiv, navDiv);
        return card;
    }

    /**
     * Builds a station map popup DOM element using safe text nodes only (never innerHTML).
     */
    function createStationPopupElement(doc, station, { lang, selectedFuel, labels, platform = DESKTOP_PLATFORM, onNavigate }) {
        const popup = doc.createElement('div');
        popup.className = 'map-popup';

        const titleEl = doc.createElement('h3');
        titleEl.className = 'map-popup-title';
        titleEl.textContent = station.name || labels.unknownStation || '';

        const distanceEl = doc.createElement('div');
        distanceEl.className = 'distance';
        distanceEl.textContent = `${station.distance.toFixed(2)} ${labels.kilometers}`;

        const addressEl = doc.createElement('p');
        addressEl.className = 'address';
        addressEl.textContent = station.address || '';

        const priceList = createPriceListElement(doc, station, { lang, selectedFuel, labels });
        const navButtons = createNavButtonsElement(doc, station, { labels, platform, onNavigate });

        popup.append(titleEl, distanceEl, addressEl, priceList, navButtons);
        return popup;
    }

    /**
     * Builds a safe DOM element for a station price pill rendered inside a Leaflet DivIcon.
     */
    function createMarkerPinElement(doc, priceLabel, { isCheapest = false, ariaLabel = '' } = {}) {
        const pin = doc.createElement('div');
        pin.className = isCheapest ? 'map-price-pin map-price-pin--cheapest' : 'map-price-pin';
        pin.textContent = priceLabel;
        if (ariaLabel) {
            pin.setAttribute('aria-label', ariaLabel);
        }
        return pin;
    }

    /**
     * Builds an accessible DOM element for the user location marker inside a Leaflet DivIcon.
     */
    function createUserMarkerPinElement(doc, label) {
        const pin = doc.createElement('div');
        pin.className = 'user-location-pin';
        pin.setAttribute('role', 'img');
        if (label) {
            pin.setAttribute('aria-label', label);
        }
        return pin;
    }

    /**
     * Returns true only when Map view is active and its container is visibly laid out.
     */
    function shouldRunMapFrame(currentView, isSectionHidden) {
        return currentView === 'map' && !isSectionHidden;
    }

    /**
     * Determines the active view mode across viewport resizes while preserving map mode.
     */
    function resolveViewModeForResize(currentView, isMobileViewport, preferGrid) {
        if (currentView === 'map') return 'map';
        if (isMobileViewport) return 'list';
        return preferGrid ? 'grid' : 'list';
    }

    /**
     * Handles navigation anchor clicks without ever triggering a web fallback tab on mobile.
     */
    function handleNavigationClick(provider, station, event, options = {}) {
        const platform = options.platform || detectDevicePlatform();
        if (platform.isMobile) return;

        if (provider === 'apple' && platform.isApplePlatform) {
            const win = options.win || (typeof window !== 'undefined' ? window : null);
            if (!win) return;
            const links = Core.buildNavigationLinks(station.lat, station.lon);
            event.preventDefault();
            win.location.href = links.apple.app;
        }
    }

    function buildChevronSvg(doc) {
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = doc.createElementNS(svgNS, 'svg');
        svg.setAttribute('class', 'chevron');
        svg.setAttribute('viewBox', '0 0 20 20');
        svg.setAttribute('fill', 'currentColor');
        svg.setAttribute('aria-hidden', 'true');

        const path = doc.createElementNS(svgNS, 'path');
        path.setAttribute('fill-rule', 'evenodd');
        path.setAttribute('clip-rule', 'evenodd');
        path.setAttribute('d', 'M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z');
        svg.appendChild(path);
        return svg;
    }

    function createTriggerLabelContent(doc, value, text) {
        const icon = SELECT_OPTION_ICONS[value] || '';
        const span = doc.createElement('span');
        span.className = 'trigger-label';

        if (icon) {
            const iconSpan = doc.createElement('span');
            iconSpan.className = 'trigger-icon';
            iconSpan.setAttribute('aria-hidden', 'true');
            iconSpan.textContent = icon;
            span.append(iconSpan, ' ');
        }

        const textSpan = doc.createElement('span');
        textSpan.className = 'trigger-text';
        textSpan.textContent = text;
        span.appendChild(textSpan);
        return span;
    }

    function initFuelierApp() {
        const btnLocation = document.getElementById('btn-location');
        const locationBanner = document.getElementById('location-banner');
        const locationSummary = document.getElementById('location-summary');
        const statusMessage = document.getElementById('status-message');
        const downloadProgress = document.getElementById('download-progress');
        const resultsContainer = document.getElementById('results');
        const mapSection = document.getElementById('map-section');
        const stationsMapEl = document.getElementById('stations-map');
        const mapErrorEl = document.getElementById('map-error');
        const filtersSection = document.getElementById('filters');

        const fuelTypeSelect = document.getElementById('fuel-type');
        const maxDistanceInput = document.getElementById('max-distance');
        const maxPriceInput = document.getElementById('max-price');
        const sortBySelect = document.getElementById('sort-by');

        const resultsHeader = document.getElementById('results-header');
        const resultsCount = document.getElementById('results-count');
        const btnViewGrid = document.getElementById('btn-view-grid');
        const btnViewList = document.getElementById('btn-view-list');
        const btnViewMap = document.getElementById('btn-view-map');

        const btnLangEs = document.getElementById('btn-lang-es');
        const btnLangEn = document.getElementById('btn-lang-en');
        const langSwitcher = document.querySelector('.lang-switcher');
        const viewToggleGroup = document.querySelector('.view-toggle');

        if (!btnLocation || !statusMessage || !resultsContainer || !filtersSection) {
            return;
        }

        const mediaQuery = window.matchMedia('(max-width: 768px)');
        const stationCache = Core.createStationCache();
        const ipLocationCache = Core.createStationCache({ ttlMs: 5 * 60 * 1000 });
        let currentView = mediaQuery.matches ? 'list' : 'grid';
        let preferDesktopGrid = true;
        let currentLang = getPreferredLanguage();
        let allStations = [];
        let currentLocationState = null;
        let currentNearestLocality = null;
        let hasAttemptedSearch = false;
        let lastStatusState = null;
        let documentClickListenerBound = false;
        let leafletMap = null;
        let userLayer = null;
        let markersLayer = null;
        let lastMapBoundsKey = '';

        function getPreferredLanguage() {
            try {
                const savedLang = localStorage.getItem('fuelier-language');
                if (savedLang && translations[savedLang]) return savedLang;
            } catch {
                // Ignore storage restriction errors (e.g. private contexts).
            }

            const browserLang = navigator.language || navigator.userLanguage || 'es';
            return browserLang.toLowerCase().startsWith('en') ? 'en' : 'es';
        }

        function setStatus(key, { args = [], tone = 'neutral', liveMode = 'polite' } = {}) {
            lastStatusState = { key, args, tone, liveMode };
            const entry = translations[currentLang][key];
            const message = typeof entry === 'function' ? entry(...args) : (entry || '');

            statusMessage.setAttribute('aria-live', liveMode);
            statusMessage.className = tone === 'neutral' ? 'status' : `status status--${tone}`;
            statusMessage.textContent = message;
        }

        function hideProgress() {
            if (!downloadProgress) return;
            downloadProgress.classList.add('hidden');
            downloadProgress.value = 0;
        }

        function showProgress(percent, hasKnownTotal) {
            if (!downloadProgress) return;
            downloadProgress.classList.remove('hidden');
            if (hasKnownTotal) {
                downloadProgress.value = percent;
            } else {
                downloadProgress.removeAttribute('value');
            }
        }

        function setLanguage(lang) {
            if (!translations[lang]) return;
            currentLang = lang;
            try {
                localStorage.setItem('fuelier-language', lang);
            } catch {
                // Ignore storage restriction errors.
            }

            const dict = translations[lang];
            document.documentElement.lang = lang;
            document.title = dict.pageTitle;

            filtersSection.setAttribute('aria-label', dict.filtersAriaLabel);
            if (langSwitcher) langSwitcher.setAttribute('aria-label', dict.langSwitcherAriaLabel);
            if (viewToggleGroup) viewToggleGroup.setAttribute('aria-label', dict.viewToggleAriaLabel);
            if (downloadProgress) downloadProgress.setAttribute('aria-label', dict.downloadProgressAriaLabel);
            if (mapSection) mapSection.setAttribute('aria-label', dict.mapSectionAriaLabel);
            if (stationsMapEl) stationsMapEl.setAttribute('aria-label', dict.mapCanvasAriaLabel);

            if (btnLangEs && btnLangEn) {
                btnLangEs.classList.toggle('active', lang === 'es');
                btnLangEn.classList.toggle('active', lang === 'en');
                btnLangEs.setAttribute('aria-pressed', String(lang === 'es'));
                btnLangEn.setAttribute('aria-pressed', String(lang === 'en'));
            }

            document.querySelectorAll('[data-i18n]').forEach((el) => {
                const key = el.getAttribute('data-i18n');
                const translation = dict[key];
                if (!translation) return;

                el.textContent = translation;
                if (el.id === 'btn-view-grid') {
                    el.title = dict.viewGridTitle;
                } else if (el.id === 'btn-view-list') {
                    el.title = dict.viewListTitle;
                } else if (el.id === 'btn-view-map') {
                    el.title = dict.viewMapTitle;
                }
            });

            refreshCustomSelects();

            if (lastStatusState) {
                setStatus(lastStatusState.key, lastStatusState);
            }

            if (currentLocationState) {
                renderLocationBanner();
            }

            if (hasAttemptedSearch) {
                applyFilters();
            }
        }

        function closeDropdowns(exceptContainer = null) {
            document.querySelectorAll('.custom-select-container').forEach((container) => {
                if (container === exceptContainer) return;
                container.classList.remove('active');
                const trigger = container.querySelector('.custom-select-trigger');
                if (trigger) trigger.setAttribute('aria-expanded', 'false');
            });
        }

        function refreshCustomSelects() {
            document.querySelectorAll('.custom-select-container').forEach((container) => {
                const select = container.querySelector('select');
                if (select) {
                    select.classList.remove('hidden-select');
                    select.removeAttribute('tabindex');
                    select.removeAttribute('aria-hidden');
                    container.parentNode.insertBefore(select, container);
                }
                container.remove();
            });
            setupCustomSelects();
        }

        function setupCustomSelects() {
            const selects = document.querySelectorAll('select.filter-input');

            selects.forEach((select) => {
                select.classList.add('hidden-select');
                select.setAttribute('tabindex', '-1');
                select.setAttribute('aria-hidden', 'true');

                const container = document.createElement('div');
                container.className = 'custom-select-container';
                select.parentNode.insertBefore(container, select);
                container.appendChild(select);

                const trigger = document.createElement('button');
                trigger.type = 'button';
                trigger.id = `trigger-${select.id}`;
                trigger.className = 'custom-select-trigger';
                trigger.setAttribute('aria-haspopup', 'listbox');
                trigger.setAttribute('aria-expanded', 'false');

                const listboxId = `listbox-${select.id}`;
                trigger.setAttribute('aria-controls', listboxId);

                const label = document.querySelector(`label[for="${select.id}"]`);
                if (label) {
                    if (!label.id) label.id = `label-for-${select.id}`;
                    trigger.setAttribute('aria-labelledby', `${label.id} ${trigger.id}`);
                    if (!label.dataset.customSelectBound) {
                        label.dataset.customSelectBound = 'true';
                        label.addEventListener('click', (event) => {
                            event.preventDefault();
                            const activeTrigger = document.getElementById(`trigger-${select.id}`);
                            if (activeTrigger) {
                                activeTrigger.focus();
                                activeTrigger.click();
                            }
                        });
                    }
                }

                const selectedOpt = select.options[select.selectedIndex] || select.options[0];
                const triggerLabel = createTriggerLabelContent(document, selectedOpt.value, selectedOpt.text);
                trigger.append(triggerLabel, buildChevronSvg(document));
                container.appendChild(trigger);

                const list = document.createElement('ul');
                list.id = listboxId;
                list.className = 'custom-options-list';
                list.setAttribute('role', 'listbox');
                if (label && label.id) {
                    list.setAttribute('aria-labelledby', label.id);
                }

                const optionElements = [];

                const syncVisualFromSelect = () => {
                    const currentOpt = select.options[select.selectedIndex] || select.options[0];
                    const nextLabel = createTriggerLabelContent(document, currentOpt.value, currentOpt.text);
                    const oldLabel = trigger.querySelector('.trigger-label');
                    if (oldLabel) oldLabel.replaceWith(nextLabel);

                    optionElements.forEach((li) => {
                        const isSelected = li.dataset.value === currentOpt.value;
                        li.classList.toggle('selected', isSelected);
                        li.setAttribute('aria-selected', String(isSelected));
                    });
                };

                const openList = (focusSelected = false) => {
                    closeDropdowns(container);
                    container.classList.add('active');
                    trigger.setAttribute('aria-expanded', 'true');
                    if (focusSelected) {
                        const activeOpt = list.querySelector('.custom-option.selected') || optionElements[0];
                        if (activeOpt) activeOpt.focus();
                    }
                };

                const closeList = (restoreFocus = false) => {
                    container.classList.remove('active');
                    trigger.setAttribute('aria-expanded', 'false');
                    if (restoreFocus) trigger.focus();
                };

                const commitSelection = (value) => {
                    if (select.value !== value) {
                        select.value = value;
                        select.dispatchEvent(new Event('change', { bubbles: true }));
                    } else {
                        syncVisualFromSelect();
                    }
                    closeList(true);
                };

                Array.from(select.options).forEach((opt, index) => {
                    const li = document.createElement('li');
                    li.className = 'custom-option';
                    li.setAttribute('role', 'option');
                    li.setAttribute('tabindex', '-1');
                    li.dataset.value = opt.value;
                    li.setAttribute('aria-selected', String(opt.selected));
                    if (opt.selected) li.classList.add('selected');

                    const optText = document.createElement('span');
                    optText.className = 'opt-text';
                    const icon = SELECT_OPTION_ICONS[opt.value] || '';
                    if (icon) {
                        const iconSpan = document.createElement('span');
                        iconSpan.className = 'opt-icon';
                        iconSpan.setAttribute('aria-hidden', 'true');
                        iconSpan.textContent = icon;
                        optText.append(iconSpan, ' ');
                    }
                    optText.append(opt.text);
                    li.appendChild(optText);

                    li.addEventListener('click', (event) => {
                        event.stopPropagation();
                        commitSelection(opt.value);
                    });

                    li.addEventListener('keydown', (event) => {
                        if (event.key === 'ArrowDown') {
                            event.preventDefault();
                            const next = optionElements[(index + 1) % optionElements.length];
                            next.focus();
                        } else if (event.key === 'ArrowUp') {
                            event.preventDefault();
                            const prev = optionElements[(index - 1 + optionElements.length) % optionElements.length];
                            prev.focus();
                        } else if (event.key === 'Home') {
                            event.preventDefault();
                            optionElements[0]?.focus();
                        } else if (event.key === 'End') {
                            event.preventDefault();
                            optionElements[optionElements.length - 1]?.focus();
                        } else if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            commitSelection(opt.value);
                        } else if (event.key === 'Escape') {
                            event.preventDefault();
                            closeList(true);
                        } else if (event.key === 'Tab') {
                            closeList(false);
                        }
                    });

                    optionElements.push(li);
                    list.appendChild(li);
                });

                container.appendChild(list);

                trigger.addEventListener('click', (event) => {
                    event.stopPropagation();
                    if (container.classList.contains('active')) {
                        closeList(false);
                    } else {
                        openList(false);
                    }
                });

                trigger.addEventListener('keydown', (event) => {
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        openList(true);
                    } else if (event.key === 'Escape' && container.classList.contains('active')) {
                        event.preventDefault();
                        closeList(true);
                    }
                });

                if (!select.dataset.syncBound) {
                    select.dataset.syncBound = 'true';
                    select.addEventListener('change', () => {
                        const containerRef = select.closest('.custom-select-container');
                        if (!containerRef) return;
                        const currentOpt = select.options[select.selectedIndex] || select.options[0];
                        const trig = containerRef.querySelector('.custom-select-trigger');
                        const oldLbl = trig?.querySelector('.trigger-label');
                        if (oldLbl && currentOpt) {
                            oldLbl.replaceWith(createTriggerLabelContent(document, currentOpt.value, currentOpt.text));
                        }
                        containerRef.querySelectorAll('.custom-option').forEach((item) => {
                            const selected = item.dataset.value === currentOpt?.value;
                            item.classList.toggle('selected', selected);
                            item.setAttribute('aria-selected', String(selected));
                        });
                    });
                }
            });

            if (!documentClickListenerBound) {
                documentClickListenerBound = true;
                document.addEventListener('click', () => closeDropdowns());
            }
        }

        function ensureMapInitialized() {
            if (!mapSection || !stationsMapEl) return null;
            if (typeof window.L === 'undefined' || !window.L || typeof window.L.map !== 'function') {
                if (mapErrorEl) {
                    mapErrorEl.textContent = translations[currentLang].mapLoadError;
                    mapErrorEl.classList.remove('hidden');
                }
                stationsMapEl.classList.add('hidden');
                return null;
            }

            if (mapErrorEl) mapErrorEl.classList.add('hidden');
            stationsMapEl.classList.remove('hidden');

            if (!leafletMap) {
                leafletMap = window.L.map(stationsMapEl, { zoomControl: false });
                window.L.control.zoom({ position: 'bottomleft' }).addTo(leafletMap);
                window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                    maxZoom: 19,
                    attribution: '&copy; OpenStreetMap contributors'
                }).addTo(leafletMap);
                userLayer = window.L.layerGroup().addTo(leafletMap);
                markersLayer = window.L.layerGroup().addTo(leafletMap);
            }

            return leafletMap;
        }

        function setViewMode(mode) {
            currentView = mode;
            const isGrid = mode === 'grid';
            const isList = mode === 'list';
            const isMap = mode === 'map';

            if (isGrid) preferDesktopGrid = true;
            if (isList && !mediaQuery.matches) preferDesktopGrid = false;

            if (btnViewGrid) {
                btnViewGrid.classList.toggle('active', isGrid);
                btnViewGrid.setAttribute('aria-pressed', String(isGrid));
            }
            if (btnViewList) {
                btnViewList.classList.toggle('active', isList);
                btnViewList.setAttribute('aria-pressed', String(isList));
            }
            if (btnViewMap) {
                btnViewMap.classList.toggle('active', isMap);
                btnViewMap.setAttribute('aria-pressed', String(isMap));
            }

            resultsContainer.classList.toggle('hidden', isMap);
            if (!isMap) {
                resultsContainer.className = isGrid ? 'results-grid' : 'results-list';
            }
            if (mapSection) {
                mapSection.classList.toggle('hidden', !isMap || !hasAttemptedSearch);
            }

            if (hasAttemptedSearch) {
                applyFilters();
            }

            if (isMap && leafletMap) {
                requestAnimationFrame(() => {
                    leafletMap.invalidateSize();
                });
            }
        }

        function updateViewForDevice() {
            const nextView = resolveViewModeForResize(currentView, mediaQuery.matches, preferDesktopGrid);
            setViewMode(nextView);
        }

        function readNumericFilter(input, fallbackValue) {
            const raw = input.value.trim();
            if (raw === '') return fallbackValue;
            const parsed = Number.parseFloat(raw);
            if (!Number.isFinite(parsed) || parsed < 0) return fallbackValue;
            return parsed;
        }

        function renderStations(stations, totalMatches) {
            if (stations.length === 0) {
                resultsHeader.classList.add('hidden');
                const emptyEl = document.createElement('p');
                emptyEl.className = 'empty-results';
                emptyEl.textContent = translations[currentLang].noStationsFound;
                resultsContainer.className = currentView === 'grid' ? 'results-grid' : 'results-list';
                resultsContainer.replaceChildren(emptyEl);
                return;
            }

            resultsHeader.classList.remove('hidden');
            resultsCount.textContent = formatResultsCountText(stations.length, totalMatches, currentLang);
            resultsContainer.className = currentView === 'grid' ? 'results-grid' : 'results-list';

            const labels = translations[currentLang];
            const selectedFuel = fuelTypeSelect.value;
            const platform = detectDevicePlatform();
            const cards = stations.map((station) => createStationCardElement(document, station, {
                lang: currentLang,
                selectedFuel,
                labels,
                platform,
                onNavigate: handleNavigationClick
            }));

            resultsContainer.replaceChildren(...cards);
        }

        function renderMap(stations, totalMatches, maxDistanceKm) {
            if (!mapSection) return;
            resultsHeader.classList.remove('hidden');
            resultsCount.textContent = formatResultsCountText(stations.length, totalMatches, currentLang);
            mapSection.classList.remove('hidden');

            const map = ensureMapInitialized();
            if (!map) return;

            userLayer.clearLayers();
            markersLayer.clearLayers();

            const labels = translations[currentLang];
            const selectedFuel = fuelTypeSelect.value;
            const platform = detectDevicePlatform();

            if (currentLocationState && Number.isFinite(currentLocationState.lat) && Number.isFinite(currentLocationState.lon)) {
                window.L.circle([currentLocationState.lat, currentLocationState.lon], {
                    radius: maxDistanceKm * 1000,
                    color: '#2563eb',
                    weight: 1.5,
                    opacity: 0.45,
                    fillColor: '#2563eb',
                    fillOpacity: 0.06,
                    interactive: false
                }).addTo(userLayer);

                const userPinEl = createUserMarkerPinElement(document, labels.mapUserLocation);
                const userIcon = window.L.divIcon({
                    className: 'user-location-marker',
                    html: userPinEl,
                    iconSize: [0, 0],
                    iconAnchor: [0, 0]
                });
                const userLabel = document.createElement('strong');
                userLabel.textContent = labels.mapUserLocation;
                const userMarker = window.L.marker([currentLocationState.lat, currentLocationState.lon], {
                    icon: userIcon,
                    title: labels.mapUserLocation,
                    zIndexOffset: 250
                }).bindPopup(userLabel).addTo(userLayer);
                userMarker.getElement?.()?.setAttribute('aria-label', labels.mapUserLocation);
            }

            let cheapestPrice = Infinity;
            const stationPrices = stations.map((station) => {
                const price = Core.getStationMarkerPrice(station, selectedFuel);
                if (price !== null && price < cheapestPrice) {
                    cheapestPrice = price;
                }
                return price;
            });

            stations.forEach((station, index) => {
                const price = stationPrices[index];
                const isCheapest = price !== null && price === cheapestPrice;
                const priceLabel = Core.formatMarkerPriceLabel(price, currentLang);
                const stationTitle = station.name || labels.unknownStation || '';
                const markerAriaLabel = `${stationTitle} — ${priceLabel}`;
                const pinEl = createMarkerPinElement(document, priceLabel, {
                    isCheapest,
                    ariaLabel: markerAriaLabel
                });
                const icon = window.L.divIcon({
                    className: 'map-price-marker',
                    html: pinEl,
                    iconSize: [0, 0],
                    iconAnchor: [0, 0],
                    popupAnchor: [0, -18]
                });

                const popupEl = createStationPopupElement(document, station, {
                    lang: currentLang,
                    selectedFuel,
                    labels,
                    platform,
                    onNavigate: handleNavigationClick
                });

                const stationMarker = window.L.marker([station.lat, station.lon], {
                    icon,
                    title: stationTitle,
                    zIndexOffset: isCheapest ? 600 : 0
                }).bindPopup(popupEl, {
                    maxWidth: 280,
                    autoPanPaddingTopLeft: [16, 16],
                    autoPanPaddingBottomRight: [16, 56]
                }).addTo(markersLayer);
                stationMarker.getElement?.()?.setAttribute('aria-label', markerAriaLabel);
            });

            const bounds = Core.computeMapBounds(currentLocationState, stations);
            const boundsKey = bounds
                ? `${maxDistanceKm}|${bounds.center[0].toFixed(4)},${bounds.center[1].toFixed(4)}|${bounds.points.length}|${bounds.points.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join(';')}`
                : '';

            requestAnimationFrame(() => {
                if (!shouldRunMapFrame(currentView, mapSection.classList.contains('hidden'))) {
                    return;
                }
                map.invalidateSize();
                if (!bounds || boundsKey === lastMapBoundsKey) return;
                lastMapBoundsKey = boundsKey;
                if (bounds.points.length > 1) {
                    map.fitBounds(window.L.latLngBounds(bounds.points), {
                        padding: [36, 36],
                        maxZoom: 15
                    });
                } else {
                    map.setView(bounds.center, 14);
                }
            });
        }

        function applyFilters() {
            const maxDistance = readNumericFilter(maxDistanceInput, 15);
            const limit = currentView === 'map' ? DEFAULT_MAP_LIMIT : DEFAULT_RESULTS_LIMIT;
            const { totalMatches, items } = Core.filterAndSortStations(allStations, {
                fuelType: fuelTypeSelect.value,
                maxDistance,
                maxPrice: readNumericFilter(maxPriceInput, 2.0),
                sortBy: sortBySelect.value,
                limit
            });

            if (currentView === 'map') {
                renderMap(items, totalMatches, maxDistance);
            } else {
                if (mapSection) mapSection.classList.add('hidden');
                resultsContainer.classList.remove('hidden');
                renderStations(items, totalMatches);
            }
        }

        function requestPosition(options) {
            return new Promise((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, reject, options);
            });
        }

        async function getBrowserPositionWithRetry() {
            if (!navigator.geolocation) {
                const unsupported = new Error('Geolocation not supported');
                unsupported.code = 2;
                throw unsupported;
            }

            try {
                // Force fresh reading (maximumAge: 0) so stale OS cache does not persist.
                return await requestPosition({
                    enableHighAccuracy: true,
                    timeout: 8000,
                    maximumAge: 0
                });
            } catch (firstErr) {
                if (firstErr && (firstErr.code === 2 || firstErr.code === 3)) {
                    return requestPosition({
                        enableHighAccuracy: false,
                        timeout: 8000,
                        maximumAge: 0
                    });
                }
                throw firstErr;
            }
        }

        function renderLocationBanner() {
            if (!locationBanner || !locationSummary || !currentLocationState) return;
            locationBanner.classList.remove('hidden');
            locationSummary.textContent = formatLocationSummaryText(
                currentLocationState,
                currentNearestLocality,
                currentLang
            );
        }

        async function ensureStationsPayload() {
            let payload = stationCache.get();
            if (payload) return payload;

            setStatus('statusStartingDownload', { tone: 'neutral', liveMode: 'polite' });
            payload = await Core.fetchStationsWithFallback({
                onProgress: ({ percent, loadedMB, totalMB }) => {
                    showProgress(percent, Number(totalMB) > 0);
                    setStatus('statusDownloading', {
                        args: [percent, loadedMB, totalMB],
                        tone: 'neutral',
                        liveMode: 'off'
                    });
                },
                onFallback: () => {
                    hideProgress();
                    setStatus('statusFallbackDownload', { tone: 'warning', liveMode: 'polite' });
                },
                onProcessing: () => {
                    hideProgress();
                    setStatus('statusProcessing', { tone: 'neutral', liveMode: 'off' });
                }
            });
            stationCache.set(payload);
            return payload;
        }

        function renderForResolvedLocation(payload, resolvedLocation) {
            setStatus('statusCalculating', { tone: 'neutral', liveMode: 'off' });
            currentLocationState = resolvedLocation;
            currentNearestLocality = Core.findNearestLocality(
                payload.rawStations,
                resolvedLocation.lat,
                resolvedLocation.lon
            );

            allStations = Core.normalizeStations(
                payload.rawStations,
                resolvedLocation.lat,
                resolvedLocation.lon
            );
            hasAttemptedSearch = true;
            filtersSection.classList.remove('hidden');
            renderLocationBanner();
            applyFilters();

            if (payload.source === 'historical') {
                setStatus('statusSuccessHistorical', {
                    args: [payload.dateLabel],
                    tone: 'warning',
                    liveMode: 'polite'
                });
            } else {
                setStatus('statusSuccess', { tone: 'success', liveMode: 'polite' });
            }
        }

        function handleStationFetchFailure(error) {
            console.error(error);
            const statusKey = error instanceof Core.StationFetchError
                ? ({
                    timeout: 'statusErrorTimeout',
                    empty: 'statusErrorEmpty',
                    'invalid-data': 'statusErrorInvalid'
                }[error.kind] || 'statusError')
                : 'statusError';

            setStatus(statusKey, { tone: 'error', liveMode: 'polite' });
        }

        async function getCachedPublicIpLocation() {
            const cached = ipLocationCache.get();
            if (cached) return cached;
            const fetched = await Core.fetchPublicIpLocation();
            if (fetched) ipLocationCache.set(fetched);
            return fetched;
        }

        async function getUserLocation() {
            btnLocation.disabled = true;
            setStatus('statusGettingLocation', { tone: 'neutral', liveMode: 'polite' });

            let resolvedLocation;
            try {
                resolvedLocation = await Core.resolveBestLocation({
                    isMobile: isMobileGpsDevice(),
                    getBrowserPosition: getBrowserPositionWithRetry,
                    fetchIpLocation: getCachedPublicIpLocation
                });
            } catch (geoError) {
                btnLocation.disabled = false;
                setStatus(classifyGeolocationError(geoError), { tone: 'error', liveMode: 'polite' });
                return;
            }

            try {
                const payload = await ensureStationsPayload();
                renderForResolvedLocation(payload, resolvedLocation);
            } catch (error) {
                handleStationFetchFailure(error);
            } finally {
                hideProgress();
                btnLocation.disabled = false;
            }
        }

        updateViewForDevice();
        mediaQuery.addEventListener('change', updateViewForDevice);

        btnLocation.addEventListener('click', getUserLocation);
        fuelTypeSelect.addEventListener('change', applyFilters);
        maxDistanceInput.addEventListener('input', applyFilters);
        maxPriceInput.addEventListener('input', applyFilters);
        sortBySelect.addEventListener('change', applyFilters);

        if (btnLangEs && btnLangEn) {
            btnLangEs.addEventListener('click', () => setLanguage('es'));
            btnLangEn.addEventListener('click', () => setLanguage('en'));
        }

        if (btnViewGrid && btnViewList) {
            btnViewGrid.addEventListener('click', () => {
                if (currentView !== 'grid') setViewMode('grid');
            });
            btnViewList.addEventListener('click', () => {
                if (currentView !== 'list') setViewMode('list');
            });
        }
        if (btnViewMap) {
            btnViewMap.addEventListener('click', () => {
                if (currentView !== 'map') setViewMode('map');
            });
        }

        setLanguage(currentLang);
    }

    return {
        DEFAULT_MAP_LIMIT,
        createStationCardElement,
        createNavButtonsElement,
        createStationPopupElement,
        createMarkerPinElement,
        createUserMarkerPinElement,
        shouldRunMapFrame,
        resolveViewModeForResize,
        classifyGeolocationError,
        formatResultsCountText,
        isMobileGpsDevice,
        detectDevicePlatform,
        getAvailableNavProviders,
        handleNavigationClick,
        formatLocationSummaryText,
        initFuelierApp
    };
}));
