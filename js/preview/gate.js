// The preview opens only with its unlock code. Once it is right, the preview stays open in this tab until the tab closes.
// The code is kept as a SHA-256 fingerprint, not as the code itself. This keeps the preview to people who are given the code;
// it is not real security, since a static page can always be read.
{
  const UNLOCK = 'df92511bbe29f51c74e076d6f86ce0123e9caef34a8f2c6c0777e438f8f43073';
  const KEY = 'previewUnlocked';
  const open = () => sessionStorage.getItem(KEY) === UNLOCK;
  const shopPage = /garage-test\.html$/.test(location.pathname), inCareer = shopPage && new URLSearchParams(location.search).has('preview');

  // The career page is only reached from the menu, so without the code it goes back there.
  if (inCareer && !open()) location.replace('preview.html');

  const fingerprint = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');

  function ask() {
    const gate = document.createElement('dialog');
    gate.className = 'box gate';
    gate.setAttribute('aria-labelledby', 'gate-title');
    gate.innerHTML = `<form autocomplete="off" novalidate>
      <h2 id="gate-title">Preview Unlock Code</h2>
      <label class="field"><span class="sr">Unlock code</span><input id="gate-code" type="text" inputmode="numeric" spellcheck="false" aria-invalid="false"></label>
      <p class="note" role="alert"></p>
      <div class="answers"><button type="submit" class="pill">Unlock</button></div>
    </form>`;
    document.body.append(gate);
    const input = gate.querySelector('input'), note = gate.querySelector('.note'), button = gate.querySelector('button');
    gate.addEventListener('cancel', e => e.preventDefault());
    input.addEventListener('input', () => { note.textContent = ''; input.setAttribute('aria-invalid', 'false'); });
    gate.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      button.disabled = true;
      let right = false;
      try { right = await fingerprint(input.value.replace(/\D/g, '')) === UNLOCK; } catch (error) { console.warn(error); }
      button.disabled = false;
      if (!right) {
        note.textContent = 'That code is not right.';
        input.setAttribute('aria-invalid', 'true');
        input.select();
        return;
      }
      sessionStorage.setItem(KEY, UNLOCK);
      gate.close();
      gate.remove();
      document.querySelector('#screen [data-key]')?.focus();
    });
    gate.showModal();
    input.focus();
  }

  // The plain race shop test (garage-test.html without ?preview) is not part of the preview and stays open.
  if (!shopPage && !open()) {
    if (document.body) ask(); else document.addEventListener('DOMContentLoaded', ask, {once: true});
  }
}
