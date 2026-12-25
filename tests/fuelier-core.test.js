'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    PRIMARY_API_URL,
    HISTORICAL_API_BASE_URL,
    buildHistoricalApiUrl,
    parsePrice,
    parseCoordinate,
    calculateDistance,
    normalizeStations,
    filterAndSortStations,
    formatStationPrice,
    buildNavigationLinks,
    getStationMarkerPrice,
    formatMarkerPriceLabel,
    computeMapBounds,
    readJsonResponseWithProgress,
    fetchStationsWithFallback,
    StationFetchError,
    createStationCache,
    fetchPublicIpLocation,
    resolveBestLocation,
    findNearestLocality
} = require('../fuelier-core.js');

function makeRawStation(overrides = {}) {
    return {
        'C.P.': '28001',
        'Dirección': 'CALLE ALCALA, 10',
        'Horario': 'L-D: 24H',
        'Latitud': '40,416775',
        'Localidad': 'MADRID',
        'Longitud (WGS84)': '-3,703790',
        'Margen': 'D',
        'Municipio': 'Madrid',
        'Precio Adblue': '',
        'Precio Biodiesel': '',
        'Precio Gasoleo A': '1,519',
        'Precio Gasoleo B': '',
        'Precio Gasoleo Premium': '1,619',
        'Precio Gasolina 95 E10': '',
        'Precio Gasolina 95 E5': '1,459',
        'Precio Gasolina 98 E5': '1,609',
        'Provincia': 'MADRID',
        'Remisión': 'dm',
        'Rótulo': 'REPSOL',
        'Tipo Venta': 'P',
        'IDEESS': '1001',
        'IDMunicipio': '4354',
        'IDProvincia': '28',
        'IDCCAA': '13',
        ...overrides
    };
}

function makeStreamResponse(chunks, { ok = true, status = 200, contentLength = null } = {}) {
    let index = 0;
    return {
        ok,
        status,
        headers: {
            get(name) {
                if (name.toLowerCase() === 'content-length') return contentLength;
                return null;
            }
        },
        body: {
            getReader() {
                return {
                    async read() {
                        if (index >= chunks.length) {
                            return { done: true, value: undefined };
                        }
                        const value = chunks[index];
                        index += 1;
                        return { done: false, value };
                    }
                };
            }
        },
        async text() {
            throw new Error('text() should not be called when stream body exists');
        }
    };
}

test('PRIMARY_API_URL points to active energia.serviciosmin.gob.es endpoint instead of dead minetur 503 host', () => {
    assert.equal(
        PRIMARY_API_URL,
        'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/'
    );
    assert.equal(
        HISTORICAL_API_BASE_URL,
        'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/'
    );
});

test('buildHistoricalApiUrl formats yesterday in Europe/Madrid timezone across UTC midnight boundary', () => {
    // 2026-12-17T23:30:00Z is already 2026-12-18 00:30 in Europe/Madrid (CET, UTC+1),
    // so yesterday in Madrid is 17-12-2026, not 16-12-2026.
    const utcLateNight = new Date('2026-12-17T23:30:00Z');
    assert.equal(
        buildHistoricalApiUrl(utcLateNight),
        'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/17-12-2026'
    );

    // 2026-07-01T00:30:00+02:00 (2026-06-30T22:30:00Z): yesterday in Madrid is 30-06-2026.
    const madridJulyStart = new Date('2026-06-30T22:30:00Z');
    assert.equal(
        buildHistoricalApiUrl(madridJulyStart),
        'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/30-06-2026'
    );
});

test('parsePrice parses Spanish comma decimals, preserves 0, and returns null for invalid/empty inputs', () => {
    assert.equal(parsePrice('1,559'), 1.559);
    assert.equal(parsePrice('1.559'), 1.559);
    assert.equal(parsePrice('0,000'), 0);
    assert.equal(parsePrice(''), null);
    assert.equal(parsePrice('   '), null);
    assert.equal(parsePrice(null), null);
    assert.equal(parsePrice(undefined), null);
    assert.equal(parsePrice('N/A'), null);
    assert.equal(parsePrice('-1,20'), null);
});

test('parseCoordinate handles null/non-string/out-of-range coordinates safely without throwing', () => {
    assert.equal(parseCoordinate('40,416775', 90), 40.416775);
    assert.equal(parseCoordinate('-3,703790', 180), -3.70379);
    assert.equal(parseCoordinate(null, 90), null);
    assert.equal(parseCoordinate(undefined, 180), null);
    assert.equal(parseCoordinate('', 90), null);
    assert.equal(parseCoordinate('95,0', 90), null);
    assert.equal(parseCoordinate('-185,0', 180), null);
});

