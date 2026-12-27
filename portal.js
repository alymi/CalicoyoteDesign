(() => {
  if (window.top !== window.self) { document.body.textContent = "Please open this page directly."; return; } // no embedding in other sites
  const cfg = window.PORTAL, $ = id => document.getElementById(id);
  const MAX_FILES = 6, KEY = "portal-session", DRAFT = "portal-draft", PAGE_W = 390;
  // k = how far along the paw trail; turn = the client is needed
  const STATES = {
    "Received": { k: 0, say: "Sent, waiting to start", pose: "deliver" }, "In progress": { k: 1, say: "Being worked on", pose: "working" },
    "Needs your answer": { k: 1, say: "I have a question for you", pose: "hello", turn: true }, "Ready for your review": { k: 2, say: "Ready for you to look at", pose: "review", turn: true },
    "Approved": { k: 2.5, say: "Approved, finishing it now", pose: "working" }, "Done": { k: 3, say: "Finished", pose: "done" } };
  const WORDS = ["Sent", "Working", "Ready", "Done"], state = i => STATES[i.status] || STATES.Received;
  let actingTimer = 0, acting = ""; // the client whose portal the developer has opened
  let session = "", email = "", views = {}, items = [], spot = null, current = null, noteKind = "note", desk = null, deskKit = null, siteNow = "";

  // Demo backend: only ever on the developer's own computer, so a real client can never get a pretend "sent".
  const DEMO = ["127.0.0.1", "localhost"].includes(location.hostname);
  const demo = { signed: { name: "Demo", at: "2026-12-22T18:00:00Z" }, mail: [{ id: "M-0001", date: "2026-12-22 10:15", us: true, text: "Welcome! Your site is hooked up here now.", seen: false }], name: "Demo", site: "Your Website", pages: ["Home", "About", "Contact"], views: {}, items: [
    { id: "R-0003", date: "2026-12-23", title: "New photo on the About page", status: "Ready for your review", details: "Please swap the old photo for the new one.", page: "About", reply: "The new photo is in place.", review: { before: "Our team is here to help.", after: "Our friendly team is always here to help you." } },
    { id: "R-0002", date: "2026-12-22", title: "Bigger header picture", status: "In progress", details: "Make this picture taller, so the whole photo shows.", page: "Home", reply: "" },
    { id: "R-0004", date: "2026-12-21", title: "New headshot", status: "Needs your answer", details: "Please swap my photo.", page: "About", reply: "Should I change it on both pages, or only this one?" },
    { id: "R-0001", date: "2026-12-18", title: "New phone number", status: "Done", details: "Please update the phone number.", page: "Contact", reply: "" }] };
  const demoCall = b => {
    if (b.action === "account") return { ok: true, business: { saved: demo.biz || {}, canFill: true, look: demo.look || "", found: demo.look === "Ready" ? { name: "Your Website", phone: "(555) 010-0100", hours: "Monday to Friday, 9 to 5" } : {} }, signed: demo.signed || null, name: "", phone: "", emails: ["you@example.com"], you: "you@example.com", site: "https://example.com" };
    if (b.action === "agreement") return { ok: true, print: "demo", signed: demo.signed || null, sections: [["How I use AI", ["This is a preview. The real wording shows once you sign in."]]] };
    if (b.action === "sign") { demo.signed = { name: b.name, at: new Date().toISOString() }; return { ok: true, signed: demo.signed }; }
    if (b.action === "fill") { demo.look = "Looking"; setTimeout(() => { demo.look = "Ready"; }, 5000); return { ok: true }; }
    if (b.action === "business") { demo.biz = b.data; demo.look = ""; return { ok: true, differs: [] }; }
    if (b.action === "profile" || b.action === "signoutall") return { ok: true };
    if (b.action === "setup") return { ok: true, state: b.none ? "none" : "waiting" };
    if (b.action === "start" || b.action === "signout") return { ok: true };
    if (b.action === "shots") return { ok: true, shots: demo.shots || {} };
    if (b.action === "verify") return b.pin === "000000" ? { ok: false, error: "pin" } : { ok: true, session: "demo" }; // any other code opens the preview
    if (b.action === "hello") return { ok: true, agreed: !!demo.signed, name: demo.name, site: demo.site, pages: demo.pages, views: demo.views };
    if (b.action === "list") return { ok: true, items: demo.items, messages: demo.mail.map(x => ({ ...x })) };
    if (b.action === "seen") { demo.mail.forEach(m => { m.seen = true; }); return { ok: true }; }
    if (b.action === "message") { demo.mail.push({ id: "M-000" + (demo.mail.length + 1), date: new Date().toISOString().slice(0, 16).replace("T", " "), us: false, text: b.text, seen: false }); return { ok: true }; } // copies, like a real reply
    if (b.action === "note") {
      const i = demo.items.find(x => x.id === b.id);
      i.status = b.kind === "approve" ? "Approved" : b.kind === "change" || i.status === "Needs your answer" ? "In progress" : i.status;
      i.notes = (i.notes ? i.notes + "\n\n" : "") + new Date().toISOString().slice(0, 16).replace("T", " ") + " " + { approve: "Looks good", change: "Change something", note: "Note" }[b.kind] + ": " + (b.text || "approved");
      return { ok: true, status: i.status };
    }
    const id = "R-" + String(Math.max(...demo.items.map(x => +x.id.slice(2))) + 1).padStart(4, "0");
    demo.items.unshift({ id, date: new Date().toISOString().slice(0, 10), title: b.title, status: "Received", details: b.details, page: b.page, reply: "" });
    return { ok: true, id };
  };

  async function call(body) {
    if (DEMO) return demoCall(body);
    if (!cfg.endpoint) throw new Error("not connected");
    // A plain-text body avoids a CORS preflight, which Apps Script cannot answer.
    const r = await fetch(cfg.endpoint, { method: "POST", body: JSON.stringify({ session, ...(acting ? { as: acting } : {}), ...body }) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const out = await r.json();
    if (out.error === "login" && session) signedOut("Please sign in again.", true);
    if (out.error === "agree" && session) { agreed = false; show("agree"); }
    return out;
  }
  const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
  const WAIT = "portal-waiting"; // the address a code was just sent to, so a reload lands on the code step
  let challenge = "", lastSent = "";
  const waiting = (v, c) => { try { if (v === undefined) { const w = JSON.parse(sessionStorage.getItem(WAIT)); return w && Date.now() - w.at < 6e5 && w.c ? (challenge = w.c, w.email) : ""; } v ? sessionStorage.setItem(WAIT, JSON.stringify({ email: v, c, at: Date.now() })) : sessionStorage.removeItem(WAIT); } catch { return ""; } };
  const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
  /* our own words, with web addresses you can tap */
  const linked = (p, text) => { p.replaceChildren(...String(text).split(/(https:\/\/[^\s"<>]+)/).map((x, i) => { if (i % 2 === 0) return x; const a = el("a", "", x.replace("https://", "")); a.href = x; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; })); return p; };
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x) n.textContent = x; return n; };

  /* screens: the phone's own Back button works too */
  const SCREENS = { home: "homeTitle", new: "newTitle", sent: "sentTitle", one: "oneTitle", agree: "agreeTitle", setup: "setupTitle", account: "accountTitle", care: "careTitle", biz: "bizTitle", person: "personTitle", mail: "mailTitle", desk: "deskTitle", job: "jobTitle", web: "webTitle" }, main = () => desk ? "desk" : "home";
  function show(name, push = true, id = null) {
    if (desk ? !["desk", "job", "person", "mail", "web"].includes(name) : ["desk", "job", "person", "web"].includes(name)) name = main(); // an old Back step from the other view
    if (!agreed && ["new", "setup", "biz", "care", "host"].includes(name)) name = "agree"; // nothing starts before they sign
    $("install").classList.toggle("away", name !== main());
    if (push) history.pushState({ name, id, from: Object.keys(SCREENS).find(s => !$(s).hidden) || "" }, "");
    $("gate").hidden = true; if (DEMO) $("demo").textContent = "Preview: nothing is sent";
    for (const s in SCREENS) $(s).hidden = s !== name;
    $("back").hidden = name === main(); document.body.classList.toggle("wide", name === "new");
    if (name === "one") { current = items.find(i => i.id === id); if (!current) return show("home", false); drawOne(); }
    if (name === "mail") openMail(desk ? id : "");
    if (name === "job" && !desk.draw(id)) return show("desk", false);
    if (name === "person" && !desk?.person(id)) return show(main(), false);
    if (name === "web" && !desk?.web(id)) return show(main(), false);
    if (name === "biz") openBiz(); else clearTimeout(bizTimer);
    if (name === "new") { if (CATS[id]) useCat(id); drawPage(); }
    if (name === "agree") loadAgreement(); if (name === "setup") setupStep("site"); if (name === "care") careStep(care?.signed ? "done" : care ? "marked" : "ask"); $("hostPass").value = ""; if (name === "account") loadAccount(); if (name === "home") openCats(false);
    scrollTo(0, 0); $(SCREENS[name]).focus({ preventScroll: true }); $("site").classList.toggle("away", name === "account"); const head = $(SCREENS[name]).textContent.trim(); document.title = cfg.studio + (head && name !== "home" ? ": " + head : "");
  }
  /* messages: one conversation; the client sees theirs, the studio opens one per client */
  let mails = [], mailWho = "", mailToken = "", mailDrafts = {};
  const mailOf = () => desk ? desk.messages(mailWho) : mails;
  let eraseArmed = 0;
  $("mailErase").onclick = async () => {
    if (Date.now() - eraseArmed > 8000) { eraseArmed = Date.now(); $("mailErase").textContent = "Tap again to erase every message for good"; return; }
    eraseArmed = 0; try { const r = await call({ action: "erasemessages", client: mailWho }); if (!r.ok) throw 0; $("mailList").dataset.print = ""; await desk.load(); $("mailList").dataset.print = ""; drawMail(); $("mailErase").textContent = "Erased"; } catch { $("mailMsg").textContent = "That didn't go through. Please try again in a minute."; }
  };
  function openMail(who) {
    mailWho = who || ""; mailToken = ""; $("mailText").value = mailDrafts[mailWho] || ""; $("mailMsg").textContent = "";
    $("mailTitle").textContent = desk ? mailWho : "Messages"; $("mailList").dataset.print = ""; $("mailErase").hidden = !desk; $("mailErase").textContent = "Erase this conversation"; eraseArmed = 0; drawMail();
  }
  function drawMail() {
    if ($("mail").hidden) return;
    const list = mailOf(), box = $("mailList"), print = mailWho + list.map(m => m.id).join(); if (box.dataset.print === print) return;
    box.dataset.print = print; $("mailNone").hidden = !!list.length;
    box.replaceChildren(...list.map(m => { const mine = m.us === !!desk, li = el("li", mine ? "mine" : ""); li.append(el("small", "", (mine ? "You" : desk ? "Client" : cfg.studio) + " \u00b7 " + when(m.date)), m.us ? linked(el("p"), m.text) : el("p", "", m.text)); return li; }));
    box.lastElementChild?.scrollIntoView({ block: "center" });
    const fresh = list.filter(m => m.us !== !!desk && !m.seen);
    if (fresh.length && !acting) call({ action: "seen", client: mailWho, id: fresh.at(-1).id }).then(r => { if (r.ok) { fresh.forEach(m => { m.seen = true; }); drawMailBtn(); } }).catch(() => {});
  }
  const drawMailBtn = () => { const n = mails.filter(m => m.us && !m.seen).length; $("mailBtn").textContent = n ? `Messages: ${n} new` : "Messages"; $("mailBtn").classList.toggle("lite", !n); };
  $("mailBtn").onclick = () => show("mail");
  $("mailText").addEventListener("input", () => { mailDrafts[mailWho] = $("mailText").value; mailToken = ""; });
  $("mailForm").addEventListener("submit", async e => {
    e.preventDefault(); const who = mailWho, text = $("mailText").value.trim(), m = $("mailMsg"), b = $("mailSend"); m.className = "msg"; m.textContent = "";
    if (!text) { m.textContent = "Please write a few words first."; return $("mailText").focus(); }
    const bad = unsafe(text); if (bad) { m.textContent = bad; return $("mailText").focus(); }
    b.disabled = true; mailToken = mailToken || newToken();
    try {
      const r = await call({ action: "message", client: who, text, token: mailToken });
      if (r.error === "busy") m.textContent = "That's a lot of messages! Please try again later today.";
      else if (!r.ok) throw 0;
      else {
        mailToken = ""; mailDrafts[who] = ""; if (mailWho === who) $("mailText").value = ""; await (desk ? desk.load() : loadList()); drawMail();
        m.className = "msg soft"; m.textContent = !desk ? "Sent." : r.mailed ? "Sent. I emailed them too." : "Sent to their portal, but no email went out.";
      }
    } catch { m.textContent = "That didn't go through. Nothing you typed was lost. Please try again in a minute."; }
    b.disabled = false;
  });
  addEventListener("popstate", e => { if (session) show(e.state?.name || main(), false, e.state?.id); });
  const goHome = () => { history.replaceState({ name: main() }, ""); show(main(), false); desk ? desk.load() : loadList(); };
  $("homeBtn").onclick = goHome;
  $("back").onclick = () => { const s = history.state || {}; ["person", "job", "account", "web"].includes(s.from) && (desk || ["biz", "care", "agree"].includes(s.name)) ? history.back() : goHome(); }; // one step back between linked screens
  const openCats = on => { $("cats").hidden = !on; $("newBtn").setAttribute("aria-expanded", on); };
  $("newBtn").onclick = () => agreed ? openCats($("cats").hidden) : show("agree");
  $("another").onclick = () => { goHome(); openCats(true); };
  document.querySelectorAll("[data-cat]").forEach(b => { b.onclick = () => show("new", true, b.dataset.cat); }); $("catAsk").onclick = () => show("mail");

  async function open(key) {
    session = key;
    const r = await call({ action: "hello" });
    if (!r.ok) { session = ""; return false; }
    document.body.classList.toggle("asThem", !!r.acting); $("acting").hidden = !r.acting; if (r.acting) $("actingText").textContent = `${r.brand || r.name}'s portal`;
    store.set(KEY, key); if (r.device) store.set("portal-device", r.device);
    const site = (r.site || "").replace(/^https?:\/\//, ""); nameTop(r.dev ? "Admin View" : r.brand || site || "My account", !!r.dev);
    history.replaceState({ name: r.dev ? "desk" : "home" }, "");
    if (r.dev) { desk = deskKit = deskKit || window.PortalDesk({ openAs, lockLogin, $, el, call, show, trail, talk, uploader, state, showPics, livePage, drawMail }); show("desk", false); desk.load(); return true; }
    desk = null; views = r.views || {}; siteNow = r.site || ""; pages = r.pages; pageCat = "";
    restoreDrafts(); setup = r.setup || ""; hosting = r.hosting || null; waits = r.waits === true; agreed = r.agreed !== false; drawSetupBtn(); show("home", false); loadList(); if (!agreed) show("agree"); else if (setup === "ask") show("setup");
    return true;
  }
  /* the developer opens a client's portal, and leaves it again. Nothing from one view may be left over in the other. */
  function wipe() { hosting = null; siteNow = ""; $("agreeForm").reset(); hideWhy(); desk?.stop(); desk = null; items = []; mails = []; current = null; spot = null; drafts = {}; pageCat = ""; $("reqForm").reset(); reqPics.clear(); for (const k in shotCache) delete shotCache[k]; accountFor = bizFor = ""; bizDiffs = []; clearTimeout(bizTimer); agreement = null; $("openList").replaceChildren(); $("doneList").replaceChildren(); }
  async function openAs(name) {
    acting = name; let ok = false; const kit = desk; try { ok = (await call({ action: "hello" })).ok; } catch {} if (!ok) { acting = ""; return false; }
    kit.stop(); wipe(); if (await open(session)) return true; leaveThem(); return true;
  }
  async function leaveThem() { const who = acting; acting = ""; wipe(); document.body.classList.remove("asThem"); $("acting").hidden = true; try { if (await open(session)) { await desk.load(); show("person", true, who); } } catch { signedOut("Please sign in again."); } }
  $("actingLeave").onclick = leaveThem;
  // The same screens they see, but some buttons are the client's own word: they show under pink glass (portal.css has the same list) and do nothing. The backend refuses them too.
  const WHY = [["#agreeForm button.btn", "Only they can sign. A signature has to be their own."], ["#good", "Only they can approve the work."], ["#noteBtn, #noteSend", "A note here would be in their name. To write as yourself, press Leave, then Messages."], ["#mailSend", "This would be sent in their name. To write as yourself, press Leave, then Messages."],
    ["#setupNext, #setupSkip, #setupForm button", "Only they can answer this. You can connect their website in Admin View."], ["#careNext, #careSkip", "Only they can answer this."], ["#meOut", "This would sign them out everywhere."], ["#meDelete", "Only they can delete their own account here. To remove a client yourself, press Leave, then Remove this client."], ["#signOut", "This is their sign out. Press Leave to go back to Admin View."]];
  const THEIRS = WHY.map(x => x[0]).join(", ");
  let whyFor = null;
  const hideWhy = () => { clearTimeout(actingTimer); whyFor?.removeAttribute("aria-describedby"); whyFor = null; $("why").hidden = true; };
  function showWhy(b) { // above the button, or below it when there is no room
    hideWhy(); whyFor = b; const w = $("why"), r = b.getBoundingClientRect(); w.textContent = WHY.find(x => b.matches(x[0]))[1]; w.hidden = false; b.setAttribute("aria-describedby", "why");
    const top = r.top - w.offsetHeight - 16, room = top > $("acting").getBoundingClientRect().bottom, mid = r.left + r.width / 2, left = Math.max(12, Math.min(mid - w.offsetWidth / 2, document.documentElement.clientWidth - w.offsetWidth - 12));
    w.classList.toggle("under", !room); w.style.top = (room ? top : r.bottom + 16) + "px"; w.style.left = left + "px"; w.style.setProperty("--tip", mid - left + "px"); }
  const theirs = e => acting && e.target.closest?.(THEIRS);
  const onlyThem = e => { const form = e.type === "submit" && acting && e.target.matches("#agreeForm, #noteForm, #mailForm, #setupForm"), b = form ? [...e.target.querySelectorAll("button")].find(x => x.matches(THEIRS) && x.offsetParent) : theirs(e); if (!form && !b) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (b) { showWhy(b); actingTimer = setTimeout(hideWhy, 5000); } };
  for (const n of ["pointermove", "focusin"]) addEventListener(n, e => { const b = theirs(e); if (b && b !== whyFor && e.pointerType !== "touch") showWhy(b); });
  for (const n of ["pointerout", "focusout"]) addEventListener(n, e => { if (whyFor && e.pointerType !== "touch" && !whyFor.contains(e.relatedTarget)) hideWhy(); });
  addEventListener("scroll", hideWhy, { passive: true, capture: true }); addEventListener("keydown", e => { if (e.key === "Escape") hideWhy(); });
  addEventListener("click", onlyThem, true); addEventListener("submit", onlyThem, true);

  /* their name at the top opens My account: who they are and their website. No login is ever typed here. */
  function nameTop(t, plain) { $("site").textContent = t; $("site").hidden = !t; $("site").disabled = !!plain; $("site").setAttribute("aria-label", plain ? t : t + ", my account"); document.querySelector(".top").classList.toggle("named", !!t); }
  $("site").onclick = () => { if ($("account").hidden) show("account"); };
  let accountFor = "";
  $("meDelete").onclick = () => { const on = $("meDeleteBox").hidden; $("meDeleteBox").hidden = !on; $("meDelete").setAttribute("aria-expanded", on); $("meDeleteMsg").textContent = ""; if (on) $("meDeleteBox").scrollIntoView({ block: "center" }); };
  $("meDeleteNo").onclick = () => { $("meDeleteBox").hidden = true; $("meDelete").setAttribute("aria-expanded", false); $("meDelete").focus(); };
  $("meDeleteYes").onclick = async () => {
    const all = [$("meDeleteYes"), $("meDeleteNo")]; all.forEach(b => { b.disabled = true; }); $("meDeleteMsg").textContent = ""; let ok = false;
    try { ok = (await call({ action: "deleteme", sure: true })).ok; } catch {} all.forEach(b => { b.disabled = false; });
    if (ok) { wipe(); signedOut("Your account is deleted."); } else if (session) $("meDeleteMsg").textContent = "That didn't go through. Please try again in a minute.";
  };
  async function loadAccount() {
    $("meDeleteBox").hidden = true; $("meDelete").setAttribute("aria-expanded", false); $("meDeleteText").textContent = "This removes your requests, messages and pictures from the portal, for good. I keep the agreement you signed. Business details stay if someone else uses the same website. Copies may stay in my email. You can sign up again any time. Your website stays online.";
    $("meMsg").textContent = ""; if (accountFor !== session) { $("meName").value = $("mePhone").value = $("meEmails").textContent = $("meSite").textContent = ""; $("meAgree").hidden = true; }
    const key = session; if (accountFor !== key) $("meSave").disabled = true; // a blank form must never replace what is saved
    try {
      const r = await call({ action: "account" }); if (!r.ok) throw 0; if (key !== session) return;
      if (accountFor !== key || !$("meForm").contains(document.activeElement)) { $("meName").value = r.name; $("mePhone").value = r.phone; $("meHealth").checked = !!r.health; healthNote(); } accountFor = key; $("meSave").disabled = false;
      $("meEmails").textContent = r.emails.join(", "); if (r.emails.length > 1) $("meDeleteText").textContent += " It also removes it for everyone who signs in here: " + r.emails.join(", ") + "."; $("meSite").textContent = r.site ? r.site.replace(/^https?:\/\//, "") : setup.site ? setup.site + " (being connected)" : "Not set up yet"; $("meSetup").hidden = !!r.site; hosting = r.hosting || null; $("meHostText").textContent = hostingSays(); $("meHostText").hidden = !hosting; drawSetupBtn();
      const have = Object.keys(r.business.saved).length; $("meBizText").textContent = have ? r.business.saved.name || "Your details are saved." : "Phone, hours, services and more, so your website stays right.";
      care = r.form || null; $("meCareBox").hidden = !r.health; $("meCareText").textContent = care?.signed ? care.url.replace("https://", "") : care ? "One question left." : "Your website can have a button that opens it."; $("meCare").textContent = care?.signed ? "Change it" : care ? "Answer it" : "Add my patient form";
      $("meAgree").hidden = !r.signed; if (r.signed) $("meSigned").textContent = `Signed by ${r.signed.name} on ${day(r.signed.at)}`;
    } catch { $("meMsg").textContent = "Couldn't load your account. Please try again in a minute."; }
  }
  const healthNote = () => { $("meHealthNote").hidden = !$("meHealth").checked; }; $("meHealth").onchange = healthNote;
  $("meForm").addEventListener("submit", async e => {
    e.preventDefault(); const name = $("meName").value.trim(), phone = $("mePhone").value.trim(), bad = unsafe(name); if (bad) return void ($("meMsg").textContent = bad);
    if (phone && !/^[\d\s()+.x-]{7,30}$/i.test(phone)) return void ($("meMsg").textContent = "Please check the phone number.");
    $("meSave").disabled = true; let t = "Saved."; try { const r = await call({ action: "profile", name, phone, health: $("meHealth").checked }); if (!r.ok) throw 0; $("meCareBox").hidden = !$("meHealth").checked; } catch { t = "That didn't save. Please try again in a minute."; } $("meMsg").textContent = t; $("meSave").disabled = false;
    if (t === "Saved." && $("meHealth").checked && !care && !acting && !$("account").hidden) { await loadAccount(); if (!care?.signed) show("care"); }
  });
  $("meSetup").onclick = () => show("setup"); $("meBiz").onclick = () => show("biz");

  /* HIPAA websites: their patient form. One question at a time. The portal reads only the form's public page, never their JotForm account. */
  const JOT = "https://www.jotform.com/", DATA = JOT + "myaccount/data";
  const CARE = {
    ask: { title: "Do you have a patient form?", text: "If you made it with JotForm, paste its link here.", url: true, steps: ["Open JotForm and press Edit Form on your form.", "Press Publish at the top.", "Press Copy Link, then paste it here."], pics: "help/401-where-to-find-my-form-url/", next: "Next", skip: "I don't have one" },
    marked: { title: "I found your form!", text: "JotForm marks it as a HIPAA form. Did you also sign JotForm's HIPAA agreement? They call it a BAA.", next: "Yes, I signed it", skip: "No, or I'm not sure" },
    sign: { title: "Sign it in JotForm", text: "It takes a few minutes, and only you can sign it.", steps: ["Press the button below. It opens your Data page in JotForm.", "Press Sign BAA. If it says View BAA, you already signed.", "Fill it in and press Submit.", "Come back here and press I signed it."], open: "Open JotForm", pics: "help/501-how-to-receive-the-baa-for-my-hipaa-account", next: "I signed it", skip: "I'll do it later" },
    plain: { title: "Turn on HIPAA first", text: "JotForm doesn't mark this form as a HIPAA form yet, so please don't use it for patients.", steps: ["Press the button below. It opens your Data page in JotForm.", "Press Enable HIPAA Compliance and follow its steps. It needs JotForm's Gold plan.", "Press Sign BAA, fill it in and press Submit.", "Copy your form's link again. It may have changed.", "Come back here and paste it."], open: "Open JotForm", pics: "help/500-how-to-enable-hipaa-compliance", next: "Paste my link again", skip: "I'll do it later" },
    done: { title: "Your form is ready!", text: "Do you want a button on your website that opens it? You choose the spot, and you see it before it goes live.", next: "Yes, add a button", skip: "Not now" } };
  let care = null, careAt = "ask", careBusy = false;
  function careStep(at) {
    careAt = at; const w = CARE[at]; $("careTitle").textContent = w.title; $("careText").textContent = w.text; $("careUrl").hidden = !w.url; if (w.url) $("careUrl").value = ""; $("careMsg").textContent = "";
    $("careSteps").hidden = !w.steps; $("careSteps").replaceChildren(...(w.steps || []).map(x => el("li", "", x)));
    $("careOpen").hidden = !w.open; $("careOpen").textContent = w.open || ""; $("careOpen").href = DATA; $("carePics").hidden = !w.pics; $("carePics").href = JOT + (w.pics || "");
    $("careNext").textContent = w.next; $("careSkip").textContent = w.skip; if (!$("care").hidden) { scrollTo(0, 0); $("careTitle").focus({ preventScroll: true }); }
  }
  async function tellCare(body) {
    if (careBusy) return; careBusy = true; $("careMsg").textContent = ""; $("careNext").disabled = true;
    try {
      const r = await call({ action: "form", ...body }), says = { address: "That isn't a JotForm form link. If you use something else, send me a message and I'll help.", calendly: "Calendly can't be used for patients. Send me a message, and I'll help you with Acuity instead.", busy: "That's a lot of tries. Please send me a message instead.", health: "Please tick the HIPAA box in My account first." }[r.error];
      if (says) $("careMsg").textContent = says; else if (!r.ok) throw 0;
      else if (r.state === "closed") $("careMsg").textContent = "That form doesn't open. Please check the link, and that the form is turned on in JotForm.";
      else { if (r.url) care = { url: r.url, signed: r.state === "done" }; careStep(r.state); }
    } catch { $("careMsg").textContent = "That didn't go through. Please try again in a minute."; }
    careBusy = false; $("careNext").disabled = false;
  }
  $("meCare").onclick = () => { show("care"); if (care?.signed) careStep("ask"); };
  $("careSkip").onclick = () => careAt === "marked" ? careStep("sign") : show("account");
  $("careForm").addEventListener("submit", e => {
    e.preventDefault(); if (careAt === "plain") return careStep("ask"); if (careAt === "marked" || careAt === "sign") return void tellCare({ signed: true });
    if (careAt === "ask") { const url = $("careUrl").value.trim(); if (!url) { $("careMsg").textContent = "Please paste the link to your form."; return $("careUrl").focus(); } return void tellCare({ url }); }
    show("new", true, "add"); $("details").value = "Please add a button here that opens my patient form: " + care.url; keepDraft(); // an ordinary request, which they place and send themselves
  });

  /* My business: public facts. The helper only suggests; nothing is kept until they press Save. */
  const BIZ = ["name", "about", "phone", "email", "address", "hours", "services", "team", "social"], bizLabel = k => document.querySelector(`label[for="biz-${k}"]`).firstChild.textContent.trim(), squash = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  let bizTimer = 0, bizFor = "", bizSaved = {}, bizShown = "", bizDiffs = [];
  const bizNow = () => Object.fromEntries(BIZ.map(k => [k, $("biz-" + k).value.trim()])), bizDirty = () => BIZ.some(k => $("biz-" + k).value.trim() !== (bizSaved[k] || ""));
  function openBiz() { $("bizMsg").textContent = ""; $("bizMsg").className = "msg"; $("bizDiff").hidden = true; bizShown = ""; loadBiz(); }
  async function loadBiz() {
    clearTimeout(bizTimer); const key = session; if (bizFor !== key) { bizSaved = {}; BIZ.forEach(k => { $("biz-" + k).value = ""; clearSay(k); }); $("bizSave").disabled = true; }
    try {
      const r = await call({ action: "account" }); if (!r.ok) throw 0; if (key !== session || $("biz").hidden) return;
      const b = r.business; if (bizFor !== key || !bizDirty()) { bizSaved = b.saved; BIZ.forEach(k => { $("biz-" + k).value = b.saved[k] || ""; }); } bizFor = key; $("bizSave").disabled = false;
      const looking = b.look === "Looking"; $("bizFill").disabled = looking || !b.canFill; $("bizFill").textContent = looking ? "Reading your website\u2026" : b.look ? "Read it again" : "Fill this in for me";
      $("bizFillText").textContent = !b.canFill ? "Once your website is connected, I can fill this in for you. You can type it in now." : looking ? "This can take a few minutes. You can keep typing, or come back later." : b.look === "Ready" ? "Here's what your website says. Check it, then press Save." : b.look === "Failed" ? "I couldn't read it this time. Please try again, or type it in." : "I can read your website and fill this in. You check it before anything is saved.";
      if (b.look === "Ready" && bizShown !== JSON.stringify(b.found)) { bizShown = JSON.stringify(b.found); suggest(b.found); }
      if (looking) bizTimer = setTimeout(loadBiz, 6000);
    } catch { if (!$("biz").hidden) { $("bizMsg").textContent = "Couldn't load your details. Please try again in a minute."; } }
  }
  const clearSay = k => { $("new-" + k).hidden = $("say-" + k).hidden = true; $("say-" + k).replaceChildren(); };
  function suggest(found) { // blanks are filled in; what they typed stays, with the website's version beside it
    BIZ.forEach(k => { clearSay(k); const f = $("biz-" + k), v = found[k]; if (!v || squash(v) === squash(f.value)) return;
      if (!f.value.trim()) { f.value = v; $("new-" + k).hidden = false; return; }
      const b = el("button", "link", "Use this"); b.type = "button"; b.setAttribute("aria-label", "Use this for " + bizLabel(k)); b.onclick = () => { f.value = v; clearSay(k); f.focus(); };
      $("say-" + k).append(el("small", "", "Your website says:"), el("p", "", v), b); $("say-" + k).hidden = false; });
  }
  $("bizFill").onclick = async () => {
    const m = $("bizMsg"); m.className = "msg"; m.textContent = ""; $("bizFill").disabled = true;
    try { const r = await call({ action: "fill" }); if (!r.ok) throw r.error; bizShown = ""; await loadBiz(); }
    catch (e) { m.textContent = e === "hosting" ? HOST_FIRST : e === "busy" ? "That's enough tries for today. You can type it in." : "That didn't start. Please try again, or type it in."; $("bizFill").disabled = false; }
  };
  $("bizForm").addEventListener("submit", async e => {
    e.preventDefault(); const data = bizNow(), m = $("bizMsg"), odd = Object.keys(data).find(k => unsafe(data[k])); m.className = "msg"; m.textContent = odd ? unsafe(data[odd]) : ""; if (odd) return $("biz-" + odd).focus();
    $("bizSave").disabled = true;
    try {
      const r = await call({ action: "business", data }); if (r.error === "busy") { m.textContent = "That's a lot of changes. Please try again later today."; $("bizSave").disabled = false; return; } if (!r.ok) throw 0;
      bizSaved = data; BIZ.forEach(clearSay); m.className = "msg soft"; m.textContent = "Saved."; bizDiffs = r.differs; $("bizDiff").hidden = !bizDiffs.length;
      $("bizDiffList").replaceChildren(...bizDiffs.map(d => { const li = el("li"); li.style.padding = "10px 0"; li.append(el("b", "", bizLabel(d.key)), el("small", "", d.site)); return li; })); loadBiz();
    } catch { m.textContent = "That didn't save. Nothing you typed was lost. Please try again in a minute."; }
    $("bizSave").disabled = false;
  });
  $("bizSend").onclick = () => { // an ordinary request, which they read and send themselves
    show("new", true, "change"); $("page").value = "Whole site"; spot = null; drawPage();
    $("details").value = "Please update my website to match my business details.\n\n" + bizDiffs.map(d => `${bizLabel(d.key)}\nNow: ${d.site}\nChange to: ${d.mine}`).join("\n\n"); keepDraft();
  };
  $("meOut").onclick = async () => { $("meOut").disabled = true; try { const r = await call({ action: "signoutall" }); if (!r.ok) throw 0; signedOut("You're signed out everywhere."); } catch { $("meMsg").textContent = "That didn't go through. Please try again in a minute."; $("meForm").scrollIntoView(); } $("meOut").disabled = false; };

  /* first visit: the agreement. The wording comes from the backend, so what they read is exactly what gets recorded. */
  let agreed = true, agreement = null;
  const when = t => { const d = /^\d{4}-\d\d-\d\d( \d\d:\d\d)?$/.test(t) ? new Date(t.length > 10 ? t.replace(" ", "T") : t + "T12:00") : NaN; return isNaN(d) ? t : d.toLocaleString(undefined, { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}), ...(t.length > 10 ? { hour: "numeric", minute: "2-digit" } : {}) }); };
  const day = iso => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  async function loadAgreement() {
    const key = session; $("agreeTitle").textContent = agreed ? "My agreement" : "Before we start"; $("agreeText").textContent = agreed ? "" : "Please read and sign this. It covers how I work, including how I use AI."; $("agreeForm").hidden = true; $("agreeMsg").textContent = "";
    $("agreeBox").replaceChildren(el("p", "", "Loading\u2026"));
    try {
      const r = await call({ action: "agreement" }); if (!r.ok) throw 0; if (key !== session) return; agreement = r;
      $("agreeBox").replaceChildren(...r.sections.flatMap(([h, ps], i) => [el("h2", "", `${i + 1}. ${h}`), ...ps.map(x => el("p", "", x))])); $("agreeBox").scrollTop = 0;
      if (r.signed) $("agreeText").textContent = `Signed by ${r.signed.name} on ${day(r.signed.at)}.`; else { if (r.last?.again) $("agreeText").textContent = "I updated the wording since you signed. Please read it and sign again."; if (!$("agreeFor").value) $("agreeFor").value = r.last?.business || ""; $("agreeForm").hidden = false; }
    } catch { $("agreeBox").replaceChildren(el("p", "", "Couldn't load the agreement. Please try again in a minute.")); }
  }
  $("agreeForm").addEventListener("submit", async e => {
    e.preventDefault(); const name = $("agreeName").value.trim(), m = $("agreeMsg"), b = $("agreeBtn"); m.textContent = "";
    if (!$("agreeRead").checked || !$("agreeAi").checked) { m.textContent = "Please tick both boxes first."; return $($("agreeRead").checked ? "agreeAi" : "agreeRead").focus(); }
    if (!/\p{L}.*\p{L}/u.test(name)) { m.textContent = "Please type your full name."; return $("agreeName").focus(); }
    if (!/\p{L}|\d/u.test($("agreeFor").value)) { m.textContent = "Please type the business you're signing for. No business? Type your own name."; return $("agreeFor").focus(); }
    b.disabled = true;
    try {
      const r = await call({ action: "sign", name, business: $("agreeFor").value.trim(), read: true, ai: true, print: agreement.print });
      if (r.error === "stale") { $("agreeRead").checked = $("agreeAi").checked = false; await loadAgreement(); m.textContent = "The wording was just updated. Please read it again."; }
      else if (!r.ok) throw 0;
      else { agreed = true; $("agreeForm").reset(); drawSetupBtn(); history.replaceState({ name: "home" }, ""); loadList(); setup === "ask" ? show("setup") : show("home", false); }
    } catch { m.textContent = "That didn't go through. Please try again in a minute."; }
    b.disabled = false;
  });
  $("agreeAsk").onclick = () => show("mail"); $("meRead").onclick = () => show("agree");

  /* first visit: which website is theirs? One question at a time, and always skippable. */
  let setup = "", setupAt = "site", hosting = null, waits = false; // hosting: null once changes can go live. waits: their requests start after that
  function drawSetupBtn() { $("setupBtn").hidden = agreed && !setup; $("setupBtn").textContent = !agreed ? "Read and sign the agreement" : setup === "ask" ? "Set up my website" : setup.none ? "Add my website" : setup.builder ? "Use a different website" : "My website: being connected"; const says = agreed && (setup.builder ? builderSays(setup.builder) : hostingSays()); $("siteSays").textContent = says || ""; $("siteSays").hidden = !says; $("newBtn").hidden = agreed && !!(setup.builder || hosting?.builder); if ($("newBtn").hidden) openCats(false); }
  const builderSays = b => `Your website is made with ${b}. I can't change those from here yet, but you can still message me.`;
  const hostingSays = () => !hosting ? "" : hosting.builder ? builderSays(hosting.builder) : "I'm connecting your website. I'll email you when it's ready.";
  $("setupBtn").onclick = () => show("setup");
  function setupStep(at) {
    setupAt = at; const said = setup.site || "", W = {
      site: ["What's your website?", "Its address works best, like example.com.", "Next", "Not now"],
      connected: ["Found it!", "Your website is in your portal.", "Next", ""], waiting: ["Got it, thank you!", "I'll look at your website and email you. You can send requests now.", "Open my portal", ""], none: ["That's fine!", "You can add it any time. Requests and messages work now.", "Open my portal", ""], builder: ["Not this one yet", builderSays(setup.builder), "Open my portal", ""] }[at];
    $("setupTitle").textContent = W[0]; $("setupText").textContent = W[1]; $("setupNext").textContent = W[2]; $("setupNext").hidden = !W[2]; $("setupSkip").textContent = W[3]; $("setupSkip").hidden = !W[3];
    $("setupSite").hidden = at !== "site"; if (at === "site") $("setupSite").value = said; $("setupMsg").textContent = "";
    if (!$("setup").hidden) $("setupTitle").focus({ preventScroll: true });
  }
  let setupBusy = false;
  async function tellSite(body) {
    if (setupBusy) return; setupBusy = true; $("setupMsg").textContent = ""; $("setupNext").disabled = true;
    try {
      const r = await call({ action: "setup", ...body });
      if (r.error === "busy") $("setupMsg").textContent = "That's a lot of tries. Please send me a message instead.";
      else if (!r.ok) throw 0;
      else { setup = r.state === "connected" ? "" : body.none ? { none: true } : { site: body.site, builder: r.builder || "" }; drawSetupBtn(); setupStep(r.state); }
    } catch { $("setupMsg").textContent = "That didn't go through. Please try again in a minute."; }
    setupBusy = false; $("setupNext").disabled = false;
  }
  $("setupSkip").onclick = () => setup.site ? goHome() : tellSite({ none: true }); // "Not now" never wipes a website they already told me about
  $("setupForm").addEventListener("submit", async e => {
    e.preventDefault();
    if (setupAt !== "site") { $("setupNext").disabled = true; try { await open(session); } catch { goHome(); } $("setupNext").disabled = false; return; } // asks again, so their pages show up
    const site = $("setupSite").value.trim(), bad = unsafe(site);
    if (site.replace(/[^a-z0-9]/gi, "").length < 3 || bad) { $("setupMsg").textContent = bad || "Please type its name or address."; return $("setupSite").focus(); }
    tellSite({ site });
  });

  /* the developer adds the file login for a website. Locked here with the publisher's public key: only the locked text is sent. */
  async function lockLogin(o) {
    const raw = Uint8Array.from(atob(cfg.hostingKey), c => c.charCodeAt(0)), text = new TextEncoder().encode(JSON.stringify(o)); if (text.length > 446) throw "long";
    const key = await crypto.subtle.importKey("spki", raw, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]), out = new Uint8Array(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, key, text)); return btoa(String.fromCharCode(...out));
  }
  /* paw prints */
  function trail(k, labels) {
    const t = el("div", "trail"); if (!labels) t.setAttribute("aria-hidden", "true");
    WORDS.forEach((w, i) => { const s = el("span", i < k || k === 3 ? "on" : i === k ? "now" : ""); s.append(el("i", "paw")); if (labels) s.append(el("em", "", w)); t.append(s); });
    return t;
  }
  /* what was said back and forth, oldest first */
  function talk(notes, mine) {
    return (notes || "").split(/\n\n(?=\d{4}-\d\d-\d\d \d\d:\d\d )/).map(x => /^(\S+) \S+ (Reply|Looks good|Change something|Note)(?:: ([\s\S]*))?$/.exec(x)).filter(Boolean).map(m => {
      const li = el("li", (m[2] === "Reply") === mine ? "mine" : ""); li.append(el("small", "", ((m[2] === "Reply") === mine ? "You" : mine ? "Client" : cfg.studio) + " \u00b7 " + m[1] + (m[2] === "Looks good" || m[2] === "Change something" ? " \u00b7 " + m[2] : "")));
      if (m[3] && !(m[2] === "Looks good" && m[3] === "approved")) li.append(el("p", "", m[3])); return li; });
  }

  /* home */
  async function loadList() {
    if (!items.length) $("listMsg").textContent = "Loading\u2026";
    try {
      const r = await call({ action: "list" }); if (!r.ok) throw 0;
      items = r.items; mails = r.messages || []; drawMailBtn(); drawMail(); if (!$("one").hidden && current) { const now = items.find(i => i.id === current.id); if (now && now.status + now.notes !== current.status + current.notes && $("noteForm").hidden) { current = now; drawOne(); } } $("listMsg").textContent = "";
    } catch { $("listMsg").textContent = "Couldn't load your requests. Please try again in a minute."; return; }
    const row = i => { const li = el("li", state(i).turn ? "ready" : ""), b = el("button"), d = el("div");
      d.append(el("b", "", i.title), el("small", "", state(i).say)); b.append(d, trail(state(i).k)); b.onclick = () => show("one", true, i.id); li.append(b); return li; };
    const openOnes = items.filter(i => state(i).k < 3).sort((a, b) => !!state(b).turn - !!state(a).turn), done = items.filter(i => state(i).k === 3);
    $("openList").replaceChildren(...openOnes.map(row)); $("doneList").replaceChildren(...done.map(row));
    $("openBox").hidden = !openOnes.length; $("doneBox").hidden = !done.length;
    const rest = done.length && !openOnes.length;
    pose($("homePose"), rest ? "done" : "hello");
    $("homeSub").hidden = !rest || !!setup || !agreed || !!hosting || mails.some(m => m.us && !m.seen);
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
  // a page on the portal's own address must never be able to reach the portal
  const boxFor = url => { try { return new URL(url).origin === location.origin ? "allow-scripts" : "allow-scripts allow-same-origin"; } catch { return ""; } };
  function livePage(v, width = $("pane").clientWidth) {
    const sheet = el("div", "sheet"), f = el("iframe"), k = width / PAGE_W;
    f.title = "The page"; f.tabIndex = -1; f.setAttribute("sandbox", boxFor(v.url)); f.referrerPolicy = "no-referrer";
    f.style.height = v.h + "px"; f.style.transform = `scale(${k})`; sheet.style.height = v.h * k + "px"; f.src = v.url; sheet.append(f, el("div", "tapper look"));
    if (v.y) { const pin = el("div", "pin"); pin.append(el("i", "paw")); pin.style.left = (v.x || 195) * k + "px"; pin.style.top = v.y * k + "px"; sheet.append(pin); }
    return sheet;
  }
  const shotCache = {};
  function drawReview() {
    const id = current.id, page = String(current.page || "").split(":")[0], box = $("review"), pane = $("pane"), k = state(current).k, now = k === 3 && views[page];
    const r = now ? { ...current.review, url: now.url, h: now.h, y: current.review?.y || Number(/(\d+)px down/.exec(current.page)?.[1]) || 0, x: current.review?.x || 195 } : current.review;
    box.hidden = !r || k < 2; pane.replaceChildren(); if (box.hidden) return;
    $("reviewPage").textContent = page;
    const live = r.url && /^https:\/\//.test(r.url) && r.h > 0, tabs = [];
    const shot = n => async () => {
      try {
        const key = id + ":" + (r.v || 0); if (!shotCache[key]) { pane.replaceChildren(el("p", "", "Loading\u2026")); const a = await call({ action: "shots", id, kind: "review" }); if (!a.ok) throw 0; shotCache[key] = a.shots; }
        const im = new Image(); im.alt = n === "before" ? "Before the change" : "After the change"; im.src = shotCache[key][n]; return im;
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
        const node = await make(); if (node.decode) await node.decode().catch(() => 0); if (mine !== turn || current?.id !== id) return; pane.replaceChildren(node); pane.scrollTop = name === "See it" && r.y ? Math.max(0, r.y * pane.clientWidth / PAGE_W - pane.clientHeight * .55) : node.decode ? Math.max(0, (pane.scrollHeight - pane.clientHeight) / 2) : 0; }; // pictures are taken with the changed spot in the middle
      return b; }));
    $("tabs").firstChild.click();
  }

  /* approving a sign-in: the client approves on their own phone; this only agrees the moment. Never a password or code. */
  // One entry per sign-in plugin: what they see when asked, then after they tap.
  const KIND = {
    request: n => ({ title: `Say yes to ${n}`, say: `Open the email from ${n} and say yes. That's all.`, yes: "I said yes", after: "Thank you! Checking now", then: "I'll take it from here." }),
    invite: n => ({ title: `Can you add me to ${n}?`, say: "Add me as a helper there, then tap below.", yes: "I did it", after: "Thank you! Checking now", then: "I'll take it from here.", link: 1 }),
    approve: n => ({ title: `Approve a ${n} sign-in?`, say: "Have your phone handy, then tap below. I'll start within 10 minutes if I'm at my desk. If nothing comes, I'll ask again.", yes: "I'm ready", after: "Watch your phone", then: `${n} will ask if it's you. Approve it there. Never share a code with anyone, including here.` }),
    number: n => ({ title: `Approve a ${n} sign-in?`, say: `Have your phone handy. ${n} will ask you to match a number, and I'll show it here. I'll start within 10 minutes if I'm at my desk. If nothing comes, I'll ask again.`, yes: "I'm ready", after: "Your number is coming", then: "Keep this open. The number shows here in a moment." }),
    code: n => ({ title: `Can you sign in to ${n}?`, say: `${n} may send you a code. Type it only on ${n}'s own page. I never need it.`, yes: "I did it", after: "Thank you! Checking now", then: "I'll take it from here.", link: 1 }),
    passkey: n => ({ title: `Can you sign in to ${n}?`, say: "This one uses your fingerprint, face or security key, so only you can do it.", yes: "I did it", after: "Thank you! Checking now", then: "I'll take it from here.", link: 1 }) };
  document.addEventListener("visibilitychange", () => { if (document.hidden || !session) return; if (desk) desk.load(); else if (!$("home").hidden || !$("one").hidden || !$("mail").hidden) loadList(); });

  /* one request */
  const showPics = (box, id, kind, btn) => async () => {
    btn.disabled = true;
    try { const a = await call({ action: "shots", id, kind }); if (!a.ok) throw 0; const rank = k => /before/.test(k) ? 0 : 1, got = Object.keys(a.shots).sort((x, y) => rank(x) - rank(y) || (x < y ? -1 : 1)); box.replaceChildren(...got.flatMap(k => { const im = new Image(), side = /before|after/.exec(k); im.src = a.shots[k]; im.alt = side ? (side[0] === "before" ? "Before the change" : "After the change") : k; return side ? [el("p", "cap", side[0] === "before" ? "Before" : "After"), im] : [im]; })); btn.hidden = true; if (!got.length) box.textContent = desk ? "The pictures arrived by email." : "I have your pictures, but they can't be shown here."; }
    catch { box.textContent = "Couldn't load the pictures. Please try again in a minute."; }
    btn.disabled = false;
  };
  function drawOne() {
    const st = state(current), k = st.k, asks = current.status === "Needs your answer", ready = k === 2;
    pose($("onePose"), st.pose); $("laptop").hidden = !ready;
    $("oneTitle").textContent = current.title; $("oneState").textContent = ready ? "Take a look!" : st.say; $("oneTrail").replaceChildren(trail(k, true));
    $("oneReply").hidden = !current.reply; $("oneReply").querySelector("h2").textContent = asks ? "My question" : "Reply"; linked($("oneReply").querySelector("p"), current.reply || "");
    $("oneAsk").textContent = current.details || current.title; $("oneMeta").textContent = [current.id, when(current.date), String(current.page || "").split(":")[0]].filter(Boolean).join(" \u00b7 ");
    const said = talk(current.notes, false); $("oneTalk").replaceChildren(...said); $("oneTalkBox").hidden = !said.some(x => x.className);
    $("onePics").replaceChildren(); const pics = current.pics > 0 || /\(\d+ pictures?\)/.test(current.notes || ""); $("onePicsBtn").hidden = !pics; $("onePicsBtn").onclick = showPics($("onePics"), current.id, "sent", $("onePicsBtn"));
    drawReview();
    $("good").hidden = $("goodNote").hidden = !ready; $("again").hidden = k !== 3; $("noteBtn").hidden = k === 3 || asks; $("noteBtn").textContent = ready ? "Change something" : "Add a note";
    noteKind = ready ? "change" : "note"; $("noteLabel").textContent = ready ? "What should be different?" : asks ? "Your answer" : "What would you like to add?";
    $("noteForm").hidden = !asks; $("note").value = ""; notePics.clear(); noteToken = ""; $("oneMsg").textContent = "";
  }
  let noteToken = "";
  $("again").onclick = () => { const pg = String(current.page || "").split(":")[0]; show("new", true, "fix"); if ([...$("page").options].some(o => o.value === pg)) { $("page").value = pg; spot = null; drawPage(); } };
  $("noteBtn").onclick = () => { $("noteBtn").hidden = $("good").hidden = $("goodNote").hidden = true; $("noteForm").hidden = false; $("note").focus(); };
  async function sendNote(kind, text, button) {
    button.disabled = true; $("oneMsg").textContent = "";
    const id = current.id, pics = kind === "approve" ? [] : notePics.list, print = JSON.stringify([id, kind, text, pics.length]);
    if (noteToken.split("|")[1] !== print) noteToken = newToken() + "|" + print; // a retry of the same words is taken once; new words are new
    try {
      const r = await call({ action: "note", id, kind, text, token: noteToken.split("|")[0], stamp: kind === "approve" ? current.stamp : undefined, images: pics.map(x => x.full), previews: pics.map(x => x.small) });
      if (r.error === "busy") { $("oneMsg").textContent = "That's a lot of notes! Please try again later today."; throw null; }
      if (r.error === "status") { $("oneMsg").textContent = "This one just changed. Here is the latest."; button.disabled = false; $("noteForm").hidden = true; return loadList(); }
      if (!r.ok) throw 0;
      noteToken = ""; notePics.clear(); $("note").value = ""; $("noteForm").hidden = true; current.status = r.status || current.status; if (kind === "change") current.reply = "";
      drawOne(); if (kind !== "approve") $("oneState").textContent = "Got it, thank you!"; $("oneTitle").focus(); scrollTo(0, 0); loadList();
    } catch (e) { if (e !== null) $("oneMsg").textContent = "That didn't go through. Nothing you typed was lost. Please try again in a minute."; }
    button.disabled = false;
  }
  $("good").onclick = () => sendNote("approve", "", $("good"));
  $("noteForm").addEventListener("submit", e => { e.preventDefault(); const t = $("note").value.trim();
    if (!t && !notePics.list.length) { $("oneMsg").textContent = "Please write a few words first."; return $("note").focus(); }
    const bad = unsafe(t); if (bad) { $("oneMsg").textContent = bad; return $("note").focus(); } sendNote(noteKind, t, $("noteSend")); });

  // Catches the obvious slips before anything leaves the phone: ID and card numbers, birth dates, passwords.
  function unsafe(t) {
    const card = (t.replace(/https?:\/\/\S+|\b[\w-]+(\.[\w-]+)+\/\S*/g, " ").match(/\b\d(?:[ -]?\d){12,15}\b/g) || []).some(x => [...x.replace(/\D/g, "")].reverse().reduce((n, d, i) => n + (i % 2 ? (d * 2 > 9 ? d * 2 - 9 : d * 2) : +d), 0) % 10 === 0);
    const what = /\b\d{3}-\d{2}-\d{4}\b/.test(t) ? "a Social Security number" : card ? "a card number" : /\b(dob|d\.o\.b\.?|date of birth|birth ?date)\b.{0,14}\d|\bborn\b.{0,8}(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2}|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d)/i.test(t) ? "someone's birth date" : /\bpass(word|code)\s*[:=]\s*\S/i.test(t) ? "a password" : "";
    return what && `That looks like ${what}. Please take it out first. Private details can't go through here.`;
  }

  /* tap the spot: the client's own page, shown at phone width, with a clear layer on top that catches the tap */
  const CATS = {
    change: { type: "Website change", spot: true, head: "Tap the spot", ask: "What should change?", hint: "Say it in your own words. Type any new wording exactly as it should appear." },
    add: { type: "Something new", page: true, head: "Where should it go?", ask: "What would you like to add?", hint: "A photo, a page, a person, an announcement\u2026" },
    fix: { type: "Something's broken", spot: true, head: "Tap the problem", ask: "What's going wrong?", hint: "What happened, and what did you expect instead?" } };
  let cat = "change", pages = [], pageCat = "", drafts = {};
  /* each kind of request keeps its own half-written text, pictures and tick */
  function useCat(next) {
    if (pageCat) keepDraft();
    cat = next; const d = drafts[cat] || {};
    $("details").value = d.details || ""; $("urgent").checked = !!d.urgent; reqPics.set(d.pics || []); spot = d.spot || null; $("formMsg").textContent = "";
    if (pageCat !== cat) { pageCat = cat; $("page").replaceChildren(...[...(CATS[cat].page ? ["You choose", "A new page"] : []), ...pages, "Whole site"].map(p => new Option(p))); if (d.page) $("page").value = d.page; }
  }
  function keepDraft() { drafts[cat] = { details: $("details").value, urgent: $("urgent").checked, pics: reqPics.list.slice(), spot, page: $("page").value }; if (!acting) store.set(DRAFT, JSON.stringify(Object.fromEntries(Object.entries(drafts).map(([k, d]) => [k, { details: d.details }])))); }
  function drawPage() {
    const c = CATS[cat], v = c.spot && views[$("page").value];
    $("detailsLabel").textContent = c.ask; $("details").placeholder = c.hint;
    $("newTitle").textContent = (c.spot || c.page) && !pages.length ? "Tell me about it" : c.spot && !v ? "Which page?" : c.head; $("page").hidden = !pages.length || (!c.spot && !c.page); // no pages until we know their site
    $("reqForm").classList.toggle("plain", !v); $("viewer").hidden = !v;
    if (!v) return;
    const s = $("viewer").clientWidth / PAGE_W, f = $("frame");
    f.style.height = v.h + "px"; f.style.transform = `scale(${s})`; $("sheet").style.height = v.h * s + "px";
    if (f.getAttribute("src") !== v.url && /^https:\/\//.test(v.url)) { f.setAttribute("sandbox", boxFor(v.url)); f.src = v.url; }
    drawPin();
  }
  function drawPin() { const s = $("viewer").clientWidth / PAGE_W; $("pin").hidden = !spot; if (spot) { $("pin").style.left = spot.x * s + "px"; $("pin").style.top = spot.y * s + "px"; } }
  $("tapper").addEventListener("click", e => { const r = $("tapper").getBoundingClientRect(), s = r.width / PAGE_W; spot = { x: Math.round((e.clientX - r.left) / s), y: Math.round((e.clientY - r.top) / s) }; drawPin(); });
  $("page").addEventListener("change", () => { spot = null; $("viewer").scrollTop = 0; drawPage(); });
  addEventListener("resize", () => { if (!$("new").hidden) drawPage(); });

  /* form */
  function restoreDrafts() { drafts = {}; if (!acting) try { const d = JSON.parse(store.get(DRAFT)) || {}; for (const k in CATS) if (typeof d[k]?.details === "string") drafts[k] = { details: d[k].details }; } catch {} $("details").value = ""; }
  $("details").addEventListener("input", keepDraft);
  // The title is the start of what they wrote: whole sentences until there is enough to recognise it.
  function titleOf(t) {
    const line = t.trim().split("\n").find(x => x.trim().length > 14) || t, parts = line.trim().replace(/\s+/g, " ").split(/(?<=[.!?])\s+/); let a = parts.shift(); if (/^(hi|hello|hey)( there)?[!.,]*$/i.test(a) && parts.length) a = parts.shift();
    while (parts.length && a.length < 18) a += " " + parts.shift();
    a = a.replace(/^(hi|hello|hey)( there)?\s*,\s*/i, "").replace(/[.!,\s]+$/, "").replace(/^./, c => c.toUpperCase()); return a.length <= 60 ? a || "Request" : a.slice(0, 58).replace(/\s+\S*$/, "") + "\u2026";
  }

  // Re-encode in the browser: smaller uploads, and photo location data is stripped.
  async function shrink(file, side = 2000, room = 17e5) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      let scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), out;
      for (let q = .88, i = 0; i < 8; i++) {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        out = c.toDataURL("image/jpeg", q);
        if (out.length < room) return out;
        scale *= .8; q -= .06;
      }
      return out;
    } finally { URL.revokeObjectURL(url); }
  }
  const thumbs = (list, box, drawn) => box.replaceChildren(...list.map((x, i) => {
    const li = el("li"), im = new Image(), b = el("button", "", "\u00d7");
    im.src = x.small; im.alt = "Picture " + (i + 1); b.type = "button"; b.setAttribute("aria-label", "Remove picture " + (i + 1));
    b.onclick = () => { list.splice(i, 1); drawn(); }; li.append(im, b); return li; }));
  /* one picture picker: a full copy goes by email, a small one is kept to look at in the portal */
  function uploader(input, box, msg, max = MAX_FILES) {
    const u = { list: [], draw: () => thumbs(u.list, $(box), u.draw), clear: () => u.set([]), set: a => { u.list = a; u.draw(); },
      add: async files => {
        $(msg).textContent = "";
        for (const f of files) {
          if (u.list.length >= max) { $(msg).textContent = max === 1 ? "One picture fits here." : `You can add up to ${max} pictures.`; break; }
          try { u.list.push({ full: await shrink(f), small: await shrink(f, 1100, 4e5) }); }
          catch { $(msg).textContent = `"${f.name}" isn't a picture I can open. Try a screenshot of it, or paste its words in the box.`; }
        }
        u.draw();
      } };
    $(input).addEventListener("change", e => { const f = [...e.target.files]; e.target.value = ""; u.add(f); });
    return u;
  }
  const reqPics = uploader("files", "thumbs", "formMsg"), notePics = uploader("noteFiles", "noteThumbs", "oneMsg"), drop = $("drop");
  ["dragover", "dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => {
    e.preventDefault(); drop.classList.toggle("over", ev === "dragover");
    if (ev === "drop") reqPics.add([...e.dataTransfer.files]);
  }));
  document.addEventListener("paste", e => {
    const f = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith("image/")), u = !$("new").hidden ? reqPics : !$("one").hidden && !$("noteForm").hidden ? notePics : null;
    if (f.length && u) { e.preventDefault(); u.add(f); }
  });

  let requestToken = "";
  $("reqForm").addEventListener("submit", async e => {
    e.preventDefault();
    const details = $("details").value.trim();
    if (!details) { $("formMsg").textContent = "Please say what you'd like first."; return $("details").focus(); }
    const bad = unsafe(details); if (bad) { $("formMsg").textContent = bad; return $("details").focus(); }
    const b = $("send"), pics = reqPics.list; b.disabled = true; b.textContent = "Sending\u2026"; $("formMsg").textContent = "";
    requestToken = requestToken || newToken(); // same token on a retry: filed once, and corrected if they changed the words
    const pg = $("page").value, c = CATS[cat], where = !c.spot && !c.page ? "Not about a page" : !pages.length ? "No page list yet" : c.spot && spot && views[pg] ? `${pg}: ${Math.round(spot.x / PAGE_W * 100)}% across, ${spot.y}px down (phone view)` : pg;
    try {
      const r = await call({ action: "submit", token: requestToken, title: titleOf(details), details, type: c.type,
        page: where, when: $("urgent").checked ? "Urgent" : "Whenever you can", images: pics.map(x => x.full), previews: pics.map(x => x.small) });
      if (r.error === "busy") { $("formMsg").textContent = "That's today's limit of requests. Your words are saved here, so please send this one tomorrow. If it can't wait, send me a message."; b.disabled = false; b.textContent = "Send it"; return; }
      if (!r.ok) throw new Error(r.error);
      requestToken = ""; spot = null; $("reqForm").reset(); reqPics.clear(); keepDraft(); delete drafts[cat]; pageCat = "";
      $("sentText").textContent = waits ? "It starts as soon as your website is connected." : "Your request is on its way."; $("sentTrail").replaceChildren(trail(0, true)); history.replaceState({ name: "home" }, ""); show("sent", false); $("back").hidden = false; loadList();
    } catch { $("formMsg").textContent = "That didn't go through. Nothing you typed was lost. Please try again in a minute."; }
    b.disabled = false; b.textContent = "Send it";
  });

  /* signing in: an email address, then a code sent to it */
  function gate(pinStep, msg = "") {
    for (const n in SCREENS) $(n).hidden = true;
    $("gate").hidden = false; $("back").hidden = true; $("install").classList.remove("away"); document.body.classList.remove("wide"); $("pinHelp").hidden = !pinStep;
    $("askEmail").hidden = pinStep; $("askPin").hidden = $("gateBack").hidden = !pinStep;
    if (DEMO) $("demo").textContent = pinStep ? "Preview: no email is sent. Type any 6 numbers" : "Preview: nothing is sent";
    $("gateBtn").textContent = pinStep ? "Open my portal" : "Email me a code"; $("gateMsg").textContent = msg; $("otp").value = "";
  }
  function signedOut(msg, keep) { if (keep && !acting && pageCat) keepDraft(); /* the sign-in ran out: their words wait on this device for the same person */ if (!acting) { drafts = {}; pageCat = ""; if (!keep) store.set(DRAFT, null); $("reqForm").reset(); reqPics.clear(); } acting = ""; document.body.classList.remove("asThem"); $("acting").hidden = true; session = ""; desk?.stop(); desk = null; items = []; mails = []; mailDrafts = {}; $("mailList").replaceChildren(); current = null; store.set(KEY, null); for (const k in shotCache) delete shotCache[k]; nameTop(""); accountFor = bizFor = ""; clearTimeout(bizTimer); agreed = true; agreement = null; $("agreeForm").reset(); gate(false, msg); }
  $("gateBack").onclick = () => { waiting(null); gate(false); $("email").focus(); };
  $("signOut").onclick = $("deskOut").onclick = () => { call({ action: "signout" }).catch(() => {}); drafts = {}; pageCat = ""; store.set(DRAFT, null); $("reqForm").reset(); reqPics.clear(); signedOut(""); };
  $("gateForm").addEventListener("submit", async e => {
    e.preventDefault(); $("gateMsg").textContent = "";
    const pinStep = !$("askPin").hidden, b = $("gateBtn"), pin = $("otp").value.replace(/\D/g, "");
    if (!pinStep && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($("email").value.trim())) { $("gateMsg").textContent = "Please type your email address."; return $("email").focus(); }
    if (pinStep && pin.length !== 6) { $("gateMsg").textContent = "The code has 6 numbers."; return $("otp").focus(); }
    b.disabled = true;
    try {
      if (!pinStep) { email = $("email").value.trim(); const had = lastSent === email.toLowerCase() ? challenge : ""; const r = await call({ action: "start", email, device: store.get("portal-device") || "" }); if (r.error === "busy") { challenge = had; if (had) gate(true); $("gateMsg").textContent = had ? "That's a lot of codes. Please use the newest one I sent, or try again later today." : "That's a lot of codes. Please try again later today."; b.disabled = false; return; } challenge = r.challenge || ""; lastSent = email.toLowerCase(); if (!r.ok) throw 0; waiting(email, challenge); gate(true); $("otp").focus(); }
      else {
        const r = await call({ action: "verify", email, pin, challenge });
        if (!r.ok && r.error !== "pin") throw 0;
        if (!r.ok) { $("gateMsg").textContent = "That code didn't work. Please check it, or get a new one."; $("otp").select(); }
        else { waiting(null); const me = email.toLowerCase(); if (store.get("portal-last") !== me) store.set(DRAFT, null); store.set("portal-last", me); if (r.device) store.set("portal-device", r.device); if (!await open(r.session)) throw 0; }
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
    const key = store.get(KEY);
    if (!key) { email = waiting(); $("email").value = email; return gate(!!email); }
    open(key).then(ok => { if (!ok) gate(false, "Please sign in again."); }).catch(() => { session = ""; gate(false, "Couldn't connect. Please try again in a minute."); });
  }
  if (!DEMO) return start();
  // A private, never-published file can fill the local preview with a real client's pages.
  const s = el("script"); s.src = "private/demo.js"; s.onload = () => { Object.assign(demo, window.PORTAL_DEMO); start(); }; s.onerror = start; document.head.append(s);
})();
