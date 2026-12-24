(() => {
  if (window.top !== window.self) { document.body.textContent = "Please open this page directly."; return; } // no embedding in other sites
  const cfg = window.PORTAL, $ = id => document.getElementById(id);
  const TYPES = ["Change wording", "Change the design", "Add or swap a picture", "Something is broken", "Email, domain or IT help", "Question or idea"];
  const MAX_FILES = 6, KEY = "portal-code", DRAFT = "portal-draft";
  let code = "", shots = [], requestToken = "";

  // Demo backend: only ever on the developer's own computer, so a real client can never get a pretend "sent".
  const DEMO = ["127.0.0.1", "localhost"].includes(location.hostname);
  const demo = { n: 2, items: [
    { id: "R-0002", date: "2026-12-22", title: "Swap the photo on the About page", status: "Ready for your review", reply: "The new photo is in place. Let me know if you'd like it cropped differently." },
    { id: "R-0001", date: "2026-12-18", title: "Update the phone number", status: "Done", reply: "" }] };
  const demoCall = b => {
    if (b.action === "hello") return { ok: true, name: "Demo", site: new URLSearchParams(location.search).get("site") || "Your Website", pages: ["Home", "About", "Contact"] };
    if (b.action === "list") return { ok: true, items: demo.items };
    const id = "R-" + String(++demo.n).padStart(4, "0");
    demo.items.unshift({ id, date: new Date().toISOString().slice(0, 10), title: b.title, status: "Received", reply: "" });
    return { ok: true, id };
  };

  async function call(body) {
    if (DEMO) return demoCall(body);
    if (!cfg.endpoint) throw new Error("not connected");
    // A plain-text body avoids a CORS preflight, which Apps Script cannot answer.
    const r = await fetch(cfg.endpoint, { method: "POST", body: JSON.stringify({ code, ...body }) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
  const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");

  async function open(c) {
    code = c;
    const r = await call({ action: "hello" });
    if (!r.ok) return false;
    store.set(KEY, c);
    if (r.site) { $("studio").textContent = cfg.studio + ":"; $("site").textContent = r.site; document.title = cfg.studio + ": " + r.site; }
    // Keep the code after # so a home-screen install opens signed in. Browsers never send that part to the web host.
    history.replaceState(null, "", location.pathname + location.search + "#" + encodeURIComponent(c));
    $("hello").textContent = "Hi, " + r.name; $("hello").hidden = false;
    $("page").replaceChildren(...[...r.pages, "Whole site", "Not on the website", "Not sure"].map(p => new Option(p)));
    $("gate").hidden = true; $("app").hidden = false;
    restoreDraft(); loadList();
    return true;
  }

  /* form */
  $("types").append(...TYPES.map((t, i) => {
    const l = document.createElement("label"), inp = document.createElement("input"), s = document.createElement("span");
    inp.type = "radio"; inp.name = "type"; inp.value = t; inp.checked = i === 0; s.textContent = t; l.append(inp, s); return l;
  }));
  const saveDraft = () => store.set(DRAFT, JSON.stringify({ title: $("title").value, details: $("details").value }));
  function restoreDraft() { try { const d = JSON.parse(store.get(DRAFT)); if (d) { $("title").value = d.title; $("details").value = d.details; } } catch {} }
  ["title", "details"].forEach(i => $(i).addEventListener("input", saveDraft));

  // Re-encode in the browser: smaller uploads, and photo location data is stripped.
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      let scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), out;
      for (let q = .88, i = 0; i < 6; i++) {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL("image/jpeg", q);
        if (out.length < 2e6) return out;
        scale *= .8; q -= .06;
      }
      return out;
    } finally { URL.revokeObjectURL(url); }
  }
  async function addFiles(files) {
    $("formMsg").textContent = "";
    for (const f of files) {
      if (shots.length >= MAX_FILES) { $("formMsg").textContent = "You can add up to 6 pictures per request."; break; }
      try { shots.push(await shrink(f)); }
      catch { $("formMsg").textContent = `"${f.name}" couldn't be opened as a picture. Try a screenshot of it instead.`; }
    }
    drawThumbs();
  }
  function drawThumbs() {
    $("thumbs").replaceChildren(...shots.map((src, i) => {
      const li = document.createElement("li"), im = new Image(), b = document.createElement("button");
      im.src = src; im.alt = "Picture " + (i + 1); b.type = "button"; b.textContent = "\u00d7"; b.setAttribute("aria-label", "Remove picture " + (i + 1));
      b.onclick = () => { shots.splice(i, 1); drawThumbs(); }; li.append(im, b); return li;
    }));
  }
  $("files").addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; addFiles(f); });
  const drop = $("drop");
  ["dragover", "dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => {
    e.preventDefault(); drop.classList.toggle("over", ev === "dragover");
    if (ev === "drop") addFiles([...e.dataTransfer.files]);
  }));
  document.addEventListener("paste", e => {
    const f = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith("image/"));
    if (f.length && !$("app").hidden && !$("paneNew").hidden) { e.preventDefault(); addFiles(f); }
  });

  $("reqForm").addEventListener("submit", async e => {
    e.preventDefault();
    const title = $("title").value.trim(), details = $("details").value.trim();
    if (!title) { $("formMsg").textContent = "Please add a short title."; return $("title").focus(); }
    if (!details) { $("formMsg").textContent = "Please describe what you'd like."; return $("details").focus(); }
    const b = $("send"); b.disabled = true; b.textContent = "Sending\u2026"; $("formMsg").textContent = "";
    requestToken = requestToken || newToken(); // same token on a retry, so it can't be filed twice
    try {
      const r = await call({ action: "submit", token: requestToken, title, details, type: document.querySelector("[name=type]:checked").value,
        page: $("page").value, when: $("when").value, images: shots });
      if (!r.ok) throw new Error(r.error);
      requestToken = ""; shots = []; drawThumbs(); store.set(DRAFT, null); $("reqForm").reset();
      $("doneId").textContent = r.id; $("reqForm").hidden = true; $("done").hidden = false; $("done").focus(); loadList();
    } catch { $("formMsg").textContent = "That didn't go through. Nothing you typed was lost. Please try again in a minute."; }
    b.disabled = false; b.textContent = "Send request";
  });
  $("another").onclick = () => { $("done").hidden = true; $("reqForm").hidden = false; $("title").focus(); };

  /* list */
  async function loadList() {
    $("listMsg").textContent = "Loading\u2026";
    try {
      const r = await call({ action: "list" }); if (!r.ok) throw 0;
      const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; n.textContent = x; return n; };
      $("list").replaceChildren(...r.items.map(i => {
        const li = document.createElement("li"), m = el("div", "meta", ""), s = el("span", "status", i.status); s.dataset.s = i.status;
        m.append(el("span", "", i.id + " \u00b7 " + i.date), s); li.append(m, el("h2", "", i.title));
        if (i.reply) li.append(el("p", "reply", i.reply)); return li;
      }));
      const openN = r.items.filter(i => i.status !== "Done").length;
      $("count").textContent = openN; $("count").hidden = !openN;
      $("listMsg").textContent = r.items.length ? "" : "No requests yet.";
    } catch { $("listMsg").textContent = "Couldn't load your requests. Please try Refresh."; }
  }
  $("refresh").onclick = loadList;

  const tabs = [[$("tabNew"), $("paneNew")], [$("tabList"), $("paneList")]];
  const show = n => tabs.forEach(([t, p], i) => { t.setAttribute("aria-selected", i === n); t.tabIndex = i === n ? 0 : -1; p.hidden = i !== n; });
  tabs.forEach(([t], i) => { t.onclick = () => show(i);
    t.onkeydown = e => { if (/Arrow(Left|Right)/.test(e.key)) { show(1 - i); tabs[1 - i][0].focus(); } }; });

  $("gateForm").addEventListener("submit", async e => {
    e.preventDefault(); $("gateMsg").textContent = "";
    try { if (!await open(decodeURIComponent($("code").value.trim().split("#").pop()))) $("gateMsg").textContent = "That code didn't work. Please check it and try again."; }
    catch { $("gateMsg").textContent = "Couldn't connect. Please try again in a minute."; }
  });

  /* home-screen app */
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  // iPhone apps don't share the browser's storage. Without a manifest, iOS saves the current address, access code included.
  // Android does share it, so there the manifest's plain start page works.
  if (ios) document.querySelector("link[rel=manifest]").remove();
  if (!matchMedia("(display-mode: standalone)").matches && !navigator.standalone) {
    let ask;
    if (ios) { $("installHow").textContent = "In Safari, tap the Share button, then \u201cAdd to Home Screen\u201d."; $("install").hidden = false; }
    addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; $("installHow").textContent = "Add it as an app, so it\u2019s one tap away."; $("installBtn").hidden = false; $("install").hidden = false; });
    $("installBtn").onclick = async () => { if (!ask) return; ask.prompt(); await ask.userChoice; ask = null; $("install").hidden = true; };
    addEventListener("appinstalled", () => { $("install").hidden = true; });
  }

  /* start: an invite link carries the code after # */
  $("studio").textContent = cfg.studio; document.title = cfg.studio;
  if (DEMO) $("tagline").textContent = "Demo: nothing is sent";
  const fromLink = decodeURIComponent(location.hash.slice(1));
  const start = fromLink || store.get(KEY);
  if (start) open(start).then(ok => { if (!ok) $("gate").hidden = false; }).catch(() => { $("gate").hidden = false; $("gateMsg").textContent = "Couldn't connect. Please try again in a minute."; $("code").value = start; });
  else $("gate").hidden = false;
})();