test('calculateDistance computes Haversine distance accurately in kilometers', () => {
    assert.equal(calculateDistance(40.4168, -3.7038, 40.4168, -3.7038), 0);
    const km = calculateDistance(40.4168, -3.7038, 40.4818, -3.3643);
    assert.ok(km > 29.0 && km < 30.2, `Expected ~29.6 km, got ${km}`);
});

test('normalizeStations skips null/invalid coordinates without crashing and defaults missing labels', () => {
    const stations = normalizeStations([
        makeRawStation({ IDEESS: '1', 'Rótulo': 'ESTACIÓN A', 'Precio Gasolina 95 E5': '1,500' }),
        makeRawStation({ IDEESS: '2', 'Latitud': null, 'Longitud (WGS84)': '-3,70' }),
        makeRawStation({ IDEESS: '3', 'Latitud': '40,41', 'Longitud (WGS84)': undefined }),
        makeRawStation({ IDEESS: '4', 'Rótulo': '', 'Dirección': null, 'Latitud': '40,4200', 'Longitud (WGS84)': '-3,7000' })
    ], 40.416775, -3.70379);

    assert.equal(stations.length, 2);
    assert.equal(stations[0].name, 'ESTACIÓN A');
    assert.equal(stations[0].price95, 1.5);
    assert.equal(stations[1].name, '');
    assert.equal(stations[1].address, '');
});

test('filterAndSortStations respects maxDistance=0 and price=0 instead of falling back via ||', () => {
    const stations = [
        { id: '1', name: 'ZeroPriceHere', address: 'A', lat: 40, lon: -3, distance: 0, price95: 0, priceDiesel: null },
        { id: '2', name: 'FarExpensive', address: 'B', lat: 40.2, lon: -3, distance: 25, price95: 1.8, priceDiesel: 1.7 }
    ];

    const result = filterAndSortStations(stations, {
        fuelType: 'gasolina',
        maxDistance: 0,
        maxPrice: 0,
        sortBy: 'price-asc'
    });

    assert.equal(result.totalMatches, 1);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].name, 'ZeroPriceHere');
});

test('filterAndSortStations slices to limit while reporting true totalMatches and handles sort modes', () => {
    const stations = Array.from({ length: 35 }, (_, i) => ({
        id: String(i + 1),
        name: `Station ${i + 1}`,
        address: `Street ${i + 1}`,
        lat: 40.4,
        lon: -3.7,
        distance: 1 + i * 0.2,
        price95: 1.9 - i * 0.01,
        priceDiesel: i % 2 === 0 ? 1.5 + i * 0.005 : null
    }));

    const result = filterAndSortStations(stations, {
        fuelType: 'all',
        maxDistance: 15,
        maxPrice: 2.0,
        sortBy: 'price-asc',
        limit: 30
    });

    assert.equal(result.totalMatches, 35);
    assert.equal(result.items.length, 30);
    // Cheapest in all fuels: station 35 (price95 = 1.56, priceDiesel = 1.67) vs station 1 (priceDiesel = 1.50)
    assert.equal(result.items[0].name, 'Station 1');

    const descPrice = filterAndSortStations(stations, {
        fuelType: 'diesel',
        maxDistance: 15,
        maxPrice: 2.0,
        sortBy: 'price-desc',
        limit: 5
    });
    assert.equal(descPrice.totalMatches, 18);
    assert.equal(descPrice.items.length, 5);
    assert.ok(descPrice.items[0].priceDiesel >= descPrice.items[1].priceDiesel);
});

test('formatStationPrice formats decimal separator per language and handles 0 and null', () => {
    assert.equal(formatStationPrice(1.559, 'es', 'No disponible'), '1,559\u00A0€/l');
    assert.equal(formatStationPrice(1.559, 'en', 'Not available'), '1.559\u00A0€/l');
    assert.equal(formatStationPrice(0, 'es', 'No disponible'), '0,000\u00A0€/l');
    assert.equal(formatStationPrice(null, 'es', 'No disponible'), 'No disponible');
});

