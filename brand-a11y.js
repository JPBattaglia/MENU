// MΞNU name for screen readers and search (owner, Dec 14, 2026: "keep the look and fix both").
// The plan names are drawn with a Greek capital Xi (Ξ), which a screen reader may say as "M Xi N U" and which search
// does not match to "MENU". Every "MΞNU" a visitor sees, written in the page or added later by script, keeps its look
// but is read as "MENU": the visible word is aria-hidden and a visually hidden "MENU" sits beside it. The whole text
// node goes into one <mm-brand> element, so flex and grid layouts get the same single item they had before; custom
// element names (not spans) keep the site's "… span {display:block}" rules from touching it. Meta descriptions and
// structured data say plain "MENU" in the HTML itself.
(() => {
  'use strict';
  const WORD = 'MΞNU';
  const SKIP = 'script,style,noscript,textarea,select,option,title,svg,[contenteditable],mm-brand';
  const style = document.createElement('style');
  style.textContent = 'mm-brand,mm-seen{display:inline}mm-said{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important;border:0!important}';
  (document.head || document.documentElement).appendChild(style);

  const wrap = node => {
    const parent = node.parentNode;
    if (!parent || !node.data.includes(WORD) || (parent.closest && parent.closest(SKIP))) return;
    const outer = document.createElement('mm-brand');
    node.data.split(WORD).forEach((part, i) => {
      if (i) {
        const seen = document.createElement('mm-seen');
        seen.setAttribute('aria-hidden', 'true');
        seen.textContent = WORD;
        const said = document.createElement('mm-said');
        said.textContent = 'MENU';
        outer.append(seen, said);
      }
      if (part) outer.append(part);
    });
    parent.replaceChild(outer, node);
  };

  const fix = root => {
    if (!root) return;
    if (root.nodeType === 3) { wrap(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1 && root.closest(SKIP)) return;
    const found = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: n => n.data.includes(WORD) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    });
    while (walker.nextNode()) found.push(walker.currentNode);
    found.forEach(wrap);
  };

  const start = () => {
    fix(document.body);
    new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'characterData') wrap(r.target);
        else r.addedNodes.forEach(fix);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
