
(() => {
  const cfg = window.APP_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const screens = [
    "screen-id",
    "screen-interest",
    "screen-activities",
    "screen-thanks",
    "screen-error"
  ];

  let memberHash = "";
  let selectedActivities = new Set();
  let availableActivities = [];
  let lastSubmission = null;
  let previousVote = null;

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
      progress.style.width = "50%";
      label.textContent = "PAS 1 DE 2";
      value.textContent = "50%";
    } else if (id === "screen-activities") {
      progress.style.width = "100%";
      label.textContent = "PAS 2 DE 2";
      value.textContent = "100%";
    } else {
      progress.style.width = "100%";
      label.textContent = "FINALITZAT";
      value.textContent = "100%";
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

    return [...new Uint8Array(digest)]
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function normalizeEmail(value) {
    return value.trim().toLowerCase();
  }

  function renderActivities() {
    const grid = $("activity-grid");
    grid.innerHTML = "";

    availableActivities.forEach(activity => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "activity-card";

      const isSelected = selectedActivities.has(activity.id);

      if (isSelected) {
        button.classList.add("selected");
      }

      button.setAttribute("aria-pressed", String(isSelected));

      button.innerHTML = `
        <span class="selected-tick">✓</span>
        <span class="activity-name"></span>
      `;

      button.querySelector(".activity-name").textContent = activity.name;

      button.addEventListener("click", () => {
        if (selectedActivities.has(activity.id)) {
          selectedActivities.delete(activity.id);
        } else {
          selectedActivities.add(activity.id);
        }

        const selected = selectedActivities.has(activity.id);

        button.classList.toggle("selected", selected);
        button.setAttribute("aria-pressed", String(selected));

        updateActivitySelection();
      });

      grid.appendChild(button);
    });

    updateActivitySelection();
  }

  function updateActivitySelection() {
    const count = selectedActivities.size;

    $("submit-vote").disabled = count === 0;

    $("selection-hint").textContent = count
      ? `${count} activitat${count === 1 ? "" : "s"} seleccionada${count === 1 ? "" : "es"}.`
      : "Selecciona com a mínim una activitat.";
  }

  function jsonp(params) {
    return new Promise((resolve, reject) => {
      if (
        !cfg.GOOGLE_SCRIPT_URL ||
        cfg.GOOGLE_SCRIPT_URL.includes("ENGANXA_AQUI")
      ) {
        reject(new Error("Encara falta connectar el Google Apps Script. Consulta el fitxer README."));
        return;
      }

      const callbackName = "cdCallback_" + Math.random().toString(36).slice(2);
      const script = document.createElement("script");

      const timeout = setTimeout(
        () => finish(new Error("La connexió ha trigat massa. Torna-ho a provar.")),
        15000
      );

      function finish(error, data) {
        clearTimeout(timeout);
        delete window[callbackName];
        script.remove();

        if (error) reject(error);
        else resolve(data);
      }

      window[callbackName] = data => finish(null, data);

      const query = new URLSearchParams({
        ...params,
        callback: callbackName
      });

      script.src = `${cfg.GOOGLE_SCRIPT_URL}?${query.toString()}`;

      script.onerror = () => {
        finish(new Error("No hem pogut contactar amb el servei de votacions."));
      };

      document.body.appendChild(script);
    });
  }

  async function loadActivities() {
    const result = await jsonp({
      action: "activities"
    });

    if (!result || !result.ok || !Array.isArray(result.activities)) {
      throw new Error(
        (result && result.message) ||
        "No hem pogut carregar les activitats."
      );
    }

    availableActivities = result.activities.filter(activity =>
      activity &&
      typeof activity.id === "string" &&
      typeof activity.name === "string" &&
      activity.id.trim() &&
      activity.name.trim()
    );

    if (availableActivities.length === 0) {
      throw new Error("En aquests moments no hi ha activitats disponibles.");
    }
  }

  async function startSurvey(event) {
    event.preventDefault();

    $("id-error").textContent = "";

    const email = normalizeEmail($("member-id").value);

    if (!email) {
      $("id-error").textContent = "Introdueix el teu correu electrònic per continuar.";
      return;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(email) || email.length > 254) {
      $("id-error").textContent = "Comprova que el correu electrònic sigui correcte.";
      return;
    }

    const submitButton = $("member-form").querySelector('button[type="submit"]');
    submitButton.disabled = true;
    submitButton.classList.add("loading");

    try {
      memberHash = await sha256(email);

      // Carreguem les activitats actives des de Google Sheets.
      await loadActivities();

      // Comprovem si aquesta persona ja havia participat.
      const result = await jsonp({
        action: "lookup",
        member: memberHash
      });

      if (!result || !result.ok) {
        throw new Error(
          (result && result.message) ||
          "No hem pogut consultar la teva resposta."
        );
      }

      previousVote = result.found
        ? {
            answer: result.answer,
            activities: result.activities || []
          }
        : null;

      selectedActivities = new Set();

      if (previousVote) {
        showToast("Hem recuperat la teva resposta anterior.");
      }

      showScreen("screen-interest");

    } catch (error) {
      $("id-error").textContent =
        error.message || "Hi ha hagut un problema de connexió.";
    } finally {
      submitButton.disabled = false;
      submitButton.classList.remove("loading");
    }
  }

  async function sendVote(answer, activities) {
    const button = answer === "yes"
      ? $("submit-vote")
      : $("answer-no");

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
        throw new Error(
          (result && result.message) ||
          "No s'ha pogut registrar la resposta."
        );
      }

      const updated = result.updated === true;

      $("thanks-title").innerHTML = updated
        ? "Resposta<br>actualitzada!"
        : "Moltes gràcies<br>per participar!";

      $("thanks-copy").textContent = updated
        ? "Hem actualitzat la teva resposta correctament. Gràcies!"
        : answer === "no"
          ? "Gràcies per fer-nos saber la teva opinió."
          : "La teva opinió ens ajuda a preparar millor el nou horari.";

      showScreen("screen-thanks");

    } catch (error) {
      $("fatal-message").textContent =
        error.message || "Hi ha hagut un problema. Torna-ho a provar.";

      showScreen("screen-error");

    } finally {
      button.classList.remove("loading");
      button.disabled = false;
    }
  }

  $("member-form").addEventListener("submit", startSurvey);

  $("answer-yes").addEventListener("click", () => {
    // Recuperem només les activitats que continuen actives.
    if (previousVote && previousVote.answer === "yes") {
      const activeIds = new Set(availableActivities.map(activity => activity.id));

      selectedActivities = new Set(
        previousVote.activities.filter(id => activeIds.has(id))
      );
    } else {
      selectedActivities.clear();
    }

    renderActivities();
    showScreen("screen-activities");
  });

  $("answer-no").addEventListener("click", () => {
    sendVote("no", []);
  });

  $("submit-vote").addEventListener("click", () => {
    if (selectedActivities.size > 0) {
      sendVote("yes", [...selectedActivities]);
    }
  });

  document.querySelectorAll("[data-back]").forEach(button => {
    button.addEventListener("click", () => {
      showScreen(button.dataset.back);
    });
  });

  $("retry-button").addEventListener("click", () => {
    if (!lastSubmission) {
      showScreen("screen-id");
      return;
    }

    sendVote(
      lastSubmission.answer,
      lastSubmission.activities
        ? lastSubmission.activities.split(",").filter(Boolean)
        : []
    );
  });
})();
