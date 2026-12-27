// Review-only staging module. No auto-mount or production asset changes.
export function mountEnquiry({form, region, config, turnstile, fetcher = fetch}) {
  if (config?.enabled !== true || location.protocol !== 'https:' ||
      location.hostname !== config.hostname || !config.siteKey ||
      !form || typeof region !== 'function' || !turnstile?.render || !turnstile?.reset) return null;
  const panel = document.createElement('fieldset');
  panel.innerHTML = `<legend>Online enquiry (staging only)</legend>
<p>Use fictional details only. This test stores your name, email, message and market in a separate staging database. Your quote is not included. The existing email draft remains separate.</p>
<label><input type="checkbox" data-consent> I agree to store these fictional details for staging QA.</label>
<div data-challenge></div><button type="button" class="btn primary" disabled>Submit test enquiry</button>
<p role="status" aria-live="polite"></p>`;
  const consent = panel.querySelector('[data-consent]');
  const button = panel.querySelector('button');
  const status = panel.querySelector('[role=status]');
  let token = '', busy = false, complete = false, widget;
  const sync = () => { button.disabled = busy || complete || !consent.checked || !token; };
  const invalidate = () => { token = ''; sync(); };
  try {
    form.append(panel);
    widget = turnstile.render(panel.querySelector('[data-challenge]'), {
      sitekey: config.siteKey, action: 'newclearus_enquiry',
      callback: value => { token = typeof value === 'string' ? value : ''; sync(); },
      'expired-callback': invalidate, 'error-callback': invalidate,
    });
  } catch { panel.remove(); return null; }
  consent.addEventListener('change', sync);
  button.addEventListener('click', async () => {
    if (busy || complete || !consent.checked || !token || !form.reportValidity()) return;
    const market = region();
    if (!['uk', 'usa'].includes(market)) { status.textContent = 'Choose a valid market.'; return; }
    const payload = {name: form.elements.name.value, email: form.elements.email.value,
      message: form.elements.message.value, market, consent: true, turnstileToken: token};
    busy = true; invalidate(); status.textContent = 'Submitting test enquiry...';
    try {
      const result = await fetcher('/api/enquiry', {method: 'POST', credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload),
        redirect: 'error', signal: AbortSignal.timeout(12000)});
      const data = await result.json();
      if (result.status !== 201 || data?.status !== 'received' ||
          typeof data.reference !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.reference)) throw new Error('unconfirmed');
      complete = true;
      status.textContent = 'Test enquiry stored. Reference: ' + data.reference;
    } catch {
      status.textContent = 'Storage not confirmed. Check staging records before retrying. No email was sent by this action.';
    } finally {
      busy = false; invalidate();
      if (!complete) { try { turnstile.reset(widget); } catch { invalidate(); } }
    }
  });
  sync();
  return panel;
}
