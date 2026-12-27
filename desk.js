/* The studio screen: the developer's side of the portal. It opens only when the backend says the signed-in address is the developer's. */
window.PortalDesk = ({ openAs, lockLogin, $, el, call, show, trail, talk, uploader, state, showPics, livePage, drawMail }) => {
  const SAY = { "Received": "New", "In progress": "In progress", "Needs your answer": "Waiting for an answer", "Ready for your review": "Waiting for a yes", "Approved": "Approved: goes live within the hour", "Done": "Finished" };
  const link = (t, u) => { const a = el("a", "", t); a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
  const bare = u => u.replace(/^https?:\/\//, "");
  const WAITING = ["Needs your answer", "Ready for your review"];
  let items = [], clients = [], loose = [], sites = [], mails = [], places = [], canRemove = false, nobody = 0, site = null, job = null, drawn = "", timer = 0, loaded = false, armed = 0, openCard = "", looseDrawn = "", tidied = false;
  const before = uploader("beforeFile", "beforeThumb", "jobMsg", 1), after = uploader("afterFile", "afterThumb", "jobMsg", 1);

  async function load() {
    clearTimeout(timer); timer = setTimeout(() => document.hidden ? 0 : load(), 45000);
    if (!loaded) $("deskMsg").textContent = "Loading\u2026";
    try { const r = await call({ action: "board" }); if (!r.ok) throw 0; ({ items, clients } = r); sites = r.sites || []; loose = r.cards || (r.loose || []).map(text => ({ act: "", to: "", text })); mails = r.messages || []; places = r.places || null; canRemove = !!r.canRemove; nobody = r.nobody || 0; loaded = true; drawBoard(); drawMail(); if (!tidied) { tidied = true; tidy(); } }
    catch { $("deskMsg").textContent = "Couldn't load. Please try again in a minute."; }
  }
  const calls = n => clients.find(c => c.name === n)?.display || n;
  const nameOf = c => c.display || c.business?.name || c.name;
  function drawBoard() {
    $("deskLoose").hidden = !loose.length; drawLoose(); if ($("looseClear").disabled || !twice.on("looseClear")) twice("looseClear", "Clear what belongs to nobody", "Tap again to delete it for good", nobody > 0, "deskMsg", () => ({ action: "removenobody" }), "Cleared.");
    const row = i => { const li = el("li", WAITING.includes(i.status) || i.status === "Done" ? "" : "ready"), b = el("button"), d = el("div"), s = el("small", "", calls(i.client) + " \u00b7 " + (SAY[i.status] || i.status));
      if (/^urgent/i.test(i.when) && i.status !== "Done") s.prepend(el("b", "urgent", "Urgent \u00b7 "));
      d.append(el("b", "", i.title), s); b.append(d, trail(state(i).k)); b.onclick = () => show("job", true, i.id); li.append(b); return li; };
    const fill = (id, list) => { $(id + "List").replaceChildren(...list.map(row)); $(id).hidden = !list.length; }, urgent = i => /^urgent/i.test(i.when);
    const mine = items.filter(i => i.status !== "Done" && !WAITING.includes(i.status)).reverse().sort((a, b) => urgent(b) - urgent(a));
    fill("deskMine", mine); fill("deskWait", items.filter(i => WAITING.includes(i.status))); fill("deskDone", items.filter(i => i.status === "Done").slice(0, 30));
    const newest = c => mails.filter(m => m.client === c.name).at(-1), fresh = c => mails.some(m => m.client === c.name && !m.us && !m.seen), folk = clients.slice().sort((a, b) => fresh(b) - fresh(a) || (newest(b)?.id || "").localeCompare(newest(a)?.id || ""));
    $("deskMail").hidden = !folk.length;
    $("deskMailList").replaceChildren(...folk.map(c => { const li = el("li", fresh(c) ? "ready" : ""), b = el("button"), d = el("div"), m = newest(c);
      d.append(el("b", "", nameOf(c) + (c.site ? " (" + bare(c.site) + ")" : "")), el("small", "", c.site && !c.signed && !fresh(c) ? "Hasn't signed the agreement yet" : !m ? "Write to them" : (m.us ? "You: " : fresh(c) ? "New: " : "") + (m.text.length > 70 ? m.text.slice(0, 68) + "\u2026" : m.text))); b.append(d); b.onclick = () => show("person", true, c.name); li.append(b); return li; }));
    $("deskSites").hidden = !places;
    $("deskSitesList").replaceChildren(...(places || []).map(p => { const li = el("li"), b = el("button"), d = el("div"), n = clients.filter(c => same(c.site, p.url)).length; d.append(el("b", "", p.names[0] || bare(p.url)), el("small", "", bare(p.url) + " \u00b7 " + p.pages.length + (p.pages.length === 1 ? " page" : " pages") + " \u00b7 " + (n ? n + (n === 1 ? " person" : " people") : "nobody yet"))); b.append(d); b.onclick = () => show("web", true, p.url); li.append(b); return li; }));
    const fresher = clients.filter(c => !c.site && c.email);
    if (!$("deskNew").contains(document.activeElement) || !fresher.length) { // don't redraw under their finger
      $("deskNew").hidden = !fresher.length;
      $("deskNewList").replaceChildren(...fresher.map(c => { const li = el("li", c.said?.site ? "ready" : ""), d = el("div"), r = el("div", "row"), pick = el("select"), b = el("button", "side", "Connect"), m = el("small", ""); b.type = "button"; pick.setAttribute("aria-label", "Website for " + nameOf(c));
        d.style.paddingTop = "12px"; d.append(el("b", "", nameOf(c)), ...(nameOf(c) !== c.name ? [el("small", "", c.name)] : []), el("small", "", !c.said ? "Hasn't said which website yet" : c.said.none ? "Has no website yet" : `Says: ${c.said.site}` + (c.said.builder ? `, made with ${c.said.builder}. Nothing can be published there.` : c.match ? "" : ". Not set up here yet.")));
        d.append(el("small", "", c.signed ? `Signed the agreement on ${c.signed}` : "Hasn't signed the agreement yet"));
        if (c.match) d.append(el("small", "", `This email isn't on file for ${bare(c.match)}. Check it's really them first.`));
        pick.append(new Option("Choose a website", ""), ...sites.map(s => { const n = places?.find(p => same(p.url, s))?.names[0]; return new Option(n ? `${n} (${bare(s)})` : bare(s), s); }));
        b.onclick = async () => { if (!pick.value) return pick.focus(); b.disabled = true; let t = "That didn't go through. Please try again."; try { const x = await call({ action: "connect", client: c.name, site: pick.value }); if (x.ok) { b.blur(); await load(); $("deskMsg").textContent = `Connected${x.mailed ? ", and I emailed them" : ""}.` + (x.started ? ` ${x.started} waiting ${x.started > 1 ? "requests" : "request"} started.` : ""); return; } } catch {} m.textContent = t; b.disabled = false; };
        r.append(pick, b); li.append(d, r, m); return li; }));
    }
    $("deskMsg").textContent = mine.length ? "" : items.length ? "All caught up." : "No requests yet.";
  }

  /* loose ends: each one is a card. Tap it to see what fixes it. Agents already took care of the ones that need no decision. */
  const FIX = { agent: ["Ask an agent", "An agent will work on it and send it to the client to look at."], idle: ["Ask an agent", "It is marked in progress, but nobody is working on it. Ignore this if you are doing it yourself."], redo: ["Ask an agent to redo it", "An agent will make the change again. The client approves the new one."], pages: ["Fix it", "This copies the page list from the website's entry."],
    invite: ["Email the invitation", "Sends them the portal's address, how to sign in and the picture guide."],
     hosting: ["Open their page", "You do this once for each website. After that, changes go live by themselves."], retry: ["Try again", "The next hourly run tries again."], quiet: ["See what happened", "It normally runs every hour. This page shows the last runs. Press Run workflow there to start it again."],
    person: ["Open their page", "Change this in the Sheet: agents never rename people or move emails."], addsite: ["Add this website", "Add it to your list and they are linked again."], connect: ["Go to Connect a website", "Choose their website there. The request then starts by itself."], clear: ["Show me the button", "Nobody owns this any more. \"Clear what belongs to nobody\" deletes it for good, so it needs you."] };
  function drawLoose(force) {
    const now = JSON.stringify(loose); if (now === looseDrawn && !force && $("deskLooseList").children.length === loose.length) return; looseDrawn = now;
    $("deskLooseList").replaceChildren(...loose.map((x, n) => { const key = x.act + "|" + x.to + "|" + x.text, li = el("li", "looseCard"), top = el("button", "looseTop"), box = el("div", "looseBox"), f = FIX[x.act], id = "loose-" + n; top.type = "button"; box.id = id;
      top.append(el("b", "", x.text), el("small", "", x.busy ? "An agent is on it" : f ? f[0] : "")); box.hidden = openCard !== key; top.setAttribute("aria-expanded", !box.hidden); top.setAttribute("aria-controls", id); li.append(top, box);
      top.onclick = () => { openCard = box.hidden ? key : ""; $("deskLooseList").querySelectorAll(".looseBox").forEach(b => { b.hidden = b !== box || !openCard; b.previousSibling.setAttribute("aria-expanded", !b.hidden); }); };
      if (!f) return li; const go = el("button", "btn small", x.busy ? "Working on it\u2026" : f[0]), m = el("p", "msg"); go.type = "button"; go.disabled = !!x.busy; m.setAttribute("role", "status"); box.append(el("p", "", f[1]), ...(x.more || []).map(t => el("p", "looseMore", t)), go, m); if (x.link) { const a = link(bare(x.link), x.link); a.classList.add("looseLink"); go.before(a); } go.onclick = () => fixIt(x, go, m);
      if (["agent", "idle", "redo"].includes(x.act)) { const o = el("button", "link", "Open the request"); o.type = "button"; o.onclick = () => show("job", true, x.to); box.append(o); }
      return li; }));
  }
  async function fixIt(x, go, m) {
    if (x.act === "person") return show("person", true, x.to);
    if (x.act === "hosting") { const c = clients.find(c => bare(c.site || "") === x.to); return c ? show("person", true, c.name) : void (m.textContent = "Nobody is connected to that website."); }
    if (x.act === "quiet") return void window.open(x.link, "_blank", "noopener,noreferrer");
    if (x.act === "addsite") { show("web", true, ""); $("webUrl").value = $("webStart").value = x.to; return $("webName").focus(); }
    if (x.act === "connect" || x.act === "clear") { const t = $(x.act === "connect" ? "deskNew" : "looseClear"); t.scrollIntoView({ block: "center" }); return (t.querySelector?.("select") || t).focus({ preventScroll: true }); }
    go.disabled = true; m.className = "msg soft"; m.textContent = "One moment\u2026"; let t = "That didn't go through. Please try again in a minute.";
    try { const r = await call({ action: "fix", act: x.act, to: x.to, id: x.id }); if (r.ok) { openCard = ""; await load(); $("deskMsg").textContent = r.started ? "An agent is on it. You'll get an email when there is something to check." : x.act === "invite" ? "The invitation is sent." : x.act === "retry" ? "It tries again within the hour." : "Fixed."; return; } if (r.error === "start") t = "The agent didn't start. It may have reached today's limit."; if (r.error === "missing") { await load(); $("deskMsg").textContent = "That one is already sorted."; return; } } catch {}
    m.className = "msg"; m.textContent = t; go.disabled = false;
  }
  async function tidy() { try { const r = await call({ action: "tidy" }); if (r.ok && r.did?.length) { await load(); $("deskMsg").textContent = r.did.join(" "); } } catch {} }

  /* deleting for good always takes two taps */
  const armedAt = {};
  function twice(id, label, sure, shown, msg, body, done, after = () => {}) {
    const b = $(id); armedAt[id] = 0; b.hidden = !shown; b.disabled = false; b.textContent = label;
    b.onclick = async () => {
      if (Date.now() - armedAt[id] > 8000) { armedAt[id] = Date.now(); b.textContent = sure; setTimeout(() => { if (armedAt[id] && Date.now() - armedAt[id] >= 8000 && !b.disabled) { armedAt[id] = 0; b.textContent = label; } }, 8100); return; }
      armedAt[id] = 0; b.disabled = true; b.textContent = "Removing\u2026"; let ok = false; try { ok = (await call(body())).ok; } catch {}
      if (ok) { after(); await load(); $("deskMsg").textContent = done; } else { b.disabled = false; b.textContent = label; $(msg).textContent = "That didn't go through. Please try again in a minute."; }
    };
  }
  twice.on = id => Date.now() - (armedAt[id] || 0) < 8000;
  const homeAgain = () => { history.replaceState({ name: "desk" }, ""); show("desk", false); };
  /* one website: its names, people and pages. id "" = a new one */
  const same = (a, b) => String(a || "").toLowerCase().replace(/\/+$/, "") === String(b || "").toLowerCase().replace(/\/+$/, ""), rows = t => t.split("\n").map(x => x.trim()).filter(Boolean);
  function pageRow(p = {}) {
    const li = el("li"), f = (label, v, more) => { const l = el("label", "", label), i = el("input"); Object.assign(i, { value: v || "", autocomplete: "off", ...more }); l.append(i); return [l, i]; };
    const [nl, name] = f("Page", p.name, { maxLength: 60 }), [ul, url] = f("Address", p.url, { maxLength: 500, inputMode: "url", spellcheck: false }), [hl, h] = f("Length on a phone", p.h || "", { inputMode: "numeric", maxLength: 5 }), r = el("div", "row"), look = el("button", "link", "Look"), gone = el("button", "link", "Remove"), box = el("div", "viewer"); url.setAttribute("autocapitalize", "off"); look.type = gone.type = "button"; box.hidden = true;
    look.onclick = () => { box.hidden = !box.hidden; look.textContent = box.hidden ? "Look" : "Close"; box.replaceChildren(); if (!box.hidden && /^https:\/\//.test(url.value.trim())) box.append(livePage({ url: url.value.trim(), h: Math.min(20000, +h.value || 4000) }, box.clientWidth)); };
    gone.onclick = () => { const next = li.nextElementSibling || li.previousElementSibling; li.remove(); (next?.querySelector("input") || $("webPageAdd")).focus(); };
    li.read = () => ({ name: name.value.trim(), url: url.value.trim(), h: +h.value || 0 }); li.length = v => { if (!h.value) h.value = v; };
    r.append(look, gone); li.append(nl, ul, hl, r, box); return li;
  }
  /* a page of our own site can be measured; other sites don't allow it, so they get the usual length */
  const measure = u => new Promise(done => { if (!u.startsWith(location.origin + "/")) return done(4000);
    const f = el("iframe"), end = v => { clearTimeout(t); f.remove(); done(v); }, t = setTimeout(() => end(4000), 8000); f.setAttribute("sandbox", "allow-same-origin"); f.setAttribute("aria-hidden", "true"); f.className = "measure";
    f.onload = () => setTimeout(() => { try { end(Math.min(20000, Math.max(200, f.contentDocument.body.scrollHeight))); } catch { end(4000); } }, 400); f.src = u; document.body.append(f); });
  function web(id) {
    const p = id ? places?.find(x => same(x.url, id)) : { names: [], emails: [], pages: [] }; if (!p || !places) return false;
    site = id ? p.url : ""; $("webTitle").textContent = id ? p.names[0] || bare(p.url) : "Add a website"; $("webUrlBox").hidden = !!id; $("webUrl").value = id ? bare(p.url) : "";
    $("webName").value = p.names[0] || ""; $("webAlso").value = p.names.slice(1).join("\n"); $("webEmails").value = p.emails.join("\n"); $("webHealth").checked = !!p.health;
    $("webStart").value = p.pages.find(x => x.url)?.url || (id ? p.url : ""); $("webFindMsg").textContent = $("webMsg").textContent = ""; $("webPages").replaceChildren(...p.pages.map(pageRow)); people(); return true;
  }
  function people() { $("webRemoveMsg").textContent = ""; twice("webRemove", "Remove this website", "Tap again to remove this website for good", !!site && canRemove && !clients.some(c => same(c.site, site)), "webRemoveMsg", () => ({ action: "removesite", url: site }), "Website removed.", homeAgain); const mine = site ? clients.filter(c => same(c.site, site)) : []; $("webPeopleBox").hidden = !mine.length; $("webPeople").replaceChildren(...mine.map(c => { const li = el("li"), b = el("button"), d = el("div"); d.append(el("b", "", nameOf(c))); b.append(d); b.type = "button"; b.onclick = () => show("person", true, c.name); li.append(b); return li; })); }
  $("siteAdd").onclick = () => show("web", true, "");
  $("webUrl").onchange = () => { if (!$("webStart").value.trim()) $("webStart").value = $("webUrl").value.trim(); };
  $("webPageAdd").onclick = () => { const li = pageRow(); $("webPages").append(li); li.querySelector("input").focus(); };
  $("webFind").onclick = async () => {
    const was = site, m = $("webFindMsg"), from = $("webStart").value.trim(); if (!from) { m.textContent = "Type an address first."; return $("webStart").focus(); }
    $("webFind").disabled = true; m.textContent = "Reading\u2026"; let t = "";
    try { const r = await call({ action: "findpages", url: from });
      if (!r.ok) t = { address: "That doesn't look like a web address.", moved: "That page sends people to a different website.", page: "That page didn't open. Check the address." }[r.error] || "That didn't work. Please try again.";
      else if (site === was && !$("web").hidden) { const key = u => u.toLowerCase().replace(/index\.html?$/, "").replace(/\/+$/, ""), have = [...$("webPages").children].map(x => x.read()), fresh = r.pages.filter(p => !have.some(h => h.url && key(h.url) === key(p.url))), names = have.map(h => h.name.toLowerCase());
        for (const p of fresh) { let n = p.name; for (let i = 2; names.includes(n.toLowerCase()); i++) n = p.name + " " + i; names.push(n.toLowerCase()); const li = pageRow({ name: n, url: p.url }); $("webPages").append(li); measure(p.url).then(li.length); }
        t = fresh.length ? `Added ${fresh.length} ${fresh.length === 1 ? "page" : "pages"}. Remove any you don't need, then press Save.` : "No new pages found."; } }
    catch { t = "That didn't work. Please try again in a minute."; }
    m.textContent = t; $("webFind").disabled = false;
  };
  $("webForm").addEventListener("submit", async e => {
    e.preventDefault(); const m = $("webMsg"), was = site; m.className = "msg"; m.textContent = ""; $("webSave").disabled = true;
    const body = { action: "site", fresh: !site, url: site || $("webUrl").value.trim(), names: [$("webName").value.trim(), ...rows($("webAlso").value)].filter(Boolean), emails: $("webEmails").value.split(/[\s,;]+/).filter(Boolean), pages: [...$("webPages").children].map(x => x.read()).filter(p => p.name || p.url), health: $("webHealth").checked };
    let t = "That didn't go through. Nothing you typed was lost. Please try again in a minute.";
    try { const r = await call(body);
      if (r.ok) { await load(); if (site === was && !$("web").hidden) { history.replaceState({ ...history.state, id: r.url }, ""); web(r.url); m.className = "msg soft"; m.textContent = "Saved." + (r.people ? ` ${r.people === 1 ? "One person sees" : r.people + " people see"} the new pages.` : ""); } $("webSave").disabled = false; return; }
      t = { address: "That doesn't look like a web address.", exists: "That website is already here.", missing: "That website is no longer on the list.", name: "Please give it a name.", email: `Please check this email: ${r.at}`, taken: `Another website already uses "${r.at}".`, pages: "Please add at least one page (40 at most).", pagename: "Every page needs a name.", twice: `Two pages can't both be called "${r.at}".`, pageurl: `Please check the address of "${r.at}". It must start with https://` }[r.error] || t; }
    catch {} m.textContent = t; $("webSave").disabled = false;
  });

  /* one client: everything that belongs to them, each a tap away */
  function person(name) {
    const c = clients.find(x => x.name === name); if (!c) return false;
    const unread = mails.filter(m => m.client === name && !m.us && !m.seen).length, mine = items.filter(i => i.client === name), biz = Object.entries(c.business || {});
    $("personTitle").textContent = nameOf(c); $("personWho").textContent = [...(c.emails || []), c.phone].filter(Boolean).join(" \u00b7 ");
    $("personSigned").textContent = c.signed ? `Signed the agreement on ${c.signed}` : "Hasn't signed the agreement yet";
    $("personMail").textContent = unread ? `Messages: ${unread} new` : "Messages"; $("personMail").onclick = () => show("mail", true, name);
    $("personMsg").textContent = ""; $("personOpen").hidden = !c.email; $("personOpen").disabled = false; $("personOpen").onclick = async () => { $("personOpen").disabled = true; if (!await openAs(name)) { $("personMsg").textContent = "Couldn't open it. Please try again in a minute."; $("personOpen").disabled = false; } };
    $("personSite").textContent = c.site ? bare(c.site) + (c.health ? " (HIPAA rules)" : "") : "Not connected yet"; $("personSite").disabled = !places?.some(p => same(p.url, c.site)); $("personSite").onclick = () => show("web", true, c.site);
    $("personPages").replaceChildren(...Object.entries(c.views).map(([p, v]) => { const li = el("li"); li.style.padding = "10px 0"; li.append(link(p, v.url)); return li; }));
    $("personForm").textContent = !c.health ? "" : !c.form ? "No patient form yet" : `Patient form: ${bare(c.form.url)}. ` + (c.form.signed ? `They said on ${c.form.signed} that they signed JotForm's HIPAA agreement.` : "They haven't said that they signed JotForm's HIPAA agreement.");
    const also = clients.filter(x => c.site && x.site === c.site && x !== c).map(nameOf); $("personAlso").textContent = also.length ? "Also on this website: " + also.join(", ") : "";
    $("personRemoveMsg").textContent = ""; twice("personRemove", "Remove this client", "Tap again to delete them and everything of theirs for good", canRemove, "personRemoveMsg", () => ({ action: "remove", client: name }), "Client removed.", homeAgain);
    $("personJobsBox").hidden = !mine.length; $("personJobs").replaceChildren(...mine.map(i => { const li = el("li"), b = el("button"), d = el("div"); d.append(el("b", "", i.title), el("small", "", i.id + " \u00b7 " + (SAY[i.status] || i.status))); b.append(d); b.onclick = () => show("job", true, i.id); li.append(b); return li; }));
    $("personHost").hidden = !c.site; if ($("personHost").dataset.site !== c.site) { $("personHost").reset(); $("personHost").dataset.site = c.site || ""; $("personHostMsg").textContent = ""; }
    $("personHost").onsubmit = async e => {
      e.preventDefault(); const m = $("personHostMsg"), host = $("hostServer").value.trim(), user = $("hostUser").value.trim(), pass = $("hostPass").value; m.className = "msg"; if (!host || !user || !pass) return void (m.textContent = "Please fill in all three.");
      $("personHostSend").disabled = true; m.textContent = "";
      try { const r = await call({ action: "host", url: c.site, sealed: await lockLogin({ site: bare(c.site), host, user, pass }) }); if (!r.ok) throw 0; $("personHost").reset(); m.className = "msg soft"; m.textContent = "Saved. It is checked within the hour."; load(); } catch (x) { m.textContent = x === "long" ? "That is too long." : "That didn't go through. Please try again in a minute."; }
      $("personHostSend").disabled = false;
    };
    $("personBizBox").hidden = !biz.length; $("personBiz").replaceChildren(...biz.flatMap(([k, v]) => [el("dt", "", { name: "Name", about: "What they do", phone: "Phone", email: "Public email", address: "Address", hours: "Hours", services: "Services", team: "Team", social: "Social links" }[k] || k), el("dd", "", v)]));
    return true;
  }
  function draw(id) {
    const same = job?.id === id; job = items.find(i => i.id === id); if (!job) return false;
    const st = job.status;
    $("jobTitle").textContent = job.title; $("jobState").textContent = SAY[st] || st; $("jobTrail").replaceChildren(trail(state(job).k, true));
    const by = clients.find(c => c.name === job.client); $("jobWho").textContent = (by ? nameOf(by) : job.client) + " asked" + (by?.health ? " (HIPAA website)" : ""); $("jobWho").disabled = !by; $("jobWho").onclick = () => show("person", true, job.client); $("jobAsk").textContent = job.details; $("jobMeta").textContent = [job.id, job.date, job.type, job.page.split(":")[0], job.when].filter(Boolean).join(" \u00b7 ");
    $("jobPics").replaceChildren(); $("jobPicsBtn").hidden = !(job.pics > 0 || /\(\d+ pictures?\)/.test(job.notes)); $("jobPicsBtn").onclick = showPics($("jobPics"), job.id, "sent", $("jobPicsBtn"));
    const said = talk(job.notes, true); $("jobTalk").replaceChildren(...said); $("jobTalkBox").hidden = !said.length;
    const d = job.draft, r = d?.review || job.review || {}, view = clients.find(c => c.name === job.client)?.views[job.page.split(":")[0]];
    const at = /(\d+)% across, (\d+)px down/.exec(job.page), spot = $("jobSpot"); if (!same) { spot.replaceChildren(); spot.hidden = true; }
    $("jobSpotBtn").hidden = !view || !spot.hidden; $("jobSpotBtn").textContent = at ? "Show the spot they tapped" : "Show the page";
    $("jobSpotBtn").onclick = () => { $("jobSpotBtn").hidden = true; spot.hidden = false; spot.replaceChildren(livePage({ ...view, x: at ? Math.round(at[1] * 3.9) : 0, y: at ? +at[2] : 0 }, spot.clientWidth)); spot.scrollTop = at ? Math.max(0, at[2] * spot.clientWidth / 390 - 200) : 0; };
    const newer = same && d && d.v !== drawn; if (newer && $("jobReply").value.trim()) say("There is a newer draft. Here it is.", true); drawn = d?.v || "";
    if (!same || newer) { $("jobReply").value = d?.reply || ""; $("jobBefore").value = r.before || ""; $("jobAfter").value = r.after || ""; before.clear(); after.clear(); $("jobLive").checked = !!r.url; $("jobShow").open = !!d?.review; $("jobDraftPics").replaceChildren(); if (d?.review?.shots?.length) showPics($("jobDraftPics"), job.id, "draft", $("jobDraftBtn"))(); }
    $("jobDraft").hidden = !d;
    $("jobHave").textContent = d ? "" : r.shots?.length ? "Already saved: " + r.shots.join(" and ") + " picture. A new one replaces it." : ""; $("jobLiveBox").hidden = !view;
    if (!newer) $("jobMsg").textContent = ""; $("jobMsg").className = "msg"; armed = 0; $("jobErase").textContent = "Private details in here? Erase them";
    const B = { work: ["Start working", "In progress"], ask: ["Ask a question", "Needs your answer"], send: ["Send for review", "Ready for your review"], done: ["Mark finished", "Done"], back: ["Take it back", "In progress"], say: ["Send message", null], live: ["Check if it's live", null] };
    const which = { "Received": ["work", "send", "ask", "done"], "In progress": ["send", "ask", "done"], "Needs your answer": ["back"], "Ready for your review": ["back"], "Approved": ["live", "done", "back"], "Done": ["back"] }[st] || ["send"];
    $("jobStart").hidden = !clients.find(c => c.name === job.client)?.site || !["Received", "In progress", "Approved"].includes(st); $("jobStart").disabled = false;
    $("jobForm").hidden = WAITING.includes(st) || st === "Done";
    $("jobBtns").replaceChildren(...which.map((k, n) => { const b = el("button", "btn" + (n ? " lite" : ""), st === "Done" ? "Open it again" : B[k][0]); b.type = "button"; b.onclick = () => k === "live" ? checkLive() : save(k, B[k][1], b); return b; }));
    return true;
  }
  const say = (t, soft) => { $("jobMsg").className = soft ? "msg soft" : "msg"; $("jobMsg").textContent = t; };
  async function checkLive() {
    const id = job.id; [...$("jobBtns").children].forEach(x => { x.disabled = true; }); say("Looking at the website\u2026", true); let t = "That didn't go through. Please try again in a minute.", soft = false;
    try { const r = await call({ action: "live", id });
      if (r.ok && r.live) { await load(); if (job?.id === id && !$("job").hidden) draw(id); t = "It's live, so this is finished." + (r.mailed ? " I emailed them." : ""); soft = true; }
      else if (r.ok) t = r.unknown ? "I can't tell by myself for this website. Look at the page, then press Mark finished." : "Not yet. Approved changes go live once an hour."; else if (r.error === "missing") t = "There is no saved version to compare with. Look at the page, then press Mark finished."; } catch {}
    if (job?.id === id) say(t, soft); [...$("jobBtns").children].forEach(x => { x.disabled = false; });
  }
  async function save(k, status, b) {
    const reply = $("jobForm").hidden ? "" : $("jobReply").value.trim(), form = !$("jobForm").hidden, was = job.status, id = job.id;
    if (k === "ask" && !reply) { say("Type your question first."); return $("jobReply").focus(); }
    if (k === "done" && was !== "Approved" && !reply) { say("Type a short message first, so they know what was done."); return $("jobReply").focus(); }
    const text = $("jobBefore").value.trim() + $("jobAfter").value.trim(), live = $("jobLive").checked && !$("jobLiveBox").hidden, shown = text || before.list.length || after.list.length || live || job.draft?.review || job.review;
    if (k === "send" && !reply && !shown) { say("Add a message, or show what changed, so they know what to look at."); return $("jobReply").focus(); }
    [...$("jobBtns").children].forEach(x => { x.disabled = true; }); say("Saving\u2026", true);
    const body = { action: "update", id, was, status, useDraft: job.draft?.v || "" }; if (reply) body.reply = reply;
    if (form && shown) {
      const v = clients.find(c => c.name === job.client)?.views[job.page.split(":")[0]], at = /(\d+)% across, (\d+)px down/.exec(job.page), pictures = {};
      if (before.list[0]) pictures.before = before.list[0].small; if (after.list[0]) pictures.after = after.list[0].small;
      body.review = { before: $("jobBefore").value.trim(), after: $("jobAfter").value.trim(), pictures, url: live && v ? v.url : "", h: live && v ? v.h : 0, x: at ? Math.round(at[1] * 3.9) : 0, y: at ? +at[2] : 0 };
    }
    let out = "", soft = true;
    try {
      const r = await call(body);
      if (r.error === "stale") { out = "Something changed on this one. Here is the latest. Please check it and send again."; soft = false; }
      else if (!r.ok) throw 0;
      else {
        $("jobReply").value = ""; before.clear(); after.clear();
        out = r.mailed ? "Done. I emailed them." : r.problem === "address" ? "Saved, but this client has no email in the Sheet, so nobody was told." : r.problem ? "Saved, but the email didn't go out. Please tell them yourself." : "Saved."; soft = !r.problem;
      }
      await load(); if (job?.id === id && !$("job").hidden) draw(id);
    } catch { out = "That didn't go through. Nothing you typed was lost. Please try again in a minute."; soft = false; }
    if (job?.id === id) say(out, soft); [...$("jobBtns").children].forEach(x => { x.disabled = false; });
  }
  $("jobForm").addEventListener("submit", e => e.preventDefault());
  $("jobStart").onclick = async () => { $("jobStart").disabled = true; const id = job.id; let ok = false; try { ok = (await call({ action: "wake", id })).ok; } catch {} if (job?.id === id) { say(ok ? "Started. You'll get an email when there is something to check." : "It didn't start. Please try again later.", ok); $("jobStart").disabled = false; } };
  $("jobErase").onclick = async () => {
    if (Date.now() - armed > 8000) { armed = Date.now(); $("jobErase").textContent = "Tap again to erase their words and pictures for good"; return; }
    armed = 0; const id = job.id;
    try { const r = await call({ action: "erase", id }); if (!r.ok) throw 0; $("jobBefore").value = $("jobAfter").value = ""; await load(); draw(id); say("Erased here. Please also delete the email about it.", true); }
    catch { say("That didn't go through. Please try again in a minute."); }
  };
  /* sharing: the QR card and the links */
  const base = location.href.split(/[?#]/)[0].replace(/[^\/]*$/, "");
  /* the QR card is only made once invites are open and the button is pressed */
  if (window.PORTAL.invites) {
    const b = $("shareOpen"), box = $("share"); b.disabled = false; b.classList.remove("soon"); b.textContent = "Welcome someone new";
    b.onclick = () => {
      if (!box.childElementCount) {
        const img = el("img"), side = el("div"), save = el("a", "btn lite", "Save this card"), msg = el("p", "msg soft"); img.src = "img/qr.jpg"; img.width = 1080; img.height = 1920; img.alt = "Calicoyote holding a QR code that opens the portal"; save.href = "img/qr.jpg"; save.download = "calicoyote-design-qr.jpg"; msg.id = "shareMsg"; msg.setAttribute("role", "status");
        const copy = (id, label, u) => { const c = el("button", "btn lite", label); c.type = "button"; c.id = id; c.onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(u); } catch { ok = false; } msg.textContent = ok ? "Copied: " + u : u; }; return c; };
        side.append(el("p", "", "One place for everything about your website. Point your phone's camera at the card, then sign in with your own email."), save, copy("shareLink", "Copy the link", base), copy("shareGuide", "Copy the how-it-works guide", base + "guide/"), msg); box.append(img, side);
      }
      box.hidden = !box.hidden; b.setAttribute("aria-expanded", String(!box.hidden));
    };
  }
  return { load, draw, person, web, messages: who => mails.filter(m => m.client === who), stop: () => { clearTimeout(timer); items = []; mails = []; places = null; job = null; loaded = false; tidied = false; openCard = looseDrawn = ""; } };
};
