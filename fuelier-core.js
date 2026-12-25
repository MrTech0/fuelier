(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.FuelierCore = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    const PRIMARY_API_URL = 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/';
    const HISTORICAL_API_BASE_URL = 'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/';
    const DEFAULT_FETCH_TIMEOUT_MS = 30000;
    const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000;
    const DEFAULT_IP_TIMEOUT_MS = 4500;
    const EARTH_RADIUS_KM = 6371;

    const IP_GEO_PROVIDERS = [
        {
            name: 'geojs.io',
            url: 'https://get.geojs.io/v1/ip/geo.json',
            parse(data) {
                if (!data) return null;
                const lat = Number.parseFloat(String(data.latitude ?? ''));
                const lon = Number.parseFloat(String(data.longitude ?? ''));
                if (!isValidLatLon(lat, lon)) return null;
                return {
                    lat,
                    lon,
                    city: typeof data.city === 'string' ? data.city.trim() : '',
                    region: typeof data.region === 'string' ? data.region.trim() : '',
                    countryCode: typeof data.country_code === 'string' ? data.country_code.trim().toUpperCase() : '',
                    provider: 'geojs.io'
                };
            }
        },
        {
            name: 'ipwho.is',
            url: 'https://ipwho.is/',
            parse(data) {
                if (!data || data.success !== true) return null;
                const lat = Number(data.latitude);
                const lon = Number(data.longitude);
                if (!isValidLatLon(lat, lon)) return null;
                return {
                    lat,
                    lon,
                    city: typeof data.city === 'string' ? data.city.trim() : '',
                    region: typeof data.region === 'string' ? data.region.trim() : '',
                    countryCode: typeof data.country_code === 'string' ? data.country_code.trim().toUpperCase() : '',
                    provider: 'ipwho.is'
                };
            }
        }
    ];

    function isValidLatLon(lat, lon) {
        return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    }

    /**
     * Error representing a categorized station fetch failure with chained cause.
     */
    class StationFetchError extends Error {
        constructor(kind, message, options) {
            super(message, options);
            this.name = 'StationFetchError';
            this.kind = kind;
        }
    }

    /**
     * Formats yesterday's calendar date in Europe/Madrid as DD-MM-YYYY for the Ministry historical API.
     */
    function buildHistoricalApiUrl(now = new Date()) {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'Europe/Madrid',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(now);

        const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
        // Subtract one calendar day in UTC to avoid DST 23h/25h boundary skew.
        const yesterdayUtc = new Date(Date.UTC(
            Number(byType.year),
            Number(byType.month) - 1,
            Number(byType.day) - 1
        ));

        const day = String(yesterdayUtc.getUTCDate()).padStart(2, '0');
        const month = String(yesterdayUtc.getUTCMonth() + 1).padStart(2, '0');
        const year = String(yesterdayUtc.getUTCFullYear());

        return `${HISTORICAL_API_BASE_URL}${day}-${month}-${year}`;
    }

    /**
     * Parses a Spanish/English numeric price string; returns null for missing, invalid, or negative values.
     */
    function parsePrice(priceStr) {
        if (typeof priceStr !== 'string') return null;
        const trimmed = priceStr.trim();
        if (!trimmed) return null;
        const parsed = Number.parseFloat(trimmed.replace(',', '.'));
        if (!Number.isFinite(parsed) || parsed < 0) return null;
        return parsed;
    }

    /**
     * Parses a coordinate string bounded by [-maxAbs, maxAbs]; returns null when invalid.
     */
    function parseCoordinate(coordStr, maxAbs) {
        if (typeof coordStr !== 'string') return null;
        const trimmed = coordStr.trim();
        if (!trimmed) return null;
        const parsed = Number.parseFloat(trimmed.replace(',', '.'));
        if (!Number.isFinite(parsed) || Math.abs(parsed) > maxAbs) return null;
        return parsed;
    }

    /**
     * Computes great-circle Haversine distance in kilometers.
     */
    function calculateDistance(lat1, lon1, lat2, lon2) {
        const toRad = Math.PI / 180;
        const dLat = (lat2 - lat1) * toRad;
        const dLon = (lon2 - lon1) * toRad;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return EARTH_RADIUS_KM * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    }

    /**
     * Normalizes raw Ministry station records into clean typed station objects with distance.
     */
    function normalizeStations(rawStations, userLat, userLon) {
        if (!Array.isArray(rawStations)) return [];

        const normalized = [];
        for (const station of rawStations) {
            if (!station || typeof station !== 'object') continue;

            const lat = parseCoordinate(station['Latitud'], 90);
            const lon = parseCoordinate(station['Longitud (WGS84)'], 180);
            if (lat === null || lon === null) continue;

            const distance = calculateDistance(userLat, userLon, lat, lon);
            if (!Number.isFinite(distance)) continue;

            normalized.push({
                id: typeof station['IDEESS'] === 'string' ? station['IDEESS'] : '',
                name: typeof station['Rótulo'] === 'string' ? station['Rótulo'].trim() : '',
                address: typeof station['Dirección'] === 'string' ? station['Dirección'].trim() : '',
                lat,
                lon,
                distance,
                price95: parsePrice(station['Precio Gasolina 95 E5']),
                priceDiesel: parsePrice(station['Precio Gasoleo A'])
            });
        }

        return normalized;
    }

    function getComparablePrice(station, fuelType) {
        if (fuelType === 'gasolina') {
            return station.price95 !== null ? station.price95 : Infinity;
        }
        if (fuelType === 'diesel') {
            return station.priceDiesel !== null ? station.priceDiesel : Infinity;
        }
        const available = [station.price95, station.priceDiesel].filter((p) => p !== null);
        return available.length > 0 ? Math.min(...available) : Infinity;
    }

    function matchesFuelFilter(station, fuelType, maxPrice) {
        const hasGas95 = station.price95 !== null && station.price95 <= maxPrice;
        const hasDiesel = station.priceDiesel !== null && station.priceDiesel <= maxPrice;

        if (fuelType === 'gasolina') return hasGas95;
        if (fuelType === 'diesel') return hasDiesel;
        return hasGas95 || hasDiesel;
    }

    function compareStations(a, b, fuelType, sortBy) {
        if (sortBy === 'distance-asc') return a.distance - b.distance;
        if (sortBy === 'distance-desc') return b.distance - a.distance;

        if (sortBy === 'price-asc' || sortBy === 'price-desc') {
            const priceA = getComparablePrice(a, fuelType);
            const priceB = getComparablePrice(b, fuelType);

            if (sortBy === 'price-asc') {
                if (priceA !== priceB) return priceA - priceB;
            } else {
                const realA = priceA === Infinity ? -Infinity : priceA;
                const realB = priceB === Infinity ? -Infinity : priceB;
                if (realA !== realB) return realB - realA;
            }
            return a.distance - b.distance;
        }

        return 0;
    }

    /**
     * Filters and sorts stations without mutating the source array, returning totalMatches and sliced items.
     */
    function filterAndSortStations(stations, options = {}) {
        const {
            fuelType = 'all',
            maxDistance: rawMaxDistance = 15,
            maxPrice: rawMaxPrice = 2.0,
            sortBy = 'price-asc',
            limit = 30
        } = options;

        const maxDistance = Number.isFinite(rawMaxDistance) && rawMaxDistance >= 0 ? rawMaxDistance : 15;
        const maxPrice = Number.isFinite(rawMaxPrice) && rawMaxPrice >= 0 ? rawMaxPrice : 2.0;

        const filtered = stations.filter(
            (station) => station.distance <= maxDistance && matchesFuelFilter(station, fuelType, maxPrice)
        );

        const sorted = filtered.toSorted((a, b) => compareStations(a, b, fuelType, sortBy));
        const safeLimit = Number.isInteger(limit) && limit > 0 ? limit : 30;

        return {
            totalMatches: sorted.length,
            items: sorted.slice(0, safeLimit)
        };
    }

    /**
     * Formats a fuel price per liter according to active UI language.
     */
    function formatStationPrice(price, lang, unavailableLabel) {
        if (price === null || !Number.isFinite(price)) return unavailableLabel;
        const fixed = price.toFixed(3);
        const formatted = lang === 'es' ? fixed.replace('.', ',') : fixed;
        return `${formatted}\u00A0€/l`;
    }

    /**
     * Returns the numeric price displayed on a station map marker for the selected fuel filter.
     */
    function getStationMarkerPrice(station, fuelType = 'all') {
        if (!station || typeof station !== 'object') return null;
        const price = getComparablePrice(station, fuelType);
        return Number.isFinite(price) ? price : null;
    }

    /**
     * Formats a compact price label for a map marker pin while preserving 0.
     */
    function formatMarkerPriceLabel(price, lang, fallbackLabel = '—') {
        if (price === null || !Number.isFinite(price)) return fallbackLabel;
        const fixed = price.toFixed(3);
        const formatted = lang === 'es' ? fixed.replace('.', ',') : fixed;
        return `${formatted}\u00A0€`;
    }

    /**
     * Builds validated map center and bounding points from user location and station markers.
     */
    function computeMapBounds(userLocation, stations) {
        const points = [];
        let userCenter = null;

        if (userLocation && isValidLatLon(userLocation.lat, userLocation.lon)) {
            userCenter = [userLocation.lat, userLocation.lon];
            points.push(userCenter);
        }

        if (Array.isArray(stations)) {
            for (const station of stations) {
                if (station && isValidLatLon(station.lat, station.lon)) {
                    points.push([station.lat, station.lon]);
                }
            }
        }

        if (points.length === 0) return null;
        return {
            center: userCenter || points[0],
            points
        };
    }

    /**
     * Builds encoded web URLs and mobile deep links for map navigation providers.
     */
    function buildNavigationLinks(lat, lon) {
        const coords = `${lat},${lon}`;
        const encodedCoords = encodeURIComponent(coords);
        return {
            google: {
                web: `https://www.google.com/maps/dir/?api=1&destination=${encodedCoords}`,
                ios: `comgooglemaps://?daddr=${coords}&directionsmode=driving`,
                android: `google.navigation:q=${coords}`,
                androidIntent: `intent://www.google.com/maps/dir/?api=1&destination=${encodedCoords}&travelmode=driving&dir_action=navigate#Intent;scheme=https;package=com.google.android.apps.maps;end`
            },
            waze: {
                web: `https://waze.com/ul?ll=${encodedCoords}&navigate=yes`,
                app: `waze://?ll=${coords}&navigate=yes`,
                androidIntent: `intent://waze.com/ul?ll=${encodedCoords}&navigate=yes#Intent;scheme=https;package=com.waze;end`
            },
            apple: {
                web: `https://maps.apple.com/?daddr=${encodedCoords}`,
                app: `maps://?daddr=${coords}`
            }
        };
    }

    function createRequestSignal(userSignal, timeoutMs) {
        const hasTimeout = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function';
        if (!hasTimeout) return userSignal;

        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        if (userSignal && typeof AbortSignal.any === 'function') {
            return AbortSignal.any([userSignal, timeoutSignal]);
        }
        return userSignal || timeoutSignal;
    }

    /**
     * Streams a JSON HTTP response using streaming UTF-8 decoding and reports bounded download progress.
     */
    async function readJsonResponseWithProgress(response, onProgress) {
        if (!response.body || typeof response.body.getReader !== 'function') {
            const text = await response.text();
            return JSON.parse(text);
        }

        const contentLengthHeader = response.headers?.get?.('content-length');
        const totalBytes = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : 0;
        const validTotalBytes = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : 0;

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let loadedBytes = 0;
        let text = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            loadedBytes += value.byteLength;
            text += decoder.decode(value, { stream: true });

            if (typeof onProgress === 'function') {
                const loadedMB = (loadedBytes / (1024 * 1024)).toFixed(2);
                const totalMB = validTotalBytes > 0 ? (validTotalBytes / (1024 * 1024)).toFixed(2) : 0;
                const rawPercent = validTotalBytes > 0 ? Math.round((loadedBytes / validTotalBytes) * 100) : 0;
                const percent = Math.min(100, Math.max(0, rawPercent));
                onProgress({ percent, loadedMB, totalMB });
            }
        }

        text += decoder.decode();
        return JSON.parse(text);
    }

    function classifyCaughtError(err) {
        if (err instanceof StationFetchError) return err;
        if (err && err.name === 'TimeoutError') {
            return new StationFetchError('timeout', 'La petición excedió el tiempo límite.', { cause: err });
        }
        if (err && err.name === 'AbortError') {
            return new StationFetchError('abort', 'La petición fue cancelada.', { cause: err });
        }
        if (err instanceof SyntaxError) {
            return new StationFetchError('invalid-data', 'La respuesta no contiene JSON válido.', { cause: err });
        }
        return new StationFetchError('network', err?.message || 'Error de red al descargar datos.', { cause: err });
    }

    async function fetchSingleEndpoint(url, { fetchFn, signal, timeoutMs, onProgress, onProcessing, source }) {
        try {
            const requestSignal = createRequestSignal(signal, timeoutMs);
            const response = await fetchFn(url, requestSignal ? { signal: requestSignal } : undefined);
            if (!response.ok) {
                throw new StationFetchError('network', `HTTP ${response.status}`);
            }

            const data = await readJsonResponseWithProgress(response, (progress) => {
                if (typeof onProgress === 'function') {
                    onProgress({ ...progress, source });
                }
            });

            if (typeof onProcessing === 'function') {
                onProcessing({ source });
            }

            if (!data || !Array.isArray(data.ListaEESSPrecio)) {
                throw new StationFetchError('invalid-data', 'El campo ListaEESSPrecio no está presente o no es un array.');
            }

            if (data.ListaEESSPrecio.length === 0) {
                throw new StationFetchError('empty', 'La API devolvió una lista vacía de gasolineras.');
            }

            return {
                source,
                dateLabel: typeof data.Fecha === 'string' ? data.Fecha : '',
                rawStations: data.ListaEESSPrecio
            };
        } catch (err) {
            throw classifyCaughtError(err);
        }
    }

    /**
     * Fetches stations from the live Ministry endpoint and falls back to yesterday's historical snapshot
     * if live fails or returns an empty dataset.
     */
    async function fetchStationsWithFallback(options = {}) {
        const {
            fetchFn = globalThis.fetch.bind(globalThis),
            signal,
            timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
            now = new Date(),
            onProgress,
            onProcessing,
            onFallback
        } = options;

        try {
            return await fetchSingleEndpoint(PRIMARY_API_URL, {
                fetchFn,
                signal,
                timeoutMs,
                onProgress,
                onProcessing,
                source: 'live'
            });
        } catch (primaryErr) {
            const typedPrimary = classifyCaughtError(primaryErr);
            if (typedPrimary.kind === 'timeout' || typedPrimary.kind === 'abort') {
                throw typedPrimary;
            }

            if (typeof onFallback === 'function') {
                onFallback(typedPrimary);
            }

            const fallbackUrl = buildHistoricalApiUrl(now);
            try {
                return await fetchSingleEndpoint(fallbackUrl, {
                    fetchFn,
                    signal,
                    timeoutMs,
                    onProgress,
                    onProcessing,
                    source: 'historical'
                });
            } catch (fallbackErr) {
                const typedFallback = classifyCaughtError(fallbackErr);
                if (typedPrimary.kind === 'empty' && typedFallback.kind === 'empty') {
                    throw typedFallback;
                }
                if (typedFallback.kind === 'timeout' || typedFallback.kind === 'abort') {
                    throw typedFallback;
                }
                if (typedPrimary.kind === 'invalid-data' && typedFallback.kind === 'invalid-data') {
                    throw typedFallback;
                }
                throw new StationFetchError(typedFallback.kind, typedFallback.message, { cause: typedFallback });
            }
        }
    }

    /**
     * Queries CORS-enabled public IP geolocation providers sequentially with timeout protection.
     */
    async function fetchPublicIpLocation({
        fetchFn = globalThis.fetch.bind(globalThis),
        timeoutMs = DEFAULT_IP_TIMEOUT_MS
    } = {}) {
        for (const provider of IP_GEO_PROVIDERS) {
            try {
                const signal = createRequestSignal(undefined, timeoutMs);
                const response = await fetchFn(provider.url, signal ? { signal } : undefined);
                if (!response.ok) continue;
                const json = await response.json();
                const parsed = provider.parse(json);
                if (parsed) return parsed;
            } catch {
                // Try the next public IP provider on network/timeout/parse failure.
            }
        }
        return null;
    }

    /**
     * Resolves coordinates automatically: GPS on mobile (with IP fallback), and smart
     * accuracy/mismatch correction using public Spanish IP geolocation on desktop PCs.
     */
    async function resolveBestLocation({
        isMobile,
        getBrowserPosition,
        fetchIpLocation,
        coarseDesktopAccuracyMeters = 500,
        mismatchThresholdKm = 50
    }) {
        if (isMobile) {
            try {
                const pos = await getBrowserPosition();
                const lat = pos?.coords?.latitude;
                const lon = pos?.coords?.longitude;
                if (isValidLatLon(lat, lon)) {
                    return {
                        source: 'gps',
                        lat,
                        lon,
                        accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
                        city: '',
                        region: ''
                    };
                }
            } catch (browserErr) {
                const ipLoc = typeof fetchIpLocation === 'function' ? await fetchIpLocation() : null;
                if (ipLoc) {
                    return {
                        source: 'ip',
                        ...ipLoc,
                        accuracy: null,
                        browserError: browserErr
                    };
                }
                throw browserErr;
            }
        }

        const [browserResult, ipResult] = await Promise.allSettled([
            getBrowserPosition(),
            typeof fetchIpLocation === 'function' ? fetchIpLocation() : Promise.resolve(null)
        ]);

        const ipLoc = ipResult.status === 'fulfilled' ? ipResult.value : null;

        if (browserResult.status === 'fulfilled') {
            const pos = browserResult.value;
            const lat = pos?.coords?.latitude;
            const lon = pos?.coords?.longitude;

            if (isValidLatLon(lat, lon)) {
                const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : Infinity;
                const isSpanishIp = ipLoc && (!ipLoc.countryCode || ipLoc.countryCode === 'ES');

                if (isSpanishIp) {
                    const distanceKm = calculateDistance(lat, lon, ipLoc.lat, ipLoc.lon);
                    // Desktop PCs have no GPS: replace coarse OS network fixes or regional BSSID mismatches.
                    if (accuracy > coarseDesktopAccuracyMeters || distanceKm > mismatchThresholdKm) {
                        return {
                            source: 'ip',
                            ...ipLoc,
                            accuracy: null
                        };
                    }
                }

                return {
                    source: 'browser',
                    lat,
                    lon,
                    accuracy: Number.isFinite(accuracy) ? accuracy : null,
                    city: '',
                    region: ''
                };
            }
        }

        if (ipLoc) {
            return {
                source: 'ip',
                ...ipLoc,
                accuracy: null,
                browserError: browserResult.status === 'rejected' ? browserResult.reason : null
            };
        }

        if (browserResult.status === 'rejected') {
            throw browserResult.reason;
        }
        throw new Error('Could not resolve location coordinates.');
    }

    /**
     * Finds the closest station's municipality and province to label arbitrary coordinates.
     */
    function findNearestLocality(rawStations, lat, lon, maxRadiusKm = 50) {
        if (!Array.isArray(rawStations) || !isValidLatLon(lat, lon)) return null;

        let best = null;
        let bestDist = Infinity;

        for (const station of rawStations) {
            if (!station || typeof station !== 'object') continue;
            const sLat = parseCoordinate(station['Latitud'], 90);
            const sLon = parseCoordinate(station['Longitud (WGS84)'], 180);
            if (sLat === null || sLon === null) continue;

            const dist = calculateDistance(lat, lon, sLat, sLon);
            if (dist < bestDist) {
                bestDist = dist;
                best = station;
            }
        }

        if (!best || bestDist > maxRadiusKm) return null;

        return {
            municipio: typeof best['Municipio'] === 'string' ? best['Municipio'].trim() : '',
            provincia: typeof best['Provincia'] === 'string' ? best['Provincia'].trim() : '',
            cp: typeof best['C.P.'] === 'string' ? best['C.P.'].trim() : '',
            distanceKm: bestDist
        };
    }

    /**
     * Creates a lightweight in-memory TTL cache for downloaded station payloads.
     */
    function createStationCache({ ttlMs = DEFAULT_CACHE_TTL_MS, nowFn = () => Date.now() } = {}) {
        let entry = null;
        return {
            get() {
                if (!entry) return null;
                if (nowFn() - entry.storedAt >= ttlMs) {
                    entry = null;
                    return null;
                }
                return entry.value;
            },
            set(value) {
                entry = {
                    storedAt: nowFn(),
                    value
                };
            },
            clear() {
                entry = null;
            }
        };
    }

    return {
        PRIMARY_API_URL,
        HISTORICAL_API_BASE_URL,
        DEFAULT_FETCH_TIMEOUT_MS,
        DEFAULT_CACHE_TTL_MS,
        StationFetchError,
        buildHistoricalApiUrl,
        parsePrice,
        parseCoordinate,
        calculateDistance,
        normalizeStations,
        filterAndSortStations,
        formatStationPrice,
        getStationMarkerPrice,
        formatMarkerPriceLabel,
        computeMapBounds,
        buildNavigationLinks,
        readJsonResponseWithProgress,
        fetchStationsWithFallback,
        createStationCache,
        fetchPublicIpLocation,
        resolveBestLocation,
        findNearestLocality
    };
}));
