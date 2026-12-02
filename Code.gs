
/**
 * CEM CAN DELFÍ — Sistema d'enquestes
 * Versió 3: vot modificable + panell privat de direcció.
 */

const SETTINGS = {
  MEMBERS_SHEET: "Socis",
  VOTES_SHEET: "Vots"
};

/**
 * PREPARACIÓ INICIAL
 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let members = ss.getSheetByName(SETTINGS.MEMBERS_SHEET);
  if (!members) {
    members = ss.insertSheet(SETTINGS.MEMBERS_SHEET);
    members.getRange(1, 1).setValue("Número de soci");
    members.setFrozenRows(1);
  }

  let votes = ss.getSheetByName(SETTINGS.VOTES_SHEET);
  if (!votes) {
    votes = ss.insertSheet(SETTINGS.VOTES_SHEET);
  }

  if (votes.getLastRow() === 0) {
    votes.appendRow([
      "Data i hora",
      "Identificador anonimitzat",
      "Resposta",
      "Activitats"
    ]);
    votes.setFrozenRows(1);
  }

  votes.getRange("A:A").setNumberFormat("dd/MM/yyyy HH:mm:ss");
  votes.autoResizeColumns(1, 4);

  SpreadsheetApp.flush();
}

/**
 * PUNT D'ENTRADA DE L'APLICACIÓ
 */