test('readJsonResponseWithProgress reassembles split multi-byte UTF-8 chunks and caps progress at 100%', async () => {
    const payload = JSON.stringify({
        Fecha: '17/12/2026 22:00:00',
        ListaEESSPrecio: [makeRawStation({ 'Rótulo': 'ESTACIÓN ESPAÑA €' })]
    });
    const fullBytes = new TextEncoder().encode(payload);
    // Split directly inside multi-byte UTF-8 characters
    const splitPoint = payload.indexOf('Ó') + 1;
    const chunk1 = fullBytes.slice(0, splitPoint);
    const chunk2 = fullBytes.slice(splitPoint);

    // Simulate compressed content-length smaller than decoded byte length
    const response = makeStreamResponse([chunk1, chunk2], {
        contentLength: String(Math.floor(fullBytes.length / 2))
    });

    const progressUpdates = [];
    const data = await readJsonResponseWithProgress(response, (p) => progressUpdates.push(p));

    assert.equal(data.ListaEESSPrecio[0]['Rótulo'], 'ESTACIÓN ESPAÑA €');
    assert.equal(progressUpdates.length, 2);
    assert.ok(progressUpdates.every((p) => p.percent <= 100));
});

test('readJsonResponseWithProgress falls back to response.text() when response.body is unavailable', async () => {
    const response = {
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: null,
        async text() {
            return JSON.stringify({ Fecha: '17/12/2026', ListaEESSPrecio: [] });
        }
    };

    const data = await readJsonResponseWithProgress(response);
    assert.deepEqual(data, { Fecha: '17/12/2026', ListaEESSPrecio: [] });
});

test('fetchStationsWithFallback returns live data when primary endpoint has stations', async () => {
    const livePayload = JSON.stringify({
        Fecha: '17/12/2026 22:15:00',
        ListaEESSPrecio: [makeRawStation({ IDEESS: '777' })]
    });

    const calls = [];
    const fetchMock = async (url) => {
        calls.push(url);
        return makeStreamResponse([new TextEncoder().encode(livePayload)], {
            contentLength: String(Buffer.byteLength(livePayload))
        });
    };

    const result = await fetchStationsWithFallback({
        fetchFn: fetchMock,
        now: new Date('2026-12-17T21:15:00Z')
    });

    assert.deepEqual(calls, [PRIMARY_API_URL]);
    assert.equal(result.source, 'live');
    assert.equal(result.dateLabel, '17/12/2026 22:15:00');
    assert.equal(result.rawStations.length, 1);
    assert.equal(result.rawStations[0].IDEESS, '777');
});

test('fetchStationsWithFallback falls back to yesterday historical dataset when live returns empty array', async () => {
    const emptyLivePayload = JSON.stringify({
        Fecha: '17/12/2026 22:00:00',
        ListaEESSPrecio: []
    });
    const histPayload = JSON.stringify({
        Fecha: '16/12/2026 0:00:00',
        ListaEESSPrecio: [makeRawStation({ IDEESS: '888' })]
    });

    const calls = [];
    const fetchMock = async (url) => {
        calls.push(url);
        if (url === PRIMARY_API_URL) {
            return makeStreamResponse([new TextEncoder().encode(emptyLivePayload)]);
        }
        return makeStreamResponse([new TextEncoder().encode(histPayload)]);
    };

    const result = await fetchStationsWithFallback({
        fetchFn: fetchMock,
        now: new Date('2026-12-17T21:15:00Z')
    });

    assert.deepEqual(calls, [
        PRIMARY_API_URL,
        'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestresHist/16-12-2026'
    ]);
    assert.equal(result.source, 'historical');
    assert.equal(result.dateLabel, '16/12/2026 0:00:00');
    assert.equal(result.rawStations.length, 1);
    assert.equal(result.rawStations[0].IDEESS, '888');
});

test('fetchStationsWithFallback falls back to historical dataset when primary returns HTTP 503', async () => {
    const histPayload = JSON.stringify({
        Fecha: '16/12/2026 0:00:00',
        ListaEESSPrecio: [makeRawStation({ IDEESS: '999' })]
    });

    const fetchMock = async (url) => {
        if (url === PRIMARY_API_URL) {
            return makeStreamResponse([], { ok: false, status: 503 });
        }
        return makeStreamResponse([new TextEncoder().encode(histPayload)]);
    };

    const result = await fetchStationsWithFallback({
        fetchFn: fetchMock,
        now: new Date('2026-12-17T21:15:00Z')
    });

    assert.equal(result.source, 'historical');
    assert.equal(result.rawStations[0].IDEESS, '999');
});

