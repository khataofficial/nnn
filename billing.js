/* My Khata · subscription payment (index.html, Subscription screen).
 * The owner pays with JazzCash / EasyPaisa / bank, then sends the transaction ID here.
 * submit_payment() (sql/01-khata-base.sql) stores it as "pending". The admin approves it on
 * admin.html, which sets the plan and its expiry. The app shows the status below the form.
 */
(function () {
  'use strict';

  const METHODS = [['jazzcash', 'JazzCash'], ['easypaisa', 'EasyPaisa']];
  const LABEL = { jazzcash: 'JazzCash', easypaisa: 'EasyPaisa' };
  const STATUS = { pending: ['restock', 'Pending approval'], approved: ['ok', 'Approved'], rejected: ['fail', 'Rejected'] };
  const ERR = {
    TXN_USED: 'Ye transaction ID pehle use ho chuki hai.',
    LOGIN_REQUIRED: 'Pehle login karein.',
    BAD_PLAN: 'Plan chunein.',
    BAD_METHOD: 'Payment method chunein.'
  };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function errText(e) {
    const m = String((e && (e.message || e.hint)) || '');
    for (const k in ERR) if (m.indexOf(k) > -1) return ERR[k];
    return m || 'Kuch masla hua. Dobara koshish karein.';
  }
  const when = v => { const t = Date.parse(v); return isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : ''; };

  window.KHBilling = {
    // host = the Subscription screen element. plan = 'monthly' | 'yearly'. prices = { monthly, yearly }.
    mount(host, plan, prices) {
      const ks = window.__ks, kd = window.__kd;
      if (!ks || !kd || ks.guest || !host) return;

      const D = kd.get();
      let method = (D.shop && D.shop.paymentMethod) || 'jazzcash';
      if (!METHODS.some(m => m[0] === method)) method = 'jazzcash';
      const planName = plan === 'yearly' ? 'Yearly' : 'Monthly';

      const box = document.createElement('div');
      box.className = 'pay-box kh-txn';
      box.style.marginTop = '14px';
      box.innerHTML =
        '<h3 style="margin:0 0 6px">Payment ka transaction ID bhejein</h3>' +
        '<div class="strict-hint" style="margin-bottom:10px">Rs ' + esc(prices[plan]) + ' (' + planName + ') bhejne ke baad transaction ID yahan likhein. ' +
        'Admin check karke plan activate karega. Phir app dobara kholein.</div>' +
        '<div class="paymethod-row" id="tx-m"></div>' +
        '<div class="field" style="margin-top:10px"><label>Transaction ID</label>' +
        '<input id="tx-id" type="text" maxlength="60" autocomplete="off" placeholder="e.g. 8A7B6C5D"></div>' +
        '<button class="add-btn" id="tx-go" type="button" style="margin-bottom:0">Payment submit karein</button>' +
        '<div id="tx-hist" style="margin-top:12px"></div>';
      host.appendChild(box);

      const mrow = box.querySelector('#tx-m');
      const paintMethods = () => {
        mrow.innerHTML = '';
        METHODS.forEach(([v, l]) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'paymethod-opt' + (v === method ? ' on' : '');
          b.textContent = l;
          b.onclick = () => { method = v; paintMethods(); };
          mrow.appendChild(b);
        });
      };
      paintMethods();

      const go = box.querySelector('#tx-go');
      const input = box.querySelector('#tx-id');
      const send = async () => {
        const txn = input.value.trim();
        if (txn.length < 4 || txn.length > 60) return kd.toast('Transaction ID 4 se 60 characters ki honi chahiye.');
        go.disabled = true;
        const r = await ks.rpc('submit_payment', { p_plan: plan, p_method: method, p_txn: txn });
        go.disabled = false;
        if (r.error) return kd.toast(errText(r.error));
        input.value = '';
        kd.toast('Payment request bhej di gayi. Admin approve karega.');
        loadHistory();
      };
      go.onclick = send;
      input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });

      async function loadHistory() {
        const list = box.querySelector('#tx-hist');
        if (!list) return;
        const r = await ks.from('payment_requests')
          .select('plan,amount,method,txn_id,status,created_at')
          .order('created_at', { ascending: false })
          .limit(5);
        if (r.error || !Array.isArray(r.data) || !r.data.length) { list.innerHTML = ''; return; }
        list.innerHTML = '<div class="section-title" style="margin:0 0 6px">Aap ki payments</div>' +
          r.data.map(p => {
            const st = STATUS[p.status] || ['fail', p.status];
            return '<div class="ledger-line"><div class="l-desc"><div class="l-name">' +
              (p.plan === 'yearly' ? 'Yearly' : 'Monthly') + ' · Rs ' + esc(p.amount) + '</div>' +
              '<div class="l-meta">' + esc(LABEL[p.method] || p.method) + ' · ' + esc(p.txn_id) + ' · ' + when(p.created_at) + '</div></div>' +
              '<span class="stock-badge ' + st[0] + '">' + st[1] + '</span></div>';
          }).join('');
      }
      loadHistory();
    }
  };
})();