function doGet(e) {
  const callback = String(
    (e && e.parameter && e.parameter.callback) || ""
  );

  if (!/^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
    return ContentService
      .createTextOutput("Invalid callback")
      .setMimeType(ContentService.MimeType.TEXT);
  }

  let result;

  try {
    const p = (e && e.parameter) || {};

    if (p.action === "lookup") {
      result = findVote_(p.member);

    } else if (p.action === "vote") {
      result = registerVote_(p);

    } else if (p.action === "adminChallenge") {
      result = createAdminChallenge_();

    } else if (p.action === "adminResults") {
      result = getAdminResults_(p);

    } else {
      throw new Error("Acció no vàlida.");
    }

  } catch (err) {
    result = {
      ok: false,
      code: "ERROR",
      message: "No s'ha pogut processar la sol·licitud. Torna-ho a provar."
    };
  }

  return ContentService
    .createTextOutput(callback + "(" + JSON.stringify(result) + ");")
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

/**
 * RECUPERA LA RESPOSTA ANTERIOR D'UN PARTICIPANT
 */
function findVote_(memberHash) {
  if (!/^[a-f0-9]{64}$/.test(String(memberHash || ""))) {
    return {
      ok: false,
      code: "INVALID",
      message: "Identificador no vàlid."
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const votes = ss.getSheetByName(SETTINGS.VOTES_SHEET);

    if (!votes || votes.getLastRow() < 2) {
      return { ok: true, found: false };
    }

    const data = votes.getRange(
      2, 2, votes.getLastRow() - 1, 3
    ).getValues();

    for (let i = 0; i < data.length; i++) {
      if (data[i][0] === memberHash) {
        const answer = data[i][1] === "Sí" ? "yes" : "no";

        const activities = data[i][2]
          ? String(data[i][2]).split(",").map(v => v.trim()).filter(Boolean)
          : [];

        return {
          ok: true,
          found: true,
          answer: answer,
          activities: activities
        };
      }
    }

    return { ok: true, found: false };

  } finally {
    lock.releaseLock();
  }
}

/**
 * REGISTRA UNA RESPOSTA NOVA O MODIFICA L'ANTERIOR
 */
function registerVote_(p) {
  const memberHash = String(p.member || "").toLowerCase();
  const answer = String(p.answer || "");
  const activities = String(p.activities || "")
    .split(",")
    .map(v => v.trim())
    .filter(Boolean);

  if (!/^[a-f0-9]{64}$/.test(memberHash)) {
    return {
      ok: false,
      code: "INVALID",
      message: "Identificador no vàlid."
    };
  }

  if (answer !== "yes" && answer !== "no") {
    return {
      ok: false,
      code: "INVALID",
      message: "Resposta no vàlida."
    };
  }

  if (answer === "no" && activities.length !== 0) {
    return {
      ok: false,
      code: "INVALID",
      message: "Resposta no vàlida."
    };
  }

  if (answer === "yes" && (activities.length === 0 || activities.length > 20)) {
    return {
      ok: false,
      code: "INVALID",
      message: "Selecciona com a mínim una activitat."
    };
  }

  const allowed = getAllowedActivities_();

  if (activities.some(id => !allowed.has(id))) {
    return {
      ok: false,
      code: "INVALID",
      message: "Hi ha una activitat no vàlida."
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const votes = ss.getSheetByName(SETTINGS.VOTES_SHEET);

    if (!votes) {
      throw new Error("Cal executar setup().");
    }

    const lastRow = votes.getLastRow();
    const now = new Date();

    const response = [
      now,
      memberHash,
      answer === "yes" ? "Sí" : "No",
      activities.join(", ")
    ];

    if (lastRow >= 2) {
      const existing = votes.getRange(
        2, 2, lastRow - 1, 1
      ).getValues().flat();

      const existingIndex = existing.indexOf(memberHash);

      if (existingIndex !== -1) {
        const row = existingIndex + 2;
        votes.getRange(row, 1, 1, 4).setValues([response]);

        return {
          ok: true,
          updated: true
        };
      }
    }

    votes.appendRow(response);

    return {
      ok: true,
      updated: false
    };

  } finally {
    lock.releaseLock();
  }
}

/**
 * ACTIVITATS PERMESES
 */
function getAllowedActivities_() {
  return new Set([
    "bodypump",
    "bodycombat",
    "bodybalance",
    "cycling",
    "shbam",
    "pilates",
    "spinning",
    "tonificacio",
    "estiraments",
    "gac",
    "funcional",
    "ioga"
  ]);
}

/**
 * GENERACIÓ D'IDENTIFICADORS
 */
function sha256_(value) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    value,
    Utilities.Charset.UTF_8
  );

  return bytes.map(b =>
    (b < 0 ? b + 256 : b)
      .toString(16)
      .padStart(2, "0")
  ).join("");
}

/**
 * REPTE TEMPORAL PER A L'ACCÉS DE DIRECCIÓ
 */
function createAdminChallenge_() {
  const nonce = Utilities.getUuid().replace(/-/g, "") +
                Utilities.getUuid().replace(/-/g, "");

  CacheService.getScriptCache().put(
    "admin_nonce_" + nonce,
    "valid",
    300
  );

  return {
    ok: true,
    nonce: nonce
  };
}

/**
 * VALIDACIÓ DE LA CONTRASENYA I ACCÉS ALS RESULTATS
 */
function getAdminResults_(p) {
  const nonce = String(p.nonce || "");
  const proof = String(p.proof || "");

  if (!/^[a-f0-9]{64}$/.test(nonce) ||
      !/^[a-f0-9]{64}$/.test(proof)) {
    return {
      ok: false,
      code: "AUTH",
      message: "Accés no autoritzat."
    };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const cache = CacheService.getScriptCache();
    const cacheKey = "admin_nonce_" + nonce;

    if (cache.get(cacheKey) !== "valid") {
      return {
        ok: false,
        code: "AUTH",
        message: "La sessió ha caducat. Torna-ho a provar."
      };
    }

    // Cada repte només es pot utilitzar una vegada.
    cache.remove(cacheKey);

    const password = PropertiesService
      .getScriptProperties()
      .getProperty("ADMIN_PASSWORD");

    if (!password) {
      throw new Error("No s'ha configurat la contrasenya.");
    }

    const expectedProof = sha256_(password + ":" + nonce);

    if (proof !== expectedProof) {
      return {
        ok: false,
        code: "AUTH",
        message: "Contrasenya incorrecta."
      };
    }

  } finally {
    lock.releaseLock();
  }

  return calculateAdminResults_();
}

/**
 * CALCULA ELS RESULTATS AGREGATS
 * No retorna correus ni identificadors personals.
 */
function calculateAdminResults_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const votes = ss.getSheetByName(SETTINGS.VOTES_SHEET);

  const activityNames = {
    bodypump: "BodyPump",
    bodycombat: "BodyCombat",
    bodybalance: "BodyBalance",
    cycling: "Cycling",
    shbam: "Sh’Bam / Dance",
    pilates: "Pilates",
    spinning: "Espíning",
    tonificacio: "Tonificació",
    estiraments: "Estiraments",
    gac: "GAC",
    funcional: "Funcional",
    ioga: "Ioga"
  };

  const activityCounts = {};

  Object.keys(activityNames).forEach(id => {
    activityCounts[id] = 0;
  });

  let yes = 0;
  let no = 0;

  if (votes && votes.getLastRow() >= 2) {
    const data = votes.getRange(
      2, 3, votes.getLastRow() - 1, 2
    ).getValues();

    data.forEach(row => {
      const answer = String(row[0] || "");

      if (answer === "Sí") {
        yes++;

        const activities = String(row[1] || "")
          .split(",")
          .map(v => v.trim())
          .filter(Boolean);

        activities.forEach(id => {
          if (Object.prototype.hasOwnProperty.call(activityCounts, id)) {
            activityCounts[id]++;
          }
        });

      } else if (answer === "No") {
        no++;
      }
    });
  }

  const activities = Object.keys(activityNames).map(id => ({
    id: id,
    name: activityNames[id],
    votes: activityCounts[id],
    percentage: yes > 0
      ? Math.round(activityCounts[id] / yes * 100)
      : 0
  })).sort((a, b) => b.votes - a.votes);

  return {
    ok: true,
    total: yes + no,
    yes: yes,
    no: no,
    activities: activities
  };
}

/**
 * ESBORRAR RESPOSTES DE PROVA
 * Executar només quan vulguem netejar les proves.
 */
function clearTestVotes() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SETTINGS.VOTES_SHEET);

  if (sheet && sheet.getLastRow() > 1) {
    sheet.deleteRows(2, sheet.getLastRow() - 1);
  }
}
