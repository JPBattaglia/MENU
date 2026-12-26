// Cleaner dropdowns for the Contact page's two forms (owner, Dec 25, 2026): each choice on its own row with a divider,
// sections with a heading, a tick on the chosen one. The real <select> stays underneath and holds the value, so the
// forms work as before, and it is what shows if this script doesn't load.
(() => {
  'use strict';
  let count = 0, closeOpen = null;
  document.querySelectorAll('select[data-dropdown]').forEach(select => {
    const id = 'mmdd' + (++count), label = document.querySelector(`label[for="${select.id}"]`);
    const make = (tag, className, text) => { const el = document.createElement(tag); el.className = className; if (text) el.textContent = text; return el; };
    const wrap = make('div', 'mm-dd'), button = make('button', 'mm-dd-button'), value = make('span', 'mm-dd-value'), list = make('div', 'mm-dd-list');
    button.type = 'button'; button.id = id;
    button.setAttribute('role', 'combobox'); button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false'); button.setAttribute('aria-controls', id + 'list');
    if (select.required) button.setAttribute('aria-required', 'true');
    const name = label ? label.textContent.replace('*', '').trim() : '';
    button.setAttribute('aria-label', name);
    list.id = id + 'list'; list.hidden = true; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', name);
    button.append(value);
    select.before(wrap); wrap.append(select, button, list);
    select.classList.add('mm-dd-native'); select.tabIndex = -1; select.setAttribute('aria-hidden', 'true');
    if (label) label.htmlFor = id;
    let rows = [], active = -1, typed = '', typedAt = 0;

    function sync() {
      const picked = select.selectedOptions[0];
      value.textContent = picked ? picked.textContent : '';
      button.setAttribute('aria-label', picked && picked.value ? `${name}: ${picked.textContent}` : name);
      wrap.classList.toggle('is-empty', !select.value);
      button.disabled = select.disabled;
      if (select.disabled) close();
    }
    function row(option, parent) {
      if (!option.value) return; // the label line, already shown in the box
      const el = make('div', 'mm-dd-option', option.textContent);
      el.id = `${id}o${rows.length}`; el.setAttribute('role', 'option'); el.setAttribute('aria-selected', String(option.selected));
      const at = rows.length;
      el.addEventListener('click', () => pick(at));
      el.addEventListener('pointermove', () => { if (active !== at) mark(at, false); });
      rows.push({ el, option }); parent.append(el);
    }
    function draw() {
      rows = []; list.replaceChildren();
      [...select.children].forEach(child => {
        if (child.tagName !== 'OPTGROUP') { row(child, list); return; }
        const group = make('div', 'mm-dd-group'), head = make('div', 'mm-dd-head', child.label);
        group.setAttribute('role', 'group'); group.setAttribute('aria-label', child.label); head.setAttribute('aria-hidden', 'true');
        group.append(head); [...child.children].forEach(option => row(option, group)); list.append(group);
      });
    }
    function mark(at, scroll = true) {
      if (rows[active]) rows[active].el.classList.remove('is-active');
      active = at;
      const now = rows[at];
      if (!now) { button.removeAttribute('aria-activedescendant'); return; }
      now.el.classList.add('is-active'); button.setAttribute('aria-activedescendant', now.el.id);
      if (!scroll) return;
      // Scrolls the list only, never the page; the first row brings its section heading along.
      const box = list.getBoundingClientRect(), r = now.el.getBoundingClientRect();
      if (at === 0) list.scrollTop = 0;
      else if (r.top < box.top + 34) list.scrollTop -= box.top + 34 - r.top;
      else if (r.bottom > box.bottom) list.scrollTop += r.bottom - box.bottom + 6;
    }
    function open() {
      if (button.disabled || !list.hidden) return;
      if (closeOpen) closeOpen();
      draw(); if (!rows.length) return;
      list.hidden = false; wrap.classList.add('is-open'); button.setAttribute('aria-expanded', 'true'); closeOpen = close;
      mark(Math.max(0, rows.findIndex(r => r.option.selected)));
    }
    function close() {
      if (list.hidden) return;
      list.hidden = true; wrap.classList.remove('is-open'); button.setAttribute('aria-expanded', 'false'); button.removeAttribute('aria-activedescendant');
      active = -1; if (closeOpen === close) closeOpen = null;
    }
    function pick(at) {
      const chosen = rows[at]; if (!chosen) return;
      select.value = chosen.option.value; close(); wrap.classList.remove('is-missing'); sync(); button.focus();
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    // Pressing a choice must not move focus to the page behind, which would close the list before the click lands.
    list.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => { if (list.hidden) open(); else close(); });
    button.addEventListener('keydown', event => {
      const key = event.key, shown = !list.hidden;
      if (key === 'Tab') { close(); return; }
      if (key === 'Escape') { if (shown) { event.preventDefault(); close(); } return; }
      if (key === 'Enter' || (key === ' ' && Date.now() - typedAt > 700)) { event.preventDefault(); if (shown) pick(active); else open(); return; }
      const step = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: rows.length - 1 }[key];
      if (step !== undefined) { event.preventDefault(); if (!shown) open(); else mark(Math.min(rows.length - 1, Math.max(0, step))); return; }
      if (key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault(); open();
      typed = Date.now() - typedAt > 700 ? key.toLowerCase() : typed + key.toLowerCase(); typedAt = Date.now();
      const found = rows.findIndex(r => r.option.textContent.toLowerCase().startsWith(typed));
      if (found >= 0) mark(found);
    });
    document.addEventListener('pointerdown', event => { if (!wrap.contains(event.target)) close(); });
    wrap.addEventListener('focusout', event => { if (event.relatedTarget && !wrap.contains(event.relatedTarget)) close(); });
    // The page's scripts still talk to the select: pass its focus, changes and "please choose" on to the box.
    select.addEventListener('focus', () => button.focus());
    select.addEventListener('change', sync);
    select.addEventListener('invalid', event => {
      event.preventDefault(); wrap.classList.add('is-missing');
      setTimeout(() => { if (select.form && select.form.querySelector(':invalid') === select) button.focus(); });
    });
    new MutationObserver(sync).observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    window.addEventListener('pageshow', sync);
    sync();
  });
})();
