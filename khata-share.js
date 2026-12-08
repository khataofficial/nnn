/* My Khata · Shares. Used by index.html (the store owner's app) and customer.html (the portal).
 *
 * Rules (the server enforces them, see sql/khata-full-setup.sql):
 *  - Every store has 1000 shares. The store owner starts with all 1000, for sale.
 *  - Rate per share = store value / 1000. The server computes it from the published value.
 *  - Any holder can put some of their shares up for sale ("Sell"). The owner is a holder too.
 *  - A buyer picks a store and a holder, pays the holder (JazzCash / EasyPaisa) and sends the
 *    transaction ID. The holder checks the payment and approves. Only then do the shares move.
 */
(function () {
  'use strict';

  const TOTAL = 1000;
  const METHOD = { jazzcash: 'JazzCash', easypaisa: 'EasyPaisa' };
  const S = { shops: [], port: [], market: [], trades: [], err: '', pending: 0, loaded: false };
  let CTX = null;

  // ---------- helpers ----------
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lower = s => String(s == null ? '' : s).toLowerCase();
  const up = s => String(s == null ? '' : s).toUpperCase();
  const num = n => Number(n) || 0;
  const r2 = n => Math.round(num(n) * 100) / 100;
  const rs = n => 'Rs ' + r2(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const rs0 = n => 'Rs ' + Math.round(num(n)).toLocaleString('en-US');
  const when = v => { const t = typeof v === 'number' ? v : Date.parse(v); return isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''; };
  // rate = value / 1000, rounded to paisa exactly like the server does
  const rateOf = shop => r2(num(shop && shop.value) / TOTAL);
  const shopOf = u => S.shops.find(x => lower(x.username) === lower(u)) || null;
  const shopName = u => { const s = shopOf(u); return s ? s.shop_name : up(u); };
  const myName = () => lower(CTX.me().username);
  const toast = m => (CTX && CTX.toast ? CTX.toast(m) : window.alert(m));
  const roots = () => Array.prototype.slice.call(document.querySelectorAll('.kh-share'));
  const place = s => [s.city, s.country].filter(Boolean).join(', ') || 'Location unknown';

  const ERR = {
    LOGIN_REQUIRED: 'Pehle login karein.',
    BAD_QTY: 'Shares 1 ya zyada poore number mein likhein.',
    BAD_METHOD: 'Payment method JazzCash ya EasyPaisa chunein.',
    BAD_TXN: 'Transaction ID 4 se 60 characters ki honi chahiye.',
    BAD_RATE: 'Is store ki value abhi 0 hai.',
    BAD_NUMBER: 'Payment number sahi nahi hai.',
    NO_STORE: 'Ye store abhi register nahi hua.',
    NO_SELLER: 'Ye holder nahi mila.',
    OWN_SHARES: 'Apne shares khud nahi kharid sakte.',
    NOT_FOR_SALE: 'Itne shares abhi sale par nahi hain.',
    SELLER_NO_PAY: 'Holder ne payment details nahi dali.',
    WRONG_METHOD: 'Holder ka payment method alag hai. Wohi method chunein.',
    TOO_MANY_PENDING: 'Aap ki 20 requests pending hain. Pehle inka jawab aane dein.',
    TXN_USED: 'Ye transaction ID pehle use ho chuki hai.',
    NOT_YOURS: 'Ye request aap ki nahi hai.',
    NOT_PENDING: 'Ye request pehle hi decide ho chuki hai.',
    NOT_FOUND: 'Request nahi mili.',
    SELLER_SHORT: 'Holder ke itne shares ab nahi bache.',
    NOT_HOLDER: 'Is store mein aap ke shares nahi hain.',
    PAY_DETAILS_MISSING: 'Pehle apni payment details (JazzCash / EasyPaisa) save karein.'
  };
  function errText(e) {
    const m = String((e && (e.message || e.hint)) || '');
    for (const k in ERR) if (m.indexOf(k) > -1) return ERR[k];
    return m || 'Kuch masla hua. Dobara koshish karein.';
  }
  async function q(fn, args) {
    const r = await CTX.rpc(fn, args);
    if (r && r.error) throw r.error;
    return r ? r.data : null;
  }

  // ---------- derived numbers ----------
  function totals() {
    let value = 0, qty = 0;
    S.port.forEach(p => { qty += num(p.qty); value += num(p.qty) * rateOf({ value: p.value }); });
    return { value: r2(value), qty, stores: S.port.length };
  }
  const sellersOf = store => S.market.filter(m => lower(m.store_username) === lower(store) && num(m.available) > 0);
  const availOf = store => sellersOf(store).reduce((a, m) => a + num(m.available), 0);

  // ---------- rendering ----------
  const sec = t => '<div class="section-title">' + esc(t) + '</div>';
  const box = h => '<div class="ledger-list">' + h + '</div>';
  const gt = (cls, label, val) => '<div class="gt-card ' + cls + '"><div class="label">' + label + '</div><div class="value">' + val + '</div></div>';
  const badge = t => ({ pending: ['restock', 'Pending'], approved: ['ok', 'Approved'], rejected: ['fail', 'Rejected'], cancelled: ['fail', 'Cancelled'] }[t] || ['fail', t]);

  function paint(root) {
    if (!root) return;
    if (CTX.guest && CTX.guest()) { root.innerHTML = box('<div class="no-results">Shares ke liye account login chahiye.</div>'); return; }
    const t = totals();
    const incoming = S.trades.filter(x => x.i_am_seller);
    const outgoing = S.trades.filter(x => !x.i_am_seller);
    const legacy = CTX.legacy ? CTX.legacy() : [];
    let h = '';

    h += '<div class="grand-totals">' + gt('blue', 'Total value', rs0(t.value)) + gt('green', 'Total shares', t.qty.toLocaleString('en-US')) + gt('amber', 'Holdings', t.stores) + '</div>';
    h += '<div class="btn-row"><button class="add-btn blue" type="button" data-act="buy" style="margin-bottom:12px">+ Buy shares</button>' +
         '<button class="add-btn secondary" type="button" data-act="sell" style="margin-bottom:12px">+ Sell shares</button></div>';
    if (S.err) h += '<div class="no-results" style="padding:6px 0">' + esc(S.err) + '</div>';

    // stores you can buy from
    h += sec('Stores');
    const others = S.shops.filter(s => lower(s.username) !== myName());
    if (!others.length) h += box('<div class="no-results">Abhi koi aur store register nahi hua.</div>');
    else others.forEach(s => {
      const av = availOf(s.username), rate = rateOf(s);
      h += '<div class="stock-card kh-tap" data-act="buy" data-store="' + esc(s.username) + '" style="margin-bottom:8px">' +
        '<div class="stock-name">' + esc(s.shop_name) + '</div>' +
        '<div class="stock-meta">' + esc(up(s.username)) + ' · ' + esc(place(s)) + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px">' +
          '<span class="stock-badge ok">' + rs(rate) + ' per share</span>' +
          '<span class="stock-badge ' + (av > 0 ? 'ok' : 'fail') + '">' + r2(av) + ' available</span>' +
          '<button class="back-btn" type="button" data-act="buy" data-store="' + esc(s.username) + '" style="margin-left:auto">Buy</button>' +
        '</div></div>';
    });

    // your holdings
    h += sec('Your holdings');
    if (!S.port.length) h += box('<div class="no-results">Abhi koi share nahi. "Buy" karein ya store chunein.</div>');
    else S.port.forEach(p => {
      const rate = rateOf({ value: p.value }), val = r2(num(p.qty) * rate), cost = r2(p.cost), pl = r2(val - cost);
      h += '<div class="stock-card" style="margin-bottom:8px">' +
        '<div class="stock-name">' + esc(p.shop_name || up(p.store_username)) + '</div>' +
        '<div class="stock-meta">' + num(p.qty) + (num(p.qty) === 1 ? ' share' : ' shares') + ' · value ' + rs(val) + (p.is_owner ? ' · Your store' : ' · invested ' + rs(cost)) + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:6px">' +
          (p.is_owner ? '<span class="stock-badge ok">For sale: ' + num(p.for_sale) + '</span>'
                      : '<span class="stock-badge ' + (pl >= 0 ? 'ok' : 'fail') + '">P/L ' + (pl > 0 ? '+' : pl < 0 ? '-' : '') + rs(Math.abs(pl)) + '</span>') +
          '<button class="back-btn" type="button" data-act="sell" data-store="' + esc(p.store_username) + '" style="margin-left:auto">Sell / sale</button>' +
        '</div></div>';
    });

    // requests that came to you (you are the seller: you receive the payment)
    if (incoming.length) {
      const pend = incoming.filter(x => x.status === 'pending').length;
      h += sec('Requests for you' + (pend ? ' (' + pend + ' pending)' : ''));
      incoming.slice(0, 30).forEach(x => {
        const b = badge(x.status);
        h += '<div class="stock-card ' + (x.status === 'pending' ? 'restock' : '') + '" style="margin-bottom:8px">' +
          '<div class="stock-name">' + esc(up(x.buyer_username)) + ' wants ' + num(x.qty) + (num(x.qty) === 1 ? ' share' : ' shares') + ' of ' + esc(shopName(x.store_username)) + '</div>' +
          '<div class="stock-meta">Amount ' + rs(x.amount) + ' · ' + esc(METHOD[x.pay_method] || x.pay_method) + ' · TXN <b>' + esc(x.txn_id) + '</b> · ' + when(x.created_at) + '</div>' +
          (x.status === 'pending'
            ? '<div class="btn-row" style="margin-top:8px"><button class="add-btn secondary" type="button" style="margin-bottom:0" data-act="approve" data-id="' + x.id + '">Payment aaya · Approve</button>' +
              '<button class="add-btn" type="button" style="margin-bottom:0;background:#7a1010" data-act="reject" data-id="' + x.id + '">Reject</button></div>'
            : '<span class="stock-badge ' + b[0] + '" style="margin-top:6px">' + b[1] + '</span>') +
          '</div>';
      });
    }

    // your buy requests
    if (outgoing.length) {
      h += sec('Your buy requests');
      outgoing.slice(0, 30).forEach(x => {
        const b = badge(x.status);
        h += '<div class="ledger-line"><div class="l-desc"><div class="l-name">' + esc(shopName(x.store_username)) + ' · ' + num(x.qty) + (num(x.qty) === 1 ? ' share' : ' shares') + '</div>' +
          '<div class="l-meta">' + rs(x.amount) + ' · ' + esc(METHOD[x.pay_method] || x.pay_method) + ' · ' + esc(x.txn_id) + ' · ' + when(x.created_at) + '</div></div>' +
          '<div style="display:flex;align-items:center;gap:6px"><span class="stock-badge ' + b[0] + '">' + b[1] + '</span>' +
          (x.status === 'pending' ? '<button class="back-btn" type="button" data-act="cancel" data-id="' + x.id + '">Cancel</button>' : '') + '</div></div>';
      });
    }

    // old local deals (before the share system). index.html only.
    if (legacy.length) {
      h += sec('Old local deals (purane)');
      h += box(legacy.slice().sort((a, b) => b.time - a.time).map(d =>
        '<div class="ledger-line"><div class="l-desc"><div class="l-name">' + esc(d.store) + '</div>' +
        '<div class="l-meta">' + num(d.qty) + ' shares × ' + rs(d.rate) + ' · ' + when(d.time) + '</div></div>' +
        '<div style="display:flex;align-items:center;gap:6px"><div class="l-amt" style="white-space:nowrap">' + (d.type === 'buy' ? '-' : '+') + rs(d.amount) + '</div>' +
        '<button class="back-btn" type="button" data-act="dellegacy" data-id="' + esc(d.id) + '">Delete</button></div></div>').join(''));
    }

    root.innerHTML = h;
  }

  // ---------- actions ----------
  async function decide(id, approve) {
    const t = S.trades.find(x => String(x.id) === String(id));
    if (!t) return;
    if (approve) {
      if (!window.confirm('Kya ' + rs(t.amount) + ' ' + (METHOD[t.pay_method] || '') + ' par aa gaye hain?\nTransaction ID: ' + t.txn_id +
          '\n\n' + up(t.buyer_username) + ' ko ' + t.qty + ' shares milenge.')) return;
    } else if (!window.confirm('Ye request reject karein?')) return;
    const r = await CTX.rpc('share_trade_decide', { p_id: Number(id), p_approve: !!approve });
    if (r.error) return toast(errText(r.error));
    toast(approve ? 'Approve ho gaya. Shares transfer ho gaye.' : 'Request reject ho gayi.');
    refresh();
  }

  async function cancel(id) {
    if (!window.confirm('Ye request cancel karein?')) return;
    const r = await CTX.rpc('share_trade_cancel', { p_id: Number(id) });
    if (r.error) return toast(errText(r.error));
    toast('Request cancel ho gayi.');
    refresh();
  }

  function onClick(e) {
    const el = e.target.closest && e.target.closest('[data-act]');
    if (!el) return;
    const a = el.getAttribute('data-act'), id = el.getAttribute('data-id'), st = el.getAttribute('data-store') || '';
    if (a === 'buy' || a === 'sell') return openFresh(a, st);
    if (a === 'approve') return decide(id, true);
    if (a === 'reject') return decide(id, false);
    if (a === 'cancel') return cancel(id);
    if (a === 'dellegacy' && CTX.deleteLegacy && window.confirm('Ye purana local deal delete karein? Cash bhi badlega.')) {
      CTX.deleteLegacy(id); paintAll();
    }
  }

  // Buy / Sell always reload the market first, so the dialog never shows stale availability
  async function openFresh(kind, sid) {
    await load();
    if (CTX) CTX.openModal({ kind: kind, sid: sid || '' });
  }

  // ---------- dialogs ----------
  function buildModal(pre, close) {
    const ov = document.createElement('div');
    ov.className = 'modal-overlay';
    const box = document.createElement('div');
    box.className = 'modal';
    ov.appendChild(box);
    box.addEventListener('click', e => e.stopPropagation());
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    if (pre && pre.kind === 'sell') sellDialog(box, pre, close);
    else buyStep1(box, pre || {}, close);
    return ov;
  }

  function buyStep1(box, pre, close) {
    const stores = S.shops.filter(s => lower(s.username) !== myName());
    if (!stores.length) {
      box.innerHTML = '<h3>Buy shares</h3><div class="no-results">Abhi koi aur store nahi.</div><div class="modal-actions"><button class="cancel" type="button">Band karein</button></div>';
      box.querySelector('.cancel').onclick = close;
      return;
    }
    box.innerHTML = '<h3>Buy shares</h3>' +
      '<div class="field"><label>Store</label><select id="sh-store"></select></div>' +
      '<div class="field"><label>Kis holder se?</label><select id="sh-seller"></select></div>' +
      '<div class="field"><label>Kitne shares? (poora number)</label><input id="sh-qty" type="number" inputmode="numeric" min="1" step="1" placeholder="e.g. 10"></div>' +
      '<div class="calc-preview" id="sh-prev"></div>' +
      '<div class="modal-actions"><button class="cancel" type="button">Cancel</button><button class="confirm blue" id="sh-next" type="button">Aage: payment</button></div>';
    const selStore = box.querySelector('#sh-store'), selSeller = box.querySelector('#sh-seller');
    const qEl = box.querySelector('#sh-qty'), prev = box.querySelector('#sh-prev'), next = box.querySelector('#sh-next');

    stores.forEach(s => {
      const o = document.createElement('option');
      o.value = s.username;
      o.textContent = s.shop_name + ' · ' + rs(rateOf(s)) + ' per share';
      if (pre.sid && lower(pre.sid) === lower(s.username)) o.selected = true;
      selStore.appendChild(o);
    });
    const curAvail = () => { const o = selSeller.options[selSeller.selectedIndex]; return o && o.dataset.avail ? Number(o.dataset.avail) : 0; };
    const update = () => {
      const rate = rateOf(shopOf(selStore.value)), n = Number(qEl.value) || 0;
      if (!selSeller.value) prev.textContent = 'Is store ke shares abhi sale par nahi hain.';
      else if (!(rate > 0)) prev.textContent = 'Is store ki value abhi 0 hai.';
      else prev.textContent = n + ' × ' + rs(rate) + ' = ' + rs(r2(n * rate)) + ' · available ' + curAvail();
    };
    const fillSellers = () => {
      const list = sellersOf(selStore.value);
      selSeller.innerHTML = '';
      if (!list.length) {
        const o = document.createElement('option'); o.value = ''; o.textContent = 'Abhi koi share sale par nahi';
        selSeller.appendChild(o);
      }
      list.forEach(m => {
        const o = document.createElement('option');
        o.value = m.holder_username;
        o.dataset.avail = num(m.available);
        o.textContent = (m.is_owner ? 'Store owner' : up(m.holder_username)) + ' · ' + num(m.available) + ' available';
        selSeller.appendChild(o);
      });
      update();
    };
    selStore.onchange = fillSellers;
    selSeller.onchange = update;
    qEl.oninput = update;
    box.querySelector('.cancel').onclick = close;
    next.onclick = () => {
      const n = Number(qEl.value), store = selStore.value, rate = rateOf(shopOf(store));
      if (!selSeller.value) return toast('Is store ke shares abhi sale par nahi hain.');
      if (!(n >= 1) || n !== Math.floor(n)) return toast('Shares 1 ya zyada poore number mein likhein.');
      if (n > curAvail()) return toast('Sirf ' + curAvail() + ' shares available hain.');
      if (!(rate > 0)) return toast('Is store ki value abhi 0 hai.');
      buyStep2(box, { store, seller: selSeller.value, qty: n, rate, amount: r2(n * rate) }, close, pre);
    };
    fillSellers();
    if (pre.sid) qEl.focus();
  }

  async function buyStep2(box, d, close, pre) {
    box.innerHTML = '<h3>Payment karein</h3><div class="ow-note">Load ho raha hai…</div>';
    let pd = null;
    try {
      const rows = await q('share_pay_details', { p_holder: d.seller });
      pd = rows && rows[0] ? rows[0] : null;
    } catch (e) { toast(errText(e)); close(); return; }
    if (!pd) { toast('Is holder ne payment details nahi dali.'); close(); return; }

    box.innerHTML = '<h3>Payment karein</h3>' +
      '<div class="pay-box" style="text-align:center">' +
        '<div class="ow-note" style="margin:0 0 4px">Ye amount bhejein</div>' +
        '<div class="ow-big">' + rs(d.amount) + '</div>' +
        '<div class="ow-note" style="margin:8px 0 0"><b>' + esc(METHOD[pd.pay_method] || pd.pay_method) + '</b> · ' + esc(pd.pay_number) + '</div>' +
        '<div class="ow-note" style="margin:4px 0 0">' + d.qty + ' shares of ' + esc(shopName(d.store)) + ' · account ' + esc(up(d.seller)) + '</div>' +
      '</div>' +
      '<div class="field" style="margin-top:12px"><label>Payment ka Transaction ID</label>' +
      '<input id="sh-txn" type="text" maxlength="60" autocomplete="off" placeholder="e.g. 8A7B6C5D"></div>' +
      '<div class="modal-actions"><button class="cancel" id="sh-back" type="button">Wapas</button>' +
      '<button class="confirm blue" id="sh-go" type="button">Request bhejein</button></div>';
    box.querySelector('#sh-back').onclick = () => buyStep1(box, pre, close);
    const go = box.querySelector('#sh-go');
    go.onclick = async () => {
      const txn = box.querySelector('#sh-txn').value.trim();
      if (txn.length < 4) return toast('Transaction ID 4 se zyada characters ki honi chahiye.');
      go.disabled = true;
      const r = await CTX.rpc('share_trade_create', { p_store: d.store, p_seller: d.seller, p_qty: d.qty, p_method: pd.pay_method, p_txn: txn });
      go.disabled = false;
      if (r.error) return toast(errText(r.error));
      toast('Request bhej di gayi. Holder payment check karke approve karega.');
      close();
      refresh();
    };
  }

  function sellDialog(box, pre, close) {
    const holds = S.port.filter(p => num(p.qty) > 0);
    if (!holds.length) {
      box.innerHTML = '<h3>Sell shares</h3><div class="no-results">Aap ke paas koi share nahi.</div><div class="modal-actions"><button class="cancel" type="button">Band karein</button></div>';
      box.querySelector('.cancel').onclick = close;
      return;
    }
    box.innerHTML = '<h3>Sell shares</h3>' +
      '<div class="field"><label>Store</label><select id="sh-hold"></select></div>' +
      '<div class="field"><label>Sale par rakhne wale shares (0 = sale band)</label><input id="sh-sale" type="number" inputmode="numeric" min="0" step="1"></div>' +
      '<div class="calc-preview" id="sh-prev"></div>' +
      '<div class="ow-note" style="margin:6px 0">Buyer aap ko payment karega. Payment aane par aap approve karenge. Rate store value ke hisab se hota hai.</div>' +
      '<div class="modal-actions"><button class="cancel" type="button">Cancel</button><button class="confirm blue" id="sh-save" type="button">Save</button></div>';
    const sel = box.querySelector('#sh-hold'), inp = box.querySelector('#sh-sale'), prev = box.querySelector('#sh-prev');
    holds.forEach(p => {
      const o = document.createElement('option');
      o.value = p.store_username;
      o.textContent = (p.shop_name || up(p.store_username)) + ' · ' + num(p.qty) + ' shares';
      if (pre.sid && lower(pre.sid) === lower(p.store_username)) o.selected = true;
      sel.appendChild(o);
    });
    const cur = () => holds.find(p => lower(p.store_username) === lower(sel.value)) || holds[0];
    const update = () => {
      const p = cur();
      prev.textContent = 'Aap ke paas: ' + num(p.qty) + ' · Abhi sale par: ' + num(p.for_sale) + ' · Rate: ' + rs(rateOf({ value: p.value })) + ' per share';
    };
    sel.onchange = () => { inp.value = num(cur().for_sale); update(); };
    inp.oninput = update;
    inp.value = num(cur().for_sale);
    update();
    box.querySelector('.cancel').onclick = close;
    box.querySelector('#sh-save').onclick = async () => {
      const p = cur(), n = Number(inp.value);
      if (!(n >= 0) || n !== Math.floor(n)) return toast('Number poora likhein (0 ya zyada).');
      if (n > num(p.qty)) return toast('Aap ke sirf ' + num(p.qty) + ' shares hain.');
      const r = await CTX.rpc('share_set_for_sale', { p_store: p.store_username, p_qty: n });
      if (r.error) return toast(errText(r.error));
      toast(n > 0 ? 'Sale par laga diya: ' + n + ' shares.' : 'Sale band kar diya.');
      close();
      refresh();
    };
  }

  // ---------- loading ----------
  function paintAll() { roots().forEach(paint); }

  async function load() {
    if (!CTX) return;
    if (CTX.guest && CTX.guest()) { S.err = 'Shares ke liye account login chahiye.'; S.loaded = true; paintAll(); return; }
    const grab = async fn => { try { return await fn(); } catch (e) { S.err = errText(e); return null; } };
    const [shops, port, market, trades] = await Promise.all([
      grab(() => CTX.shops()),
      grab(() => q('my_share_portfolio')),
      grab(() => q('share_market')),
      grab(() => q('my_share_trades'))
    ]);
    if (shops) S.shops = shops;
    if (port) S.port = port;
    if (market) S.market = market;
    if (trades) S.trades = trades;
    if (shops || port || market || trades) S.err = '';
    S.loaded = true;
    S.pending = S.trades.filter(x => x.i_am_seller && x.status === 'pending').length;
    if (trades && CTX.syncLedger) {
      // index.html: approved trades become cash entries in the ledger (once each)
      const changed = CTX.syncLedger(S.trades.filter(x => x.status === 'approved'), shopName);
      if (changed && CTX.afterSync) CTX.afterSync();
    }
    if (CTX.onBadge) CTX.onBadge(S.pending);
    paintAll();
  }

  function refresh() { return load(); }

  // ---------- public ----------
  const CSS =
    '.sh-badge{display:inline-block;margin-left:6px;background:var(--ledger-red,#8B2635);color:var(--bg,#fff);font-size:11px;font-weight:700;padding:1px 7px;border-radius:99px;vertical-align:middle}' +
    '.kh-share .gt-card{min-width:0;flex:1 1 30%}' +
    '.kh-share .stock-card{position:relative}' +
    '.kh-tap{cursor:pointer}' +
    '.tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;overflow:visible}' +
    '.tabs .tab-btn{flex:none;min-width:0;white-space:nowrap;padding:9px 6px;font-size:13px}' +
    '.kh-share .gt-card .value{font-size:18px;white-space:nowrap}';
  function injectCss() {
    if (document.getElementById('kh-share-css')) return;
    const s = document.createElement('style'); s.id = 'kh-share-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  function setContext(ctx) { CTX = ctx; injectCss(); }

  function screen() {
    const root = document.createElement('div');
    root.className = 'kh-share';
    root.addEventListener('click', onClick);
    if (!CTX) { root.innerHTML = box('<div class="no-results">Shares load nahi hue.</div>'); return root; }
    paint(root);
    load();
    return root;
  }

  function badgeHtml() { return S.pending ? '<span class="sh-badge">' + S.pending + '</span>' : ''; }

  // index.html wiring (script.js reads window.KHShare; the ledger lives in script.js)
  function mountIndex() {
    const ks = window.__ks, kd = window.__kd;
    if (!ks || !kd) return;
    setContext({
      rpc: (fn, args) => Promise.resolve(ks.rpc(fn, args)).then(r => r || { data: null, error: null }, e => ({ data: null, error: e })),
      shops: () => ks.publicShops(),
      me: () => ({ username: lower(ks.username), uid: ks.userId ? ks.userId() : '' }),
      guest: () => !!ks.guest,
      legacy: () => (kd.get().shareDeals || []).filter(d => d.req == null),
      deleteLegacy: id => {
        const D = kd.get();
        D.shareDeals = (D.shareDeals || []).filter(x => String(x.id) !== String(id));
        kd.save();
      },
      syncLedger: (trades, nameOf) => {
        const D = kd.get();
        D.shareDeals = D.shareDeals || [];
        const have = new Set(D.shareDeals.filter(d => d.req != null).map(d => d.role + ':' + d.req));
        let added = 0;
        trades.forEach(t => {
          const role = t.i_am_seller ? 'seller' : 'buyer';
          if (have.has(role + ':' + t.id)) return;
          const seller = role === 'seller';
          D.shareDeals.push({
            id: 'r' + t.id + role.charAt(0), req: t.id, role,
            type: seller ? 'sell' : 'buy',
            sid: lower(t.store_username),
            store: nameOf(t.store_username),
            qty: num(t.qty), rate: num(t.rate), amount: num(t.amount),
            time: Date.parse(t.decided_at) || Date.now(),
            with: seller ? lower(t.buyer_username) : lower(t.seller_username)
          });
          have.add(role + ':' + t.id);
          added++;
        });
        if (added) kd.save();
        return added > 0;
      },
      afterSync: () => { if (kd.screen() === 'share' && !kd.hasModal()) kd.render(); },
      openModal: pre => kd.openModal(Object.assign({ type: 'share' }, pre)),
      toast: m => kd.toast(m),
      onBadge: () => { const b = document.getElementById('tab-share-b'); if (b) b.innerHTML = badgeHtml(); }
    });
    window.KHShare = {
      screen: screen,
      modal: pre => buildModal(pre, () => kd.closeModal()),
      badgeHtml: badgeHtml,
      refresh: refresh
    };
    setTimeout(() => load(), 2500);
    setInterval(() => { if (!document.hidden && !ks.guest) load(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  }

  window.KHShareUI = {
    setContext, screen, refresh, modal: buildModal, badgeHtml, mountIndex, open: openFresh,
    rateOf, errText, rs, r2, TOTAL, S
  };
})();
