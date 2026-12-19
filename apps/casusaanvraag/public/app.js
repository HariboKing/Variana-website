const byId = id => document.getElementById(id);
const form = byId('case-form');
const title = byId('title');
const description = byId('description');
const submit = byId('submit');
let identity, storageKey, record, busy = false, storageFailed = false;
const terminal = new Set(['started','simulated','rejected']);
const labels = { started: 'Casus gestart', simulated: 'Testaanvraag ontvangen', pending: 'Aanvraag wordt verwerkt', uncertain: 'Aanvraagstatus onzeker', rejected: 'Casus niet gestart', disabled: 'Nog niet vrijgegeven' };

function showError(message) { byId('error').textContent = message; byId('error').hidden = false; }
function save(value) {
  try { sessionStorage.setItem(storageKey, JSON.stringify(value)); record = value; return true; }
  catch { storageFailed = true; showError('Je browser kan de aanvraagreferentie niet bewaren. Sta sessieopslag toe en vernieuw de pagina voordat je indient.'); submit.disabled = true; return false; }
}
function showResult() {
  form.hidden = true;
  byId('result').hidden = false;
  byId('result-title').textContent = labels[record.status] || labels.uncertain;
  const defaults = {
    started: 'Je casus is gestart. De uitwerking gaat zelfstandig verder. Je kunt dit tabblad sluiten; de uitwerking is daarmee nog niet afgerond.',
    simulated: 'De lokale test is ontvangen. Er is geen echte Claude-sessie gestart en er is niets in Google Drive aangemaakt.',
    rejected: 'De casus kon niet worden gestart. Geef de referentie door aan Randy.',
    uncertain: 'Laat Randy deze aanvraag controleren voordat je dezelfde casus opnieuw indient. Bewaar de referentie hieronder.',
    pending: 'Bewaar deze referentie. Dien deze casus niet opnieuw in. Laat Randy de aanvraag controleren als de bevestiging uitblijft.',
    disabled: 'Het starten van casussen is nog niet vrijgegeven.',
  };
  byId('result-message').textContent = defaults[record.status] || defaults.uncertain;
  byId('reference-label').textContent = record.reference ? 'Referentie' : 'Aanvraag-ID voor controle door Randy';
  byId('reference').textContent = record.reference || record.requestId;
  byId('new-case').hidden = !terminal.has(record.status);
}
function setBusy(value) {
  busy = value;
  for (const control of [title, description, submit]) control.disabled = value || storageFailed || identity?.mode === 'disabled';
  submit.textContent = value ? 'Casus wordt ingediend…' : 'Start casus';
}
async function payloadHash(values) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(values)));
  return [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2,'0')).join('');
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || record || storageFailed || !identity || identity.mode === 'disabled') return;
  if (!title.value.trim() || !description.value.trim()) { showError('Vul een titel en casusomschrijving in.'); return; }
  setBusy(true);
  byId('error').hidden = true;
  const input = { title: title.value, description: description.value };
  let reservation;
  try {
    reservation = { requestId: crypto.randomUUID(), payloadHash: await payloadHash([input.title,input.description]), status: 'pending', reference: null };
    // Persist BEFORE sending. Reloading never generates a replacement request ID.
    if (!save(reservation)) return;
    const response = await fetch('/api/cases', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'x-csrf-token': identity.csrfToken },
      body: JSON.stringify({ requestId: reservation.requestId, ...input }),
    });
    const result = await response.json();
    const knownStatus = Object.hasOwn(labels, result.status);
    // Only these responses prove the backend rejected BEFORE reservation/start.
    const beforeStart = ['validation','invalid_json','content_type','csrf','origin','forbidden','login_required','configuration_required','rate_limited'].includes(result.code);
    if (!knownStatus && beforeStart) {
      sessionStorage.removeItem(storageKey); record = null;
      showError(`${result.message || 'De aanvraag is niet geaccepteerd.'}${result.reference ? ` Referentie: ${result.reference}` : ''}`);
      return;
    }
    save({ ...reservation, status: knownStatus ? result.status : 'uncertain', reference: typeof result.reference === 'string' ? result.reference : null });
    showResult();
    byId('result').focus();
  } catch {
    if (reservation) { save({ ...reservation, status: 'uncertain' }); showResult(); byId('result').focus(); }
    else showError('De aanvraag kon niet worden voorbereid. Vernieuw de pagina.');
  } finally { setBusy(false); }
});
byId('new-case').addEventListener('click', () => {
  if (!record || !terminal.has(record.status)) return;
  try { sessionStorage.removeItem(storageKey); }
  catch { showError('De eerdere aanvraagreferentie kon niet worden vrijgegeven. Vernieuw de pagina.'); return; }
  const previous = record.status; record = null;
  if (previous !== 'rejected') form.reset();
  byId('result').hidden = true; byId('error').hidden = true; form.hidden = false;
  setBusy(false); title.focus();
});
async function initialize() {
  try {
    const response = await fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' });
    const result = await response.json();
    if (response.status === 401) {
      byId('identity').textContent = 'Niet aangemeld'; byId('mode').textContent = 'Aanmelding vereist.';
      byId('login').hidden = false; byId('dev-login').hidden = !result.development; return;
    }
    if (!response.ok) throw new Error('access');
    identity = result; storageKey = `variana-request:${identity.email}`;
    byId('identity').textContent = `Aangemeld als ${identity.email}`;
    byId('mode').textContent = identity.mode === 'mock' ? 'Lokale testomgeving. Gebruik fictieve input; er wordt geen echte casus gestart.' : identity.mode === 'disabled' ? 'Het starten van casussen is nog niet vrijgegeven.' : 'Deze aanvraag is alleen toegankelijk voor gemachtigde accounts.';
    byId('mode').classList.toggle('test', identity.mode === 'mock');
    try {
      const saved = sessionStorage.getItem(storageKey);
      record = saved ? JSON.parse(saved) : null;
      if (record && (typeof record.requestId !== 'string' || typeof record.payloadHash !== 'string')) throw new Error('invalid_record');
    } catch { storageFailed = true; showError('De bewaarde aanvraagreferentie kan niet worden gelezen. Laat Randy dit controleren voordat je opnieuw indient.'); return; }
    if (record) { showResult(); return; }
    form.hidden = false; setBusy(false);
  } catch {
    byId('identity').textContent = 'Toegang niet beschikbaar';
    byId('mode').textContent = 'Je toegang kan nu niet worden gecontroleerd. Vernieuw de pagina of neem contact op met Randy.';
  }
}
initialize();
