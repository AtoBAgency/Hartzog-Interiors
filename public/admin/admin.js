// Hartzog Interiors website editor.
// Sign-in: Netlify Identity. Saving: one commit to GitHub through Netlify's Git Gateway,
// after which Netlify rebuilds the site. No database. Plain JavaScript, no build step.
(function () {
  "use strict";

  var GIT = "/.netlify/git/github";
  var ID = "/.netlify/identity";
  var FN = "/.netlify/functions";
  var BRANCH = "main";
  var FILES = {
    site: "content/site.json",
    home: "content/home.json",
    pages: "content/pages.json",
    projects: "content/projects.json",
    posts: "content/posts.json",
    meta: "public/img/_meta.json",
  };
  var KEY = "hartzog-editor-session";

  var root = document.getElementById("root");
  var S = {
    session: null, // { access_token, refresh_token, expires_at, email }
    data: null, // parsed content files
    orig: {}, // file key -> JSON text as loaded
    uploads: {}, // repo path -> base64 content (new image files)
    previews: {}, // image name -> object URL (new images not yet live)
    tab: "overview",
    sub: null, // sub-view inside a tab (for example the project being edited)
    enquiries: null,
    enqFilter: "all",
    analytics: null,
    days: 28,
    busy: false,
  };

  // ---------- small helpers ----------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else el.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }
  function toast(text, bad) {
    Array.prototype.forEach.call(document.querySelectorAll(".toast"), function (x) { x.remove(); });
    var t = h("div", { class: "toast" + (bad ? " err" : ""), role: "status", text: text });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, bad ? 7000 : 3500);
  }
  function slugify(s) {
    return String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
  }
  function b64ToText(b64) {
    var bin = atob(b64.replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  // "_new" marks an item still being created; it is never written to the site.
  function fileText(k) { return JSON.stringify(S.data[k], function (key, val) { return key === "_new" ? undefined : val; }, 1) + "\n"; }
  function dirtyFiles() { return Object.keys(FILES).filter(function (k) { return fileText(k) !== S.orig[k]; }); }
  function isDirty() { return dirtyFiles().length > 0 || Object.keys(S.uploads).length > 0; }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return iso; }
  }
  function thumb(name) {
    if (!name) return "";
    if (S.previews[name]) return S.previews[name];
    var m = S.data.meta[name];
    if (!m) return "";
    return "/img/" + name + "-" + m.widths[0] + "." + (m.ext || "webp");
  }

  // ---------- sign-in (Netlify Identity) ----------
  function saveSession(tok, email) {
    S.session = {
      access_token: tok.access_token,
      refresh_token: tok.refresh_token,
      expires_at: Date.now() + (tok.expires_in || 3600) * 1000 - 60000,
      email: email || (S.session && S.session.email) || "",
    };
    try { localStorage.setItem(KEY, JSON.stringify(S.session)); } catch (e) {}
  }
  function clearSession() { S.session = null; try { localStorage.removeItem(KEY); } catch (e) {} }
  function idPost(path, body, form) {
    return fetch(ID + path, {
      method: "POST",
      headers: { "content-type": form ? "application/x-www-form-urlencoded" : "application/json" },
      body: form ? new URLSearchParams(body).toString() : JSON.stringify(body),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error_description || j.msg || j.error || "That did not work. Please try again.");
        return j;
      });
    });
  }
  function token() {
    if (!S.session) return Promise.reject(new Error("signed-out"));
    if (Date.now() < S.session.expires_at) return Promise.resolve(S.session.access_token);
    return idPost("/token", { grant_type: "refresh_token", refresh_token: S.session.refresh_token }, true).then(function (t) {
      saveSession(t);
      return t.access_token;
    }, function () { clearSession(); renderAuth("Your session ended. Please sign in again."); throw new Error("signed-out"); });
  }
  function api(url, opts) {
    opts = opts || {};
    return token().then(function (tk) {
      var headers = Object.assign({ authorization: "Bearer " + tk }, opts.body ? { "content-type": "application/json" } : {}, opts.headers || {});
      return fetch(url, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    }).then(function (r) {
      if (r.status === 401) { clearSession(); renderAuth("Please sign in again."); throw new Error("signed-out"); }
      return r;
    });
  }
  function gitJson(path, opts) {
    return api(GIT + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.message || j.msg || ("GitHub answered " + r.status)); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  function renderAuth(note, mode, tok) {
    mode = mode || "login";
    var err = h("p", { class: "msg err", hidden: true });
    var info = note ? h("p", { class: "msg", text: note }) : null;
    var email = h("input", { type: "email", autocomplete: "username", required: true });
    var pass = h("input", { type: "password", autocomplete: mode === "login" ? "current-password" : "new-password", required: true, minlength: mode === "login" ? null : 8 });
    var titles = { login: "Website Editor", forgot: "Reset your password", invite: "Choose a password", recovery: "Choose a new password" };
    var subs = { login: "Sign in to update your website.", forgot: "Enter your email and we will send a reset link.", invite: "Welcome. Set a password to finish creating your sign-in.", recovery: "Enter a new password for your sign-in." };
    var btn = h("button", { class: "btn wide", type: "submit", text: { login: "Sign in", forgot: "Send reset link", invite: "Save password and sign in", recovery: "Save password and sign in" }[mode] });
    function fail(e) { btn.disabled = false; err.hidden = false; err.textContent = e.message; }
    function done(t, em) {
      saveSession(t, em);
      history.replaceState(null, "", location.pathname);
      return fetch(ID + "/user", { headers: { authorization: "Bearer " + t.access_token } }).then(function (r) { return r.json(); }).then(function (u) {
        if (u && u.email) { S.session.email = u.email; saveSession({ access_token: S.session.access_token, refresh_token: S.session.refresh_token, expires_in: 3600 }, u.email); }
      }).catch(function () {}).then(boot);
    }
    var form = h("form", {
      onsubmit: function (ev) {
        ev.preventDefault(); err.hidden = true; btn.disabled = true;
        if (mode === "login") idPost("/token", { grant_type: "password", username: email.value.trim(), password: pass.value }, true).then(function (t) { return done(t, email.value.trim()); }).catch(function (e) { fail(new Error(/invalid|No user/i.test(e.message) ? "That email and password do not match." : e.message)); });
        else if (mode === "forgot") idPost("/recover", { email: email.value.trim() }).then(function () { renderAuth("If that email has a sign-in, a reset link is on its way."); }).catch(fail);
        else if (mode === "invite") idPost("/verify", { token: tok, type: "signup", password: pass.value }).then(done).catch(fail);
        else if (mode === "recovery") idPost("/verify", { token: tok, type: "recovery" }).then(function (t) {
          return fetch(ID + "/user", { method: "PUT", headers: { authorization: "Bearer " + t.access_token, "content-type": "application/json" }, body: JSON.stringify({ password: pass.value }) }).then(function (r) { if (!r.ok) throw new Error("Could not save the new password."); return done(t); });
        }).catch(fail);
      },
    },
      mode === "login" || mode === "forgot" ? h("label", { class: "f" }, h("span", { text: "Email" }), email) : null,
      mode !== "forgot" ? h("label", { class: "f" }, h("span", { text: mode === "login" ? "Password" : "New password" }), pass, mode !== "login" ? h("small", { text: "At least 8 characters." }) : null) : null,
      btn
    );
    root.replaceChildren(h("div", { class: "auth" }, h("div", { class: "auth-card" },
      h("img", { src: "/img/logo-stacked.png", alt: "Hartzog Interiors" }),
      h("h1", { text: titles[mode] }), h("p", { class: "sub", text: subs[mode] }), info, err, form,
      h("p", { style: "text-align:center;margin:16px 0 0" },
        mode === "login" ? h("button", { class: "linkish", type: "button", text: "Forgot your password?", onclick: function () { renderAuth(null, "forgot"); } })
          : h("button", { class: "linkish", type: "button", text: "Back to sign in", onclick: function () { renderAuth(); } }))
    )));
  }

  // ---------- loading and publishing ----------
  function loadAll() {
    var keys = Object.keys(FILES);
    return Promise.all(keys.map(function (k) {
      return gitJson("/contents/" + FILES[k] + "?ref=" + BRANCH).then(function (j) { return JSON.parse(b64ToText(j.content)); });
    })).then(function (vals) {
      S.data = {}; S.orig = {};
      keys.forEach(function (k, i) { S.data[k] = vals[i]; S.orig[k] = fileText(k); });
      S.uploads = {}; S.previews = {};
    });
  }

  function publish() {
    if (S.busy || !isDirty()) return;
    var problem = validate();
    if (problem) { toast(problem, true); return; }
    S.busy = true; render();
    var changed = dirtyFiles();
    var head;
    gitJson("/branches/" + BRANCH).then(function (b) {
      head = { sha: b.commit.sha, tree: b.commit.commit.tree.sha };
      var paths = Object.keys(S.uploads);
      // Images go up one at a time so a slow connection is not overwhelmed.
      return paths.reduce(function (p, path) {
        return p.then(function (acc) {
          return gitJson("/git/blobs", { method: "POST", body: { content: S.uploads[path], encoding: "base64" } }).then(function (blob) {
            acc.push({ path: path, mode: "100644", type: "blob", sha: blob.sha }); return acc;
          });
        });
      }, Promise.resolve([]));
    }).then(function (tree) {
      changed.forEach(function (k) { tree.push({ path: FILES[k], mode: "100644", type: "blob", content: fileText(k) }); });
      return gitJson("/git/trees", { method: "POST", body: { base_tree: head.tree, tree: tree } });
    }).then(function (t) {
      // No names or emails in the save note: the repository is public.
      return gitJson("/git/commits", { method: "POST", body: { message: "Website editor: update " + (changed.join(", ") || "photos"), tree: t.sha, parents: [head.sha] } });
    }).then(function (c) {
      return gitJson("/git/refs/heads/" + BRANCH, { method: "PATCH", body: { sha: c.sha } });
    }).then(function () {
      Object.keys(FILES).forEach(function (k) { S.orig[k] = fileText(k); });
      S.uploads = {};
      S.data.projects.projects.concat(S.data.posts.posts).forEach(function (x) { delete x._new; });
      S.busy = false; render();
      toast("Published. Your website will show the changes in a minute or two.");
    }).catch(function (e) {
      S.busy = false; render();
      if (e.message !== "signed-out") toast("Could not publish: " + e.message + " Your changes are still here. Try again.", true);
    });
  }

  // Checks that would otherwise leave a broken page on the website.
  function validate() {
    var seen = {}, i, p;
    var projects = S.data.projects.projects, posts = S.data.posts.posts;
    for (i = 0; i < projects.length; i++) {
      p = projects[i];
      if (!p.title.trim()) return "One of the projects has no name. Give it a name or delete it.";
      if (!p.slug) p.slug = slugify(p.title);
      if (seen[p.slug]) return "Two projects are both called \"" + p.title + "\". Please rename one.";
      seen[p.slug] = 1;
      if (!p.rows.length) return "\"" + p.title + "\" has no photos yet. Add at least one.";
      if (!p.cover) p.cover = p.rows[0][0];
      p.text = p.text.filter(function (t) { return t.trim(); });
      p.rooms = p.rooms.filter(function (t) { return t.trim(); });
    }
    seen = {};
    for (i = 0; i < posts.length; i++) {
      p = posts[i];
      if (!p.title.trim()) return "One of the blog posts has no title. Give it a title or delete it.";
      if (!p.slug) p.slug = slugify(p.title);
      if (seen[p.slug]) return "Two blog posts have the same title. Please rename one.";
      seen[p.slug] = 1;
    }
    S.data.home.hero = S.data.home.hero.filter(function (s) { return s.img; });
    if (!S.data.home.hero.length) return "The home page slideshow needs at least one photo.";
    return "";
  }

  // ---------- photo upload: resized in the browser before it is sent ----------
  function canvasBlob(canvas, type, q) { return new Promise(function (res) { canvas.toBlob(res, type, q); }); }
  function blobB64(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(",")[1]); };
      r.onerror = rej; r.readAsDataURL(blob);
    });
  }
  function addPhoto(file) {
    var open = window.createImageBitmap
      ? createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () { return createImageBitmap(file); })
      : Promise.reject(new Error("unsupported"));
    return open.then(function (bmp) {
      var w0 = bmp.width, h0 = bmp.height;
      var widths = [700, 1400, 2000].filter(function (w) { return w <= w0; });
      if (!widths.length || (w0 < 2000 && widths[widths.length - 1] !== w0 && w0 - widths[widths.length - 1] > 200)) widths.push(Math.min(w0, 2000));
      var name = "p-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      var ext = "webp";
      return widths.reduce(function (p, w, i) {
        return p.then(function () {
          var c = document.createElement("canvas");
          c.width = w; c.height = Math.round(h0 * w / w0);
          var ctx = c.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(bmp, 0, 0, c.width, c.height);
          return canvasBlob(c, ext === "webp" ? "image/webp" : "image/jpeg", 0.82).then(function (blob) {
            // Some browsers cannot write WebP; fall back to JPEG for the whole set.
            if (i === 0 && ext === "webp" && (!blob || blob.type !== "image/webp")) { ext = "jpg"; return canvasBlob(c, "image/jpeg", 0.85); }
            return blob;
          }).then(function (blob) {
            if (i === 0) S.previews[name] = URL.createObjectURL(blob);
            return blobB64(blob).then(function (b64) { S.uploads["public/img/" + name + "-" + w + "." + ext] = b64; });
          });
        });
      }, Promise.resolve()).then(function () {
        var top = widths[widths.length - 1];
        var m = { w: top, h: Math.round(h0 * top / w0), widths: widths };
        if (ext !== "webp") m.ext = ext;
        S.data.meta[name] = m;
        return name;
      });
    }, function () {
      throw new Error("That photo could not be read. Please use a JPG or PNG (iPhone HEIC photos need to be exported as JPG first).");
    });
  }
  function pickPhotos(multiple, cb) {
    var input = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp", multiple: multiple });
    input.addEventListener("change", function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (!files.length) return;
      toast("Preparing " + files.length + (files.length === 1 ? " photo…" : " photos…"));
      files.reduce(function (p, f) { return p.then(function (acc) { return addPhoto(f).then(function (n) { acc.push(n); return acc; }); }); }, Promise.resolve([]))
        .then(function (names) { cb(names); render(); }, function (e) { toast(e.message, true); });
    });
    input.click();
  }

  // ---------- form pieces ----------
  var LABELS = { title: "Search title (the blue link in Google)", description: "Search description (the text under it in Google)", h: "Heading", p: "Paragraphs", q: "Question", a: "Answer", intro: "Introduction", text: "Text", bio: "About them", teamHeading: "Team heading", sideHeading: "Side heading", connectHeading: "Connect heading", empty: "Message when there are no posts", showRates: "Show the rates on the Investment page" };
  var SKIP = { serviceLinks: 1, img: 1, hero: 1, cover: 1, alt: 1, heroAlt: 1, href: 1, slug: 1, id: 1, links: 1, tags: 1, ogImage: 1, projects: 1, rows: 1, ratios: 1, nav: 1, showRates: 1 };
  var LONG = { text: 1, intro: 1, bio: 1, a: 1, lead: 1, description: 1, summary: 1, message: 1 };
  function pretty(k) { return LABELS[k] || k.replace(/([A-Z])/g, " $1").replace(/^./, function (c) { return c.toUpperCase(); }); }
  function changed() { updateStatus(); if (S.onChange) S.onChange(); }

  function field(obj, key, label, o) {
    o = o || {};
    var long = o.long != null ? o.long : LONG[key] || String(obj[key] || "").length > 70;
    var el = long ? h("textarea", { rows: o.rows || 3 }) : h("input", { type: o.type || "text", placeholder: o.placeholder });
    el.value = obj[key] == null ? "" : obj[key];
    el.addEventListener("input", function () { obj[key] = el.value; if (o.after) o.after(el.value); changed(); });
    return h("label", { class: "f" }, h("span", { text: label || pretty(key) }), el, o.hint ? h("small", { text: o.hint }) : null);
  }
  function check(obj, key, label) {
    var el = h("input", { type: "checkbox", checked: !!obj[key] });
    el.addEventListener("change", function () { obj[key] = el.checked; changed(); });
    return h("label", { class: "check" }, el, h("span", { text: label || pretty(key) }));
  }
  function tools(arr, i) {
    function mv(d) { return function () { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; render(); }; }
    return [
      h("button", { class: "icon", type: "button", title: "Move up", "aria-label": "Move up", text: "↑", onclick: mv(-1) }),
      h("button", { class: "icon", type: "button", title: "Move down", "aria-label": "Move down", text: "↓", onclick: mv(1) }),
      h("button", { class: "icon", type: "button", title: "Remove", "aria-label": "Remove", text: "✕", onclick: function () { arr.splice(i, 1); render(); } }),
    ];
  }
  function strList(arr, label, o) {
    o = o || {};
    return h("fieldset", { class: "grp" }, h("legend", { text: label }),
      arr.map(function (v, i) {
        var el = o.short ? h("input", { type: "text" }) : h("textarea", { rows: o.rows || 3 });
        el.value = v;
        el.addEventListener("input", function () { arr[i] = el.value; changed(); });
        return h("div", { class: "strrow" }, el, tools(arr, i));
      }),
      h("button", { class: "btn ghost small", type: "button", text: "+ Add " + (o.noun || "another"), onclick: function () { arr.push(""); render(); } })
    );
  }
  function blankLike(x) {
    if (typeof x === "string") return "";
    if (typeof x === "boolean") return false;
    if (Array.isArray(x)) return typeof x[0] === "string" ? [""] : [];
    var o = {};
    Object.keys(x).forEach(function (k) { if (k !== "img" && k !== "alt") o[k] = blankLike(x[k]); });
    return o;
  }
  function objList(arr, label, renderItem, blank, noun) {
    return h("fieldset", { class: "grp" }, h("legend", { text: label }),
      arr.map(function (it, i) { return h("div", { class: "item" }, h("div", { class: "item-tools" }, tools(arr, i)), renderItem(it, i)); }),
      h("button", { class: "btn ghost small", type: "button", text: "+ Add " + (noun || "another"), onclick: function () { arr.push(typeof blank === "function" ? blank() : blank); render(); } })
    );
  }
  // Lets the editor slide a photo inside its frame: drag the preview, or use the sliders.
  // The position belongs to the photo, so it applies wherever that photo is cropped on the website.
  function posOf(name) { var m = S.data.meta[name]; return m && Array.isArray(m.pos) ? m.pos : [50, 50]; }
  function posStyle(name) { var p = posOf(name); return "object-position:" + p[0] + "% " + p[1] + "%"; }
  function adjuster(name, shape) {
    var m = S.data.meta[name]; if (!m) return null;
    var pos = posOf(name).slice();
    var big = S.previews[name] || ("/img/" + name + "-" + m.widths[Math.min(1, m.widths.length - 1)] + "." + (m.ext || "webp"));
    var pic = h("img", { src: big, alt: "", draggable: "false" });
    var frame = h("div", { class: "adj-frame", style: "aspect-ratio:" + (shape || "3 / 2") }, pic);
    var sx = h("input", { type: "range", min: "0", max: "100", value: String(pos[0]), "aria-label": "Left to right" });
    var sy = h("input", { type: "range", min: "0", max: "100", value: String(pos[1]), "aria-label": "Up and down" });
    function apply(save) {
      pos[0] = Math.round(Math.min(100, Math.max(0, pos[0]))); pos[1] = Math.round(Math.min(100, Math.max(0, pos[1])));
      pic.style.objectPosition = pos[0] + "% " + pos[1] + "%"; sx.value = pos[0]; sy.value = pos[1];
      if (save) { if (pos[0] === 50 && pos[1] === 50) delete m.pos; else m.pos = pos.slice(); changed(); }
    }
    sx.addEventListener("input", function () { pos[0] = Number(sx.value); apply(true); });
    sy.addEventListener("input", function () { pos[1] = Number(sy.value); apply(true); });
    var drag = null;
    frame.addEventListener("pointerdown", function (e) { drag = { x: e.clientX, y: e.clientY, p: pos.slice() }; frame.setPointerCapture(e.pointerId); e.preventDefault(); });
    frame.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var r = frame.getBoundingClientRect();
      // Dragging the photo right shows more of its left side, so the position moves the opposite way.
      pos[0] = drag.p[0] - (e.clientX - drag.x) / r.width * 100; pos[1] = drag.p[1] - (e.clientY - drag.y) / r.height * 100; apply(false);
    });
    function end() { if (drag) { drag = null; apply(true); } }
    frame.addEventListener("pointerup", end); frame.addEventListener("pointercancel", end);
    apply(false);
    return h("div", { class: "adj" },
      h("p", { class: "hint", style: "margin-bottom:8px", text: "Drag the photo, or use the sliders, to choose which part shows when the website crops it. The frame on the website may be wider or taller than this one." }),
      frame,
      h("label", { class: "f" }, h("span", { text: "Left to right" }), sx), h("label", { class: "f" }, h("span", { text: "Up and down" }), sy),
      h("p", { style: "margin:0 0 6px" },
        h("button", { class: "btn ghost small", type: "button", text: "Centre it", onclick: function () { pos[0] = 50; pos[1] = 50; apply(true); } }), " ",
        h("button", { class: "btn small", type: "button", text: "Done", onclick: function () { S.adjust = null; render(); } })));
  }
  function imageSlot(obj, key, altKey, label, o) {
    o = o || {};
    var src = thumb(obj[key]);
    var open = S.adjust && S.adjust.obj === obj && S.adjust.key === key && obj[key];
    return h("div", { class: "slot" + (open ? " adjusting" : "") },
      open ? adjuster(obj[key], o.shape) : src ? h("img", { src: src, alt: "", style: posStyle(obj[key]) }) : h("div", { class: "thumb", style: "width:150px;height:104px" }),
      h("div", { class: "grow" },
        h("p", { style: "margin:0 0 8px;font-weight:700", text: label || "Photo" }),
        h("p", { style: "margin:0 0 10px" },
          h("button", { class: "btn ghost small", type: "button", text: obj[key] ? "Replace photo" : "Add photo", onclick: function () { pickPhotos(false, function (n) { obj[key] = n[0]; }); } }),
          obj[key] && S.data.meta[obj[key]] && !open ? h("button", { class: "btn ghost small", type: "button", style: "margin-left:8px", text: "Adjust position", onclick: function () { S.adjust = { obj: obj, key: key }; render(); } }) : null,
          o.removable && obj[key] ? h("button", { class: "btn danger small", type: "button", style: "margin-left:8px", text: "Remove", onclick: function () { delete obj[key]; render(); } }) : null),
        altKey ? field(obj, altKey, "Describe the photo", { long: false, hint: "One plain sentence. Read aloud to people who cannot see it, and used by search engines." }) : null
      ));
  }
  // Builds a form for any piece of content: text boxes for wording, lists for lists.
  function autoForm(obj, o) {
    o = o || {};
    var out = [];
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if ((k === "img" || k === "hero") && o.images !== false && typeof v === "string") { out.push(imageSlot(obj, k, k === "hero" ? "heroAlt" : "alt", "Photo")); return; }
      if (SKIP[k] || (o.skip && o.skip[k])) return;
      if (typeof v === "string") out.push(field(obj, k));
      else if (typeof v === "boolean") out.push(check(obj, k));
      else if (Array.isArray(v)) {
        if (!v.length || typeof v[0] === "string") out.push(strList(v, pretty(k), { short: v.every(function (s) { return String(s).length < 60; }) && k !== "p" && k !== "bio" && k !== "paragraphs" }));
        else out.push(objList(v, pretty(k), function (it) { return autoForm(it, o); }, function () { return blankLike(v[0]); }));
      } else if (v && typeof v === "object") out.push(h("fieldset", { class: "grp" }, h("legend", { text: pretty(k) }), autoForm(v, o)));
    });
    return out;
  }
  function seo(obj) {
    return h("details", { class: "more" }, h("summary", { text: "How this page appears in Google" }),
      field(obj, "title", null, { long: false, hint: "Best under 60 characters." }),
      field(obj, "description", null, { long: true, rows: 2, hint: "Best under 155 characters." }));
  }
  function backBtn(label) { return h("p", { class: "back" }, h("button", { class: "btn ghost small", type: "button", text: "← " + label, onclick: function () { S.sub = null; render(); } })); }

  // ---------- tabs ----------
  // Entries starting with "#" are group headings in the menu.
  var TABS = [
    ["overview", "Overview"],
    ["#", "Leads and clients"], ["enquiries", "Form submissions"], ["clients", "Clients"], ["emails", "Drip campaigns"], ["reviews", "Google reviews"],
    ["#", "Marketing"], ["news", "Newsletter and blog"], ["analytics", "Analytics"],
    ["#", "Website"], ["projects", "Projects"], ["services", "Services and prices"], ["location", "Location and hours"], ["questions", "Questions and answers"], ["wording", "Page wording"], ["photos", "Photos"], ["settings", "Site settings"],
  ];
  var V = {};

  V.overview = function () {
    var newCount = S.enquiries ? S.enquiries.filter(function (e) { return !e.read && !e.fit; }).length : "–";
    function go(t) { return function () { S.tab = t; S.sub = null; render(); }; }
    return [
      h("p", { class: "lead", text: "Make your changes in any section, then press Publish changes at the top. Nothing goes live until you publish, and one publish can carry as many changes as you like." }),
      h("div", { class: "tiles" },
        h("button", { class: "tile", type: "button", onclick: go("enquiries") }, h("b", { text: String(newCount) }), h("span", { text: "New enquiries" })),
        h("button", { class: "tile", type: "button", onclick: go("clients") }, h("b", { text: S.crm && !S.crm.missing ? String(S.crm.clients.filter(function (c) { return c.projects.some(function (p) { return p.status === "progress"; }); }).length) : "–" }), h("span", { text: "Projects in progress" })),
        h("button", { class: "tile", type: "button", onclick: go("projects") }, h("b", { text: String(S.data.projects.projects.length) }), h("span", { text: "Portfolio projects" })),
        h("button", { class: "tile", type: "button", onclick: go("news") }, h("b", { text: String(S.data.posts.posts.length) }), h("span", { text: "Blog posts" })),
        h("button", { class: "tile", type: "button", onclick: go("questions") }, h("b", { text: String(S.data.pages.questions.faq.length) }), h("span", { text: "Questions" }))),
      h("div", { class: "card" }, h("h2", { text: "Common jobs" }),
        h("p", {}, h("button", { class: "btn ghost", type: "button", text: "Add a project", onclick: function () { S.tab = "projects"; newProject(); } }), " ",
          h("button", { class: "btn ghost", type: "button", text: "Create a newsletter", onclick: function () { S.tab = "news"; S.sub = "nl"; render(); } }), " ",
          h("button", { class: "btn ghost", type: "button", text: "Change hours", onclick: go("location") }), " ",
          h("button", { class: "btn ghost", type: "button", text: "Announcement bar", onclick: go("settings") }))),
    ];
  };

  // Form submissions
  function loadEnquiries() {
    return api(FN + "/submissions").then(function (r) {
      if (r.status === 404) { S.enquiries = []; S.enqMissing = true; return; }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Could not load enquiries."); S.enquiries = j.items || []; S.enqMissing = false; });
    }).catch(function (e) { if (e.message !== "signed-out") { S.enquiries = S.enquiries || []; S.enqError = e.message; } });
  }
  function setEnquiry(item, patch) {
    Object.assign(item, patch); render();
    api(FN + "/submissions", { method: "POST", body: Object.assign({ id: item.id }, patch) }).then(function (r) { if (!r.ok) throw new Error(); }).catch(function () { toast("That change was not saved. Please try again.", true); });
  }
  V.enquiries = function () {
    if (!S.enquiries) { loadEnquiries().then(render); return h("p", { class: "lead", text: "Loading enquiries…" }); }
    var filters = [["all", "All"], ["new", "New"], ["fit", "Good fit"], ["not-fit", "Not a fit"]];
    var list = S.enquiries.filter(function (e) {
      return S.enqFilter === "all" || (S.enqFilter === "new" ? !e.read && !e.fit : e.fit === S.enqFilter);
    });
    return [
      h("p", { class: "lead", text: "Everything sent through the contact form on the website. Mark each one so you can see at a glance which leads are worth your time." }),
      S.enqMissing ? h("p", { class: "msg", text: "Enquiries will appear here once the site is connected to GitHub in Netlify. Until then they still arrive by email." }) : null,
      S.enqError ? h("p", { class: "msg err", text: S.enqError }) : null,
      h("div", { class: "chips" }, filters.map(function (f) { return h("button", { class: "chip", type: "button", "aria-pressed": String(S.enqFilter === f[0]), text: f[1], onclick: function () { S.enqFilter = f[0]; render(); } }); }),
        h("button", { class: "chip", type: "button", text: "Refresh", onclick: function () { S.enquiries = null; render(); } })),
      list.length ? list.map(function (e) {
        var note = h("input", { type: "text", placeholder: "Add a note for yourself", value: e.note || "" });
        note.addEventListener("change", function () { setEnquiry(e, { note: note.value }); });
        return h("article", { class: "enq " + (e.fit || (!e.read ? "new" : "")) },
          h("header", {}, h("b", { text: e.name || "(no name)" }), h("span", { class: "status", text: fmtDate(e.at) })),
          h("p", { class: "metaLine" },
            e.email ? h("a", { href: "mailto:" + e.email, text: e.email }) : null,
            e.phone ? h("a", { href: "tel:" + e.phone.replace(/[^\d+]/g, ""), text: e.phone }) : null,
            e.budget ? h("span", { text: "Budget: " + e.budget + "   " }) : null,
            e.address ? h("span", { text: "Address: " + e.address }) : null),
          e.subject ? h("p", { style: "margin:0 0 6px;font-weight:700", text: e.subject }) : null,
          h("p", { class: "m", text: e.message || "" }),
          h("div", { class: "acts" },
            h("button", { class: "chip", type: "button", "aria-pressed": String(e.fit === "fit"), text: "Good fit", onclick: function () { setEnquiry(e, { fit: e.fit === "fit" ? "" : "fit", read: true }); } }),
            h("button", { class: "chip", type: "button", "aria-pressed": String(e.fit === "not-fit"), text: "Not a fit", onclick: function () { setEnquiry(e, { fit: e.fit === "not-fit" ? "" : "not-fit", read: true }); } }),
            h("button", { class: "chip", type: "button", text: "Add to clients", onclick: function () { addClientFromEnquiry(e); } }),
            !e.read && !e.fit ? h("button", { class: "chip", type: "button", text: "Mark as read", onclick: function () { setEnquiry(e, { read: true }); } }) : null,
            h("button", { class: "btn danger small", type: "button", text: "Delete", onclick: function () {
              if (!window.confirm("Delete this enquiry for good?")) return;
              S.enquiries.splice(S.enquiries.indexOf(e), 1); render();
              api(FN + "/submissions", { method: "POST", body: { id: e.id, remove: true } }).catch(function () {});
            } })),
          h("div", { style: "margin-top:10px" }, note));
      }) : h("p", { class: "msg", text: "Nothing here yet." }),
    ];
  };

  // Projects
  function layoutRows(names) {
    var pattern = [1, 3, 2], rows = [], i = 0, k = 0;
    while (i < names.length) {
      var n = Math.min(pattern[k % 3], names.length - i);
      rows.push(names.slice(i, i + n)); i += n; k++;
    }
    return rows;
  }
  function setPhotos(p, names) { p.rows = layoutRows(names); delete p.ratios; }
  function newProject() {
    var p = { slug: "", title: "", cover: "", rows: [], place: "", tags: [], summary: "", text: [""], rooms: [], _new: true };
    S.data.projects.projects.unshift(p); S.sub = p; render();
  }
  V.projects = function () {
    var list = S.data.projects.projects;
    if (S.sub && list.indexOf(S.sub) < 0) S.sub = null;
    if (S.sub) return projectForm(S.sub);
    return [
      h("p", { class: "lead", text: "The projects in your portfolio, in the order they appear on the website. Use the arrows to reorder." }),
      h("p", {}, h("button", { class: "btn", type: "button", text: "+ Add a project", onclick: newProject })),
      h("div", { class: "rowlist" }, list.map(function (p, i) {
        var n = p.rows.reduce(function (a, r) { return a + r.length; }, 0);
        return h("div", { class: "rowitem" }, thumb(p.cover) ? h("img", { src: thumb(p.cover), alt: "" }) : h("div", { class: "thumb" }),
          h("div", { class: "grow" }, h("b", { text: p.title || "(untitled)" }), h("span", { text: n + " photos" + (p.place ? " · " + p.place : "") })),
          h("button", { class: "btn ghost small", type: "button", text: "Edit", onclick: function () { S.sub = p; render(); } }), tools(list, i).slice(0, 2));
      })),
    ];
  };
  function projectForm(p) {
    var list = S.data.projects.projects;
    var names = [].concat.apply([], p.rows);
    var svc = S.data.pages.servicePages;
    return [
      backBtn("All projects"),
      h("div", { class: "card" }, h("h2", { text: p._new ? "New project" : p.title }),
        field(p, "title", "Project name", { long: false, after: function (v) { if (p._new) p.slug = slugify(v); } }),
        field(p, "place", "Location (optional)", { long: false, hint: "For example: Lake Wawasee, Syracuse, Indiana. Leave empty to show none." }),
        field(p, "summary", "One-sentence summary", { long: true, rows: 2, hint: "Shown at the top of the project page and in Google." }),
        strList(p.text, "The story", { rows: 3, noun: "a paragraph" }),
        strList(p.rooms, "Spaces", { short: true, noun: "a space" }),
        h("fieldset", { class: "grp" }, h("legend", { text: "Services this project shows" }), svc.map(function (s) {
          var el = h("input", { type: "checkbox", checked: p.tags.indexOf(s.slug) >= 0 });
          el.addEventListener("change", function () { p.tags = svc.map(function (x) { return x.slug; }).filter(function (x) { return x === s.slug ? el.checked : p.tags.indexOf(x) >= 0; }); changed(); });
          return h("label", { class: "check" }, el, h("span", { text: s.nav }));
        }))),
      h("div", { class: "card" }, h("h2", { text: "Photos" }),
        imageSlot(p, "cover", null, "Cover photo (shown in the portfolio grid)", { shape: "1 / 1" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "Gallery photos appear in this order. The website arranges them in rows for you." }),
        h("div", { class: "gal" }, names.map(function (n, i) {
          function mv(d) { return function () { var j = i + d; if (j < 0 || j >= names.length) return; var t = names[i]; names[i] = names[j]; names[j] = t; setPhotos(p, names); render(); }; }
          return h("figure", {}, h("img", { src: thumb(n), alt: "" }), h("figcaption", {},
            h("span", {}, h("button", { class: "icon", type: "button", title: "Move earlier", "aria-label": "Move earlier", text: "←", onclick: mv(-1) }), h("button", { class: "icon", type: "button", title: "Move later", "aria-label": "Move later", text: "→", onclick: mv(1) })),
            h("span", {}, h("button", { class: "icon", type: "button", title: "Use as cover", "aria-label": "Use as cover", text: "★", onclick: function () { p.cover = n; render(); } }), h("button", { class: "icon", type: "button", title: "Remove", "aria-label": "Remove", text: "✕", onclick: function () { names.splice(i, 1); setPhotos(p, names); render(); } }))));
        })),
        h("button", { class: "btn ghost", type: "button", text: "+ Add photos", onclick: function () { pickPhotos(true, function (added) { names = names.concat(added); setPhotos(p, names); if (!p.cover) p.cover = added[0]; }); } })),
      h("p", {}, h("button", { class: "btn danger", type: "button", text: "Delete this project", onclick: function () {
        if (!window.confirm("Remove \"" + (p.title || "this project") + "\" from the website?")) return;
        list.splice(list.indexOf(p), 1); S.sub = null; render();
      } })),
    ];
  }

  // Services and prices
  V.services = function () {
    var pg = S.data.pages;
    if (S.sub && pg.servicePages.indexOf(S.sub) >= 0) {
      var s = S.sub;
      return [backBtn("All services"), h("div", { class: "card" }, h("h2", { text: s.heading }),
        field(s, "heading", "Page heading", { long: false, after: function (v) { s.nav = v; } }), field(s, "intro"),
        imageSlot(s, "hero", "heroAlt", "Main photo", { shape: "1400 / 620" }),
        objList(s.sections, "Sections", function (it) { return [field(it, "h", null, { long: false }), strList(it.p, "Paragraphs", { noun: "a paragraph" }), imageSlot(it, "img", "alt", "Photo (optional)", { removable: true })]; }, function () { return { h: "", p: [""] }; }, "a section"),
        strList(s.includes, "What is included", { short: true, noun: "a line" }),
        objList(s.faq, "Common questions", function (it) { return [field(it, "q", null, { long: false }), field(it, "a")]; }, function () { return { q: "", a: "" }; }, "a question"),
        seo(s))];
    }
    var rates = pg.welcome.rates;
    return [
      h("p", { class: "lead", text: "Each service has its own page. Your rates are shown on the private Welcome page, and on the public Investment page only if you switch that on." }),
      h("div", { class: "card" }, h("h2", { text: "Service pages" }), h("div", { class: "rowlist" }, pg.servicePages.map(function (s) {
        return h("div", { class: "rowitem" }, h("img", { src: thumb(s.hero), alt: "" }), h("div", { class: "grow" }, h("b", { text: s.heading }), h("span", { text: "/services/" + s.slug })),
          h("button", { class: "btn ghost small", type: "button", text: "Edit", onclick: function () { S.sub = s; render(); } }));
      }))),
      h("div", { class: "card" }, h("h2", { text: "Rates" }),
        check(pg.investment, "showRates", "Show these rates on the public Investment page"),
        field(rates, "heading", null, { long: false }), field(rates, "text", "Introduction", { rows: 5 }),
        objList(rates.items, "Rates", function (it) { return h("div", { class: "row2" }, field(it, "price", "Price", { long: false }), field(it, "label", "What it is for", { long: false })); }, function () { return { price: "", label: "" }; }, "a rate")),
      h("div", { class: "card" }, h("h2", { text: "Services overview page" }), field(pg.services, "heading", null, { long: false }), field(pg.services, "intro"),
        pg.services.blocks.map(function (b) { return h("fieldset", { class: "grp" }, h("legend", { text: b.heading }), field(b, "heading", null, { long: false }), field(b, "text"), strList(b.items, "List", { short: true, noun: "a line" }), imageSlot(b, "img", "alt", "Photo")); }),
        seo(pg.services)),
    ];
  };

  // Location and hours
  V.location = function () {
    var s = S.data.site, DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    return [
      h("p", { class: "lead", text: "These details appear on every page, on the Contact page, and in the information search engines read about your business. Keep them identical to your Google Business Profile." }),
      h("div", { class: "card" }, h("h2", { text: "Contact" }), h("div", { class: "row2" },
        field(s, "phone", "Phone", { long: false, after: function (v) { var d = v.replace(/\D/g, ""); s.phoneHref = "+" + (d.length === 10 ? "1" + d : d); } }),
        field(s, "email", "Email", { long: false, type: "email" }))),
      h("div", { class: "card" }, h("h2", { text: "Address" }), field(s.address, "street", "Street", { long: false }),
        h("div", { class: "row2" }, field(s.address, "city", "City", { long: false }), field(s.address, "state", "State", { long: false, after: function (v) { if (/^indiana$/i.test(v.trim())) s.address.stateCode = "IN"; } })),
        h("div", { class: "row2" }, field(s.address, "zip", "ZIP code", { long: false }), field(s, "mapsUrl", "Google Maps link", { long: false }))),
      h("div", { class: "card" }, h("h2", { text: "Hours" }),
        strList(s.hours.display, "Hours as shown on the website", { short: true, noun: "a line" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "The fields below are what search engines read. Keep them in step with the lines above." }),
        h("div", { class: "row2" }, field(s.hours, "opens", "Opens", { long: false, type: "time" }), field(s.hours, "closes", "Closes", { long: false, type: "time" })),
        h("fieldset", { class: "grp" }, h("legend", { text: "Open on" }), DAYS.map(function (d) {
          var el = h("input", { type: "checkbox", checked: s.hours.days.indexOf(d) >= 0 });
          el.addEventListener("change", function () { s.hours.days = DAYS.filter(function (x) { return x === d ? el.checked : s.hours.days.indexOf(x) >= 0; }); changed(); });
          return h("label", { class: "check" }, el, h("span", { text: d }));
        }))),
    ];
  };

  // Blog
  function newPost() {
    S.tab = "news";
    var p = { slug: "", title: "", date: new Date().toISOString().slice(0, 10), summary: "", body: [], published: true, _new: true };
    S.data.posts.posts.unshift(p); S.sub = p; render();
  }
  V.blog = function () {
    var list = S.data.posts.posts;
    if (S.sub && list.indexOf(S.sub) < 0) S.sub = null;
    if (S.sub) {
      var p = S.sub;
      var body = h("textarea", { rows: 16 });
      body.value = (p.body || []).join("\n\n");
      body.addEventListener("input", function () { p.body = body.value.split(/\n\s*\n/).map(function (t) { return t.trim(); }).filter(Boolean); changed(); });
      if (p.blocks) return [backBtn("Newsletter and blog"), h("div", { class: "card" }, h("h2", { text: p.title }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "This post was created from a newsletter, so its layout matches what was sent. You can change the title, date and summary, or hide it." }),
        field(p, "title", "Title", { long: false }),
        h("div", { class: "row2" }, field(p, "date", "Date", { long: false, type: "date" }), h("div", { style: "padding-top:26px" }, check(p, "published", "Show this post on the website"))),
        field(p, "summary", "Summary", { long: true, rows: 2 })),
        h("p", {}, h("button", { class: "btn danger", type: "button", text: "Delete this post", onclick: function () { if (!window.confirm("Delete this post?")) return; list.splice(list.indexOf(p), 1); S.sub = null; render(); } }))];
      return [backBtn("Newsletter and blog"), h("div", { class: "card" }, h("h2", { text: p._new ? "New post" : p.title }),
        field(p, "title", "Title", { long: false, after: function (v) { if (p._new) p.slug = slugify(v); } }),
        h("div", { class: "row2" }, field(p, "date", "Date", { long: false, type: "date" }), h("div", { style: "padding-top:26px" }, check(p, "published", "Show this post on the website"))),
        field(p, "summary", "Summary", { long: true, rows: 2, hint: "One or two sentences. Shown on the blog page and in Google." }),
        imageSlot(p, "img", "alt", "Photo (optional)", { removable: true }),
        h("label", { class: "f" }, h("span", { text: "Post" }), body, h("small", { text: "Leave an empty line between paragraphs. Start a line with ## to make it a heading." }))),
        h("p", {}, h("button", { class: "btn danger", type: "button", text: "Delete this post", onclick: function () { if (!window.confirm("Delete this post?")) return; list.splice(list.indexOf(p), 1); S.sub = null; render(); } }))];
    }
    return [
      h("p", { class: "lead", text: "Posts appear on the Blog page, newest first. A Blog link is added to the bottom of the website once there is at least one post." }),
      h("p", {}, h("button", { class: "btn", type: "button", text: "+ Write a post", onclick: newPost })),
      list.length ? h("div", { class: "rowlist" }, list.map(function (p) {
        return h("div", { class: "rowitem" }, thumb(p.img) ? h("img", { src: thumb(p.img), alt: "" }) : h("div", { class: "thumb" }),
          h("div", { class: "grow" }, h("b", { text: p.title || "(untitled)" }), h("span", { text: p.date + (p.published === false ? " · hidden" : "") })),
          h("button", { class: "btn ghost small", type: "button", text: "Edit", onclick: function () { S.sub = p; render(); } }));
      })) : h("p", { class: "msg", text: "No posts yet." }),
    ];
  };

  V.questions = function () {
    var q = S.data.pages.questions;
    return [
      h("p", { class: "lead", text: "Shown on the Questions page. Short, direct answers work best here: they are what search engines and AI assistants quote." }),
      h("div", { class: "card" }, objList(q.faq, "Questions", function (it) { return [field(it, "q", null, { long: false }), field(it, "a", null, { rows: 3 })]; }, function () { return { q: "", a: "" }; }, "a question")),
      h("div", { class: "card" }, h("h3", { text: "Page heading" }), field(q, "heading", null, { long: false }), field(q, "intro", null, { long: false }), seo(q)),
    ];
  };

  // Page wording
  V.wording = function () {
    var d = S.data, pg = d.pages;
    var pagesList = [
      ["Home", d.home], ["Portfolio", pg.work], ["About", pg.about], ["Contact", pg.contact], ["Process", pg.process], ["Investment", pg.investment], ["Blog page", pg.blog],
    ].concat(pg.areaPages.map(function (a) { return ["Area: " + a.heading, a]; })).concat([["Thank-you page", pg.thankYou], ["Welcome page (private)", pg.welcome], ["Page not found", pg.notFound], ["Let's Connect section", d.site.connect]]);
    var cur = pagesList.filter(function (x) { return x[1] === S.sub; })[0];
    if (cur) return [backBtn("All pages"), h("div", { class: "card" }, h("h2", { text: cur[0] }), autoForm(cur[1], { images: false, skip: { title: 1, description: 1, rates: 1, button: 1 } }), cur[1].title ? seo(cur[1]) : null)];
    return [
      h("p", { class: "lead", text: "The wording on each page. Services, projects, questions and blog posts have their own sections in the menu." }),
      h("div", { class: "rowlist" }, pagesList.map(function (x) { return h("div", { class: "rowitem" }, h("div", { class: "grow" }, h("b", { text: x[0] })), h("button", { class: "btn ghost small", type: "button", text: "Edit", onclick: function () { S.sub = x[1]; render(); } })); })),
    ];
  };

  // Photos: every fixed photo outside the project galleries
  V.photos = function () {
    var d = S.data, pg = d.pages;
    function card(title) { return h("div", { class: "card" }, h("h2", { text: title }), Array.prototype.slice.call(arguments, 1)); }
    return [
      h("p", { class: "lead", text: "Replace any photo on the main pages. Project photos are in Projects; photos on service pages are in Services and prices. Photos are resized for the web automatically." }),
      card("Home page slideshow",
        objList(d.home.hero, "Slides", function (it) { return imageSlot(it, "img", "alt", "Slide", { shape: "16 / 8" }); }, function () { return { img: "", alt: "" }; }, "a slide")),
      card("Home page", d.home.services.tiles.map(function (t) { return imageSlot(t, "img", t.alt != null ? "alt" : null, "Services tile: " + (t.label || t.heading || "")); }), imageSlot(d.home.about, "img", "alt", "About section")),
      card("About page", imageSlot(pg.about, "img", "alt", "Studio photo"), imageSlot(pg.about.lead, "img", null, pg.about.lead.name, { shape: "4 / 5" }), pg.about.team.map(function (m) { return imageSlot(m, "img", null, m.name, { shape: "4 / 5" }); })),
      card("Process and Investment", imageSlot(pg.process, "img", "alt", "Process page"), imageSlot(pg.investment, "img", "alt", "Investment page")),
      card("Area pages", pg.areaPages.map(function (a) { return [imageSlot(a, "hero", "heroAlt", a.heading + ": main photo"), a.sections.filter(function (s) { return s.img; }).map(function (s) { return imageSlot(s, "img", "alt", a.heading + ": " + s.h); })]; })),
      card("Welcome page (private)", imageSlot(pg.welcome, "hero", "heroAlt", "Main photo"), pg.welcome.photos.map(function (p, i) { return imageSlot(p, "img", "alt", "Photo " + (i + 1)); })),
    ];
  };

  V.settings = function () {
    var s = S.data.site;
    if (!s.tracking) s.tracking = { googleAds: "", metaPixel: "" };
    return [
      h("div", { class: "card" }, h("h2", { text: "Announcement bar" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "A thin bar across the top of every page. Good for a closure, an event or a short notice." }),
        check(s.announcement, "on", "Show the announcement bar"),
        field(s.announcement, "text", "Message", { long: false }),
        h("div", { class: "row2" }, field(s.announcement, "linkLabel", "Link words (optional)", { long: false, placeholder: "Learn more" }), field(s.announcement, "href", "Link address (optional)", { long: false, placeholder: "/contact" }))),
      h("div", { class: "card" }, h("h2", { text: "Social links" }), field(s.social, "facebook", "Facebook", { long: false }), field(s.social, "instagram", "Instagram", { long: false })),
      h("div", { class: "card" }, h("h2", { text: "Advertising tags" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "Set by House Edge Marketing. These let Google Ads and Facebook/Instagram ads measure enquiries and show ads to past visitors. Leave empty if you are not running ads." }),
        field(s.tracking, "googleAds", "Google Ads tag ID", { long: false, placeholder: "AW-123456789" }),
        field(s.tracking, "metaPixel", "Meta (Facebook) pixel ID", { long: false, placeholder: "123456789012345" })),
      h("div", { class: "card" }, h("h2", { text: "Footer" }), field(s, "copyright", "Copyright line", { long: false })),
      h("div", { class: "card" }, h("h2", { text: "Your sign-in" }), h("p", { text: "Signed in as " + ((S.session && S.session.email) || "") + "." }),
        h("p", { class: "hint", text: "To change your password, sign out and choose \"Forgot your password?\" on the sign-in screen." })),
    ];
  };

  // Analytics
  function chart(rows) {
    if (!rows.length) return null;
    var W = 900, H = 200, P = 6, max = Math.max.apply(null, rows.map(function (r) { return r[1]; })) || 1;
    var pts = rows.map(function (r, i) { return (P + (W - 2 * P) * (rows.length === 1 ? 0.5 : i / (rows.length - 1))).toFixed(1) + "," + (H - P - (H - 2 * P) * r[1] / max).toFixed(1); }).join(" ");
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Visitors per day"); svg.style.width = "100%";
    var line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    line.setAttribute("points", pts); line.setAttribute("fill", "none"); line.setAttribute("stroke", "#7a5cc0"); line.setAttribute("stroke-width", "2.5");
    svg.appendChild(line);
    return svg;
  }
  function table(head, rows) {
    return h("table", { class: "t" }, h("thead", {}, h("tr", {}, head.map(function (x) { return h("th", { text: x }); }))),
      h("tbody", {}, rows.map(function (r) { return h("tr", {}, r.map(function (c) { return h("td", { text: typeof c === "number" ? c.toLocaleString() : c }); })); })));
  }
  V.analytics = function () {
    var a = S.analytics;
    if (!a || a.days !== S.days && !a.loading) {
      S.analytics = { loading: true, days: S.days };
      api(FN + "/analytics?days=" + S.days).then(function (r) { if (r.status === 404) return { missing: true }; return r.json(); })
        .then(function (j) { j.days = S.days; S.analytics = j; render(); }, function (e) { if (e.message !== "signed-out") { S.analytics = { days: S.days, error: "Could not load analytics." }; render(); } });
      return h("p", { class: "lead", text: "Loading analytics…" });
    }
    if (a.loading) return h("p", { class: "lead", text: "Loading analytics…" });
    var range = h("div", { class: "chips" }, [7, 28, 90].map(function (d) { return h("button", { class: "chip", type: "button", "aria-pressed": String(S.days === d), text: "Last " + d + " days", onclick: function () { S.days = d; S.analytics = null; render(); } }); }));
    if (a.missing || a.connected === false) return [h("div", { class: "card" }, h("h2", { text: "Google Analytics is not connected yet" }),
      h("p", { text: "Your website already sends visits to Google Analytics. To show the numbers here, House Edge Marketing needs to add two settings in Netlify (the property number and a read-only key). Once that is done this page fills in by itself." }))];
    if (a.error) return [range, h("p", { class: "msg err", text: a.error })];
    var t = a.totals, mins = Math.floor(t.avgSeconds / 60) + "m " + (t.avgSeconds % 60) + "s";
    return [
      h("p", { class: "lead", text: "From Google Analytics, up to yesterday." }), range,
      h("div", { class: "tiles" },
        h("div", { class: "tile" }, h("b", { text: t.visitors.toLocaleString() }), h("span", { text: "Visitors" })),
        h("div", { class: "tile" }, h("b", { text: t.visits.toLocaleString() }), h("span", { text: "Visits" })),
        h("div", { class: "tile" }, h("b", { text: t.pageViews.toLocaleString() }), h("span", { text: "Pages viewed" })),
        h("div", { class: "tile" }, h("b", { text: mins }), h("span", { text: "Average visit" }))),
      h("div", { class: "card" }, h("h2", { text: "Visitors per day" }), chart(a.byDay)),
      h("div", { class: "card" }, h("h2", { text: "Most viewed pages" }), table(["Page", "Views"], a.pages)),
      h("div", { class: "row2" },
        h("div", { class: "card" }, h("h2", { text: "How people found you" }), table(["Source", "Visits"], a.channels)),
        h("div", { class: "card" }, h("h2", { text: "Where they are" }), table(["City", "Visitors"], a.cities))),
    ];
  };

  // ---------- Clients and Emails (saved straight away, not part of Publish) ----------
  function crmLoad() {
    return api(FN + "/clients").then(function (r) {
      if (r.status === 404) { S.crm = { missing: true, clients: [], settings: { statuses: [], statusEmails: {}, review: {}, checkin: {} }, newsletters: [] }; return; }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Could not load clients."); S.crm = j; });
    });
  }
  function crmPost(body) {
    return api(FN + "/clients", { method: "POST", body: body }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "That did not work. Please try again."); return j; });
    });
  }
  function statusLabel(id) { var s = S.crm.settings.statuses.filter(function (x) { return x.id === id; })[0]; return s ? s.label : id || ""; }
  function putClient(saved) {
    var list = S.crm.clients, i = list.map(function (c) { return c.id; }).indexOf(saved.id);
    if (i >= 0) list[i] = saved; else list.unshift(saved);
    return saved;
  }
  function saveClient(c) {
    var prev = c.id ? S.crm.clients.filter(function (x) { return x.id === c.id; })[0] : null;
    var notify = [];
    var camps = (S.crm.settings.campaigns || []).filter(function (x) { return x.on; });
    function describe(list) { return list.map(function (x) { return "\"" + x.name + "\""; }).join(" and "); }
    if (S.crm.emailReady && c.email && !c.optOut) {
      (c.projects || []).forEach(function (p) {
        var was = prev && p.id ? prev.projects.filter(function (x) { return x.id === p.id; })[0] : null;
        var hit = camps.filter(function (x) { return x.trigger.type === "status" && x.trigger.status === p.status; });
        if ((!was || was.status !== p.status) && hit.length && window.confirm("Start the " + describe(hit) + " campaign for " + (c.name || "this client") + (p.name ? " (" + p.name + ")" : "") + "?\n\nOK starts it. Cancel saves without starting it.")) notify.push(p.id || "new");
      });
      var add = camps.filter(function (x) { return x.trigger.type === "added"; });
      if (!prev && add.length && window.confirm("Start the " + describe(add) + " campaign for " + (c.name || "this client") + "?\n\nOK starts it. Cancel saves without starting it.")) notify.push("client");
    }
    return crmPost({ action: "save", client: c, notify: notify }).then(function (j) {
      putClient(j.client);
      toast(j.emailed ? "Saved, and the first email was sent." : j.emailError ? "Saved, but the email did not send: " + j.emailError : "Saved.", !!j.emailError);
      return j.client;
    }, function (e) { if (e.message !== "signed-out") toast(e.message, true); throw e; });
  }
  function addClientFromEnquiry(e) {
var draft = { name: e.name || "", email: e.email || "", phone: e.phone || "", address: e.address || "", source: "Website form", notes: e.message || "", enquiryId: e.id, newsletter: true, _draft: true };
    function open() { var p = blankProject(); p.name = e.subject || ""; p.budget = num(e.budget); draft.projects = [p]; S.tab = "clients"; S.sub = draft; render(); window.scrollTo(0, 0); }
    if (S.crm) open(); else crmLoad().then(open, function () { toast("Could not open clients.", true); });
  }

  function usd(n) { return "$" + (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 0 }); }
  function num(v) { return Number(String(v == null ? "" : v).replace(/[^0-9.]/g, "")) || 0; }
  function blankProject() { return { name: "", status: S.crm.settings.statuses[0].id, budget: 0, billed: 0, started: "", finished: "", notes: "" }; }
  function editCopy(c) { return JSON.parse(JSON.stringify(c)); }

  V.clients = function () {
    if (!S.crm) { crmLoad().then(render, function (e) { if (e.message !== "signed-out") { S.crm = { error: e.message, clients: [], settings: { statuses: [], statusEmails: {}, review: {}, checkin: {} }, newsletters: [] }; render(); } }); return h("p", { class: "lead", text: "Loading clients…" }); }
    if (S.crm.missing) return h("p", { class: "msg", text: "Clients will be available after the next website update finishes. Try again in a few minutes." });
    if (S.crm.error) return h("p", { class: "msg err", text: S.crm.error });
    var st = S.crm.settings.statuses;
    if (S.sub && S.sub._import) return importView(S.sub);
    if (S.sub) return clientForm(S.sub);
    var q = (S.crmSearch || "").toLowerCase();
    var list = S.crm.clients.filter(function (c) {
      return (!S.crmFilter || c.status === S.crmFilter) && (!q || [c.name, c.email, c.address].concat(c.projects.map(function (p) { return p.name; })).join(" ").toLowerCase().indexOf(q) >= 0);
    });
    var allP = [].concat.apply([], list.map(function (c) { return c.projects; }));
    function sum(k) { return allP.reduce(function (a, p) { return a + (Number(p[k]) || 0); }, 0); }
    var search = h("input", { type: "text", id: "crm-search", placeholder: "Search by name, project or email", value: S.crmSearch || "" });
    search.addEventListener("input", function () {
      S.crmSearch = search.value; clearTimeout(S.searchTimer);
      S.searchTimer = setTimeout(function () { render(); var el = document.getElementById("crm-search"); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 350);
    });
    return [
      h("p", { class: "lead", text: "Everyone you are working with, their projects, and where each one stands. Changes here save straight away; they are private and never appear on the website." }),
      h("p", {}, h("button", { class: "btn", type: "button", text: "+ Add a client", onclick: function () { S.sub = { name: "", email: "", phone: "", address: "", source: "", notes: "", newsletter: true, projects: [blankProject()], _draft: true }; render(); } }), " ",
        h("button", { class: "btn ghost", type: "button", text: "Import from a spreadsheet", onclick: function () { S.sub = { _import: true, status: "complete", newsletter: true }; render(); } })),
      h("div", { class: "chips" },
        h("button", { class: "chip", type: "button", "aria-pressed": String(!S.crmFilter), text: "All (" + S.crm.clients.length + ")", onclick: function () { S.crmFilter = ""; render(); } }),
        st.map(function (s) {
          var n = S.crm.clients.filter(function (c) { return c.status === s.id; }).length;
          return h("button", { class: "chip", type: "button", "aria-pressed": String(S.crmFilter === s.id), text: s.label + " (" + n + ")", onclick: function () { S.crmFilter = s.id; render(); } });
        })),
      h("div", { class: "tiles" },
        h("div", { class: "tile" }, h("b", { text: String(list.length) }), h("span", { text: "Clients shown" })),
        h("div", { class: "tile" }, h("b", { text: String(allP.length) }), h("span", { text: "Projects" })),
        h("div", { class: "tile" }, h("b", { text: usd(sum("budget")) }), h("span", { text: "Total budgets" })),
        h("div", { class: "tile" }, h("b", { text: usd(sum("billed")) }), h("span", { text: "Total billed" }))),
      h("div", { style: "margin-bottom:14px" }, search),
      list.length ? h("div", { class: "rowlist" }, list.map(function (c) {
        var sel = h("select", { "aria-label": "Status for " + c.name, style: "width:auto;max-width:200px" }, st.map(function (s) { return h("option", { value: s.id, text: s.label, selected: s.id === c.status }); }));
        sel.addEventListener("change", function () { var copy = editCopy(c); copy.projects[0].status = sel.value; saveClient(copy).then(render, render); });
        var billed = c.projects.reduce(function (a, p) { return a + (Number(p.billed) || 0); }, 0);
        return h("div", { class: "rowitem" },
          h("div", { class: "grow" }, h("b", { text: c.name }), h("span", { text: [c.project || "No project named", c.projects.length > 1 ? c.projects.length + " projects" : "", billed ? "billed " + usd(billed) : "", c.optOut ? "unsubscribed" : ""].filter(Boolean).join(" · ") })),
          sel, h("button", { class: "btn ghost small", type: "button", text: "Open", onclick: function () { S.sub = editCopy(c); render(); window.scrollTo(0, 0); } }));
      })) : h("p", { class: "msg", text: S.crm.clients.length ? "Nobody matches that." : "No clients yet. Add one here, or use \"Add to clients\" on a form submission." }),
    ];
  };

  function clientForm(c) {
    var st = S.crm.settings.statuses;
    var saved = c.id ? S.crm.clients.filter(function (x) { return x.id === c.id; })[0] : null;
    c.reviewed = c.reviewed != null ? c.reviewed : !!c.reviewedAt;
    function sendNow(kind, label, p) {
      return h("button", { class: "btn ghost small", type: "button", text: label, onclick: function () {
        if (!window.confirm("Send this email to " + c.email + " now?")) return;
        crmPost({ action: "sendOne", id: c.id, projectId: p.id, kind: kind }).then(function (j) { S.sub = editCopy(putClient(j.client)); render(); toast("Sent."); }, function (e) { toast(e.message, true); });
      } });
    }
    function total(k) { return c.projects.reduce(function (a, p) { return a + num(p[k]); }, 0); }
    return [
      backBtn("All clients"),
      h("div", { class: "card" }, h("h2", { text: c._draft ? "New client" : c.name }),
        h("div", { class: "row2" }, field(c, "name", "Name", { long: false }), field(c, "source", "How they found you", { long: false, placeholder: "Referral, Google, Instagram…" })),
        h("div", { class: "row2" }, field(c, "email", "Email", { long: false, type: "email" }), field(c, "phone", "Phone", { long: false })),
        field(c, "address", "Address", { long: false }),
        field(c, "notes", "Notes about this client", { long: true, rows: 4 }),
        check(c, "newsletter", "Send this person the newsletter"),
        check(c, "reviewed", "Has left a Google review"),
        c.optOut ? h("p", { class: "msg", text: "This person has unsubscribed. They will not receive any emails from here." }) : null),
      h("div", { class: "card" }, h("h2", { text: "Projects" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "Newest first. The top project is the current one and sets the status shown in the client list. Budget: " + usd(total("budget")) + " · Billed: " + usd(total("billed")) }),
        h("p", {}, h("button", { class: "btn ghost small", type: "button", text: "+ Add a project", onclick: function () { c.projects.unshift(blankProject()); render(); } })),
        c.projects.map(function (p, i) {
          var sel = h("select", {}, st.map(function (s) { return h("option", { value: s.id, text: s.label, selected: s.id === p.status }); }));
          sel.addEventListener("change", function () { p.status = sel.value; });
          var was = saved && p.id ? saved.projects.filter(function (x) { return x.id === p.id; })[0] : null;
          return h("div", { class: "item" },
            h("div", { class: "item-tools" }, h("b", { style: "margin-right:auto;font-size:13px", text: i === 0 ? "Current project" : "Earlier project" }), c.projects.length > 1 ? tools(c.projects, i) : null),
            h("div", { class: "row2" }, field(p, "name", "Project", { long: false, placeholder: "Kitchen and primary bath remodel" }), h("label", { class: "f" }, h("span", { text: "Status" }), sel)),
            h("div", { class: "row2" }, field(p, "budget", "Budget ($)", { long: false, after: function (v) { p.budget = v; } }), field(p, "billed", "Billed so far ($)", { long: false })),
            h("div", { class: "row2" }, field(p, "started", "Started", { long: false, type: "date" }), field(p, "finished", "Finished", { long: false, type: "date" })),
            field(p, "notes", "Project notes", { long: true, rows: 2 }),
            was && was.status === "complete" && S.crm.emailReady && c.email && !c.optOut ? h("p", { style: "margin:0 0 12px" }, sendNow("review", (was.sent && was.sent.review && was.sent.review !== "imported" ? "Resend" : "Send") + " the review request", was), ) : null);
        })),
      h("p", {}, h("button", { class: "btn", type: "button", text: "Save client", onclick: function () {
        if (!c.name.trim()) { toast("A client needs a name.", true); return; }
        var copy = editCopy(c); delete copy._draft;
        saveClient(copy).then(function () {
          if (c.enquiryId && S.enquiries) { var e = S.enquiries.filter(function (x) { return x.id === c.enquiryId; })[0]; if (e && !e.fit) setEnquiry(e, { fit: "fit", read: true }); }
          S.sub = null; render();
        }, function () {});
      } })),
      !c._draft ? (function () {
        var act = (c.enrollments || []).filter(function (e) { return !e.done; }), past = (c.enrollments || []).filter(function (e) { return e.done; }).slice(0, 6);
        var camps = (S.crm.settings.campaigns || []).filter(function (x) { return x.on; });
        var pick = h("select", { style: "width:auto;max-width:260px" }, camps.map(function (x) { return h("option", { value: x.id, text: x.name }); }));
        var proj = h("select", { style: "width:auto;max-width:220px" }, (saved ? saved.projects : []).map(function (p) { return h("option", { value: p.id, text: p.name || "Project" }); }));
        function name(e) { var x = (S.crm.settings.campaigns || []).filter(function (k) { return k.id === e.campaignId; })[0]; return x ? x.name : e.name || "Campaign"; }
        return h("div", { class: "card" }, h("h2", { text: "Drip campaigns" }),
          act.length ? h("div", { class: "rowlist" }, act.map(function (e) {
            return h("div", { class: "rowitem" }, h("div", { class: "grow" }, h("b", { text: name(e) }), h("span", { text: "Next step on or after " + fmtDate(e.nextAt) })),
              h("button", { class: "btn ghost small", type: "button", text: "Stop", onclick: function () { crmPost({ action: "unenroll", id: c.id, enrollmentId: e.id }).then(function (j) { S.sub = editCopy(putClient(j.client)); render(); }, function (er) { toast(er.message, true); }); } }));
          })) : h("p", { class: "hint", style: "margin-bottom:10px", text: "Not in any campaign right now." }),
          camps.length && S.crm.emailReady && c.email && !c.optOut ? h("p", { class: "nl-add" }, pick, proj, h("button", { class: "btn ghost small", type: "button", text: "Add to this campaign", onclick: function () {
            crmPost({ action: "enroll", id: c.id, campaignId: pick.value, projectId: proj.value }).then(function (j) { S.sub = editCopy(putClient(j.client)); render(); toast(j.emailed ? "Added, and the first email was sent." : "Added."); }, function (er) { toast(er.message, true); });
          } })) : null,
          past.length ? h("p", { class: "hint", text: "Earlier: " + past.map(function (e) { return name(e) + " (" + (e.reason || "ended").toLowerCase() + ")"; }).join("; ") }) : null);
      })() : null,
      !c._draft && (c.log || []).length ? h("div", { class: "card" }, h("h2", { text: "Emails sent" }), table(["Email", "Project", "When"], c.log.map(function (l) { return [l.subject, l.project || "", fmtDate(l.at)]; }))) : null,
      !c._draft ? h("p", {}, h("button", { class: "btn danger", type: "button", text: "Delete this client", onclick: function () {
        if (!window.confirm("Delete " + c.name + " and their history for good?")) return;
        crmPost({ action: "remove", id: c.id }).then(function () { S.crm.clients = S.crm.clients.filter(function (x) { return x.id !== c.id; }); S.sub = null; render(); }, function (e) { toast(e.message, true); });
      } })) : null,
    ];
  }

  // ---------- Bulk import of clients from a spreadsheet saved as CSV ----------
  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, "");
    var first = text.split(/\r?\n/)[0] || "";
    var d = [",", ";", "\t"].sort(function (a, b) { return first.split(b).length - first.split(a).length; })[0];
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === d) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some(function (c) { return c.trim(); })) rows.push(row); row = []; }
      else cell += ch;
    }
    row.push(cell); if (row.some(function (c) { return c.trim(); })) rows.push(row);
    return rows;
  }
  var IMPORT_FIELDS = [
    ["name", "Name", /^(full ?name|name|client|client ?name|customer)$/i], ["first", "First name", /^first/i], ["last", "Last name", /^(last|surname)/i],
    ["email", "Email", /e-?mail/i], ["phone", "Phone", /phone|mobile|cell/i], ["address", "Address", /address|street/i],
    ["project", "Project", /project|job/i], ["status", "Status", /status|stage/i], ["budget", "Budget", /budget|estimate/i], ["billed", "Billed", /billed|invoiced|paid|revenue/i],
    ["source", "How they found you", /source|referr|found/i], ["notes", "Notes", /note|comment/i],
  ];
  function importView(im) {
    var st = S.crm.settings.statuses;
    function pickFile() {
      var input = h("input", { type: "file", accept: ".csv,text/csv,text/plain" });
      input.addEventListener("change", function () {
        var f = input.files[0]; if (!f) return;
        if (!/\.(csv|txt)$/i.test(f.name)) { toast("Please choose a .csv file. In Excel or Google Sheets, use File > Download / Save as > CSV.", true); return; }
        f.text().then(function (t) {
          var rows = parseCsv(t);
          if (rows.length < 2) { toast("That file has no rows under the heading row.", true); return; }
          im.head = rows[0].map(function (x) { return x.trim(); }); im.rows = rows.slice(1); im.map = {};
          IMPORT_FIELDS.forEach(function (fd) { var i = im.head.findIndex(function (hd) { return fd[2].test(hd); }); im.map[fd[0]] = i; });
          if (im.map.name >= 0) { im.map.first = -1; im.map.last = -1; }
          render();
        });
      });
      input.click();
    }
    function build() {
      var get = function (r, k) { var i = im.map[k]; return i >= 0 && r[i] != null ? String(r[i]).trim() : ""; };
      var have = {}; S.crm.clients.forEach(function (c) { if (c.email) have[c.email.toLowerCase()] = 1; });
      var out = [], skipped = 0, seen = {};
      im.rows.forEach(function (r) {
        var name = get(r, "name") || [get(r, "first"), get(r, "last")].filter(Boolean).join(" ");
        var email = get(r, "email").toLowerCase();
        if (!name || (email && (have[email] || seen[email]))) { skipped++; return; }
        if (email) seen[email] = 1;
        var sv = get(r, "status").toLowerCase(), match = st.filter(function (s) { return s.id === sv || s.label.toLowerCase() === sv || (sv && s.label.toLowerCase().indexOf(sv) >= 0); })[0];
        out.push({ name: name, email: email, phone: get(r, "phone"), address: get(r, "address"), source: get(r, "source"), notes: get(r, "notes"), newsletter: im.newsletter,
          projects: [{ name: get(r, "project"), status: match ? match.id : im.status, budget: num(get(r, "budget")), billed: num(get(r, "billed")) }] });
      });
      return { list: out, skipped: skipped };
    }
    var template = "data:text/csv;charset=utf-8," + encodeURIComponent("Name,Email,Phone,Address,Project,Status,Budget,Billed,How they found you,Notes\nJordan Sample,jordan@example.com,(260) 555-0100,\"12 Lake Rd, Syracuse, IN\",Kitchen remodel,Project complete,85000,82400,Referral,Loves bold colour\n");
    if (!im.rows) return [backBtn("All clients"),
      h("div", { class: "card" }, h("h2", { text: "Import clients from a spreadsheet" }),
        h("p", { text: "Save your list as a CSV file (in Excel or Google Sheets: File > Download or Save as > CSV), with one client per row and a heading row at the top. The columns can be in any order." }),
        h("p", { class: "hint", style: "margin:10px 0 16px", text: "Recognised headings: Name (or First name and Last name), Email, Phone, Address, Project, Status, Budget, Billed, How they found you, Notes. Only a name is required." }),
        h("p", { class: "nl-add" }, h("button", { class: "btn", type: "button", text: "Choose a CSV file", onclick: pickFile }), h("a", { class: "btn ghost", href: template, download: "client-list-template.csv", text: "Download a template" })))];
    var res = build();
    var sel = h("select", { style: "width:auto" }, st.map(function (s) { return h("option", { value: s.id, text: s.label, selected: s.id === im.status }); }));
    sel.addEventListener("change", function () { im.status = sel.value; render(); });
    return [backBtn("All clients"),
      h("div", { class: "card" }, h("h2", { text: "Match your columns" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "Found " + im.rows.length + " rows. Check that each detail is reading from the right column." }),
        h("div", { class: "row2" }, IMPORT_FIELDS.map(function (fd) {
          var s2 = h("select", {}, h("option", { value: "-1", text: "(not in my file)" }), im.head.map(function (hd, i) { return h("option", { value: String(i), text: hd || "Column " + (i + 1), selected: im.map[fd[0]] === i }); }));
          s2.addEventListener("change", function () { im.map[fd[0]] = Number(s2.value); render(); });
          return h("label", { class: "f" }, h("span", { text: fd[1] }), s2);
        })),
        h("label", { class: "f" }, h("span", { text: "Status for rows without one" }), sel),
        check(im, "newsletter", "Add these people to the newsletter list"),
        h("p", { class: "hint", text: "Importing never sends an email. Only add people to the newsletter list if they would expect to hear from you." })),
      h("div", { class: "card" }, h("h2", { text: "Preview" }),
        h("p", { class: "hint", style: "margin-bottom:10px", text: res.list.length + " will be added." + (res.skipped ? " " + res.skipped + " skipped (no name, or the email is already a client or repeated in the file)." : "") }),
        res.list.length ? h("div", { style: "overflow:auto" }, table(["Name", "Email", "Project", "Status", "Budget", "Billed"], res.list.slice(0, 8).map(function (c) { var p = c.projects[0]; return [c.name, c.email, p.name, statusLabel(p.status), p.budget ? usd(p.budget) : "", p.billed ? usd(p.billed) : ""]; }))) : null,
        res.list.length > 8 ? h("p", { class: "hint", style: "margin-top:8px", text: "…and " + (res.list.length - 8) + " more." }) : null),
      h("p", { class: "nl-add" },
        h("button", { class: "btn", type: "button", disabled: !res.list.length, text: "Import " + res.list.length + (res.list.length === 1 ? " client" : " clients"), onclick: function () {
          if (res.list.length > 1000) { toast("That is over 1,000 rows. Please split the file in two.", true); return; }
          toast("Importing…");
          crmPost({ action: "import", clients: res.list }).then(function (j) { S.crm.clients = j.clients; S.sub = null; render(); toast("Imported " + j.added + (j.added === 1 ? " client." : " clients.")); }, function (e) { toast(e.message, true); });
        } }),
        h("button", { class: "btn ghost", type: "button", text: "Choose a different file", onclick: function () { im.rows = null; render(); } })),
    ];
  }

  // Google reviews
  function starRow(n) { return h("span", { style: "color:#e0a526;letter-spacing:2px", "aria-label": n + " out of 5 stars", text: "★★★★★".slice(0, Math.round(n)) + "☆☆☆☆☆".slice(0, 5 - Math.round(n)) }); }
  V.reviews = function () {
    if (!S.crm) { crmLoad().then(render, function () {}); return h("p", { class: "lead", text: "Loading…" }); }
    if (S.crm.missing) return h("p", { class: "msg", text: "Reviews will be available after the next website update finishes." });
    if (!S.rev) { S.rev = { loading: true }; crmPost({ action: "reviews" }).then(function (j) { S.rev = j; render(); }, function (e) { S.rev = { error: e.message }; render(); }); }
    var r = S.rev, set = S.crm.settings;
    var done = [], rows = [];
    S.crm.clients.forEach(function (c) { c.projects.forEach(function (p) { if (p.status === "complete") rows.push({ c: c, p: p }); }); });
    var toAsk = rows.filter(function (x) { return !x.c.reviewedAt; });
    var asked = rows.filter(function (x) { return x.p.sent && x.p.sent.review && x.p.sent.review !== "imported"; }).length;
    var reviewed = S.crm.clients.filter(function (c) { return c.reviewedAt; }).length;
    var items = r.items ? Object.keys(r.items).map(function (k) { return r.items[k]; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; }) : [];
    function mark(c, yes) { var copy = editCopy(c); copy.reviewed = yes; saveClient(copy).then(render, render); }
    return [
      h("p", { class: "lead", text: "Your Google reviews, and who you have asked. Replies are written on Google itself; the button below takes you there." }),
      h("div", { class: "tiles" },
        h("div", { class: "tile" }, h("b", { text: r.rating ? r.rating.toFixed(1) : "–" }), h("span", { text: "Google rating" })),
        h("div", { class: "tile" }, h("b", { text: r.count != null ? String(r.count) : "–" }), h("span", { text: "Google reviews" })),
        h("div", { class: "tile" }, h("b", { text: String(asked) }), h("span", { text: "Requests sent" })),
        h("div", { class: "tile" }, h("b", { text: String(reviewed) }), h("span", { text: "Clients who reviewed" }))),
      r.loading ? h("p", { class: "lead", text: "Checking Google…" }) : null,
      r.error ? h("p", { class: "msg err", text: r.error }) : null,
      r.connected === false ? h("p", { class: "msg", text: "Google is not connected yet, so reviews cannot be shown here. House Edge Marketing will connect it; the list of who to ask below works already." }) : null,
      h("p", { class: "nl-add" },
        r.mapsUrl ? h("a", { class: "btn ghost", href: r.mapsUrl, target: "_blank", rel: "noopener", text: "Read and reply on Google ↗" }) : null,
        set.reviewUrl ? h("button", { class: "btn ghost", type: "button", text: "Copy my review link", onclick: function () { navigator.clipboard.writeText(set.reviewUrl).then(function () { toast("Review link copied."); }, function () { toast(set.reviewUrl); }); } }) : null,
        r.connected ? h("button", { class: "btn ghost", type: "button", text: "Check for new reviews", onclick: function () { S.rev = { loading: true }; render(); crmPost({ action: "reviews", refresh: true }).then(function (j) { S.rev = j; render(); }, function (e) { S.rev = { error: e.message }; render(); }); } }) : null),
      items.length ? h("div", { class: "card" }, h("h2", { text: "Reviews" }),
        h("p", { class: "hint", style: "margin-bottom:10px", text: "Google shares a few reviews at a time, so this list fills in as new ones arrive. Last checked " + fmtDate(r.fetchedAt) + "." }),
        items.map(function (x) {
          var fresh = (Date.now() - new Date(x.seen).getTime()) < 14 * 864e5;
          return h("div", { class: "enq" + (fresh ? " new" : "") }, h("header", {}, h("b", {}, x.author, " ", starRow(x.rating)), h("span", { class: "status", text: fmtDate(x.at) + (fresh ? " · new" : "") })),
            h("p", { class: "m", style: "margin-top:8px", text: x.text || "(no written review)" }),
            x.url ? h("a", { class: "btn ghost small", href: x.url, target: "_blank", rel: "noopener", text: "Open on Google ↗" }) : null);
        })) : null,
      h("div", { class: "card" }, h("h2", { text: "Finished projects to ask" }),
        toAsk.length ? h("div", { class: "rowlist" }, toAsk.map(function (x) {
          var when = x.p.sent && x.p.sent.review !== "imported" && x.p.sent.review;
          return h("div", { class: "rowitem" }, h("div", { class: "grow" }, h("b", { text: x.c.name }), h("span", { text: (x.p.name || "Project") + (when ? " · asked " + fmtDate(when) : " · not asked yet") + (x.c.optOut ? " · unsubscribed" : "") })),
            S.crm.emailReady && x.c.email && !x.c.optOut ? h("button", { class: "btn ghost small", type: "button", text: when ? "Ask again" : "Send request", onclick: function () {
              if (!window.confirm("Send the review request to " + x.c.email + " now?")) return;
              crmPost({ action: "sendOne", id: x.c.id, projectId: x.p.id, kind: "review" }).then(function (j) { putClient(j.client); render(); toast("Sent."); }, function (e) { toast(e.message, true); });
            } }) : null,
            h("button", { class: "btn ghost small", type: "button", text: "They reviewed", onclick: function () { mark(x.c, true); } }));
        })) : h("p", { class: "hint", text: "Nobody waiting. Clients appear here when one of their projects is marked complete." })),
    ];
  };

  V.emails = function () {
    if (!S.crm) { crmLoad().then(render, function (e) { if (e.message !== "signed-out") { toast(e.message, true); } }); return h("p", { class: "lead", text: "Loading…" }); }
    if (S.crm.missing) return h("p", { class: "msg", text: "Drip campaigns will be available after the next website update finishes." });
    var set = S.crm.settings, ready = S.crm.emailReady;
    if (!set.design) set.design = { font: "modern", color: "#1f1f1f" };
    if (!set.campaigns) set.campaigns = [];
    var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    function saveSettings(msg) {
      return crmPost({ action: "settings", settings: set }).then(function (j) {
        var openId = S.sub && S.sub.id; S.crm.settings = j.settings;
        if (openId) S.sub = j.settings.campaigns.filter(function (c) { return c.id === openId; })[0] || null;
        render(); toast(msg || "Saved.");
      }, function (e) { toast(e.message, true); });
    }
    function test(tpl) {
      return h("button", { class: "btn ghost small", type: "button", disabled: !ready, text: "Send me a test", onclick: function () {
        crmPost({ action: "test", subject: tpl.subject, body: tpl.body, blocks: tpl.blocks, attachments: tpl.attachments }).then(function (j) { toast("Test sent to " + j.to + "."); }, function (e) { toast(e.message, true); });
      } });
    }
    function triggerText(c) {
      return c.trigger.type === "status" ? "Starts when a project moves to \"" + statusLabel(c.trigger.status) + "\"" : c.trigger.type === "added" ? "Starts when a new client is added" : "Starts only when you add someone by hand";
    }
    function timeline(c) {
      var day = 0, out = [];
      c.steps.forEach(function (s) { if (s.type === "wait") day += Number(s.days) || 0; else out.push((day === 0 ? "Right away" : "Day " + day) + ": " + (s.subject || "(no subject)")); });
      return out;
    }
    function inCampaign(c) {
      var n = 0; S.crm.clients.forEach(function (cl) { (cl.enrollments || []).forEach(function (e) { if (!e.done && e.campaignId === c.id) n++; }); }); return n;
    }

    // ----- designing one email inside a campaign -----
    if (S.sub && set.campaigns.indexOf(S.sub) >= 0 && S.step && S.sub.steps.indexOf(S.step) >= 0) {
      var st = S.step;
      if (!st.blocks || !st.blocks.length) { st.blocks = window.EmailRender ? window.EmailRender.textToBlocks(st.body || "Hi {first_name},") : [{ type: "text", text: st.body || "" }]; st.body = ""; }
      if (!st.attachments) st.attachments = [];
      var frame = h("iframe", { class: "nl-frame", title: "Email preview", sandbox: "" }), timer;
      var preview = function () {
        if (!window.EmailRender) { setTimeout(preview, 200); return; }
        frame.srcdoc = window.EmailRender.renderEmail({ subject: st.subject, blocks: st.blocks }, set.design, nlSite(), { vars: { first_name: "Jordan", name: "Jordan Sample", project: "your kitchen remodel" }, unsubUrl: "#", reviewUrl: set.reviewUrl });
      };
      S.onChange = function () { clearTimeout(timer); timer = setTimeout(preview, 250); };
      preview();
      var addB = function (type, label, make) { return h("button", { class: "btn ghost small", type: "button", text: "+ " + label, onclick: function () { st.blocks.push(Object.assign({ type: type }, make || {})); render(); } }); };
      var attach = function () {
        var input = h("input", { type: "file", accept: ".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv" });
        input.addEventListener("change", function () {
          var f = input.files[0]; if (!f) return;
          if (f.size > 3 * 1024 * 1024) { toast("That file is over 3 MB. Please use a smaller one, or put it online and add a Button that links to it.", true); return; }
          toast("Attaching " + f.name + "…");
          blobB64(f).then(function (b64) { return crmPost({ action: "file", name: f.name, data: b64 }); }).then(function (j) { st.attachments.push(j.file); render(); toast("Attached."); }, function (e) { toast(e.message, true); });
        });
        input.click();
      };
      return [
        h("p", { class: "back" }, h("button", { class: "btn ghost small", type: "button", text: "← Back to \"" + S.sub.name + "\"", onclick: function () { S.step = null; render(); } })),
        h("div", { class: "nl" },
          h("div", {},
            h("div", { class: "card" }, field(st, "subject", "Subject line", { long: false })),
            h("div", { class: "card" }, h("h2", { text: "Sections" }),
              h("p", { class: "hint", style: "margin-bottom:12px", text: "Build the email from sections, the same way as the newsletter. Use {first_name} and {project} anywhere in the text." }),
              st.blocks.map(function (b, i) { return nlBlock(b, i, st.blocks); }),
              h("p", { class: "nl-add" }, addB("heading", "Heading", { text: "" }), addB("text", "Text", { text: "" }), addB("image", "Photo"), addB("split", "Photo beside text", { heading: "", text: "", side: "left" }), addB("callout", "Highlight box", { heading: "", text: "" }), addB("callouts", "Two highlight boxes", { heading: "", text: "", heading2: "", text2: "" }), addB("project", "Featured project"), addB("button", "Button", { label: "Schedule a consultation", url: S.data.site.url + "/contact" }), addB("divider", "Divider"), addB("review", "Review stars"))),
            h("div", { class: "card" }, h("h2", { text: "Attachments" }),
              h("p", { class: "hint", style: "margin-bottom:10px", text: "Up to three files, 3 MB each: PDF, image or Office document. For anything larger, add a Button that links to the file." }),
              st.attachments.map(function (a, i) { return h("div", { class: "strrow" }, h("span", { style: "flex:1;padding:6px 0", text: a.name + " (" + Math.max(1, Math.round(a.size / 1024)) + " KB)" }), h("button", { class: "icon", type: "button", title: "Remove", "aria-label": "Remove", text: "✕", onclick: function () { st.attachments.splice(i, 1); render(); } })); }),
              st.attachments.length < 3 ? h("button", { class: "btn ghost small", type: "button", text: "+ Attach a file", onclick: attach }) : null),
            h("p", { class: "nl-add" },
              h("button", { class: "btn", type: "button", text: "Save campaign", onclick: function () { var idx = S.sub.steps.indexOf(st); saveSettings("Campaign saved.").then(function () { if (S.sub) S.step = S.sub.steps[idx] || null; render(); }); } }),
              test(st))),
          h("div", { class: "nl-side" }, h("p", { class: "hint", style: "margin-bottom:6px", text: "Preview" }), frame)),
      ];
    }
    S.step = null;

    // ----- one campaign -----
    if (S.sub && set.campaigns.indexOf(S.sub) >= 0) {
      var c = S.sub;
      var trig = h("select", {}, h("option", { value: "status", text: "A project moves to a status", selected: c.trigger.type === "status" }), h("option", { value: "added", text: "A new client is added", selected: c.trigger.type === "added" }), h("option", { value: "manual", text: "Only when I add someone by hand", selected: c.trigger.type === "manual" }));
      trig.addEventListener("change", function () { c.trigger = trig.value === "status" ? { type: "status", status: set.statuses[0].id } : { type: trig.value }; render(); });
      var stSel = h("select", {}, set.statuses.map(function (s) { return h("option", { value: s.id, text: s.label, selected: c.trigger.status === s.id }); }));
      stSel.addEventListener("change", function () { c.trigger.status = stSel.value; });
      var hour = h("select", { style: "width:auto" }, [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map(function (hr) { return h("option", { value: String(hr), text: (hr % 12 || 12) + (hr < 12 ? " am" : " pm"), selected: (c.hour || 10) === hr }); }));
      hour.addEventListener("change", function () { c.hour = Number(hour.value); });
      var people = [];
      S.crm.clients.forEach(function (cl) { (cl.enrollments || []).forEach(function (e) { if (!e.done && e.campaignId === c.id) people.push({ cl: cl, e: e }); }); });
      var day = 0;
      return [backBtn("All campaigns"),
        h("div", { class: "card" }, h("h2", { text: "Campaign" }),
          field(c, "name", "Name", { long: false }),
          check(c, "on", "Switched on"),
          h("div", { class: "row2" }, h("label", { class: "f" }, h("span", { text: "Starts when" }), trig), c.trigger.type === "status" ? h("label", { class: "f" }, h("span", { text: "Which status" }), stSel) : h("div", {})),
          c.trigger.type === "status" ? check(c, "exitOnStatus", "Stop the campaign if the project moves on to a different status") : null,
          h("fieldset", { class: "grp" }, h("legend", { text: "Send days and time" }),
            h("p", { class: "hint", style: "margin-bottom:10px", text: "Emails that come after a wait only go out on the days ticked here, from the time chosen (Indiana time). An email at the very start of a campaign goes out right away." }),
            h("div", { class: "chips" }, DAYS.map(function (d, i) {
              return h("button", { class: "chip", type: "button", "aria-pressed": String((c.days || []).indexOf(i) >= 0), text: d, onclick: function () { var cur = c.days || []; c.days = cur.indexOf(i) >= 0 ? cur.filter(function (x) { return x !== i; }) : cur.concat([i]).sort(); render(); } });
            })),
            h("label", { class: "f" }, h("span", { text: "Send from" }), hour))),
        h("div", { class: "card" }, h("h2", { text: "Steps" }),
          h("p", { class: "hint", style: "margin-bottom:12px", text: "The steps run from top to bottom. Use {first_name} and {project} in any email. A line with only {review_link} becomes the five stars and review button; that email is skipped for clients who have already left a review." }),
          c.steps.map(function (s, i) {
            if (s.type === "wait") {
              day += Number(s.days) || 0;
              var d = h("input", { type: "text", value: String(s.days), style: "width:80px", inputmode: "numeric", "aria-label": "Days to wait" });
              // No redraw here: redrawing while someone is mid-click on the next button would swallow the click.
              d.addEventListener("input", function () { s.days = Math.max(0, Math.round(Number(d.value) || 0)); });
              return h("div", { class: "item step-wait" }, h("div", { class: "item-tools" }, h("b", { style: "margin-right:auto;font-size:13px", text: "Wait" }), tools(c.steps, i)), h("p", { style: "margin:0 0 12px;display:flex;gap:10px;align-items:center" }, d, h("span", { text: "days, then continue" })));
            }
            return h("div", { class: "item" }, h("div", { class: "item-tools" }, h("b", { style: "margin-right:auto;font-size:13px", text: "Email · " + (day === 0 ? "sent right away" : "day " + day) }), tools(c.steps, i)),
              field(s, "subject", "Subject", { long: false }),
              s.blocks && s.blocks.length ? h("p", { class: "hint", style: "margin:0 0 12px", text: "Designed email: " + s.blocks.length + (s.blocks.length === 1 ? " section" : " sections") + ((s.attachments || []).length ? ", " + s.attachments.length + " attached" : "") }) : field(s, "body", "Message", { long: true, rows: 6 }),
              h("p", { class: "nl-add", style: "margin-top:0" }, h("button", { class: "btn ghost small", type: "button", text: "Design this email (photos, colours, attachments)", onclick: function () { S.step = s; render(); window.scrollTo(0, 0); } }), test(s)));
          }),
          h("p", { class: "nl-add" },
            h("button", { class: "btn ghost small", type: "button", text: "+ Wait", onclick: function () { c.steps.push({ type: "wait", days: 7 }); render(); } }),
            h("button", { class: "btn ghost small", type: "button", text: "+ Email", onclick: function () { c.steps.push({ type: "email", subject: "", body: "", blocks: [{ type: "text", text: "Hi {first_name},\n\n" }], attachments: [] }); render(); } }))),
        h("p", { class: "nl-add" },
          h("button", { class: "btn", type: "button", text: "Save campaign", onclick: function () { saveSettings("Campaign saved."); } }),
          h("button", { class: "btn danger", type: "button", text: "Delete campaign", onclick: function () {
            if (!window.confirm("Delete \"" + c.name + "\"? Anyone part-way through it will stop receiving it.")) return;
            set.campaigns.splice(set.campaigns.indexOf(c), 1); S.sub = null; saveSettings("Campaign deleted.");
          } })),
        h("div", { class: "card" }, h("h2", { text: "People in this campaign now (" + people.length + ")" }),
          people.length ? h("div", { class: "rowlist" }, people.map(function (x) {
            return h("div", { class: "rowitem" }, h("div", { class: "grow" }, h("b", { text: x.cl.name }), h("span", { text: "Step " + (x.e.step + 1) + " of " + c.steps.length + " · next on or after " + fmtDate(x.e.nextAt) })),
              h("button", { class: "btn ghost small", type: "button", text: "Take out", onclick: function () { crmPost({ action: "unenroll", id: x.cl.id, enrollmentId: x.e.id }).then(function (j) { putClient(j.client); render(); }, function (e) { toast(e.message, true); }); } }));
          })) : h("p", { class: "hint", text: "Nobody yet." })),
      ];
    }
    S.sub = null;

    // ----- all campaigns and settings -----
    return [
      h("p", { class: "lead", text: "Build your own email sequences: choose what starts each one, then add emails and the waits between them. Nobody receives a campaign that is switched off, and anyone who unsubscribes is skipped." }),
      ready ? null : h("div", { class: "msg", text: "Email is not connected yet. You can build and save campaigns now; nothing will send until House Edge Marketing finishes connecting your email." }),
      h("p", {}, h("button", { class: "btn", type: "button", text: "+ New campaign", onclick: function () {
        var c = { id: "c" + Date.now().toString(36), name: "New campaign", on: false, trigger: { type: "manual" }, days: [1, 2, 3, 4, 5], hour: 10, exitOnStatus: false, steps: [{ type: "email", subject: "", body: "", blocks: [{ type: "text", text: "Hi {first_name},\n\n" }], attachments: [] }] };
        set.campaigns.push(c); S.sub = c; render(); window.scrollTo(0, 0);
      } })),
      set.campaigns.length ? h("div", { class: "rowlist" }, set.campaigns.map(function (c) {
        var tl = timeline(c);
        return h("div", { class: "rowitem" },
          h("div", { class: "grow" }, h("b", {}, c.name, " ", h("span", { class: "pill" + (c.on ? " on" : ""), text: c.on ? "On" : "Off" })),
            h("span", { text: triggerText(c) + " · " + tl.length + (tl.length === 1 ? " email" : " emails") + " · " + inCampaign(c) + " in it now" }),
            h("span", { style: "display:block;margin-top:4px", text: tl.join("  →  ") })),
          h("button", { class: "btn ghost small", type: "button", text: "Edit", onclick: function () { S.sub = c; render(); window.scrollTo(0, 0); } }),
          h("button", { class: "btn danger small", type: "button", text: "Delete", onclick: function () {
            if (!window.confirm("Delete \"" + c.name + "\"? Anyone part-way through it will stop receiving it.")) return;
            set.campaigns.splice(set.campaigns.indexOf(c), 1); saveSettings("Campaign deleted.");
          } }));
      })) : h("p", { class: "msg", text: "No campaigns yet." }),
      h("div", { class: "card", style: "margin-top:26px" }, h("h2", { text: "Look and feel" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "Used by the newsletter and every campaign email. Your logo is added at the top. Note: Gmail and Outlook show their own standard fonts; Apple Mail shows these exactly." }),
        (function () {
          var styles = (window.EmailRender && window.EmailRender.FONT_STYLES) || {};
          var sel = h("select", {}, Object.keys(styles).map(function (k) { return h("option", { value: k, text: styles[k].label, selected: set.design.font === k }); }));
          sel.addEventListener("change", function () { set.design.font = sel.value; });
          var col = h("input", { type: "color", value: set.design.color, style: "width:70px;height:40px;padding:2px" });
          col.addEventListener("input", function () { set.design.color = col.value; });
          return h("div", { class: "row2" }, h("label", { class: "f" }, h("span", { text: "Font style" }), sel), h("label", { class: "f" }, h("span", { text: "Button and box colour" }), col));
        })()),
      h("div", { class: "card" }, h("h2", { text: "Basics" }),
        field(set, "reviewUrl", "Google review link", { long: false, placeholder: "https://g.page/r/…/review", hint: "The link that opens the review box on your Google Business Profile." }),
        field(set, "replyTo", "Replies go to", { long: false, type: "email" }),
        field(set, "address", "Business name and mailing address (shown at the bottom of every email)", { long: false })),
      h("div", { class: "card" }, h("h2", { text: "Review request email" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "Sent when you press Send request on the Google reviews tab." }),
        field(set.review, "subject", "Subject", { long: false }), field(set.review, "body", "Message", { long: true, rows: 8 }), test(set.review)),
      h("div", { class: "card" }, h("h2", { text: "Client statuses" }),
        h("p", { class: "hint", style: "margin-bottom:12px", text: "The stages a project moves through. Rename them freely. \"Project complete\" can be renamed but not removed." }),
        set.statuses.map(function (s, i) {
          var el = h("input", { type: "text", value: s.label });
          el.addEventListener("input", function () { s.label = el.value; });
          return h("div", { class: "strrow" }, el, tools(set.statuses, i).slice(0, 2),
            s.id === "complete" ? null : h("button", { class: "icon", type: "button", title: "Remove", "aria-label": "Remove", text: "✕", onclick: function () {
              if (S.crm.clients.some(function (c) { return c.projects.some(function (p) { return p.status === s.id; }); })) { toast("Move the projects in \"" + s.label + "\" to another status first.", true); return; }
              set.statuses.splice(i, 1); render();
            } }));
        }),
        h("button", { class: "btn ghost small", type: "button", text: "+ Add a status", onclick: function () { set.statuses.push({ id: "s" + Date.now().toString(36), label: "New status" }); render(); } })),
      h("p", {}, h("button", { class: "btn", type: "button", text: "Save settings", onclick: function () { saveSettings("Settings saved."); } })),
    ];
  };

  // ---------- Newsletter designer ----------
  function nlSite() { var s = S.data.site, set = S.crm.settings; return { url: location.origin, name: s.name, address: set.address, instagram: s.social.instagram, facebook: s.social.facebook }; }
  function nlStarter() {
    var month = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
    return { subject: "", preheader: "", toBlog: true, masthead: { on: true, title: "Newsletter", kicker: "Hartzog Interiors", date: month }, blocks: [
      { type: "callouts", heading: "A new project to share", text: "One or two lines about it.", heading2: "Coming up this season", text2: "One or two lines about what is next." },
      { type: "heading", text: "Hello from the studio" },
      { type: "text", text: "Hi {first_name},\n\nWrite a short hello here: what the studio has been working on and what is coming up." },
      { type: "split", heading: "Project spotlight", text: "Add a photo and a few sentences about a recent project.", side: "left" },
    ] };
  }
  // Photos for emails are saved as JPEG (every mail app can show it) at a size that loads quickly.
  function nlUpload(blob) {
    return createImageBitmap(blob).then(function (bmp) {
      var w = Math.min(bmp.width, 1200), c = document.createElement("canvas");
      c.width = w; c.height = Math.round(bmp.height * w / bmp.width);
      var ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.imageSmoothingQuality = "high"; ctx.drawImage(bmp, 0, 0, c.width, c.height);
      return canvasBlob(c, "image/jpeg", 0.82);
    }, function () { throw new Error("That photo could not be read. Please use a JPG or PNG."); })
      .then(blobB64).then(function (b64) { return crmPost({ action: "image", data: b64 }); }).then(function (j) { return j.url; });
  }
  function nlPick(cb) {
    var input = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp" });
    input.addEventListener("change", function () {
      if (!input.files[0]) return;
      toast("Adding the photo…");
      nlUpload(input.files[0]).then(function (url) { cb(url); render(); }, function (e) { toast(e.message, true); });
    });
    input.click();
  }
  function nlBlock(b, i, blocks) {
    var names = { heading: "Heading", text: "Text", image: "Photo", button: "Button", project: "Featured project", divider: "Divider line", review: "Google review stars", callout: "Highlight box", callouts: "Two highlight boxes", split: "Photo beside text" };
    var body = [];
    function align() {
      var sel = h("select", { style: "width:auto" }, h("option", { value: "left", text: "Left", selected: b.align !== "center" }), h("option", { value: "center", text: "Centered", selected: b.align === "center" }));
      sel.addEventListener("change", function () { b.align = sel.value; changed(); });
      return h("label", { class: "f" }, h("span", { text: "Alignment" }), sel);
    }
    function size() {
      var sel = h("select", { style: "width:auto" }, [["small", "Small"], ["normal", "Normal"], ["large", "Large"]].map(function (o) { return h("option", { value: o[0], text: o[1], selected: (b.size || "normal") === o[0] }); }));
      sel.addEventListener("change", function () { b.size = sel.value; changed(); });
      return h("label", { class: "f" }, h("span", { text: "Size" }), sel);
    }
    function colour(label, fallback) {
      var el = h("input", { type: "color", value: b.color || fallback, style: "width:56px;height:38px;padding:2px" });
      el.addEventListener("input", function () { b.color = el.value; changed(); });
      return h("label", { class: "f" }, h("span", { text: label }), h("span", { style: "display:flex;gap:8px;align-items:center" }, el,
        b.color ? h("button", { class: "linkish", type: "button", text: "Reset", onclick: function () { delete b.color; render(); } }) : null));
    }
    function styleRow() { return h("div", { class: "style-row" }, Array.prototype.slice.call(arguments)); }
    var accent = (S.crm.settings.design && S.crm.settings.design.color) || "#1f1f1f";
    if (b.type === "heading") body = [field(b, "text", "Heading", { long: false }), styleRow(size(), align(), colour("Colour", "#1f1f1f"))];
    else if (b.type === "text") body = [field(b, "text", "Text", { long: true, rows: 6, hint: "Empty line = new paragraph. **word** makes it bold, *word* makes it italic. {first_name} becomes each person's first name." }), styleRow(size(), align(), colour("Colour", "#303030"))];
    else if (b.type === "image") body = [
      h("div", { class: "slot" }, b.src ? h("img", { src: b.src, alt: "" }) : h("div", { class: "thumb", style: "width:150px;height:104px" }),
        h("div", { class: "grow" }, h("p", { style: "margin:0 0 10px" }, h("button", { class: "btn ghost small", type: "button", text: b.src ? "Replace photo" : "Choose a photo", onclick: function () { nlPick(function (url) { b.src = url; }); } })),
          field(b, "alt", "Describe the photo", { long: false }))),
      field(b, "caption", "Caption (optional)", { long: false }), field(b, "url", "Link when tapped (optional)", { long: false, placeholder: "https://" })];
    else if (b.type === "callout") body = [field(b, "heading", "Heading", { long: false }), field(b, "text", "Text", { long: true, rows: 3 }), styleRow(colour("Box colour", accent))];
    else if (b.type === "callouts") body = [h("div", { class: "row2" }, h("div", {}, field(b, "heading", "Left heading", { long: false }), field(b, "text", "Left text", { long: true, rows: 3 })), h("div", {}, field(b, "heading2", "Right heading", { long: false }), field(b, "text2", "Right text", { long: true, rows: 3 }))), styleRow(colour("Box colour", accent))];
    else if (b.type === "split") {
      var side = h("select", { style: "width:auto" }, h("option", { value: "left", text: "Photo on the left", selected: b.side !== "right" }), h("option", { value: "right", text: "Photo on the right", selected: b.side === "right" }));
      side.addEventListener("change", function () { b.side = side.value; changed(); });
      body = [h("div", { class: "slot" }, b.src ? h("img", { src: b.src, alt: "" }) : h("div", { class: "thumb", style: "width:150px;height:104px" }),
        h("div", { class: "grow" }, h("p", { style: "margin:0 0 10px" }, h("button", { class: "btn ghost small", type: "button", text: b.src ? "Replace photo" : "Choose a photo", onclick: function () { nlPick(function (url) { b.src = url; }); } }), " ", side), field(b, "alt", "Describe the photo", { long: false }))),
        field(b, "heading", "Heading", { long: false }), field(b, "text", "Text", { long: true, rows: 4 }),
        h("div", { class: "row2" }, field(b, "label", "Link words (optional)", { long: false, placeholder: "See the project" }), field(b, "url", "Link (optional)", { long: false, placeholder: "https://" }))];
    }
    else if (b.type === "button") body = [h("div", { class: "row2" }, field(b, "label", "Button words", { long: false }), field(b, "url", "Link", { long: false, placeholder: "https://" })), styleRow(colour("Button colour", accent))];
    else if (b.type === "project") {
      var sel = h("select", {}, h("option", { value: "", text: "Choose a project…" }), S.data.projects.projects.map(function (p) { return h("option", { value: p.slug, text: p.title }); }));
      sel.addEventListener("change", function () {
        var p = S.data.projects.projects.filter(function (x) { return x.slug === sel.value; })[0]; if (!p) return;
        b.title = p.title; b.text = p.summary || ""; b.url = S.data.site.url + "/projects/" + p.slug; b.label = b.label || "Featured project";
        var m = S.data.meta[p.cover]; render();
        if (!m) return;
        toast("Adding the project photo…");
        fetch("/img/" + p.cover + "-" + m.widths[m.widths.length - 1] + "." + (m.ext || "webp")).then(function (r) { return r.blob(); }).then(nlUpload).then(function (url) { b.src = url; render(); }, function () { toast("The project photo could not be added. Use a Photo section instead.", true); });
      });
      body = [h("label", { class: "f" }, h("span", { text: "Pull details from your portfolio" }), sel),
        b.src ? h("div", { class: "slot" }, h("img", { src: b.src, alt: "" }), h("div", { class: "grow" }, h("button", { class: "btn ghost small", type: "button", text: "Replace photo", onclick: function () { nlPick(function (url) { b.src = url; }); } }))) : null,
        field(b, "label", "Small label", { long: false }), field(b, "title", "Project name", { long: false }), field(b, "text", "Description", { long: true, rows: 3 }), field(b, "url", "Link", { long: false })];
    } else if (b.type === "review") body = [S.crm.settings.reviewUrl ? h("p", { class: "hint", text: "Shows five gold stars and a button. Both open your Google review page, where the rating is chosen." }) : h("p", { class: "msg err", text: "Add your Google review link under Drip campaigns > Basics first, or this section will not appear." })];
    return h("div", { class: "item" }, h("div", { class: "item-tools" }, h("b", { style: "margin-right:auto;font-size:13px", text: names[b.type] }), tools(blocks, i)), body);
  }
  // Turns a newsletter into a blog post. It goes live with the next publish.
  function nlToBlog(nl) {
    var blocks = JSON.parse(JSON.stringify(nl.blocks)).filter(function (b) { return b.type !== "review"; });
    blocks.forEach(function (b) { ["text", "text2", "heading", "heading2", "caption"].forEach(function (k) { if (b[k]) b[k] = b[k].replace(/^Hi \{first_name\},?\s*/i, "").replace(/\{first_name\}/g, "there").replace(/\{(name|project)\}/g, ""); }); });
    var pic = blocks.filter(function (b) { return b.src; })[0];
    var slug = slugify(nl.subject), taken = S.data.posts.posts.map(function (p) { return p.slug; }), n = 2, base = slug;
    while (taken.indexOf(slug) >= 0) slug = base + "-" + n++;
    S.data.posts.posts.unshift({ slug: slug, title: nl.subject.trim(), date: new Date().toISOString().slice(0, 10), summary: (nl.preheader || "").trim(), imgUrl: pic ? pic.src : "", published: true, blocks: blocks });
  }
  V.news = function () {
    var posts = S.data.posts.posts;
    if (S.sub === "nl") return [backBtn("Newsletter and blog")].concat(V.newsletter());
    if (S.sub && posts.indexOf(S.sub) >= 0) return V.blog();
    S.sub = null;
    if (!S.crm) crmLoad().then(render, function () {});
    var sent = (S.crm && S.crm.newsletters) || [];
    return [
      h("p", { class: "lead", text: "Design a newsletter, email it to your clients, and post it on your website's blog in one go. You can also write a blog post without emailing it." }),
      h("p", { class: "nl-add" },
        h("button", { class: "btn", type: "button", text: S.crm && S.crm.draft ? "Continue your newsletter draft" : "+ Create a newsletter", onclick: function () { S.sub = "nl"; render(); window.scrollTo(0, 0); } }),
        h("button", { class: "btn ghost", type: "button", text: "+ Write a blog post only", onclick: newPost })),
      h("div", { class: "card" }, h("h2", { text: "Sent newsletters" }),
        sent.length ? h("div", { class: "rowlist" }, sent.slice(0, 12).map(function (n) {
          return h("div", { class: "rowitem" }, h("div", { class: "grow" }, h("b", { text: n.subject }), h("span", { text: fmtDate(n.at) + " · sent to " + n.count })),
            n.blocks ? h("button", { class: "btn ghost small", type: "button", text: "Use as a starting point", onclick: function () { S.nl = { subject: n.subject, preheader: n.preheader || "", toBlog: true, masthead: n.masthead ? JSON.parse(JSON.stringify(n.masthead)) : null, blocks: JSON.parse(JSON.stringify(n.blocks)) }; S.sub = "nl"; render(); window.scrollTo(0, 0); } }) : null);
        })) : h("p", { class: "hint", text: "None sent yet." })),
      h("div", { class: "card" }, h("h2", { text: "Blog posts on the website" }),
        posts.length ? h("div", { class: "rowlist" }, posts.map(function (p) {
          var src = p.imgUrl || thumb(p.img);
          return h("div", { class: "rowitem" }, src ? h("img", { src: src, alt: "" }) : h("div", { class: "thumb" }),
            h("div", { class: "grow" }, h("b", { text: p.title || "(untitled)" }), h("span", { text: p.date + (p.blocks ? " · from a newsletter" : "") + (p.published === false ? " · hidden" : "") })),
            h("button", { class: "btn ghost small", type: "button", text: "Edit", onclick: function () { S.sub = p; render(); } }));
        })) : h("p", { class: "hint", text: "No posts yet. A Blog link appears at the bottom of the website once there is one." })),
    ];
  };
  V.newsletter = function () {
    if (!S.crm) { crmLoad().then(render, function (e) { if (e.message !== "signed-out") toast(e.message, true); }); return h("p", { class: "lead", text: "Loading…" }); }
    if (S.crm.missing) return h("p", { class: "msg", text: "The newsletter will be available after the next website update finishes." });
    if (!S.nl) S.nl = S.crm.draft && S.crm.draft.blocks ? Object.assign({ toBlog: true }, S.crm.draft) : nlStarter();
    if (!S.nl.masthead) S.nl.masthead = { on: false, title: "Newsletter", kicker: "Hartzog Interiors", date: "" };
    var nl = S.nl, set = S.crm.settings, ready = S.crm.emailReady;
    var recipients = S.crm.clients.filter(function (c) { return c.newsletter !== false && c.email && !c.optOut; }).length;
    var frame = h("iframe", { class: "nl-frame", title: "Newsletter preview", sandbox: "" });
    var timer;
    function preview() {
      if (!window.EmailRender) { setTimeout(preview, 200); return; }
      frame.srcdoc = window.EmailRender.renderEmail(nl, set.design, nlSite(), { vars: { first_name: "Jordan", name: "Jordan Sample", project: "your kitchen remodel" }, unsubUrl: "#", reviewUrl: set.reviewUrl });
    }
    S.onChange = function () { clearTimeout(timer); timer = setTimeout(preview, 250); };
    preview();
    function addBtn(type, label, make) { return h("button", { class: "btn ghost small", type: "button", text: "+ " + label, onclick: function () { nl.blocks.push(Object.assign({ type: type }, make || {})); render(); } }); }
    return [
      h("p", { class: "lead", text: "Build the newsletter from sections: headings, text, photos, buttons and featured projects. The preview on the right is what people will receive." }),
      ready ? null : h("p", { class: "msg", text: "Email is not connected yet. You can design and save a newsletter now; sending switches on once the connection is finished." }),
      h("div", { class: "nl" },
        h("div", {},
          h("div", { class: "card" }, field(nl, "subject", "Subject line", { long: false }), field(nl, "preheader", "Preview line (the grey text after the subject in the inbox)", { long: false })),
          h("div", { class: "card" }, h("h2", { text: "Front-page title" }),
            check(nl.masthead, "on", "Start with a large title, like a printed newsletter"),
            nl.masthead.on ? [field(nl.masthead, "title", "Large title", { long: false }), h("div", { class: "row2" }, field(nl.masthead, "kicker", "Small line, left", { long: false }), field(nl.masthead, "date", "Small line, right", { long: false, placeholder: "January 2027" }))] : h("p", { class: "hint", text: "Off: the newsletter starts with your logo." })),
          h("div", { class: "card" }, h("h2", { text: "Sections" }),
            nl.blocks.map(function (b, i) { return nlBlock(b, i, nl.blocks); }),
            h("p", { class: "nl-add" }, addBtn("heading", "Heading", { text: "" }), addBtn("text", "Text", { text: "" }), addBtn("callout", "Highlight box", { heading: "", text: "" }), addBtn("callouts", "Two highlight boxes", { heading: "", text: "", heading2: "", text2: "" }), addBtn("split", "Photo beside text", { heading: "", text: "", side: "left" }), addBtn("image", "Photo"), addBtn("project", "Featured project"), addBtn("button", "Button", { label: "Schedule a consultation", url: S.data.site.url + "/contact" }), addBtn("divider", "Divider"), addBtn("review", "Review stars"))),
          h("div", { class: "card" }, check(nl, "toBlog", "Also post this newsletter on the website's blog when it is sent"),
            h("p", { class: "hint", text: "The blog post uses the subject line as its title and the preview line as its summary. Review stars are left out of the blog version." }),
            h("button", { class: "btn ghost small", type: "button", style: "margin-top:10px", text: "Post to the blog only (do not email)", onclick: function () {
              if (!nl.subject.trim()) { toast("Add a subject line first; it becomes the post title.", true); return; }
              if (!window.confirm("Post \"" + nl.subject + "\" on the blog without emailing anyone?")) return;
              nlToBlog(nl); S.sub = null; render(); publish();
            } })),
          h("p", { class: "nl-add" },
            h("button", { class: "btn ghost", type: "button", text: "Save draft", onclick: function () { crmPost({ action: "draft", newsletter: nl }).then(function () { S.crm.draft = nl; toast("Draft saved."); }, function (e) { toast(e.message, true); }); } }),
            h("button", { class: "btn ghost", type: "button", disabled: !ready, text: "Send me a test", onclick: function () { crmPost({ action: "test", newsletter: nl }).then(function (j) { toast("Test sent to " + j.to + "."); }, function (e) { toast(e.message, true); }); } }),
            h("button", { class: "btn", type: "button", disabled: !ready || !recipients, text: "Send to " + recipients + (recipients === 1 ? " person" : " people"), onclick: function () {
              if (!nl.subject.trim()) { toast("Add a subject line first.", true); return; }
              if (!window.confirm("Send \"" + nl.subject + "\" to " + recipients + " people now? This cannot be undone.")) return;
              crmPost({ action: "newsletter", newsletter: nl }).then(function (j) {
                S.crm.newsletters = j.newsletters; S.crm.draft = null;
                var post = nl.toBlog; if (post) nlToBlog(nl);
                S.nl = null; S.sub = null; render(); toast("Sent to " + j.count + "." + (post ? " Posting it to the blog now…" : ""));
                if (post) setTimeout(publish, 600);
              }, function (e) { toast(e.message, true); });
            } }))),
        h("div", { class: "nl-side" }, h("p", { class: "hint", style: "margin-bottom:6px", text: "Preview" }), frame)),
    ];
  };

  // ---------- frame ----------
  var statusEl, publishEl;
  function updateStatus() {
    if (!statusEl) return;
    var d = isDirty();
    statusEl.textContent = S.busy ? "Publishing…" : d ? "You have unpublished changes" : "Everything is published";
    statusEl.className = "status" + (d ? " dirty" : "");
    publishEl.disabled = !d || S.busy;
  }
  function render() {
    if (!S.data) return;
    var y = window.scrollY;
    var title = TABS.filter(function (t) { return t[0] === S.tab; })[0][1];
    var newCount = S.enquiries ? S.enquiries.filter(function (e) { return !e.read && !e.fit; }).length : 0;
    var side = h("nav", { class: "side", "aria-label": "Editor sections" },
      h("div", { class: "brand" }, "Hartzog", h("small", { text: "Website editor" })),
      TABS.map(function (t) {
        if (t[0] === "#") return h("div", { class: "group", text: t[1] });
        return h("button", { type: "button", "aria-current": S.tab === t[0] ? "page" : null, onclick: function () { S.tab = t[0]; S.sub = null; side.classList.remove("open"); render(); window.scrollTo(0, 0); } },
          t[1], t[0] === "enquiries" && newCount ? h("span", { class: "count", text: String(newCount) }) : null);
      }),
      h("a", { class: "navlink", href: "/", target: "_blank", rel: "noopener", text: "View website ↗" }),
      h("div", { class: "foot" }, (S.session && S.session.email) || "", h("br"),
        h("button", { type: "button", text: "Sign out", onclick: function () {
          if (isDirty() && !window.confirm("You have changes that are not published. Sign out anyway?")) return;
          var tk = S.session && S.session.access_token; clearSession(); S.data = null;
          if (tk) fetch(ID + "/logout", { method: "POST", headers: { authorization: "Bearer " + tk } }).catch(function () {});
          renderAuth();
        } })));
    statusEl = h("span", { class: "status" });
    publishEl = h("button", { class: "btn", type: "button", text: "Publish changes", onclick: publish });
    S.onChange = null;
    var body = V[S.tab]();
    root.replaceChildren(h("div", { class: "shell" }, side,
      h("div", { class: "main" },
        h("div", { class: "top" },
          h("div", { style: "display:flex;gap:10px;align-items:center" }, h("button", { class: "btn ghost small menu-btn", type: "button", text: "Menu", onclick: function () { side.classList.toggle("open"); } }), h("h1", { text: title })),
          h("div", { class: "acts" }, statusEl, isDirty() && !S.busy ? h("button", { class: "btn ghost small", type: "button", text: "Discard", onclick: function () { if (window.confirm("Throw away every change you have not published?")) { S.data = null; boot(); } } }) : null, publishEl)),
        h("div", { class: "content" }, body))));
    updateStatus();
    window.scrollTo(0, y);
  }

  function boot() {
    root.replaceChildren(h("p", { class: "boot", text: "Loading your website…" }));
    loadAll().then(function () {
      // New items carry a private marker while being written; never save it.
      render();
      loadEnquiries().then(function () { if (S.data) render(); });
      crmLoad().then(function () { if (S.data && S.tab === "overview") render(); }, function () {});
    }).catch(function (e) {
      if (e.message === "signed-out") return;
      root.replaceChildren(h("div", { class: "auth" }, h("div", { class: "auth-card" }, h("h1", { text: "The editor could not load" }),
        h("p", { class: "msg err", text: e.status === 404 || /not found|git gateway/i.test(e.message) ? "The website is not connected to its saved files yet (Git Gateway is not switched on in Netlify)." : e.message }),
        h("button", { class: "btn wide", type: "button", text: "Try again", onclick: boot }),
        h("p", { style: "text-align:center;margin:14px 0 0" }, h("button", { class: "linkish", type: "button", text: "Sign out", onclick: function () { clearSession(); renderAuth(); } })))));
    });
  }

  window.addEventListener("beforeunload", function (e) { if (S.data && isDirty()) { e.preventDefault(); e.returnValue = ""; } });

  // ---------- start ----------
  var hash = location.hash.replace(/^#\/?/, "");
  var m = hash.match(/(invite|recovery|confirmation)_token=([^&]+)/);
  if (m && m[1] === "invite") renderAuth(null, "invite", m[2]);
  else if (m && m[1] === "recovery") renderAuth(null, "recovery", m[2]);
  else if (m && m[1] === "confirmation") idPost("/verify", { token: m[2], type: "signup" }).then(function (t) { saveSession(t); history.replaceState(null, "", location.pathname); boot(); }, function () { renderAuth("That link has expired. Please sign in."); });
  else {
    try { S.session = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { S.session = null; }
    if (S.session && S.session.refresh_token) boot(); else renderAuth();
  }
})();
