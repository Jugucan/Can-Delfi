/**
 * CEM CAN DELFÍ — Google Apps Script
 *
 * Full de càlcul:
 *   Socis: columna A = número de soci (opcional però recomanat per validar)
 *   Vots: es crea automàticament amb setup()
 *
 * IMPORTANT:
 * - Executa setup() una vegada des de l'editor d'Apps Script.
 * - Desplega com a aplicació web: Executar com TU; accés Qualsevol.
 * - Copia l'URL /exec a config.js.
 * - No comparteixis el full de càlcul públicament.
 */

const SETTINGS = {
  MEMBERS_SHEET: "Socis",
  VOTES_SHEET: "Vots",
  REQUIRE_MEMBER_LIST: false, // Canvia a true quan hagis omplert "Socis".
  TOKEN_COLUMN: 1
};

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let members = ss.getSheetByName(SETTINGS.MEMBERS_SHEET);
  if (!members) {
    members = ss.insertSheet(SETTINGS.MEMBERS_SHEET);
    members.getRange(1, 1).setValue("Número de soci");
    members.setFrozenRows(1);
  }
  let votes = ss.getSheetByName(SETTINGS.VOTES_SHEET);
  if (!votes) votes = ss.insertSheet(SETTINGS.VOTES_SHEET);
  if (votes.getLastRow() === 0) {
    votes.appendRow(["Data i hora", "Identificador anonimitzat", "Resposta", "Activitats"]);
    votes.setFrozenRows(1);
  }
  votes.getRange("A:A").setNumberFormat("dd/MM/yyyy HH:mm:ss");
  votes.autoResizeColumns(1, 4);
  SpreadsheetApp.flush();
}

function doGet(e) {
  const callback = String((e && e.parameter && e.parameter.callback) || "");
  if (!/^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
    return ContentService.createTextOutput("Invalid callback").setMimeType(ContentService.MimeType.TEXT);
  }

  let result;
  try {
    const p = (e && e.parameter) || {};
    if (p.action !== "vote") throw new Error("Acció no vàlida.");
    result = registerVote_(p);
  } catch (err) {
    result = { ok: false, code: "ERROR", message: "No s'ha pogut processar la resposta. Torna-ho a provar." };
  }

  const output = callback + "(" + JSON.stringify(result) + ");";
  return ContentService.createTextOutput(output).setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function registerVote_(p) {
  const memberHash = String(p.member || "").toLowerCase();
  const answer = String(p.answer || "");
  const activities = String(p.activities || "").split(",").filter(Boolean);

  if (!/^[a-f0-9]{64}$/.test(memberHash)) {
    return { ok: false, code: "INVALID", message: "Identificador no vàlid." };
  }
  if (answer !== "yes" && answer !== "no") {
    return { ok: false, code: "INVALID", message: "Resposta no vàlida." };
  }
  if (answer === "no" && activities.length !== 0) {
    return { ok: false, code: "INVALID", message: "Resposta no vàlida." };
  }
  if (answer === "yes" && (activities.length === 0 || activities.length > 20)) {
    return { ok: false, code: "INVALID", message: "Selecciona com a mínim una activitat." };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const votes = ss.getSheetByName(SETTINGS.VOTES_SHEET);
    if (!votes) throw new Error("Cal executar setup().");

    // Comprovació opcional contra el llistat oficial de socis.
    if (SETTINGS.REQUIRE_MEMBER_LIST) {
      const members = ss.getSheetByName(SETTINGS.MEMBERS_SHEET);
      if (!members || members.getLastRow() < 2) {
        return { ok: false, code: "ERROR", message: "El llistat de socis encara no està preparat." };
      }
      const knownHashes = members.getRange(2, 1, members.getLastRow() - 1, 1)
        .getDisplayValues().flat()
        .map(v => normalizeMember_(v))
        .filter(Boolean)
        .map(v => sha256_(v));
      if (!knownHashes.includes(memberHash)) {
        return { ok: false, code: "INVALID_MEMBER", message: "No hem reconegut aquest número de soci. Consulta recepció." };
      }
    }

    // Revisa duplicats sota bloqueig per evitar dos enviaments simultanis.
    const lastRow = votes.getLastRow();
    if (lastRow >= 2) {
      const existing = votes.getRange(2, 2, lastRow - 1, 1).getValues().flat();
      if (existing.includes(memberHash)) {
        return { ok: false, code: "DUPLICATE", message: "Aquest número de soci ja ha participat." };
      }
    }

    const allowed = getAllowedActivities_();
    const invalid = activities.some(id => !allowed.has(id));
    if (invalid) return { ok: false, code: "INVALID", message: "Hi ha una activitat no vàlida." };

    votes.appendRow([new Date(), memberHash, answer === "yes" ? "Sí" : "No", activities.join(", ")]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function getAllowedActivities_() {
  // Els identificadors han de coincidir amb config.js.
  return new Set([
    "bodypump", "bodycombat", "bodybalance", "cycling", "shbam", "pilates",
    "spinning", "tonificacio", "estiraments", "gac", "funcional", "ioga"
  ]);
}

function normalizeMember_(value) {
  return String(value || "").trim().replace(/\s+/g, "").toUpperCase();
}

function sha256_(value) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
  return bytes.map(b => (b < 0 ? b + 256 : b).toString(16).padStart(2, "0")).join("");
}

/** Opcional: esborra només les respostes de prova. Executa-ho abans de l'enquesta real. */
function clearTestVotes() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SETTINGS.VOTES_SHEET);
  if (sheet && sheet.getLastRow() > 1) {
    sheet.deleteRows(2, sheet.getLastRow() - 1);
  }
}
