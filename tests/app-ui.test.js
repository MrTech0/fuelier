'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    createStationCardElement,
    classifyGeolocationError,
    formatResultsCountText,
    isMobileGpsDevice,
    formatLocationSummaryText
} = require('../app.js');

function createStubElement(tag) {
    const attrs = new Map();
    const children = [];
    const el = {
        tagName: tag.toUpperCase(),
        className: '',
        _textContent: '',
        style: {},
        children,
        setAttribute(k, v) {
            attrs.set(k, String(v));
        },
        getAttribute(k) {
            return attrs.has(k) ? attrs.get(k) : null;
        },
        append(...nodes) {
            for (const n of nodes) {
                children.push(typeof n === 'string' ? { nodeType: 3, textContent: n } : n);
            }
        },
        appendChild(node) {
            children.push(node);
            return node;
        },
        addEventListener() {},
        get textContent() {
            if (children.length === 0) return this._textContent;
            return this._textContent + children.map((c) => c.textContent || '').join('');
        },
        set textContent(val) {
            this._textContent = String(val);
            children.length = 0;
        }
    };

    Object.defineProperty(el, 'innerHTML', {
        get() {
            throw new Error('innerHTML must not be read in createStationCardElement');
        },
        set() {
            throw new Error('innerHTML must not be assigned (XSS / Trusted Types violation)');
        }
    });

    return el;
}

function createStubDocument() {
    return {
        createElement: (tag) => createStubElement(tag)
    };
}

const sampleLabels = {
    kilometers: 'kilómetros',
    notAvailable: 'No disponible',
    gasolina95Label: 'Gasolina 95:',
    dieselLabel: 'Diésel:',
    navGoogleMaps: 'Navegar con Google Maps',
    navWaze: 'Navegar con Waze',
    navAppleMaps: 'Navegar con Apple Maps'
};

test('createStationCardElement renders untrusted station name and address safely without innerHTML', () => {
    const doc = createStubDocument();
    const xssName = '<img src=x onerror="alert(1)">';
    const xssAddress = '<script>window.hacked=true</script> Av. Constitución & 5';

    const card = createStationCardElement(
        doc,
        {
            id: '10',
            name: xssName,
            address: xssAddress,
            lat: 40.4168,
            lon: -3.7038,
            distance: 1.234,
            price95: 1.499,
            priceDiesel: 1.399
        },
        {
            lang: 'es',
            selectedFuel: 'all',
            labels: sampleLabels,
            onNavigate: () => {}
        }
    );

    const cardInfo = card.children[0];
    const heading = cardInfo.children[0];
    const addressEl = cardInfo.children[2];

    assert.equal(heading.tagName, 'H2');
    assert.equal(heading.textContent, xssName);
    assert.equal(heading.children.length, 0);

    assert.equal(addressEl.tagName, 'P');
    assert.equal(addressEl.textContent, xssAddress);
    assert.equal(addressEl.children.length, 0);
});

test('createStationCardElement renders real external href and rel=noopener noreferrer on map links', () => {
    const doc = createStubDocument();
    const card = createStationCardElement(
        doc,
        {
            id: '11',
            name: 'REPSOL',
            address: 'CALLE MAYOR 1',
            lat: 40.4168,
            lon: -3.7038,
            distance: 2.5,
            price95: 0,
            priceDiesel: null
        },
        {
            lang: 'es',
            selectedFuel: 'gasolina',
            labels: sampleLabels,
            onNavigate: () => {}
        }
    );

    // Price 0 must still be rendered when selectedFuel is gasolina
    const priceList = card.children[1].children[0];
    assert.equal(priceList.children.length, 1);
    assert.ok(priceList.children[0].textContent.includes('0,000'));

    // Navigation anchors must have real HTTPS hrefs and safe rel/target
    const navButtons = card.children[2].children[0];
    assert.equal(navButtons.children.length, 3);
    for (const anchor of navButtons.children) {
        assert.equal(anchor.tagName, 'A');
        assert.ok(anchor.getAttribute('href').startsWith('https://'));
        assert.equal(anchor.getAttribute('target'), '_blank');
        assert.equal(anchor.getAttribute('rel'), 'noopener noreferrer');
    }
});

test('classifyGeolocationError maps standard error codes to distinct keys', () => {
    assert.equal(classifyGeolocationError({ code: 1 }), 'statusGeoDenied');
    assert.equal(classifyGeolocationError({ code: 2 }), 'statusGeoUnavailable');
    assert.equal(classifyGeolocationError({ code: 3 }), 'statusGeoTimeout');
    assert.equal(classifyGeolocationError({ code: 99 }), 'statusGeoError');
    assert.equal(classifyGeolocationError(null), 'statusGeoError');
});

test('formatResultsCountText handles singular, plural, and truncated totals in Spanish and English', () => {
    assert.equal(formatResultsCountText(1, 1, 'es'), 'Se ha encontrado 1 gasolinera');
    assert.equal(formatResultsCountText(12, 12, 'es'), 'Se han encontrado 12 gasolineras');
    assert.equal(formatResultsCountText(30, 84, 'es'), 'Mostrando 30 de 84 gasolineras');

    assert.equal(formatResultsCountText(1, 1, 'en'), 'Found 1 gas station');
    assert.equal(formatResultsCountText(12, 12, 'en'), 'Found 12 gas stations');
    assert.equal(formatResultsCountText(30, 84, 'en'), 'Showing 30 of 84 gas stations');
});

test('isMobileGpsDevice distinguishes desktop PCs from GPS-capable mobile devices', () => {
    const desktopMatchMedia = () => ({ matches: false });
    const coarseMatchMedia = () => ({ matches: true });

    assert.equal(
        isMobileGpsDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0' }, desktopMatchMedia),
        false
    );
    assert.equal(
        isMobileGpsDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile' }, coarseMatchMedia),
        true
    );
    assert.equal(
        isMobileGpsDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }, coarseMatchMedia),
        true
    );
    assert.equal(
        isMobileGpsDevice({ userAgent: 'CustomBrowser', userAgentData: { mobile: true } }, desktopMatchMedia),
        true
    );
});

test('formatLocationSummaryText formats Spanish and English location badges with locality and accuracy', () => {
    const gpsSummary = formatLocationSummaryText(
        { source: 'gps', accuracy: 18.4, city: '', region: '' },
        { municipio: 'Mataró', provincia: 'BARCELONA' },
        'es'
    );
    assert.equal(gpsSummary, '📍 Ubicación: Mataró (BARCELONA) · GPS (±18 m)');

    const ipSummary = formatLocationSummaryText(
        { source: 'ip', accuracy: null, city: 'Mataro', region: 'Catalunya' },
        { municipio: 'Mataró', provincia: 'BARCELONA' },
        'es'
    );
    assert.equal(ipSummary, '📍 Ubicación: Mataró (BARCELONA) · IP pública');

    const manualSummaryEn = formatLocationSummaryText(
        { source: 'browser', accuracy: 45, city: '', region: '' },
        { municipio: 'Mataró', provincia: 'BARCELONA' },
        'en'
    );
    assert.equal(manualSummaryEn, '📍 Location: Mataró (BARCELONA) · Browser (±45 m)');
});
