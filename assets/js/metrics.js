'use strict';

(() => {
  const config = window.VARIANA_CONFIG || {};
  const container = /^GTM-[A-Z0-9]+$/.test(config.googleTagManagerId || '') ? config.googleTagManagerId : '';
  const measurement = /^G-[A-Z0-9]+$/.test(config.googleAnalyticsId || '') ? config.googleAnalyticsId : '';
  let active = false;
  let started = false;
  const configured = !!(container || measurement);
  const gtag = function () { window.dataLayer.push(arguments); };

  function cleanReferrer() {
    try { const url = new URL(document.referrer); return url.origin + url.pathname; }
    catch (_) { return ''; }
  }

  function consent(allowed) {
    if (!configured) return;
    if (!allowed) {
      active = false;
      if (!started) return;
      if (measurement) window['ga-disable-' + measurement] = true;
      // Reload after withdrawing permission so loaded tags cannot keep running.
      for (const cookie of document.cookie.split(';')) {
        const name = cookie.trim().split('=')[0];
        if (!/^_ga(?:_|$)/.test(name)) continue;
        for (const domain of ['', ';domain=' + location.hostname, ';domain=.' + location.hostname]) {
          document.cookie = name + '=;Max-Age=0;path=/' + domain + ';SameSite=Lax';
        }
      }
      location.reload();
      return;
    }
    active = true;
    if (started) return;
    started = true;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ variana_page_location: location.origin + location.pathname, variana_page_referrer: cleanReferrer() });
    gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    gtag('set', { page_location: location.origin + location.pathname, page_referrer: cleanReferrer(), allow_google_signals: false, allow_ad_personalization_signals: false });
    gtag('consent', 'update', { analytics_storage: 'granted' });
    const script = document.createElement('script');
    script.async = true;
    if (container) {
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      script.src = 'https://www.googletagmanager.com/gtm.js?id=' + container;
    } else {
      script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurement;
      gtag('js', new Date());
      gtag('config', measurement, { page_location: location.origin + location.pathname, page_referrer: cleanReferrer(), allow_google_signals: false, allow_ad_personalization_signals: false });
    }
    document.head.append(script);
  }

  function track(event, parameters = {}) {
    if (!active) return;
    if (container) window.dataLayer.push({ event, file_name: undefined, ...parameters });
    else gtag('event', event, parameters);
  }

  window.VARIANA_METRICS = Object.freeze({ configured, consent });
  if (!configured) return;
  document.addEventListener('variana:contactsent', () => track('contact_request_sent'));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link) return;
    let url;
    try { url = new URL(link.href, location.href); } catch (_) { return; }
    if (url.origin !== location.origin) return;
    if (url.pathname === '/casus/') track('case_start');
    if (/^\/assets\/downloads\/[a-z0-9._-]+\.pdf$/i.test(url.pathname)) {
      track(link.hasAttribute('download') ? 'report_download' : 'report_open', { file_name: url.pathname.split('/').pop() });
    }
    if (link.hasAttribute('data-image-zoom')) track('software_image_open');
  });
})();
