// My Khata - owner salary, owner account, cloud card, expense buttons and sync circle style.
// Ye script.js ke baad load hota hai (cloud.js ki boot chain se).

(function () {
  const ls = localStorage;

  // ---------- Styles: app ke apne variables use hote hain, dark mode bhi chalta hai ----------
  const css = `
.exp-row{display:flex;gap:10px;align-items:stretch;margin:4px 0 14px}
.exp-big{flex:1;border:0;border-radius:14px;padding:16px 14px;background:var(--accent,#4aa8e8);color:var(--on-accent,#fff);font:700 16px Inter,sans-serif;text-align:left;cursor:pointer;box-shadow:var(--card-shadow)}
.exp-big small{display:block;font:500 12px Inter,sans-serif;opacity:.9;margin-top:4px}
.exp-small{width:34%;min-width:96px;border:1px solid var(--line,#e5e5e5);border-radius:14px;padding:16px 10px;background:var(--card2,#f2f2f2);color:var(--ink,#333);font:600 13px Inter,sans-serif;cursor:pointer}
.sync-dot[data-s="synced"] i{width:8px;height:8px}
.ow-card{background:var(--card2,#f2f2f2);border-radius:14px;padding:14px;margin:10px 0;box-shadow:var(--card-shadow)}
.ow-card label{display:block;font:600 12px Inter,sans-serif;color:var(--ink-soft,#777);margin:10px 0 4px}
.ow-card input{width:100%;padding:10px 12px;border:1px solid var(--line,#e5e5e5);border-radius:10px;background:var(--input,#f9f9f9);color:var(--ink,#333);font:500 15px Inter,sans-serif}
.ow-big{font:800 24px Inter,sans-serif;color:var(--ink,#333);margin:2px 0}
.ow-hist{font:500 13px Inter,sans-serif;color:var(--ink-soft,#777);padding:8px 2px;border-bottom:1px dashed var(--line,#e5e5e5)}
.ow-note{font:500 12px Inter,sans-serif;color:var(--ink-soft,#777);margin-top:4px}
`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  // ---------- Helpers ----------
  const ym = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const money = n => 'Rs ' + Math.round(Number(n) || 0).toLocaleString('en-US');
  const owner = () => { const D = window.__kd.get(); return (D.owner = D.owner || { salary: 0, day: 1, balance: 0, paid: [] }); }; // app data comes from script.js (its data is not a global)

  // Is mahine ki salary abhi cut honi baaqi hai?
  const dueNow = () => {
    const o = owner(), now = new Date();
    return o.salary > 0 && now.getDate() >= o.day && !o.paid.some(p => p.m === ym(now));
  };

  // Chhota DOM helper: h('button', {class:'x', on: fn}, 'text')
  function h(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(k => {
      if (k === 'on') n.onclick = attrs.on;
      else n.setAttribute(k, attrs[k]);
    });
    kids.forEach(k => n.append(k));
    return n;
  }

  // Salary cut: business expense ban kar owner ke account mein jama hoti hai
  function paySalary() {
    const o = owner(), m = ym(new Date());
    if (!(o.salary > 0)) return Nek('Pehle salary amount save karein');
    if (o.paid.some(p => p.m === m)) return Nek('Is mahine ki salary pehle hi cut ho chuki hai');
    WoXS('business', 'Owner salary (' + m + ')', o.salary);
    o.balance += o.salary;
    o.paid.push({ m, amount: o.salary, at: Date.now() });
    $O();
    Nek('Salary owner ke account mein chali gayi');
    ynNo();
  }

  // ---------- Settings page: Owner & Cloud ----------
  function rows() {
    const o = owner(), ks = window.__ks;
    const st = ks && ks.status ? ks.status() : { label: 'Local' };

    const sal = h('input', { type: 'number', inputmode: 'decimal', id: 'ow-sal', value: o.salary || '', placeholder: 'e.g. 50000' });
    const day = h('input', { type: 'number', inputmode: 'numeric', min: '1', max: '28', id: 'ow-day', value: o.day || 1 });

    const saveSalary = () => {
      const oo = owner();
      oo.salary = Math.max(0, Number(sal.value) || 0);
      oo.day = Math.min(28, Math.max(1, Math.round(Number(day.value) || 1)));
      $O();
      Nek('Salary save ho gayi');
      ynNo();
    };

    const history = o.paid.slice(-6).reverse().map(p =>
      h('div', { class: 'ow-hist' }, p.m + '  ·  ' + money(p.amount)));

    return [
      h('div', { class: 'section-title' }, 'Owner account'),
      h('div', { class: 'ow-card' },
        h('div', { class: 'ow-note' }, 'Owner ka account. Salary cut hoti hai aur yahan jama hoti hai.'),
        h('div', { class: 'ow-big' }, money(o.balance)),
        h('label', {}, 'Monthly salary (Rs)'), sal,
        h('label', {}, 'Har mahine ki tareekh (1 se 28)'), day,
        h('button', { class: 'add-btn', style: 'margin-top:12px', on: saveSalary }, 'Save salary'),
        h('button', { class: 'add-btn secondary', style: 'margin-top:8px', on: paySalary },
          dueNow() ? 'Salary cut karke account mein dalein' : 'Is mahine ki salary cut karein')
      ),
      ...history,
      h('div', { class: 'section-title' }, 'Cloud'),
      h('div', { class: 'ow-card' },
        h('div', { class: 'ow-big' }, '☁ ' + st.label),
        h('div', { class: 'ow-note' }, 'Sara data cloud par save hota hai. Naye phone par login karke wahi data milega.'),
        h('button', {
          class: 'add-btn blue', style: 'margin-top:12px',
          on: () => { if (ks && ks.push) ks.push(); Nek('Sync shuru ho gaya'); }
        }, 'Abhi sync karein')
      )
    ];
  }

  // Salary ka reminder: din mein ek dafa, jab due ho
  function remind() {
    const m = ym(new Date());
    if (dueNow() && ls.getItem('kh_salary_nag') !== m) {
      ls.setItem('kh_salary_nag', m);
      setTimeout(() => Nek('Owner ki salary due hai. Settings > Owner & Cloud'), 2500);
    }
  }

  window.KHOwner = { rows, paySalary, dueNow };
  remind();
})();
