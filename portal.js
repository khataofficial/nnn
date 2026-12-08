/* My Khata · portal.js
 * Shared by customer.html and admin.html.
 * Same Supabase project and same login as index.html: the session is stored under the same key
 * ("sb-khata"), so a user who logs in on one page is already logged in on the others.
 */
(function () {
  'use strict';

  const CFG = window.KHATA_CFG || {};
  const UDOM = '@mykhata.app';           // internal address the auth service needs; users never see it
  let sb = null;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toEmail = u => { const v = String(u || '').trim().toLowerCase(); return v.includes('@') ? v : v + UDOM; };
  const usernameOf = session => String((session && session.user && session.user.email || '').split('@')[0]).toLowerCase();
  const T = (p, ms) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('timeout')), ms || 8000))]);

  function client() {
    if (sb) return sb;
    if (!window.supabase || !CFG.URL || /YOUR-/.test(CFG.URL)) throw new Error('Supabase config (config.js) nahi mili.');
    sb = window.supabase.createClient(CFG.URL, CFG.KEY, { auth: { storageKey: 'sb-khata', persistSession: true, autoRefreshToken: true } });
    return sb;
  }

  // city / country from the IP (cached 6 h, same cache key as cloud.js)
  async function geo() {
    try { const c = JSON.parse(localStorage.getItem('kh_geo3') || 'null'); if (c && Date.now() - c.t < 6 * 36e5) return c; } catch (e) {}
    const get = async (u, f) => { try { const r = await T(fetch(u), 5000); return r.ok ? f(await r.json()) : null; } catch (e) { return null; } };
    let g = await get('https://get.geojs.io/v1/ip/geo.json', j => ({ city: j.city || '', country: j.country || '', cc: j.country_code || '', lat: parseFloat(j.latitude) || null, lng: parseFloat(j.longitude) || null }));
    if (!g || (!g.city && !g.country)) g = await get('https://ipwho.is/', j => j.success === false ? null : ({ city: j.city || '', country: j.country || '', cc: j.country_code || '', lat: parseFloat(j.latitude) || null, lng: parseFloat(j.longitude) || null }));
    if (g && (g.city || g.country)) { g.t = Date.now(); localStorage.setItem('kh_geo3', JSON.stringify(g)); return g; }
    return { city: '', country: '', cc: '', lat: null, lng: null };
  }

  async function nextUsername() {
    let cc = '';
    try { cc = String((await geo()).cc || '').toLowerCase(); } catch (e) {}
    if (!/^[a-z]{2}$/.test(cc)) cc = 'kh';
    const r = await T(client().rpc('next_username', { p_prefix: cc }), 8000);
    if (r.error || !r.data) throw new Error('Username nahi bana. Internet check karein.');
    return String(r.data);
  }

  // Login screen. Resolves with a session. No skip: the portal needs an account.
  function gate() {
    return new Promise(resolve => {
      const sbc = client();
      let mode = 'in';
      const g = document.createElement('div');
      g.className = 'kh-gate';
      g.innerHTML =
        '<div class="kh-gate-card">' +
        '<h1>My Khata</h1>' +
        '<div class="kh-gate-sub" id="g-sub"></div>' +
        '<div class="field" id="g-uw"><label>Username</label><input id="g-u" type="text" autocapitalize="none" autocomplete="username" placeholder="e.g. PK001"></div>' +
        '<div class="field"><label>Password</label><input id="g-p" type="password" autocomplete="current-password" placeholder="Password"></div>' +
        '<div class="kh-gate-msg" id="g-m"></div>' +
        '<button class="add-btn" id="g-go" type="button"></button>' +
        '<button class="add-btn secondary" id="g-sw" type="button" style="margin-bottom:0"></button>' +
        '</div>';
      document.body.appendChild(g);
      const $ = id => g.querySelector('#' + id);
      const msg = (t, ok) => { $('g-m').textContent = t || ''; $('g-m').className = 'kh-gate-msg' + (ok ? ' ok' : ''); };
      const paint = () => {
        const login = mode === 'in';
        $('g-sub').textContent = login ? 'Login with your username and password' : 'Create your account. Only a password is needed.';
        $('g-uw').style.display = login ? '' : 'none';
        $('g-p').autocomplete = login ? 'current-password' : 'new-password';
        $('g-go').textContent = login ? 'Login' : 'Create account';
        $('g-sw').textContent = login ? 'Create new account' : 'I already have an account';
        msg('');
      };
      paint();
      $('g-sw').onclick = () => { mode = mode === 'in' ? 'up' : 'in'; paint(); };
      $('g-p').addEventListener('keydown', e => { if (e.key === 'Enter') $('g-go').click(); });
      $('g-u').addEventListener('keydown', e => { if (e.key === 'Enter') $('g-p').focus(); });

      const done = (session, newUser) => {
        if (!newUser) { g.remove(); return resolve(session); }
        g.querySelector('.kh-gate-card').innerHTML =
          '<h1>Your account is ready</h1>' +
          '<div class="kh-gate-sub" style="text-align:center">Your username is</div>' +
          '<div class="kh-gate-user">' + esc(newUser) + '</div>' +
          '<div class="kh-gate-sub" style="text-align:center">Write it down. You need this username and your password to login on a new device.</div>' +
          '<button class="add-btn" id="g-ok" type="button">Continue</button>';
        g.querySelector('#g-ok').onclick = () => { g.remove(); resolve(session); };
      };

      $('g-go').onclick = async () => {
        const pw = $('g-p').value;
        if (mode === 'in') {
          const u = $('g-u').value.trim();
          if (!u || !pw) return msg('Username aur password likhein.');
          $('g-go').disabled = true; msg('Please wait...', true);
          let lr;
          try { lr = await T(sbc.auth.signInWithPassword({ email: toEmail(u), password: pw }), 15000); }
          catch (e) { lr = { error: { message: 'Server se rabta nahi ho saka. Internet check karein.' } }; }
          $('g-go').disabled = false;
          if (lr.error) return msg(/invalid/i.test(lr.error.message || '') ? 'Galat username ya password' : lr.error.message);
          return done(lr.data.session, '');
        }
        if (pw.length < 6) return msg('Password kam az kam 6 characters ka ho.');
        $('g-go').disabled = true; msg('Please wait...', true);
        let username = '', r = null;
        try {
          for (let i = 0; i < 3; i++) {                  // if a number is taken, try the next one
            username = await nextUsername();
            r = await sbc.auth.signUp({ email: toEmail(username), password: pw });
            if (!r.error || !/already|registered|exists/i.test(r.error.message || '')) break;
          }
        } catch (e) { r = { error: { message: (e && e.message) || 'Account nahi bana' } }; }
        $('g-go').disabled = false;
        if (r.error) return msg(r.error.message);
        if (!r.data || !r.data.session) return msg('Account ban gaya lekin login ke liye email confirmation chahiye. Supabase mein "Confirm email" band karein.');
        return done(r.data.session, username.toUpperCase());
      };
    });
  }

  // Current session if any, otherwise the login screen.
  async function requireLogin() {
    const sbc = client();
    let session = null;
    try { session = (await T(sbc.auth.getSession(), 6000)).data.session; } catch (e) {}
    return session || gate();
  }

  async function signOut() {
    try { await T(client().auth.signOut({ scope: 'local' }), 5000); } catch (e) {}
    location.reload();
  }

  // Toast (bottom of screen, like the app's notices)
  function toast(m) {
    // same toast as the owner app, so every page shows notices the same way
    const old = document.querySelector('.toast'); if (old) old.remove();
    const d = document.createElement('div');
    d.className = 'toast'; d.textContent = m;
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 2600);
  }

  // Per-user preferences (accent colour, light / dark / auto). Cached on the phone for an instant first paint.
  const PREF_DEFAULT = { accent: '', mode: 'light' };
  function cachedPrefs(uid) { try { return Object.assign({}, PREF_DEFAULT, JSON.parse(localStorage.getItem('kh_portal_prefs_' + uid) || '{}')); } catch (e) { return Object.assign({}, PREF_DEFAULT); } }
  async function loadPrefs(uid) {
    const local = cachedPrefs(uid);
    try {
      const r = await T(client().from('user_prefs').select('accent,mode').eq('user_id', uid).maybeSingle(), 6000);
      if (!r.error && r.data) {
        const p = { accent: r.data.accent || '', mode: r.data.mode || 'light' };
        localStorage.setItem('kh_portal_prefs_' + uid, JSON.stringify(p));
        return p;
      }
    } catch (e) {}
    return local;
  }
  async function savePrefs(uid, p) {
    const clean = { accent: /^#[0-9a-fA-F]{6}$/.test(p.accent || '') ? p.accent : '', mode: ['light', 'dark', 'auto'].includes(p.mode) ? p.mode : 'light' };
    localStorage.setItem('kh_portal_prefs_' + uid, JSON.stringify(clean));
    const r = await T(client().from('user_prefs').upsert({ user_id: uid, accent: clean.accent || null, mode: clean.mode, updated_at: new Date().toISOString() }), 8000);
    if (r.error) throw r.error;
    return clean;
  }
  // Apply prefs to the page: the accent becomes the brand colour (--ledger-red + --accent)
  function applyPrefs(p) {
    const root = document.documentElement;
    const mode = p.mode === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p.mode;
    root.setAttribute('data-theme', mode === 'dark' ? 'dark' : 'light');
    root.style.colorScheme = mode === 'dark' ? 'dark' : 'light';
    if (p.accent) {
      root.style.setProperty('--ledger-red', p.accent);
      root.style.setProperty('--accent', p.accent);
      root.style.setProperty('--on-accent', '#ffffff');
    } else {
      ['--ledger-red', '--accent', '--on-accent'].forEach(v => root.style.removeProperty(v));
    }
  }

  window.KHPortal = { client, gate, requireLogin, signOut, usernameOf, toast, esc, geo, loadPrefs, savePrefs, applyPrefs, cachedPrefs };
})();
