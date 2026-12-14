'use strict';

(() => {
  const storageKey = 'variana_cookie_preferences_v1';
  const maximumAge = 180 * 24 * 60 * 60 * 1000;
  let choice = null;

  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    const age = Date.now() - saved?.updatedAt;
    if (saved?.version === 1 && ['accepted', 'necessary'].includes(saved.choice)
      && age >= 0 && age < maximumAge) choice = saved.choice;
    else if (saved) localStorage.removeItem(storageKey);
  } catch (_) {
    // The controls also work when browser storage is unavailable.
  }

  const policyUrl = window.VARIANA_URLS?.toHref('cookieverklaring.html') || '/cookieverklaring/';
  const banner = document.createElement('section');
  banner.className = 'cookie-notice';
  banner.setAttribute('aria-labelledby', 'cookie-notice-title');
  banner.hidden = !!choice;
  banner.innerHTML = '<div><h2 id="cookie-notice-title">Cookies en privacy</h2>' +
    '<p>We gebruiken momenteel geen analytische of marketingcookies. Alleen je cookievoorkeur wordt op dit apparaat onthouden. Je kunt de website met beide keuzes gebruiken.</p>' +
    '<a class="text-link" href="' + policyUrl + '">Lees de cookieverklaring</a></div>' +
    '<div class="cookie-actions"><button class="button secondary" type="button" data-cookie-choice="necessary">Weigeren</button>' +
    '<button class="button primary" type="button" data-cookie-choice="accepted">Accepteren</button>' +
    '<button class="cookie-preferences-link" type="button" data-cookie-preferences>Voorkeuren</button></div>';

  const preferences = document.createElement('dialog');
  preferences.className = 'cookie-preferences';
  preferences.setAttribute('aria-labelledby', 'cookie-preferences-title');
  preferences.innerHTML = '<h2 id="cookie-preferences-title">Je cookievoorkeuren</h2>' +
    '<p>Variana gebruikt op de publieke website geen analytische of marketingcookies. Je keuze in de noodzakelijke browseropslag is 180 dagen geldig.</p>' +
    '<p>De casusomgeving opent via Google Apps Script. Meer informatie over de browseropslag en de betrokken diensten staat in de <a href="' + policyUrl + '">cookieverklaring</a>.</p>' +
    '<p data-cookie-current></p><div class="cookie-actions">' +
    '<button class="button secondary" type="button" data-cookie-choice="necessary">Weigeren</button>' +
    '<button class="button primary" type="button" data-cookie-choice="accepted">Accepteren</button>' +
    '<button class="cookie-preferences-link" type="button" data-cookie-close>Sluiten</button></div>';

  document.body.append(banner, preferences);

  function showPreferences() {
    preferences.querySelector('[data-cookie-current]').textContent = choice
      ? 'Je huidige keuze is ' + (choice === 'necessary' ? 'weigeren.' : 'accepteren.')
      : 'Je hebt nog geen keuze opgeslagen.';
    if (typeof preferences.showModal === 'function') preferences.showModal();
    else banner.hidden = false;
  }

  function saveChoice(value) {
    choice = value;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version: 1, choice, updatedAt: Date.now() }));
    } catch (_) {
      // Remember the choice for this page even if persistent storage is blocked.
    }
    banner.hidden = true;
    if (preferences.open) preferences.close();
  }

  document.addEventListener('click', event => {
    const selection = event.target.closest('[data-cookie-choice]');
    if (selection && (banner.contains(selection) || preferences.contains(selection))) {
      saveChoice(selection.dataset.cookieChoice);
      return;
    }
    if (event.target.closest('[data-cookie-settings], [data-cookie-preferences]')) showPreferences();
    if (event.target.closest('[data-cookie-close]')) preferences.close();
  });
})();
