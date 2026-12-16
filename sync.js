// Google Drive sync: keeps one hidden file (calories-data.json) in the app's private Drive folder.
// Only this app can see that folder; it doesn't show in your Drive file list.
'use strict';
{
  const SKEY = 'calories.sync';
  const FILE = 'calories-data.json';
  const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const API = 'https://www.googleapis.com/drive/v3';
  const UP = 'https://www.googleapis.com/upload/drive/v3';
  const $ = id => document.getElementById(id);

  let st = {};
  try { st = JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch {}
  const keep = () => { try { localStorage.setItem(SKEY, JSON.stringify(st)); } catch {} };
  const clientId = () => (window.CT_CONFIG && window.CT_CONFIG.googleClientId) || st.clientId || '';
  const hasToken = () => st.token && st.exp > Date.now() + 60e3;

  let tokenClient = null, busy = false, again = false, timer = null;

  function gisReady() {
    return new Promise((res, rej) => {
      if (window.google?.accounts?.oauth2) return res();
      let n = 0; const iv = setInterval(() => {
        if (window.google?.accounts?.oauth2) { clearInterval(iv); res(); }
        else if (++n > 100) { clearInterval(iv); rej(new Error('Google sign-in did not load')); }
      }, 100);
    });
  }

  // Must be called from a tap: iPhone only allows the Google window to open then.
  async function connect() {
    if (!clientId()) { CT.toast('Add your Google client ID first'); return; }
    try { await gisReady(); } catch { CT.toast('Google sign-in did not load. Check your connection.'); return; }
    tokenClient ||= google.accounts.oauth2.initTokenClient({
      client_id: clientId(), scope: SCOPE,
      callback: r => {
        if (r.error) { status(`Google said: ${r.error}`); return; }
        st.token = r.access_token; st.exp = Date.now() + (r.expires_in || 3600) * 1000; st.on = true; keep();
        sync();
      },
      error_callback: e => status(e && e.type === 'popup_closed' ? 'Sign-in window closed' : 'Sign-in failed'),
    });
    tokenClient.requestAccessToken({ prompt: st.on ? '' : 'consent' });
  }

  function disconnect() {
    if (st.token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(st.token, () => {});
    st = { clientId: st.clientId }; keep(); render(); CT.toast('Disconnected from Google Drive');
  }

  async function api(url, opt = {}) {
    const r = await fetch(url, Object.assign({}, opt, { headers: Object.assign({ Authorization: 'Bearer ' + st.token }, opt.headers) }));
    if (r.status === 401) { st.token = null; keep(); throw new Error('auth'); }
    if (!r.ok) throw new Error('drive ' + r.status);
    return r;
  }

  async function findFile() {
    if (st.fileId) return st.fileId;
    const q = encodeURIComponent(`name='${FILE}'`);
    const j = await (await api(`${API}/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`)).json();
    st.fileId = j.files && j.files[0] ? j.files[0].id : null; keep();
    return st.fileId;
  }

  async function upload(data) {
    const body = JSON.stringify(data);
    if (st.fileId) {
      try { await api(`${UP}/files/${st.fileId}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body }); return; }
      catch (e) { if (e.message !== 'drive 404') throw e; st.fileId = null; }
    }
    const b = 'ct' + Math.random().toString(36).slice(2);
    const meta = JSON.stringify({ name: FILE, parents: ['appDataFolder'], mimeType: 'application/json' });
    const multi = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
    const j = await (await api(`${UP}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${b}` }, body: multi })).json();
    st.fileId = j.id; keep();
  }

  async function sync() {
    if (!hasToken()) { render(); return; }
    if (busy) { again = true; return; }
    busy = true; status('Syncing…');
    try {
      const local = CT.get();
      const id = await findFile();
      let remote = null;
      if (id) {
        try { remote = await (await api(`${API}/files/${id}?alt=media`)).json(); }
        catch (e) { if (e.message === 'drive 404') { st.fileId = null; keep(); } else throw e; }
      }
      const merged = remote ? CTMerge.merge(local, remote) : local;
      const fp = CTMerge.fingerprint;
      if (fp(merged) !== fp(local)) CT.replace(merged);
      if (!remote || fp(merged) !== fp(remote)) await upload(merged);
      st.last = Date.now(); keep();
      status('');
    } catch (e) {
      status(e.message === 'auth' ? '' : 'Sync failed. It will try again.');
      if (e.message !== 'auth') setTimeout(sync, 30e3);
    } finally {
      busy = false; render();
      if (again) { again = false; sync(); }
    }
  }

  let msg = '';
  function status(m) { msg = m; render(); }

  function render() {
    const fmt = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const on = !!st.on;
    if ($('gClientRow')) $('gClientRow').hidden = !!(window.CT_CONFIG && window.CT_CONFIG.googleClientId);
    if ($('gConnect')) { $('gConnect').hidden = on && hasToken(); $('gConnect').textContent = on ? 'Sync now' : 'Connect Google Drive'; }
    if ($('gSyncNow')) $('gSyncNow').hidden = !(on && hasToken());
    if ($('gDisconnect')) $('gDisconnect').hidden = !on;
    if ($('gStatus')) $('gStatus').textContent = msg || (on ? (st.last ? `Last synced ${fmt(st.last)}` : 'Connected, not synced yet') : 'Not connected');
    // Banner on the diary when connected but the 1-hour Google pass has run out.
    if ($('syncBar')) $('syncBar').hidden = !(on && !hasToken());
  }

  // Called by the app after every change.
  function changed() {
    if (!st.on) return;
    clearTimeout(timer);
    timer = setTimeout(sync, 2500);
  }

  window.CTSync = { changed, sync, connect };

  addEventListener('DOMContentLoaded', () => {
    $('gConnect')?.addEventListener('click', () => hasToken() ? sync() : connect());
    $('gSyncNow')?.addEventListener('click', sync);
    $('gDisconnect')?.addEventListener('click', disconnect);
    $('syncBarBtn')?.addEventListener('click', connect);
    const ci = $('gClientId');
    if (ci) { ci.value = st.clientId || ''; ci.addEventListener('change', () => { st.clientId = ci.value.trim(); tokenClient = null; keep(); render(); }); }
    render();
    if (st.on) sync();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && st.on) { if (hasToken()) sync(); else render(); } });
}