test('fetchStationsWithFallback throws StationFetchError with kind=empty when both live and historical are empty', async () => {
    const emptyPayload = JSON.stringify({ Fecha: '17/12/2026', ListaEESSPrecio: [] });
    const fetchMock = async () => makeStreamResponse([new TextEncoder().encode(emptyPayload)]);

    await assert.rejects(
        () => fetchStationsWithFallback({ fetchFn: fetchMock, now: new Date('2026-12-17T21:15:00Z') }),
        (err) => err instanceof StationFetchError && err.kind === 'empty'
    );
});

test('fetchStationsWithFallback throws StationFetchError with kind=timeout on TimeoutError without falling back', async () => {
    let calls = 0;
    const fetchMock = async () => {
        calls += 1;
        throw new DOMException('The operation timed out.', 'TimeoutError');
    };

    await assert.rejects(
        () => fetchStationsWithFallback({ fetchFn: fetchMock, now: new Date('2026-12-17T21:15:00Z') }),
        (err) => err instanceof StationFetchError && err.kind === 'timeout' && err.cause instanceof DOMException
    );
    assert.equal(calls, 1);
});

test('fetchStationsWithFallback throws StationFetchError with kind=invalid-data when ListaEESSPrecio is missing on both', async () => {
    const malformed = JSON.stringify({ ResultadoConsulta: 'Error' });
    const fetchMock = async () => makeStreamResponse([new TextEncoder().encode(malformed)]);

    await assert.rejects(
        () => fetchStationsWithFallback({ fetchFn: fetchMock, now: new Date('2026-12-17T21:15:00Z') }),
        (err) => err instanceof StationFetchError && err.kind === 'invalid-data'
    );
});

test('createStationCache returns cached value before TTL and expires cleanly after TTL', () => {
    let now = 1_000;
    const cache = createStationCache({ ttlMs: 5_000, nowFn: () => now });
    const sample = { source: 'live', dateLabel: 'x', rawStations: [{ IDEESS: '1' }] };

    assert.equal(cache.get(), null);
    cache.set(sample);
    assert.deepEqual(cache.get(), sample);

    now += 4_999;
    assert.deepEqual(cache.get(), sample);

    now += 1;
    assert.equal(cache.get(), null);
});

test('buildNavigationLinks creates encoded web and deep-link URLs for Google Maps, Waze, and Apple Maps', () => {
    const links = buildNavigationLinks(40.4168, -3.7038);
    assert.equal(links.google.web, 'https://www.google.com/maps/dir/?api=1&destination=40.4168%2C-3.7038');
    assert.equal(links.google.ios, 'comgooglemaps://?daddr=40.4168,-3.7038&directionsmode=driving');
    assert.equal(links.google.android, 'google.navigation:q=40.4168,-3.7038');
    assert.equal(links.waze.web, 'https://waze.com/ul?ll=40.4168%2C-3.7038&navigate=yes');
    assert.equal(links.waze.app, 'waze://?ll=40.4168,-3.7038&navigate=yes');
    assert.equal(links.apple.web, 'https://maps.apple.com/?daddr=40.4168%2C-3.7038');
    assert.equal(links.apple.app, 'maps://?daddr=40.4168,-3.7038');
    assert.equal(
        links.google.androidIntent,
        'intent://www.google.com/maps/dir/?api=1&destination=40.4168%2C-3.7038&travelmode=driving&dir_action=navigate#Intent;scheme=https;package=com.google.android.apps.maps;end'
    );
    assert.equal(
        links.waze.androidIntent,
        'intent://waze.com/ul?ll=40.4168%2C-3.7038&navigate=yes#Intent;scheme=https;package=com.waze;end'
    );
    assert.ok(!links.google.androidIntent.includes('browser_fallback_url'));
    assert.ok(!links.waze.androidIntent.includes('browser_fallback_url'));
});

