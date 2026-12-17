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
    readJsonResponseWithProgress,
    fetchStationsWithFallback,
    StationFetchError,
    createStationCache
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
});
