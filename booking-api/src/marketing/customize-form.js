// The Customize window's manners, shared by the menu and website generators (owner, Dec 27, 2026):
//   - picking a colour turns "Use it" on (it used to be dropped when the box was missed);
//   - the browser no longer blocks the update silently over a field in a closed section (order link without https://);
//     the worker checks every field and tidies links itself;
//   - a mistake is shown beside its field, with the window and everything typed still there, not on a separate page;
//   - the logo in use is shown small, and can be removed.
// Added as the page is served (like framed.js), so previews stored before this get it too. Without the script the form
// still posts the old way and the worker still answers with a redirect.
// Kept as text: the worker's bundler can add helper calls to real functions that the page doesn't have.
const CUSTOMIZE_FORM = String.raw`function customizeForm() {
  var form = document.querySelector("#mm-own form"); if (!form) return;
  var box = form.parentNode, dialog = form.closest("dialog"), busy = box.querySelector(".mm-own-busy"), f = form.elements;
  var site = /website-preview/.test(form.getAttribute("action")), limit = site ? 5 * 1024 * 1024 : 1.5 * 1024 * 1024;
  function el(t, c, txt) { var n = document.createElement(t); if (c) n.className = c; if (txt) n.textContent = txt; return n; }

  // Colour: choosing one means wanting it.
  if (f.brand && f.use_brand) ["input", "change"].forEach(function (ev) { f.brand.addEventListener(ev, function () { f.use_brand.checked = true; }); });

  // Errors: beside the field when the worker names one, else at the top of the window.
  function clear(name) {
    form.querySelectorAll(".mm-own-err" + (name ? '[data-for="' + name + '"]' : "")).forEach(function (n) { n.remove(); });
    form.querySelectorAll('[aria-invalid="true"]').forEach(function (i) { if (!name || i.name === name) { i.removeAttribute("aria-invalid"); i.removeAttribute("aria-describedby"); } });
  }
  function fail(text, name) {
    clear();
    var err = el("p", "mm-own-err", text); err.id = "mm-own-err"; err.setAttribute("role", "alert");
    var input = name && name !== "menu_json" ? form.querySelector('[name="' + name + '"]:not([type=hidden])') : null;
    var items = name === "menu_json" ? form.querySelector(".mm-own-items") : null;
    if (input) {
      err.dataset.for = name;
      var group = input.closest("details"); if (group) group.open = true;
      var after = input.closest("label") || input; after.parentNode.insertBefore(err, after.nextSibling);
      input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", err.id);
      input.focus({ preventScroll: true }); (input.closest("label") || input).scrollIntoView({ block: "center" });
    } else if (items) { items.open = true; items.parentNode.insertBefore(err, items); err.scrollIntoView({ block: "center" }); }
    else { form.insertBefore(err, form.firstChild); err.scrollIntoView({ block: "center" }); }
  }
  form.addEventListener("input", function (e) { if (e.target.name && e.target.type !== "file") clear(e.target.name); });
  if (f.photos) f.photos.addEventListener("change", function () { if (f.photos.files.length) clear("photos"); });

  // The logo: the one in use (or just chosen), small, with Remove / Undo.
  var logo = f.logo;
  if (logo) {
    var shown = document.querySelector('img[data-logo], img[src^="img/logo."]'), now = shown ? shown.getAttribute("src") : "";
    var remove = el("input"); remove.type = "hidden"; remove.name = "remove_logo"; remove.value = ""; form.appendChild(remove);
    var row = el("div", "mm-own-logo"), pic = el("img"), words = el("span"), act = el("button", "mm-own-logo-x"); act.type = "button"; pic.alt = "";
    row.appendChild(pic); row.appendChild(words); row.appendChild(act);
    var label = logo.closest("label"); label.parentNode.insertBefore(row, label.nextSibling);
    var made = "";
    var draw = function () {
      var file = logo.files && logo.files[0];
      if (made) { URL.revokeObjectURL(made); made = ""; }
      row.hidden = !file && !now; if (row.hidden) return;
      if (file) made = URL.createObjectURL(file);
      pic.src = made || now; pic.style.opacity = remove.value ? ".35" : "";
      words.textContent = file ? "New logo, added when you update" : remove.value ? "Removed when you update" : "Your logo now";
      act.textContent = file ? "Cancel" : remove.value ? "Undo" : "Remove";
      act.setAttribute("aria-label", file ? "Cancel the new logo" : remove.value ? "Keep the logo" : "Remove the logo");
    };
    act.addEventListener("click", function () {
      if (logo.files && logo.files[0]) { logo.value = ""; if (f.logo_info) f.logo_info.value = ""; } else remove.value = remove.value ? "" : "1";
      draw();
    });
    logo.addEventListener("change", function () {
      var file = logo.files && logo.files[0]; if (file) clear("logo");
      var bad = !file ? "" : ["image/png", "image/jpeg", "image/webp"].indexOf(file.type) < 0 ? "The logo has to be a PNG, JPG or WebP image." : file.size > limit ? "That logo is over " + (site ? "5" : "1.5") + " MB. Try a smaller PNG or JPG." : "";
      if (bad) { logo.value = ""; fail(bad, "logo"); } else if (file) remove.value = "";
      draw();
    });
    draw();
  }

  // Update: sent from here, so a mistake comes back to this window.
  var sending = false;
  form.noValidate = true; form.onsubmit = null; form.removeAttribute("onsubmit");
  dialog.addEventListener("cancel", function (e) { if (sending) e.preventDefault(); });
  function wait(on) { sending = on; box.classList.toggle("busy", on); busy.hidden = !on; form.hidden = on; }
  form.addEventListener("submit", function (e) {
    e.preventDefault(); if (sending) return;
    clear(); var body = new FormData(form); wait(true); dialog.scrollTop = 0;
    fetch(form.getAttribute("action"), { method: "POST", body: body, headers: { Accept: "application/json" } })
      .then(function (r) { return r.json().catch(function () { return {}; }); }, function () { return { error: "We couldn't reach Menu-made. Check your connection and try again. Nothing you typed is lost." }; })
      .then(function (a) {
        if (a.ok && a.url) { location.assign(a.url); return; }
        wait(false); fail(a.error || "That didn't update. Please try again.", a.field);
      });
  });
}`;

const STYLE = `<style>
.mm-own .mm-own-err { margin: 0; padding: 10px 12px; border-radius: 8px; background: #5a1420; color: #fff; font-weight: 600; }
.mm-own [aria-invalid="true"] { outline: 2px solid #ffb4a8; outline-offset: 2px; }
.mm-own .mm-own-logo { display: flex; align-items: center; gap: 12px; } .mm-own .mm-own-logo[hidden] { display: none; }
.mm-own .mm-own-logo img { width: 72px; height: 48px; margin: 0; padding: 4px; box-sizing: border-box; object-fit: contain; border-radius: 8px; background: repeating-conic-gradient(#8fa3ab 0 25%, #b9c7cc 0 50%) 0 0 / 14px 14px; box-shadow: none; filter: none; }
.mm-own .mm-own-logo span { flex: 1; font-size: 14px; } .mm-own .mm-own-logo-x { min-height: 44px; padding: 8px 14px; background: transparent; box-shadow: inset 0 0 0 1px #ffffff66; font-size: 14px; }
</style>`;
const SCRIPT = `<script>document.addEventListener("DOMContentLoaded", ${CUSTOMIZE_FORM});</script>`;
const customizeAware = (html) => String(html).includes('id="mm-own"') ? String(html).replace("</head>", () => `${STYLE}\n${SCRIPT}\n</head>`) : String(html);

export { customizeAware };
