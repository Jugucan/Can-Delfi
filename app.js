(() => {
  const cfg = window.APP_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const screens = ["screen-id","screen-interest","screen-activities","screen-thanks","screen-error"];
  let memberHash = "";
  let selectedActivities = new Set();
  let lastSubmission = null;

  const icons = {
    weights: '<svg viewBox="0 0 40 40"><path d="M5 15v10M10 11v18M15 16v8M25 16v8M30 11v18M35 15v10M15 20h10"/></svg>',
    combat: '<svg viewBox="0 0 40 40"><circle cx="23" cy="8" r="3"/><path d="M21 12l-5 8 7 4 4-7M16 20l-7 2M23 24l-4 9M24 24l8 7M27 17l7-5"/></svg>',
    yoga: '<svg viewBox="0 0 40 40"><circle cx="20" cy="7" r="3"/><path d="M20 11v9M20 15l-9-5M20 15l9-5M20 20c-7 0-11 5-11 11M20 20c7 0 11 5 11 11M9 31h22M13 26l-4 5M27 26l4 5"/></svg>',
    bike: '<svg viewBox="0 0 40 40"><circle cx="10" cy="27" r="7"/><circle cx="30" cy="27" r="7"/><path d="M10 27l8-13 7 13H10l8-13h8M23 10h5M17 11h3"/></svg>',
    dance: '<svg viewBox="0 0 40 40"><circle cx="21" cy="6" r="3"/><path d="M20 10l-4 9 8 5 4-8M17 17l-9-5M24 24l-3 10M24 24l9 7M27 16l7-5"/></svg>',
    pilates: '<svg viewBox="0 0 40 40"><circle cx="27" cy="8" r="3"/><path d="M25 12l-7 7-8 1M18 19l7 5 7 8M18 19l-7 11M10 31h22"/></svg>',
    stretch: '<svg viewBox="0 0 40 40"><circle cx="20" cy="7" r="3"/><path d="M19 11l-3 9 7 5M17 16l-8-7M17 16l9-7M23 25l-8 9M23 25l9 9"/></svg>',
    core: '<svg viewBox="0 0 40 40"><circle cx="20" cy="7" r="3"/><path d="M20 11v11M20 15l-8 5M20 15l8 5M20 22l-7 11M20 22l7 11M12 20h16"/></svg>',
    kettlebell: '<svg viewBox="0 0 40 40"><path d="M14 16v-3a6 6 0 0112 0v3"/><path d="M12 16h16l3 13a4 4 0 01-4 5H13a4 4 0 01-4-5z"/></svg>'
  };

  function showScreen(id, step = 1) {
    screens.forEach(s => {
      const el = $(s);
      el.hidden = s !== id;
      el.classList.toggle("active", s === id);
    });
    const progress = $("progress-fill");
    const label = $("step-label");
    const value = $("progress-value");
    if (id === "screen-id" || id === "screen-interest") {
      progress.style.width = "50%"; label.textContent = "PAS 1 DE 2"; value.textContent = "50%";
    } else if (id === "screen-activities") {
      progress.style.width = "100%"; label.textContent = "PAS 2 DE 2"; value.textContent = "100%";
    } else {
      progress.style.width = "100%"; label.textContent = "FINALITZAT"; value.textContent = "100%";
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showToast(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2800);
  }

  async function sha256(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2,"0")).join("");
  }

  function normalizeMember(value) {
    return value.trim().replace(/\s+/g, "").toUpperCase();
  }

  function renderActivities() {
    $("activity-grid").innerHTML = "";
    (cfg.ACTIVITIES || []).forEach(activity => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "activity-card";
      button.setAttribute("aria-pressed", "false");
      button.innerHTML = `<span class="selected-tick">✓</span><span class="activity-icon">${icons[activity.icon] || icons.weights}</span><span class="activity-name"></span>`;
      button.querySelector(".activity-name").textContent = activity.name;
      button.addEventListener("click", () => {
        if (selectedActivities.has(activity.id)) selectedActivities.delete(activity.id);
        else selectedActivities.add(activity.id);
        const selected = selectedActivities.has(activity.id);
        button.classList.toggle("selected", selected);
        button.setAttribute("aria-pressed", String(selected));
        $("submit-vote").disabled = selectedActivities.size === 0;
        $("selection-hint").textContent = selectedActivities.size
          ? `${selectedActivities.size} activitat${selectedActivities.size === 1 ? "" : "s"} seleccionada${selectedActivities.size === 1 ? "" : "es"}.`
          : "Selecciona com a mínim una activitat.";
      });
      $("activity-grid").appendChild(button);
    });
  }

  function jsonp(params) {
    return new Promise((resolve, reject) => {
      if (!cfg.GOOGLE_SCRIPT_URL || cfg.GOOGLE_SCRIPT_URL.includes("ENGANXA_AQUI")) {
        reject(new Error("Encara falta connectar el Google Apps Script. Consulta el fitxer README."));
        return;
      }
      const callbackName = "cdCallback_" + Math.random().toString(36).slice(2);
      const script = document.createElement("script");
      const timeout = setTimeout(() => finish(new Error("La connexió ha trigat massa. Torna-ho a provar.")), 15000);
      function finish(error, data) {
        clearTimeout(timeout);
        delete window[callbackName];
        script.remove();
        if (error) reject(error); else resolve(data);
      }
      window[callbackName] = data => finish(null, data);
      const query = new URLSearchParams({ ...params, callback: callbackName });
      script.src = `${cfg.GOOGLE_SCRIPT_URL}?${query.toString()}`;
      script.onerror = () => finish(new Error("No hem pogut contactar amb el servei de votacions."));
      document.body.appendChild(script);
    });
  }

  async function startSurvey(event) {
    event.preventDefault();
    $("id-error").textContent = "";
    const member = normalizeMember($("member-id").value);
    if (!member) { $("id-error").textContent = "Introdueix el teu número de soci per continuar."; return; }
    if (!/^[A-Z0-9-]{2,32}$/.test(member)) { $("id-error").textContent = "Comprova el format del número de soci."; return; }
    try {
      memberHash = await sha256(member);
      showScreen("screen-interest");
    } catch (e) {
      $("id-error").textContent = "Aquest navegador no permet iniciar l'enquesta. Prova amb un navegador actualitzat.";
    }
  }

  async function sendVote(answer, activities) {
    const button = answer === "yes" ? $("submit-vote") : $("answer-no");
    button.classList.add("loading");
    button.disabled = true;
    const payload = {
      action: "vote",
      member: memberHash,
      answer,
      activities: activities.join(",")
    };
    lastSubmission = payload;
    try {
      const result = await jsonp(payload);
      if (!result || !result.ok) {
        if (result && result.code === "DUPLICATE") {
          $("thanks-title").innerHTML = "Ja tenim<br>la teva resposta!";
          $("thanks-copy").textContent = "Aquest número de soci ja ha participat. Moltes gràcies!";
          showScreen("screen-thanks");
          return;
        }
        throw new Error((result && result.message) || "No s'ha pogut registrar la resposta.");
      }
      $("thanks-title").innerHTML = "Moltes gràcies<br>per participar!";
      $("thanks-copy").textContent = answer === "no"
        ? "Gràcies per fer-nos saber la teva opinió."
        : "La teva opinió ens ajuda a preparar millor el nou horari.";
      showScreen("screen-thanks");
    } catch (error) {
      $("fatal-message").textContent = error.message || "Hi ha hagut un problema. Torna-ho a provar.";
      showScreen("screen-error");
    } finally {
      button.classList.remove("loading");
      button.disabled = false;
    }
  }

  $("member-form").addEventListener("submit", startSurvey);
  $("answer-yes").addEventListener("click", () => { selectedActivities.clear(); renderActivities(); showScreen("screen-activities"); });
  $("answer-no").addEventListener("click", () => sendVote("no", []));
  $("submit-vote").addEventListener("click", () => {
    if (selectedActivities.size) sendVote("yes", [...selectedActivities]);
  });
  document.querySelectorAll("[data-back]").forEach(button => button.addEventListener("click", () => showScreen(button.dataset.back)));
  $("retry-button").addEventListener("click", () => {
    if (!lastSubmission) { showScreen("screen-id"); return; }
    sendVote(lastSubmission.answer, lastSubmission.activities ? lastSubmission.activities.split(",").filter(Boolean) : []);
  });
  renderActivities();
})();
