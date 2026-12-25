'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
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

test('detectDevicePlatform distinguishes Android, iPhone/iPad (including iPadOS desktop mode), and PC', () => {
    const androidPhone = detectDevicePlatform(
        { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Chrome/131.0.0.0' },
        {}
    );
    assert.equal(androidPhone.deviceType, 'android');
    assert.equal(androidPhone.isAndroid, true);
    assert.equal(androidPhone.isIOS, false);
    assert.equal(androidPhone.isMobile, true);

    const androidHint = detectDevicePlatform(
        { userAgent: 'CustomUA', userAgentData: { platform: 'Android' } },
        {}
    );
    assert.equal(androidHint.deviceType, 'android');
    assert.equal(androidHint.isAndroid, true);

    const iPhone = detectDevicePlatform(
        { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15' },
        {}
    );
    assert.equal(iPhone.deviceType, 'ios');
    assert.equal(iPhone.isIOS, true);
    assert.equal(iPhone.isAndroid, false);
    assert.equal(iPhone.isMobile, true);
    assert.equal(iPhone.isApplePlatform, true);

    const iPadDesktopMode = detectDevicePlatform(
        { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 5 },
        {}
    );
    assert.equal(iPadDesktopMode.deviceType, 'ios');
    assert.equal(iPadDesktopMode.isIOS, true);
    assert.equal(iPadDesktopMode.isMobile, true);

    const windowsTouchPc = detectDevicePlatform(
        { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0', maxTouchPoints: 10 },
        {}
    );
    assert.equal(windowsTouchPc.deviceType, 'desktop');
    assert.equal(windowsTouchPc.isMobile, false);
    assert.equal(windowsTouchPc.isApplePlatform, false);

    const macDesktop = detectDevicePlatform(
        { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', maxTouchPoints: 0 },
        {}
    );
    assert.equal(macDesktop.deviceType, 'desktop');
    assert.equal(macDesktop.isMobile, false);
    assert.equal(macDesktop.isApplePlatform, true);
});

test('getAvailableNavProviders hides Apple Maps on Android and keeps all 3 on iOS and PC', () => {
    assert.deepEqual(getAvailableNavProviders({ deviceType: 'android', isAndroid: true }), ['google', 'waze']);
    assert.deepEqual(getAvailableNavProviders({ deviceType: 'ios', isIOS: true }), ['google', 'waze', 'apple']);
    assert.deepEqual(getAvailableNavProviders({ deviceType: 'desktop', isAndroid: false }), ['google', 'waze', 'apple']);
});

test('createStationCardElement on Android renders only Google Maps and Waze with explicit intent:// links and no target=_blank', () => {
    const doc = createStubDocument();
    const card = createStationCardElement(
        doc,
        {
            id: '20',
            name: 'BALLENOIL',
            address: 'AV. MARESME 10',
            lat: 41.5381,
            lon: 2.4445,
            distance: 0.9,
            price95: 1.459,
            priceDiesel: 1.389
        },
        {
            lang: 'es',
            selectedFuel: 'all',
            labels: sampleLabels,
            platform: { deviceType: 'android', isAndroid: true, isIOS: false, isMobile: true, isApplePlatform: false }
        }
    );

    const navButtons = card.children[2].children[0];
    assert.equal(navButtons.children.length, 2);

    const [googleBtn, wazeBtn] = navButtons.children;
    assert.equal(googleBtn.className, 'btn-nav btn-nav-google');
    assert.equal(
        googleBtn.getAttribute('href'),
        'intent://www.google.com/maps/dir/?api=1&destination=41.5381%2C2.4445&travelmode=driving&dir_action=navigate#Intent;scheme=https;package=com.google.android.apps.maps;end'
    );
    assert.equal(googleBtn.getAttribute('target'), null);

    assert.equal(wazeBtn.className, 'btn-nav btn-nav-waze');
    assert.equal(
        wazeBtn.getAttribute('href'),
        'intent://waze.com/ul?ll=41.5381%2C2.4445&navigate=yes#Intent;scheme=https;package=com.waze;end'
    );
    assert.equal(wazeBtn.getAttribute('target'), null);
});

test('createStationCardElement on iPhone renders all 3 providers with native app schemes and no target=_blank', () => {
    const doc = createStubDocument();
    const card = createStationCardElement(
        doc,
        {
            id: '21',
            name: 'REPSOL',
            address: 'CL MAYOR 5',
            lat: 41.5381,
            lon: 2.4445,
            distance: 1.2,
            price95: 1.529,
            priceDiesel: 1.419
        },
        {
            lang: 'es',
            selectedFuel: 'all',
            labels: sampleLabels,
            platform: { deviceType: 'ios', isAndroid: false, isIOS: true, isMobile: true, isApplePlatform: true }
        }
    );

    const navButtons = card.children[2].children[0];
    assert.equal(navButtons.children.length, 3);

    const [googleBtn, wazeBtn, appleBtn] = navButtons.children;
    assert.equal(googleBtn.getAttribute('href'), 'comgooglemaps://?daddr=41.5381,2.4445&directionsmode=driving');
    assert.equal(wazeBtn.getAttribute('href'), 'waze://?ll=41.5381,2.4445&navigate=yes');
    assert.equal(appleBtn.getAttribute('href'), 'maps://?daddr=41.5381,2.4445');
    for (const btn of navButtons.children) {
        assert.equal(btn.getAttribute('target'), null);
    }
});

test('handleNavigationClick never opens a web fallback tab on mobile and opens maps:// on macOS desktop', () => {
    const station = { lat: 41.5381, lon: 2.4445 };
    let defaultPrevented = false;
    let openedUrl = null;
    let assignedLocation = null;

    const fakeEvent = {
        preventDefault() {
            defaultPrevented = true;
        }
    };
    const fakeWindow = {
        location: {
            get href() { return assignedLocation; },
            set href(val) { assignedLocation = val; }
        },
        open(url) {
            openedUrl = url;
        }
    };

    handleNavigationClick('google', station, fakeEvent, {
        platform: { deviceType: 'android', isAndroid: true, isIOS: false, isMobile: true, isApplePlatform: false },
        win: fakeWindow
    });
    assert.equal(defaultPrevented, false);
    assert.equal(openedUrl, null);
    assert.equal(assignedLocation, null);

    handleNavigationClick('apple', station, fakeEvent, {
        platform: { deviceType: 'desktop', isAndroid: false, isIOS: false, isMobile: false, isApplePlatform: true },
        win: fakeWindow
    });
    assert.equal(defaultPrevented, true);
    assert.equal(assignedLocation, 'maps://?daddr=41.5381,2.4445');
    assert.equal(openedUrl, null);
});

test('DEFAULT_MAP_LIMIT is 200', () => {
    assert.equal(DEFAULT_MAP_LIMIT, 200);
});

test('createStationPopupElement renders XSS payloads safely, preserves price 0, and respects platform buttons', () => {
    const doc = createStubDocument();
    const xssName = '<img src=x onerror="alert(1)">';
    const xssAddress = '<script>window.hacked=true</script> C/ Mayor';
    const androidPopup = createStationPopupElement(
        doc,
        {
            id: '30',
            name: xssName,
            address: xssAddress,
            lat: 41.5381,
            lon: 2.4445,
            distance: 0.75,
            price95: 0,
            priceDiesel: 1.389
        },
        {
            lang: 'es',
            selectedFuel: 'gasolina',
            labels: sampleLabels,
            platform: { deviceType: 'android', isAndroid: true, isIOS: false, isMobile: true, isApplePlatform: false }
        }
    );

    assert.equal(androidPopup.className, 'map-popup');
    const titleEl = androidPopup.children[0];
    const distanceEl = androidPopup.children[1];
    const addressEl = androidPopup.children[2];
    const priceList = androidPopup.children[3];
    const navButtons = androidPopup.children[4];

    assert.equal(titleEl.textContent, xssName);
    assert.equal(titleEl.children.length, 0);
    assert.equal(distanceEl.textContent, '0.75 kilómetros');
    assert.equal(addressEl.textContent, xssAddress);
    assert.equal(addressEl.children.length, 0);
    assert.equal(priceList.children.length, 1);
    assert.ok(priceList.children[0].textContent.includes('0,000'));
    assert.equal(navButtons.children.length, 2);
    assert.ok(navButtons.children[0].getAttribute('href').startsWith('intent://www.google.com/maps/dir/'));
    assert.equal(navButtons.children[0].getAttribute('target'), null);

    const iosPopup = createStationPopupElement(
        doc,
        {
            id: '31',
            name: 'REPSOL',
            address: 'AV. 1',
            lat: 41.5381,
            lon: 2.4445,
            distance: 1.1,
            price95: 1.5,
            priceDiesel: 1.4
        },
        {
            lang: 'es',
            selectedFuel: 'all',
            labels: sampleLabels,
            platform: { deviceType: 'ios', isAndroid: false, isIOS: true, isMobile: true, isApplePlatform: true }
        }
    );
    assert.equal(iosPopup.children[4].children.length, 3);
    assert.equal(iosPopup.children[4].children[2].getAttribute('href'), 'maps://?daddr=41.5381,2.4445');
    assert.equal(iosPopup.children[4].children[2].getAttribute('target'), null);

    const pcPopup = createStationPopupElement(
        doc,
        {
            id: '32',
            name: 'CEPSA',
            address: 'AV. 2',
            lat: 41.5381,
            lon: 2.4445,
            distance: 2.0,
            price95: 1.5,
            priceDiesel: null
        },
        {
            lang: 'es',
            selectedFuel: 'all',
            labels: sampleLabels,
            platform: { deviceType: 'desktop', isAndroid: false, isIOS: false, isMobile: false, isApplePlatform: false }
        }
    );
    assert.equal(pcPopup.children[4].children.length, 3);
    assert.ok(pcPopup.children[4].children[0].getAttribute('href').startsWith('https://'));
    assert.equal(pcPopup.children[4].children[0].getAttribute('target'), '_blank');
    assert.equal(pcPopup.children[4].children[0].getAttribute('rel'), 'noopener noreferrer');
});

test('createNavButtonsElement produces the shared platform-aware nav button container', () => {
    const doc = createStubDocument();
    const container = createNavButtonsElement(
        doc,
        { lat: 41.5, lon: 2.4 },
        {
            labels: sampleLabels,
            platform: { deviceType: 'android', isAndroid: true, isIOS: false, isMobile: true, isApplePlatform: false }
        }
    );
    assert.equal(container.className, 'nav-buttons');
    assert.equal(container.children.length, 2);
});

test('createMarkerPinElement renders safe text and toggles cheapest modifier class', () => {
    const doc = createStubDocument();
    const normalPin = createMarkerPinElement(doc, '<script>1,499 €</script>');
    assert.equal(normalPin.className, 'map-price-pin');
    assert.equal(normalPin.textContent, '<script>1,499 €</script>');
    assert.equal(normalPin.children.length, 0);
    assert.equal(normalPin.getAttribute('aria-label'), null);

    const cheapestPin = createMarkerPinElement(doc, '1,299\u00A0€', {
        isCheapest: true,
        ariaLabel: 'BALLENOIL — 1,299\u00A0€'
    });
    assert.equal(cheapestPin.className, 'map-price-pin map-price-pin--cheapest');
    assert.equal(cheapestPin.textContent, '1,299\u00A0€');
    assert.equal(cheapestPin.getAttribute('aria-label'), 'BALLENOIL — 1,299\u00A0€');
});

test('createUserMarkerPinElement sets accessible role and label on user location marker', () => {
    const doc = createStubDocument();
    const userPin = createUserMarkerPinElement(doc, 'Tu ubicación');
    assert.equal(userPin.className, 'user-location-pin');
    assert.equal(userPin.getAttribute('role'), 'img');
    assert.equal(userPin.getAttribute('aria-label'), 'Tu ubicación');
});

test('shouldRunMapFrame returns true only when map view is active and container is visible', () => {
    assert.equal(shouldRunMapFrame('map', false), true);
    assert.equal(shouldRunMapFrame('map', true), false);
    assert.equal(shouldRunMapFrame('list', false), false);
    assert.equal(shouldRunMapFrame('grid', false), false);
});

test('resolveViewModeForResize preserves map mode across breakpoints and switches grid/list otherwise', () => {
    assert.equal(resolveViewModeForResize('map', true, true), 'map');
    assert.equal(resolveViewModeForResize('map', false, false), 'map');
    assert.equal(resolveViewModeForResize('grid', true, true), 'list');
    assert.equal(resolveViewModeForResize('list', false, true), 'grid');
    assert.equal(resolveViewModeForResize('list', false, false), 'list');
});