test('fetchPublicIpLocation queries geojs.io first and falls back to ipwho.is on failure', async () => {
    const primaryCalls = [];
    const geoJsMock = async (url) => {
        primaryCalls.push(url);
        const hostname = new URL(url).hostname;
        if (hostname === 'get.geojs.io') {
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        city: 'Mataró',
                        region: 'Catalonia',
                        country_code: 'ES',
                        latitude: '41.5453',
                        longitude: '2.4414'
                    };
                }
            };
        }
        return { ok: false, status: 429, async json() { return {}; } };
    };

    const primary = await fetchPublicIpLocation({ fetchFn: geoJsMock });
    assert.deepEqual(primaryCalls, ['https://get.geojs.io/v1/ip/geo.json']);
    assert.deepEqual(primary, {
        lat: 41.5453,
        lon: 2.4414,
        city: 'Mataró',
        region: 'Catalonia',
        countryCode: 'ES',
        provider: 'geojs.io'
    });

    const fallbackMock = async (url) => {
        const hostname = new URL(url).hostname;
        if (hostname === 'get.geojs.io') {
            return { ok: false, status: 503, async json() { return {}; } };
        }
        if (hostname === 'ipwho.is') {
            return {
                ok: true,
                status: 200,
                async json() {
                    return {
                        success: true,
                        city: 'Mataro',
                        region: 'Catalunya',
                        country_code: 'ES',
                        latitude: 41.5421081,
                        longitude: 2.444453
                    };
                }
            };
        }
        throw new Error('unexpected url');
    };

    const secondary = await fetchPublicIpLocation({ fetchFn: fallbackMock });
    assert.deepEqual(secondary, {
        lat: 41.5421081,
        lon: 2.444453,
        city: 'Mataro',
        region: 'Catalunya',
        countryCode: 'ES',
        provider: 'ipwho.is'
    });
});

test('resolveBestLocation uses GPS on mobile, smart-switches to Spanish IP on desktop mismatch/coarse accuracy, and ignores foreign VPN IPs', async () => {
    // 1. Mobile with GPS keeps GPS coordinates even if IP points elsewhere
    const mobileRes = await resolveBestLocation({
        isMobile: true,
        getBrowserPosition: async () => ({
            coords: { latitude: 41.5381, longitude: 2.4445, accuracy: 18 }
        }),
        fetchIpLocation: async () => ({
            lat: 39.5037, lon: -0.4442, city: 'Paterna', region: 'Valencia', countryCode: 'ES', provider: 'geojs.io'
        })
    });
    assert.equal(mobileRes.source, 'gps');
    assert.equal(mobileRes.lat, 41.5381);

    // 2. Desktop PC with coarse OS location (> 500m) switches automatically to public IP
    const desktopCoarseRes = await resolveBestLocation({
        isMobile: false,
        getBrowserPosition: async () => ({
            coords: { latitude: 39.5037, longitude: -0.4442, accuracy: 15000 }
        }),
        fetchIpLocation: async () => ({
            lat: 41.5453, lon: 2.4414, city: 'Mataró', region: 'Catalonia', countryCode: 'ES', provider: 'geojs.io'
        })
    });
    assert.equal(desktopCoarseRes.source, 'ip');
    assert.equal(desktopCoarseRes.lat, 41.5453);

    // 3. Desktop PC with router/BSSID mismatch (> 50km) and valid Spanish IP auto-corrects to IP
    const desktopMismatchRes = await resolveBestLocation({
        isMobile: false,
        getBrowserPosition: async () => ({
            coords: { latitude: 39.5037, longitude: -0.4442, accuracy: 120 }
        }),
        fetchIpLocation: async () => ({
            lat: 41.5453, lon: 2.4414, city: 'Mataró', region: 'Catalonia', countryCode: 'ES', provider: 'geojs.io'
        })
    });
    assert.equal(desktopMismatchRes.source, 'ip');
    assert.equal(desktopMismatchRes.lat, 41.5453);

    // 4. Desktop PC with foreign VPN IP keeps accurate local browser coordinates
    const desktopVpnRes = await resolveBestLocation({
        isMobile: false,
        getBrowserPosition: async () => ({
            coords: { latitude: 41.5381, longitude: 2.4445, accuracy: 45 }
        }),
        fetchIpLocation: async () => ({
            lat: 52.3676, lon: 4.9041, city: 'Amsterdam', region: 'North Holland', countryCode: 'NL', provider: 'geojs.io'
        })
    });
    assert.equal(desktopVpnRes.source, 'browser');
    assert.equal(desktopVpnRes.lat, 41.5381);

    // 5. Desktop PC with same-area Wi-Fi & IP (< 50km) keeps higher-precision browser coordinates
    const desktopAlignedRes = await resolveBestLocation({
        isMobile: false,
        getBrowserPosition: async () => ({
            coords: { latitude: 41.5381, longitude: 2.4445, accuracy: 60 }
        }),
        fetchIpLocation: async () => ({
            lat: 41.5453, lon: 2.4414, city: 'Mataró', region: 'Catalonia', countryCode: 'ES', provider: 'geojs.io'
        })
    });
    assert.equal(desktopAlignedRes.source, 'browser');
    assert.equal(desktopAlignedRes.lat, 41.5381);

    // 6. Desktop PC where browser geolocation fails falls back to public IP
    const desktopDeniedRes = await resolveBestLocation({
        isMobile: false,
        getBrowserPosition: async () => {
            const err = new Error('Denied');
            err.code = 1;
            throw err;
        },
        fetchIpLocation: async () => ({
            lat: 41.5453, lon: 2.4414, city: 'Mataró', region: 'Catalonia', countryCode: 'ES', provider: 'geojs.io'
        })
    });
    assert.equal(desktopDeniedRes.source, 'ip');
    assert.equal(desktopDeniedRes.lat, 41.5453);
});

