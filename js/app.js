(function () {
  "use strict";

  const app = document.getElementById("app");
  const RECIPES = window.RECIPES;
  const PANTRY = window.PANTRY;
  const pantryById = Object.fromEntries(PANTRY.map((p) => [p.id, p]));
  const recipeById = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

  // ---------- helpers ----------
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v == null ? fallback : JSON.parse(v);
      } catch (e) {
        return fallback;
      }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
    },
  };

  let favorites = new Set(store.get("favorites", []));
  const toggleFavorite = (id) => {
    favorites.has(id) ? favorites.delete(id) : favorites.add(id);
    store.set("favorites", [...favorites]);
  };

  const FRACTIONS = [[0, ""], [0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"], [1, ""]];
  function formatAmount(n, unit) {
    if (n == null) return "";
    if (unit === "g" || unit === "ml") return String(n >= 20 ? Math.round(n / 5) * 5 : Math.round(n));
    let whole = Math.floor(n);
    let frac = n - whole;
    let best = FRACTIONS[0];
    for (const f of FRACTIONS) if (Math.abs(frac - f[0]) < Math.abs(frac - best[0])) best = f;
    if (best[0] === 1) { whole += 1; best = FRACTIONS[0]; }
    if (whole === 0 && !best[1]) return "a pinch of";
    return (whole ? String(whole) : "") + best[1];
  }

  const fmtTime = (sec) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  };
  const fmtDuration = (sec) => (sec >= 60 ? `${Math.round(sec / 60)} min` : `${sec} sec`);

  const DIFFICULTY = ["", "Easy", "Medium", "Hard"];
  const spiceIcons = (n) => (n ? "🌶️".repeat(n) : "Mild");

  // Korean pronunciation via the browser's speech engine.
  function speak(text) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR";
    u.rate = 0.8;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith("ko"));
    if (voice) u.voice = voice;
    window.speechSynthesis.speak(u);
  }
  const speakBtn = (text, cls = "") =>
    "speechSynthesis" in window
      ? `<button class="speak ${cls}" data-speak="${esc(text)}" aria-label="Hear pronunciation of ${esc(text)}">🔊</button>`
      : "";

  // ---------- views ----------
  const filterState = { q: "", tag: "all" };
  const FILTERS = [
    ["all", "All"],
    ["quick", "Under 30 min"],
    ["easy", "Beginner"],
    ["veg", "Vegetarian-friendly"],
    ["mild", "Not spicy"],
    ["spicy", "Spicy"],
  ];

  function matches(r) {
    const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); // "rose" finds "Rosé"
    const q = norm(filterState.q.trim());
    if (q && ![r.en, r.ko, r.roman, r.description].some((s) => norm(s).includes(q))) return false;
    switch (filterState.tag) {
      case "quick": return r.time <= 30;
      case "easy": return r.difficulty === 1;
      case "veg": return r.vegetarian;
      case "mild": return r.spice === 0;
      case "spicy": return r.spice >= 2;
      default: return true;
    }
  }

  function cardHTML(r) {
    return `
      <a class="card" href="#/recipe/${r.id}">
        <div class="card-hero" style="background:${r.color}">
          <span aria-hidden="true">${r.emoji}</span><span class="ko-big" lang="ko">${esc(r.ko)}</span>
        </div>
        <div class="card-body">
          <p class="card-title">${esc(r.en)}</p>
          <p class="card-sub">${esc(r.roman)}${favorites.has(r.id) ? " · ❤️" : ""}</p>
          <div class="meta">
            <span>⏱ ${r.time} min</span><span>${DIFFICULTY[r.difficulty]}</span><span>${spiceIcons(r.spice)}</span>
          </div>
        </div>
      </a>`;
  }

  function renderHome() {
    app.innerHTML = `
      <h1>Cook Korean at home</h1>
      <p class="lead">Simple, step-by-step recipes for beginners — with pronunciation and an ingredient guide.</p>
      <input class="search" type="search" placeholder="Search recipes (e.g. rice, 김치, spicy)…" value="${esc(filterState.q)}" aria-label="Search recipes">
      <div class="chips" role="group" aria-label="Filters">
        ${FILTERS.map(([k, label]) => `<button class="chip" data-filter="${k}" aria-pressed="${filterState.tag === k}">${label}</button>`).join("")}
      </div>
      <div class="grid" id="grid"></div>`;
    const grid = app.querySelector("#grid");
    const draw = () => {
      const list = RECIPES.filter(matches);
      grid.innerHTML = list.length ? list.map(cardHTML).join("") : `<p class="empty">No recipes match. Try another search.</p>`;
    };
    app.querySelector(".search").addEventListener("input", (e) => { filterState.q = e.target.value; draw(); });
    app.querySelectorAll(".chip").forEach((b) =>
      b.addEventListener("click", () => {
        filterState.tag = b.dataset.filter;
        app.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", c === b));
        draw();
      })
    );
    draw();
  }

  function renderRecipe(r) {
    let servings = store.get("servings:" + r.id, r.servings);
    const checked = new Set();
    app.innerHTML = `
      <section class="hero" style="background:${r.color}">
        <div class="hero-emoji" aria-hidden="true">${r.emoji}</div>
        <div class="hero-ko" lang="ko">${esc(r.ko)} ${speakBtn(r.ko)}</div>
        <div class="hero-roman">${esc(r.roman)}</div>
        <h1>${esc(r.en)}</h1>
        <p style="margin:12px 0 0"><button class="fav-btn" id="fav"></button></p>
      </section>
      <div class="stats">
        <div class="stat"><b>${r.time} min</b><small>Total time</small></div>
        <div class="stat"><b>${DIFFICULTY[r.difficulty]}</b><small>Level</small></div>
        <div class="stat"><b>${spiceIcons(r.spice)}</b><small>Spice</small></div>
      </div>
      <p>${esc(r.description)}</p>
      <div class="note"><div class="note-title">Culture note</div>${esc(r.culture)}</div>
      <div class="actions"><a class="btn btn-primary" href="#/cook/${r.id}">▶ Start cooking</a></div>

      <div class="section-head">
        <h2>Ingredients</h2>
        <div class="servings" aria-label="Servings">
          <button data-serv="-1" aria-label="Fewer servings">−</button>
          <span id="serv"></span>
          <button data-serv="1" aria-label="More servings">+</button>
        </div>
      </div>
      <ul class="ingredients" id="ings"></ul>

      <h2>Steps</h2>
      <ol class="steps">
        ${r.steps.map((s) => `
          <li>
            ${esc(s.text)}
            ${s.timer ? `<div class="step-timer">⏱ ${fmtDuration(s.timer)}</div>` : ""}
            ${s.tip ? `<div class="step-tip">💡 ${esc(s.tip)}</div>` : ""}
          </li>`).join("")}
      </ol>
      <a class="back" href="#/">← All recipes</a>`;

    const favBtn = app.querySelector("#fav");
    const drawFav = () => (favBtn.textContent = favorites.has(r.id) ? "❤️ Saved" : "🤍 Save recipe");
    favBtn.addEventListener("click", () => { toggleFavorite(r.id); drawFav(); });
    drawFav();

    const ings = app.querySelector("#ings");
    const drawIngs = () => {
      app.querySelector("#serv").textContent = `${servings} serving${servings > 1 ? "s" : ""}`;
      const k = servings / r.servings;
      ings.innerHTML = r.ingredients.map((ing, i) => {
        const amt = ing.amount == null ? "" : `${formatAmount(ing.amount * k, ing.unit)} ${ing.unit}`.trim();
        const p = ing.pantry && pantryById[ing.pantry];
        return `
          <li><label>
            <input type="checkbox" data-i="${i}" ${checked.has(i) ? "checked" : ""}>
            <span class="ing-text">
              ${amt ? `<span class="ing-amt">${esc(amt)}</span>` : ""}${esc(ing.item)}
              ${ing.optional ? `<span class="tag">optional</span>` : ""}
            </span>
            ${p ? `<a class="pantry-link" href="#/pantry/${p.id}" lang="ko">${esc(p.ko)} ⓘ</a>` : ""}
          </label></li>`;
      }).join("");
    };
    ings.addEventListener("change", (e) => {
      const i = Number(e.target.dataset.i);
      e.target.checked ? checked.add(i) : checked.delete(i);
    });
    app.querySelectorAll("[data-serv]").forEach((b) =>
      b.addEventListener("click", () => {
        servings = Math.min(12, Math.max(1, servings + Number(b.dataset.serv)));
        store.set("servings:" + r.id, servings);
        drawIngs();
      })
    );
    drawIngs();
  }

  // ---------- cook mode ----------
  let cookCleanup = null;

  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.35, 0.7].forEach((t) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.25, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + t);
        o.stop(ctx.currentTime + t + 0.3);
      });
      setTimeout(() => ctx.close(), 1200);
    } catch (e) { /* audio unavailable */ }
    if (navigator.vibrate) navigator.vibrate([300, 100, 300]);
  }

  function renderCook(r) {
    let idx = 0;
    let timer = null; // { total, endsAt, remaining, running }
    let tick = null;
    let wakeLock = null;

    if ("wakeLock" in navigator) {
      navigator.wakeLock.request("screen").then((l) => (wakeLock = l)).catch(() => {});
    }

    const root = document.createElement("div");
    root.className = "cook";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", `Cooking ${r.en}`);
    document.body.appendChild(root);
    document.body.style.overflow = "hidden";

    const stopTick = () => { clearInterval(tick); tick = null; };
    const remaining = () => (timer.running ? Math.max(0, (timer.endsAt - Date.now()) / 1000) : timer.remaining);

    function drawTimer() {
      const box = root.querySelector(".timer");
      if (!box || !timer) return;
      const left = Math.ceil(remaining());
      const done = left <= 0;
      box.classList.toggle("done", done);
      box.querySelector(".timer-display").textContent = done ? "Done! ✓" : fmtTime(left);
      box.querySelector("[data-t=toggle]").textContent = done ? "Restart" : timer.running ? "Pause" : left < timer.total ? "Resume" : "Start timer";
    }

    function setupTimer() {
      stopTick();
      const s = r.steps[idx];
      timer = s && s.timer ? { total: s.timer, remaining: s.timer, running: false, endsAt: 0 } : null;
    }

    function draw() {
      const total = r.steps.length;
      const finished = idx >= total;
      const s = r.steps[idx];
      root.innerHTML = `
        <div class="cook-top">
          <strong>${esc(r.en)}</strong>
          <button class="cook-close" aria-label="Exit cooking mode">✕</button>
        </div>
        <div class="progress"><div style="width:${(Math.min(idx + 1, total) / total) * 100}%"></div></div>
        <div class="cook-body">
          ${finished ? `
            <div class="cook-done">
              <div class="big">🎉</div>
              <h1 lang="ko">잘 먹겠습니다!</h1>
              <p class="hero-roman">jal meokgesseumnida ${speakBtn("잘 먹겠습니다", "inline")}</p>
              <p>"I will eat well" — what Koreans say before a meal. Enjoy your ${esc(r.en.split(" (")[0])}!</p>
            </div>` : `
            <div class="cook-step-num">Step ${idx + 1} of ${total}</div>
            <p class="cook-text">${esc(s.text)}</p>
            ${s.tip ? `<div class="note">💡 ${esc(s.tip)}</div>` : ""}
            ${timer ? `
              <div class="timer">
                <div class="timer-display"></div>
                <div class="timer-buttons">
                  <button class="btn btn-primary" data-t="toggle"></button>
                  <button class="btn" data-t="reset">Reset</button>
                </div>
              </div>` : ""}`}
        </div>
        <div class="cook-nav">
          <button class="btn" data-nav="-1" ${idx === 0 ? "disabled" : ""}>← Back</button>
          ${finished
            ? `<button class="btn btn-primary" data-nav="exit">Finish</button>`
            : `<button class="btn btn-primary" data-nav="1">${idx === total - 1 ? "Finish ✓" : "Next →"}</button>`}
        </div>`;
      drawTimer();
    }

    root.addEventListener("click", (e) => {
      const t = e.target.closest("button");
      if (!t) return;
      if (t.classList.contains("cook-close") || t.dataset.nav === "exit") {
        location.hash = `#/recipe/${r.id}`;
      } else if (t.dataset.nav) {
        idx = Math.max(0, Math.min(r.steps.length, idx + Number(t.dataset.nav)));
        setupTimer();
        draw();
        root.querySelector(".cook-body").scrollTop = 0;
      } else if (t.dataset.t === "toggle" && timer) {
        if (timer.running) {
          timer.remaining = remaining();
          timer.running = false;
          stopTick();
        } else {
          if (remaining() <= 0) timer.remaining = timer.total;
          timer.endsAt = Date.now() + timer.remaining * 1000;
          timer.running = true;
          tick = setInterval(() => {
            if (remaining() <= 0) { timer.running = false; timer.remaining = 0; stopTick(); beep(); }
            drawTimer();
          }, 250);
        }
        drawTimer();
      } else if (t.dataset.t === "reset" && timer) {
        stopTick();
        timer.running = false;
        timer.remaining = timer.total;
        drawTimer();
      }
    });

    const onKey = (e) => {
      if (e.key === "ArrowRight") root.querySelector("[data-nav='1']")?.click();
      if (e.key === "ArrowLeft") root.querySelector("[data-nav='-1']")?.click();
      if (e.key === "Escape") root.querySelector(".cook-close").click();
    };
    document.addEventListener("keydown", onKey);

    setupTimer();
    draw();

    cookCleanup = () => {
      stopTick();
      document.removeEventListener("keydown", onKey);
      if (wakeLock) wakeLock.release().catch(() => {});
      root.remove();
      document.body.style.overflow = "";
    };
    renderRecipe(r); // keep the recipe page underneath
  }

  function renderPantry(focusId) {
    app.innerHTML = `
      <h1>Korean pantry</h1>
      <p class="lead">The key ingredients in Korean cooking — what they are, where to start, and what to use if you can't find them.</p>
      ${PANTRY.map((p) => `
        <article class="pantry-item" id="p-${p.id}">
          <div class="pantry-head">
            <div style="flex:1">
              <h3><span class="ko" lang="ko">${esc(p.ko)}</span> ${esc(p.en)}</h3>
              <div class="pantry-roman">${esc(p.roman)}</div>
            </div>
            ${speakBtn(p.ko, "inline")}
          </div>
          <p style="margin:8px 0 0">${esc(p.desc)}</p>
          <dl>
            <dt>Substitute</dt><dd>${esc(p.substitute)}</dd>
            <dt>Storage</dt><dd>${esc(p.storage)}</dd>
            <dt>Used in</dt><dd>${usedIn(p.id)}</dd>
          </dl>
        </article>`).join("")}`;
    if (focusId) {
      const el = document.getElementById("p-" + focusId);
      if (el) { el.scrollIntoView({ block: "start" }); el.classList.add("flash"); }
    }
  }

  function usedIn(pid) {
    const list = RECIPES.filter((r) => r.ingredients.some((i) => i.pantry === pid));
    return list.length ? list.map((r) => `<a href="#/recipe/${r.id}">${esc(r.en.split(" (")[0])}</a>`).join(", ") : "—";
  }

  function renderSaved() {
    const list = RECIPES.filter((r) => favorites.has(r.id));
    app.innerHTML = `
      <h1>Saved recipes</h1>
      ${list.length
        ? `<div class="grid">${list.map(cardHTML).join("")}</div>`
        : `<p class="empty">No saved recipes yet.<br>Tap 🤍 on any recipe to save it here.</p>`}`;
  }

  // ---------- router ----------
  function route() {
    if (cookCleanup) { cookCleanup(); cookCleanup = null; }
    const [, view, id] = (location.hash.replace(/^#/, "") || "/").split("/");
    let tab = "recipes";
    if (view === "recipe" && recipeById[id]) renderRecipe(recipeById[id]);
    else if (view === "cook" && recipeById[id]) renderCook(recipeById[id]);
    else if (view === "pantry") { tab = "pantry"; renderPantry(id); }
    else if (view === "saved") { tab = "saved"; renderSaved(); }
    else renderHome();
    document.querySelectorAll(".tabbar a").forEach((a) => a.classList.toggle("active", a.dataset.tab === tab));
    if (!(view === "pantry" && id)) window.scrollTo(0, 0);
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-speak]");
    if (b) { e.preventDefault(); speak(b.dataset.speak); }
  });
  if ("speechSynthesis" in window) window.speechSynthesis.getVoices(); // warm up voice list

  window.addEventListener("hashchange", route);
  route();

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
