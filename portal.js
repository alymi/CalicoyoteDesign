(() => {
  if (window.top !== window.self) { document.body.textContent = "Please open this page directly."; return; } // no embedding in other sites
  const cfg = window.PORTAL, $ = id => document.getElementById(id);
  const MAX_FILES = 6, KEY = "portal-session", DRAFT = "portal-draft", PAGE_W = 390;
  const STEPS = ["Received", "In progress", "Ready for your review", "Done"], WORDS = ["Sent", "Working", "Ready", "Done"];
  const SAYS = ["Sent, waiting to start", "Being worked on", "Ready for you to look at", "Finished"];
  const POSES = ["deliver", "working", "review", "done"];
  let session = "", email = "", shots = [], requestToken = "", views = {}, items = [], spot = null, current = null, noteKind = "note";

  // Demo backend: only ever on the developer's own computer, so a real client can never get a pretend "sent".
  const DEMO = ["127.0.0.1", "localhost"].includes(location.hostname);
  const demo = { name: "Demo", site: "Your Website", pages: ["Home", "About", "Contact"], views: {}, items: [
    { id: "R-0003", date: "2026-12-23", title: "New photo on the About page", status: "Ready for your review", details: "Please swap the old photo for the new one.", page: "About", reply: "The new photo is in place.", review: { before: "Our team is here to help.", after: "Our friendly team is always here to help you." } },
    { id: "R-0002", date: "2026-12-22", title: "Bigger header picture", status: "In progress", details: "Make this picture taller, so the whole photo shows.", page: "Home", reply: "" },
    { id: "R-0001", date: "2026-12-18", title: "New phone number", status: "Done", details: "Please update the phone number.", page: "Contact", reply: "" }] };
  demo.asks = [{ id: "A-0001", service: "Google", why: "To update your business listing.", status: "Asked", how: "approve", steps: [], link: "" }];
  const demoCall = b => {
    if (b.action === "answer") {
      demo.asks[0].status = b.ready ? "Ready" : "Not now"; if (!b.ready) demo.asks = [];
      else setTimeout(() => { demo.asks = []; }, 7000); // pretend the sign-in finished
      return { ok: true };
    }
    if (b.action === "start" || b.action === "signout") return { ok: true };
    if (b.action === "shots") return { ok: true, shots: demo.shots || {} };
    if (b.action === "google") return { ok: true, session: "demo" };
    if (b.action === "verify") return b.pin === "000000" ? { ok: false, error: "pin" } : { ok: true, session: "demo" }; // any other code opens the preview
    if (b.action === "hello") return { ok: true, name: demo.name, site: demo.site, pages: demo.pages, views: demo.views };
    if (b.action === "list") return { ok: true, items: demo.items, asks: demo.asks.map(x => ({ ...x })) }; // copies, like a real reply
    if (b.action === "note") {
      const i = demo.items.find(x => x.id === b.id);
      if (b.kind === "approve") i.status = STEPS[3]; else if (b.kind === "change") i.status = STEPS[1];
      return { ok: true, status: i.status };
    }
    const id = "R-" + String(demo.items.length + 1).padStart(4, "0");
    demo.items.unshift({ id, date: new Date().toISOString().slice(0, 10), title: b.title, status: STEPS[0], details: b.details, page: b.page, reply: "" });
    return { ok: true, id };
  };

  async function call(body) {
    if (DEMO) return demoCall(body);
    if (!cfg.endpoint) throw new Error("not connected");
    // A plain-text body avoids a CORS preflight, which Apps Script cannot answer.
    const r = await fetch(cfg.endpoint, { method: "POST", body: JSON.stringify({ session, ...body }) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const out = await r.json();
    if (out.error === "login" && session) signedOut("Please sign in again.");
    return out;
  }
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
  const WAIT = "portal-waiting"; // the address a code was just sent to, so a reload lands on the code step
  const waiting = v => { try { if (v === undefined) { const w = JSON.parse(sessionStorage.getItem(WAIT)); return w && Date.now() - w.at < 6e5 ? w.email : ""; } v ? sessionStorage.setItem(WAIT, JSON.stringify({ email: v, at: Date.now() })) : sessionStorage.removeItem(WAIT); } catch { return ""; } };
  const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x) n.textContent = x; return n; };

  /* screens: the phone's own Back button works too */
  const SCREENS = { home: "homeTitle", new: "newTitle", sent: "sentTitle", one: "oneTitle" };
  function show(name, push = true, id = null) {
    $("install").classList.toggle("away", name !== "home");
    if (push) history.pushState({ name, id }, "");
    $("gate").hidden = true; if (DEMO) $("demo").textContent = "Preview: nothing is sent";
    for (const s in SCREENS) $(s).hidden = s !== name;
    $("back").hidden = name === "home"; document.body.classList.toggle("wide", name === "new");
    if (name === "one") { current = items.find(i => i.id === id); if (!current) return show("home", false); drawOne(); }
    if (name === "new") { if (CATS[id] && id !== cat) { cat = id; spot = null; } drawPage(); }
    if (name === "home") openCats(false);
    scrollTo(0, 0); $(SCREENS[name]).focus({ preventScroll: true });
  }
  addEventListener("popstate", e => { if (session) show(e.state?.name || "home", false, e.state?.id); });
  const goHome = () => { show("home"); loadList(); };
  $("back").onclick = $("homeBtn").onclick = goHome;
  const openCats = on => { $("cats").hidden = !on; $("newBtn").setAttribute("aria-expanded", on); };
  $("newBtn").onclick = () => openCats($("cats").hidden);
  $("another").onclick = () => { goHome(); openCats(true); };
  document.querySelectorAll("[data-cat]").forEach(b => { b.onclick = () => show("new", true, b.dataset.cat); });

  async function open(key) {
    session = key;
    const r = await call({ action: "hello" });
    if (!r.ok) { session = ""; return false; }
    store.set(KEY, key);
    if (r.site) { $("site").textContent = r.site; document.title = cfg.studio + ": " + r.site; }
    history.replaceState({ name: "home" }, "");
    views = r.views || {};
    $("page").replaceChildren(...[...r.pages, "Whole site"].map(p => new Option(p)));
    show("home", false); restoreDraft(); loadList();
    return true;
  }

  /* paw prints */
  function trail(k, labels) {
    const t = el("div", "trail"); if (!labels) t.setAttribute("aria-hidden", "true");
    WORDS.forEach((w, i) => { const s = el("span", i < k || k === 3 ? "on" : i === k ? "now" : ""); s.append(el("i", "paw")); if (labels) s.append(el("em", "", w)); t.append(s); });
    return t;
  }
  const step = i => Math.max(0, STEPS.indexOf(i.status));

  /* home */
  async function loadList() {
    if (!items.length) $("listMsg").textContent = "Loading\u2026";
    try {
      const r = await call({ action: "list" }); if (!r.ok) throw 0;
      items = r.items; drawAsk(r.asks || []); $("listMsg").textContent = "";
    } catch { $("listMsg").textContent = "Couldn't load your requests. Please try again in a minute."; return; }
    const row = i => { const li = el("li", step(i) === 2 ? "ready" : ""), b = el("button"), d = el("div");
      d.append(el("b", "", i.title), el("small", "", SAYS[step(i)])); b.append(d, trail(step(i))); b.onclick = () => show("one", true, i.id); li.append(b); return li; };
    const openOnes = items.filter(i => step(i) < 3).sort((a, b) => (step(b) === 2) - (step(a) === 2)), done = items.filter(i => step(i) === 3);
    $("openList").replaceChildren(...openOnes.map(row)); $("doneList").replaceChildren(...done.map(row));
    $("openBox").hidden = !openOnes.length; $("doneBox").hidden = !done.length;
    const rest = done.length && !openOnes.length;
    pose($("homePose"), rest ? "done" : "hello");
    $("homeSub").hidden = !rest;
  }
  const RATIO = { hello: 527, working: 541, deliver: 634, done: 430, review: 734 };
  function pose(img, name) { const src = `img/${name}.webp`; if (img.getAttribute("src") !== src) { img.width = 1000; img.height = RATIO[name]; img.src = src; } }

  /* the finished change, shown in a window inside the portal: the live spot, before and after pictures, and changed words */
  function words(before, after) { // smallest word-by-word difference
    const a = before.split(/(\s+)/), b = after.split(/(\s+)/), t = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)), p = el("p"); let i = 0, j = 0;
    for (let x = a.length - 1; x >= 0; x--) for (let y = b.length - 1; y >= 0; y--) t[x][y] = a[x] === b[y] ? t[x + 1][y + 1] + 1 : Math.max(t[x + 1][y], t[x][y + 1]);
    const put = (tag, w) => { const l = p.lastChild; if (l && l.dataset?.t === tag) l.textContent += w; else { const n = el(tag, "", w); n.dataset.t = tag; p.append(n); } };
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) { put("span", a[i++]); j++; }
      else if (i < a.length && (j >= b.length || t[i + 1][j] >= t[i][j + 1])) put("del", a[i++]);
      else put("ins", b[j++]);
    }
    return p;
  }
  function livePage(v) {
    const sheet = el("div", "sheet"), f = el("iframe"), k = $("pane").clientWidth / PAGE_W;
    f.title = "Your page with the change"; f.tabIndex = -1; f.setAttribute("sandbox", "allow-scripts allow-same-origin"); f.referrerPolicy = "no-referrer";
    f.style.height = v.h + "px"; f.style.transform = `scale(${k})`; sheet.style.height = v.h * k + "px"; f.src = v.url; sheet.append(f, el("div", "tapper look"));
    if (v.y) { const pin = el("div", "pin"); pin.append(el("i", "paw")); pin.style.left = (v.x || 195) * k + "px"; pin.style.top = v.y * k + "px"; sheet.append(pin); }
    return sheet;
  }
  const shotCache = {};
  function drawReview() {
    const r = current.review, id = current.id, page = String(current.page || "").split(":")[0], box = $("review"), pane = $("pane");
    box.hidden = !r || step(current) < 2; pane.replaceChildren(); if (box.hidden) return;
    $("reviewPage").textContent = page;
    const live = r.url && /^https:\/\//.test(r.url) && r.h > 0, tabs = [];
    const shot = n => async () => {
      try {
        if (!shotCache[id]) { pane.replaceChildren(el("p", "", "Loading\u2026")); const a = await call({ action: "shots", id }); if (!a.ok) throw 0; shotCache[id] = a.shots; }
        const im = new Image(); im.alt = n === "before" ? "Before the change" : "After the change"; im.src = shotCache[id][n]; return im;
      } catch { return el("p", "", "Couldn't load the picture. Please try again in a minute."); }
    };
    if (live) tabs.push(["See it", () => livePage(r)]);
    if (r.shots?.includes("before")) tabs.push(["Before", shot("before")]);
    if (r.shots?.includes("after")) tabs.push(["After", shot("after")]);
    if (r.before || r.after) tabs.push(["Wording", () => words(r.before || "", r.after || "")]);
    if (!tabs.length) { box.hidden = true; return; }
    let turn = 0;
    $("tabs").replaceChildren(...tabs.map(([name, make]) => { const b = el("button", "", name); b.type = "button";
      b.onclick = async () => { const mine = ++turn; [...$("tabs").children].forEach(x => x.setAttribute("aria-pressed", x === b));
        const node = await make(); if (mine !== turn || current?.id !== id) return; pane.replaceChildren(node); pane.scrollTop = name === "See it" && r.y ? Math.max(0, r.y * pane.clientWidth / PAGE_W - pane.clientHeight * .55) : 0; };
      return b; }));
    $("tabs").firstChild.click();
  }

  /* approving a sign-in: the client approves on their own phone; this only agrees the moment. Never a password or code. */
  let ask = null, askTimer = 0;
  function drawAsk(list) {
    const was = ask; ask = list.find(a => a.status === "Ready") || list[0] || null; clearTimeout(askTimer);
    if (ask && was && ask.id === was.id && ask.status === was.status) { askTimer = setTimeout(checkAsk, 8000); return; } // unchanged: don't disturb screen readers
    $("askMsg").textContent = ""; $("askSteps").hidden = $("askLink").hidden = true; $("askYes").hidden = $("askNo").hidden = !ask || ask.status === "Ready";
    if (!ask) {
      if (was?.status === "Ready") { $("askTitle").textContent = "Thank you!"; $("askText").textContent = "That's everything for now."; } else $("ask").hidden = true;
      return;
    }
    const ready = ask.status === "Ready", tap = ask.how === "approve", n = ask.service;
    $("ask").hidden = false;
    $("askTitle").textContent = !ready ? (tap ? `Approve a ${n} sign-in?` : ask.how === "invite" ? `Can you add me to ${n}?` : `Can you sign in to ${n}?`) : tap ? "Watch your phone" : "Thank you! Checking now";
    $("askText").textContent = !ready ? ask.why + (tap ? " Have your phone handy, then tap below." : "") : tap ? `${n} will ask if it's you. Approve it there. Never share a code with anyone, including here.` : "I'll take it from here.";
    $("askSteps").replaceChildren(...(ask.steps || []).map(x => el("li", "", x))); $("askSteps").hidden = ready || !ask.steps?.length;
    const link = !ready && /^https:\/\//.test(ask.link || ""); $("askLink").hidden = !link; if (link) { $("askLink").href = ask.link; $("askLink").textContent = "Open " + n; }
    $("askYes").textContent = tap ? "I'm ready" : "I did it";
    askTimer = setTimeout(checkAsk, 8000);
  }
  async function checkAsk() {
    if (!session || !ask) return;
    if (!document.hidden) try { const r = await call({ action: "list" }); if (r.ok) return drawAsk(r.asks || []); } catch {}
    clearTimeout(askTimer); askTimer = setTimeout(checkAsk, 8000);
  }
  async function answerAsk(ready) {
    const a = ask; $("askYes").disabled = $("askNo").disabled = true; $("askMsg").textContent = "";
    try { const r = await call({ action: "answer", id: a.id, ready }); if (!r.ok && r.error !== "expired") throw 0; drawAsk(r.ok && ready ? [{ ...a, status: "Ready" }] : []); }
    catch { $("askMsg").textContent = "That didn't go through. Please try again."; }
    $("askYes").disabled = $("askNo").disabled = false;
  }
  $("askYes").onclick = () => answerAsk(true); $("askNo").onclick = () => answerAsk(false);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && session && !$("home").hidden) loadList(); });

  /* one request */
  function drawOne() {
    const k = step(current);
    pose($("onePose"), POSES[k]); $("laptop").hidden = k !== 2;
    $("oneTitle").textContent = current.title; $("oneState").textContent = k === 2 ? "Take a look!" : SAYS[k]; $("oneTrail").replaceChildren(trail(k, true));
    $("oneReply").hidden = !current.reply; $("oneReply").querySelector("p").textContent = current.reply || "";
    $("oneAsk").textContent = current.details || current.title; $("oneMeta").textContent = [current.id, current.date, current.page].filter(Boolean).join(" \u00b7 ");
    drawReview();
    $("good").hidden = k !== 2; $("noteBtn").hidden = k === 3; $("noteBtn").textContent = k === 2 ? "Change something" : "Add a note";
    noteKind = k === 2 ? "change" : "note"; $("noteLabel").textContent = k === 2 ? "What should be different?" : "What would you like to add?";
    $("noteForm").hidden = true; $("note").value = ""; $("oneMsg").textContent = "";
  }
  $("noteBtn").onclick = () => { $("noteBtn").hidden = true; $("good").hidden = true; $("noteForm").hidden = false; $("note").focus(); };
  async function sendNote(kind, text, button) {
    button.disabled = true; $("oneMsg").textContent = "";
    const id = current.id;
    try {
      const r = await call({ action: "note", id, kind, text }); if (!r.ok) throw 0;
      current.status = r.status || current.status; drawOne();
      if (kind !== "approve") $("oneState").textContent = "Got it, your note is on its way."; $("oneTitle").focus();
    } catch { $("oneMsg").textContent = "That didn't go through. Please try again in a minute."; }
    button.disabled = false;
  }
  $("good").onclick = () => sendNote("approve", "", $("good"));
  $("noteForm").addEventListener("submit", e => { e.preventDefault(); const t = $("note").value.trim();
    if (!t) { $("oneMsg").textContent = "Please write a few words first."; return $("note").focus(); } sendNote(noteKind, t, $("noteSend")); });

  /* tap the spot: the client's own page, shown at phone width, with a clear layer on top that catches the tap */
  const CATS = {
    change: { type: "Website change", spot: true, head: "Tap the spot", ask: "What should change?", hint: "Say it in your own words. Type any new wording exactly as it should appear." },
    add: { type: "Something new", page: true, head: "Where should it go?", ask: "What would you like to add?", hint: "A photo, a page, a person, an announcement\u2026" },
    fix: { type: "Something's broken", spot: true, head: "Tap the problem", ask: "What's going wrong?", hint: "What happened, and what did you expect instead?" },
    help: { type: "Question or IT help", head: "Ask away", ask: "How can I help?", hint: "Email, devices, accounts, or anything tech." } };
  let cat = "change";
  function drawPage() {
    const c = CATS[cat], v = c.spot && views[$("page").value];
    $("detailsLabel").textContent = c.ask; $("details").placeholder = c.hint;
    $("newTitle").textContent = c.spot && !v ? "Which page?" : c.head; $("page").hidden = !c.spot && !c.page;
    $("reqForm").classList.toggle("plain", !v); $("viewer").hidden = !v;
    if (!v) return;
    const s = $("viewer").clientWidth / PAGE_W, f = $("frame");
    f.style.height = v.h + "px"; f.style.transform = `scale(${s})`; $("sheet").style.height = v.h * s + "px";
    if (f.getAttribute("src") !== v.url && /^https:\/\//.test(v.url)) f.src = v.url;
    drawPin();
  }
  function drawPin() { const s = $("viewer").clientWidth / PAGE_W; $("pin").hidden = !spot; if (spot) { $("pin").style.left = spot.x * s + "px"; $("pin").style.top = spot.y * s + "px"; } }
  $("tapper").addEventListener("click", e => { const r = $("tapper").getBoundingClientRect(), s = r.width / PAGE_W; spot = { x: Math.round((e.clientX - r.left) / s), y: Math.round((e.clientY - r.top) / s) }; drawPin(); });
  $("page").addEventListener("change", () => { spot = null; $("viewer").scrollTop = 0; drawPage(); });
  addEventListener("resize", () => { if (!$("new").hidden) drawPage(); });

  /* form */
  const saveDraft = () => store.set(DRAFT, JSON.stringify({ details: $("details").value }));
  function restoreDraft() { try { const d = JSON.parse(store.get(DRAFT)); if (d?.details) $("details").value = d.details; } catch {} }
  $("details").addEventListener("input", saveDraft);
  // The title is the start of what they wrote, cut at a sentence or a word.
  function titleOf(t) { const a = t.split(/\n|[.!?](?=\s|$)/)[0].trim().replace(/\s+/g, " ") || t.trim().replace(/\s+/g, " "); return a.length <= 60 ? a : a.slice(0, 58).replace(/\s+\S*$/, "") + "\u2026"; }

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
      const li = el("li"), im = new Image(), b = el("button", "", "\u00d7");
      im.src = src; im.alt = "Picture " + (i + 1); b.type = "button"; b.setAttribute("aria-label", "Remove picture " + (i + 1));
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
    if (f.length && !$("new").hidden) { e.preventDefault(); addFiles(f); }
  });

  $("reqForm").addEventListener("submit", async e => {
    e.preventDefault();
    const details = $("details").value.trim();
    if (!details) { $("formMsg").textContent = "Please say what you'd like first."; return $("details").focus(); }
    const b = $("send"); b.disabled = true; b.textContent = "Sending\u2026"; $("formMsg").textContent = "";
    requestToken = requestToken || newToken(); // same token on a retry, so it can't be filed twice
    const pg = $("page").value, c = CATS[cat], where = !c.spot && !c.page ? "Not about a page" : c.spot && spot && views[pg] ? `${pg}: ${Math.round(spot.x / PAGE_W * 100)}% across, ${spot.y}px down (phone view)` : pg;
    try {
      const r = await call({ action: "submit", token: requestToken, title: titleOf(details), details, type: c.type,
        page: where, when: $("urgent").checked ? "Urgent" : "Whenever you can", images: shots });
      if (!r.ok) throw new Error(r.error);
      requestToken = ""; shots = []; spot = null; drawThumbs(); store.set(DRAFT, null); $("reqForm").reset();
      $("sentTrail").replaceChildren(trail(0, true)); history.replaceState({ name: "home" }, ""); show("sent"); loadList();
    } catch { $("formMsg").textContent = "That didn't go through. Nothing you typed was lost. Please try again in a minute."; }
    b.disabled = false; b.textContent = "Send it";
  });

  /* signing in: an email address, then a code sent to it */
  function gate(pinStep, msg = "") {
    for (const n in SCREENS) $(n).hidden = true;
    $("gate").hidden = false; $("back").hidden = true; $("install").classList.remove("away"); document.body.classList.remove("wide");
    $("askEmail").hidden = pinStep; $("askPin").hidden = $("gateBack").hidden = !pinStep;
    drawGoogle(); if ($("google").childElementCount) $("google").hidden = $("or").hidden = pinStep;
    if (DEMO) $("demo").textContent = pinStep ? "Preview: no email is sent. Type any 6 numbers" : "Preview: nothing is sent";
    $("gateBtn").textContent = pinStep ? "Open my portal" : "Email me a code"; $("gateMsg").textContent = msg; $("otp").value = "";
  }
  function signedOut(msg) { session = ""; items = []; ask = null; clearTimeout(askTimer); $("ask").hidden = true; store.set(KEY, null); for (const k in shotCache) delete shotCache[k]; $("site").textContent = ""; gate(false, msg); }
  /* the real Google button; Google sends back a signed note saying who they are, and the backend checks it */
  async function googleIn(credential) {
    $("gateMsg").textContent = "";
    try {
      const r = await call({ action: "google", credential });
      if (r.ok) { waiting(null); if (!await open(r.session)) throw 0; }
      else if (r.error === "usecode") $("gateMsg").textContent = "Please use the email code for that address.";
      else if (r.error === "unknown") $("gateMsg").textContent = "That Google account isn't set up here yet. Try another one.";
      else throw 0;
    } catch { $("gateMsg").textContent = "Couldn't sign in. Please try again, or use the email code."; }
  }
  let googleReady = false;
  function drawGoogle() {
    if (googleReady || !(DEMO || cfg.googleClientId)) return; googleReady = true;
    const box = $("google"), on = () => { box.hidden = $("or").hidden = !$("askPin").hidden; };
    if (DEMO) { const b = el("button", "", "Sign in with Google"); b.type = "button"; b.onclick = () => googleIn("demo"); box.append(b); return on(); }
    const s = el("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = () => { google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: r => googleIn(r.credential) }); on(); google.accounts.id.renderButton(box, { theme: "outline", size: "large", shape: "pill", text: "signin_with", width: 280 }); };
    s.onerror = () => { googleReady = false; }; // the email code still works
    document.head.append(s);
  }
  $("gateBack").onclick = () => { waiting(null); gate(false); $("email").focus(); };
  $("signOut").onclick = () => { call({ action: "signout" }).catch(() => {}); store.set(DRAFT, null); $("reqForm").reset(); shots = []; drawThumbs(); signedOut(""); };
  $("gateForm").addEventListener("submit", async e => {
    e.preventDefault(); $("gateMsg").textContent = "";
    const pinStep = !$("askPin").hidden, b = $("gateBtn"), pin = $("otp").value.replace(/\D/g, "");
    if (!pinStep && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($("email").value.trim())) { $("gateMsg").textContent = "Please type your email address."; return $("email").focus(); }
    if (pinStep && pin.length !== 6) { $("gateMsg").textContent = "The code has 6 numbers."; return $("otp").focus(); }
    b.disabled = true;
    try {
      if (!pinStep) { email = $("email").value.trim(); const r = await call({ action: "start", email }); if (!r.ok) throw 0; waiting(email); gate(true); $("otp").focus(); }
      else {
        const r = await call({ action: "verify", email, pin });
        if (!r.ok && r.error !== "pin") throw 0;
        if (!r.ok) { $("gateMsg").textContent = "That code didn't work. Please check it, or get a new one."; $("otp").select(); }
        else { waiting(null); if (!await open(r.session)) throw 0; }
      }
    } catch { $("gateMsg").textContent = "Couldn't connect. Please try again in a minute."; }
    b.disabled = false;
  });

  /* home-screen app */
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!matchMedia("(display-mode: standalone)").matches && !navigator.standalone) {
    let ask;
    if (ios) { $("installHow").textContent = "In Safari, tap the Share button, then \u201cAdd to Home Screen\u201d."; $("install").hidden = false; }
    addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; $("installHow").textContent = "Add it as an app, so it\u2019s one tap away."; $("installBtn").hidden = false; $("install").hidden = false; });
    $("installBtn").onclick = async () => { if (!ask) return; ask.prompt(); await ask.userChoice; ask = null; $("install").hidden = true; };
    addEventListener("appinstalled", () => { $("install").hidden = true; });
  }

  function start() {
    $("studio").textContent = cfg.studio; document.title = cfg.studio; $("demo").hidden = !DEMO;
    if (location.hash) history.replaceState(null, "", location.pathname + location.search); // drop the key from an old-style link
    store.set("portal-code", null);
    const key = store.get(KEY);
    if (!key) { email = waiting(); $("email").value = email; return gate(!!email); }
    open(key).then(ok => { if (!ok) gate(false, "Please sign in again."); }).catch(() => { session = ""; gate(false, "Couldn't connect. Please try again in a minute."); });
  }
  if (!DEMO) return start();
  // A private, never-published file can fill the local preview with a real client's pages.
  const s = el("script"); s.src = "private/demo.js"; s.onload = () => { Object.assign(demo, window.PORTAL_DEMO); start(); }; s.onerror = start; document.head.append(s);
})();