test('findNearestLocality identifies closest Spanish municipality and province for coordinates', () => {
    const raw = [
        makeRawStation({
            IDEESS: '1',
            'C.P.': '08301',
            Municipio: 'Mataró',
            Provincia: 'BARCELONA',
            Latitud: '41,535694',
            'Longitud (WGS84)': '2,429111'
        }),
        makeRawStation({
            IDEESS: '3',
            'C.P.': '46980',
            Municipio: 'Paterna',
            Provincia: 'VALENCIA / VALÈNCIA',
            Latitud: '39,503722',
            'Longitud (WGS84)': '-0,444278'
        })
    ];

    const nearestMataro = findNearestLocality(raw, 41.54, 2.44);
    assert.equal(nearestMataro.municipio, 'Mataró');
    assert.equal(nearestMataro.provincia, 'BARCELONA');
});

test('getStationMarkerPrice picks the right fuel price, preserves 0, and returns null when missing', () => {
    const both = { price95: 1.529, priceDiesel: 1.419 };
    assert.equal(getStationMarkerPrice(both, 'gasolina'), 1.529);
    assert.equal(getStationMarkerPrice(both, 'diesel'), 1.419);
    assert.equal(getStationMarkerPrice(both, 'all'), 1.419);

    const zeroGas = { price95: 0, priceDiesel: 1.5 };
    assert.equal(getStationMarkerPrice(zeroGas, 'gasolina'), 0);
    assert.equal(getStationMarkerPrice(zeroGas, 'all'), 0);

    const dieselOnly = { price95: null, priceDiesel: 1.389 };
    assert.equal(getStationMarkerPrice(dieselOnly, 'all'), 1.389);
    assert.equal(getStationMarkerPrice(dieselOnly, 'gasolina'), null);

    const none = { price95: null, priceDiesel: null };
    assert.equal(getStationMarkerPrice(none, 'all'), null);
    assert.equal(getStationMarkerPrice(null, 'all'), null);
});

test('formatMarkerPriceLabel formats compact localized prices, preserves 0, and uses fallback when missing', () => {
    assert.equal(formatMarkerPriceLabel(1.459, 'es'), '1,459\u00A0€');
    assert.equal(formatMarkerPriceLabel(1.459, 'en'), '1.459\u00A0€');
    assert.equal(formatMarkerPriceLabel(0, 'es'), '0,000\u00A0€');
    assert.equal(formatMarkerPriceLabel(0, 'en'), '0.000\u00A0€');
    assert.equal(formatMarkerPriceLabel(null, 'es'), '—');
    assert.equal(formatMarkerPriceLabel(Number.NaN, 'es', 'N/D'), 'N/D');
    assert.equal(formatMarkerPriceLabel(Infinity, 'en'), '—');
});

test('computeMapBounds validates user and station coordinates and handles 0/1/many points', () => {
    assert.equal(computeMapBounds(null, []), null);
    assert.equal(computeMapBounds({ lat: 999, lon: 2 }, []), null);

    assert.deepEqual(
        computeMapBounds({ lat: 41.54, lon: 2.44 }, []),
        { center: [41.54, 2.44], points: [[41.54, 2.44]] }
    );

    assert.deepEqual(
        computeMapBounds(
            { lat: 41.54, lon: 2.44 },
            [
                { lat: 41.55, lon: 2.45 },
                { lat: null, lon: 2.46 },
                { lat: 41.56, lon: 999 }
            ]
        ),
        { center: [41.54, 2.44], points: [[41.54, 2.44], [41.55, 2.45]] }
    );

    assert.deepEqual(
        computeMapBounds(null, [{ lat: 40.42, lon: -3.7 }, { lat: 40.43, lon: -3.69 }]),
        { center: [40.42, -3.7], points: [[40.42, -3.7], [40.43, -3.69]] }
    );
});
