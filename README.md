# Enquesta CEM Can Delfí — primera versió

Aplicació web mòbil amb estil neomòrfic blanc/gris i accent vermell. Backend lleuger amb Google Apps Script i Google Sheets.

## Què inclou aquesta versió

- Pantalla inicial amb número de soci.
- Pregunta de si vindria a les 7:00 h.
- Si respon que no, registra la resposta i acaba.
- Si respon que sí, pot seleccionar diverses activitats.
- Registre de vot únic per identificador de soci.
- Identificador enviat al servidor com a hash SHA-256 (el número escrit no es desa al full).
- Full `Vots` amb data, hash, resposta i activitats.
- Llistat opcional de socis per validar que el número existeix.

> Aquesta és una base funcional per provar. Abans d'utilitzar-la amb socis reals, cal configurar i provar el full, el desplegament i el llistat de socis.

## 1. Crear el Google Sheets de proves

1. Crea un full de càlcul nou al teu Google Drive.
2. Ves a **Extensions → Apps Script**.
3. Esborra el contingut inicial i enganxa tot el fitxer `Code.gs`.
4. Desa el projecte.
5. Executa la funció `setup` des de l'editor i accepta els permisos.
6. Torna al full: s'hauran creat les pestanyes `Socis` i `Vots`.
7. Per a les proves, pots deixar `REQUIRE_MEMBER_LIST: false`. Això permet provar amb números inventats, però només evita que un mateix identificador torni a votar.
8. Abans de l'ús real, omple la columna A de `Socis` amb els números oficials i canvia `REQUIRE_MEMBER_LIST` a `true`.

## 2. Desplegar Google Apps Script

1. A Apps Script, prem **Desplega → Nova implementació**.
2. Selecciona tipus **Aplicació web**.
3. Executar com a: **Jo**.
4. Qui hi té accés: **Qualsevol**.
5. Desplega i copia l'URL que acaba en `/exec`.
6. Enganxa-la a `config.js`, a `GOOGLE_SCRIPT_URL`.

El desplegament públic és necessari perquè els socis puguin enviar el vot sense iniciar sessió a Google. Mantén el full de càlcul privat. Revisa les polítiques del centre abans d'introduir dades reals.

## 3. Publicar a Netlify

1. Puja `index.html`, `styles.css`, `config.js` i `app.js` a un repositori GitHub.
2. A Netlify, importa el repositori.
3. No cal cap build command. Directori de publicació: `.` (arrel).
4. Publica i obre l'URL de Netlify.
5. Prova un vot amb un número de prova i comprova que apareix a `Vots`.

## 4. Canviar del teu full al del gimnàs

Quan el centre aprovi l'enquesta:

1. Crea un Google Sheets nou al compte autoritzat del gimnàs.
2. Repeteix els passos 1 i 2 amb el nou full.
3. Omple `Socis` amb el llistat oficial i posa `REQUIRE_MEMBER_LIST: true`.
4. Desplega el nou Apps Script i copia la nova URL `/exec`.
5. Canvia només `GOOGLE_SCRIPT_URL` a `config.js` i publica els canvis a GitHub/Netlify.
6. Fes una votació de prova controlada i elimina-la abans d'obrir l'enquesta.

## 5. Notes importants abans de producció

- El codi del navegador calcula un hash SHA-256 del número de soci; el full desa el hash, no el número original. Això és pseudonimització, no anonimat absolut.
- Amb `REQUIRE_MEMBER_LIST: false`, qualsevol persona pot inventar-se un identificador; la protecció només impedeix reutilitzar el mateix identificador. Per a l'enquesta real, cal activar la validació contra el llistat oficial.
- L'endpoint utilitza JSONP/GET per evitar problemes CORS típics d'Apps Script des d'un web allotjat a Netlify. Per això el hash del soci i les dades de vot passen com a paràmetres de petició. No s'envia el número de soci en clar.
- No hi ha cap contrasenya d'administració ni dashboard personalitzat en aquesta primera entrega. El full privat és el panell inicial de resultats; es pot afegir un dashboard després.
- La validació de soci i la deduplicació es fan al servidor, amb bloqueig per evitar dos enviaments simultanis.
- No publiquis el full ni comparteixis l'URL d'edició del full. Només comparteix l'enllaç públic de l'enquesta.
- Apps Script i Google Sheets tenen quotes i límits propis que poden canviar segons el compte i les polítiques de Google. Per a 2.000 participacions, fes una prova de càrrega realista abans de distribuir el QR. No es pot prometre disponibilitat absoluta en un pla gratuït.
- Si el centre té un responsable de protecció de dades, valida amb ell el tractament del llistat de socis i la informació de privacitat abans del llançament.

## 6. Canviar activitats

Edita la llista `ACTIVITIES` de `config.js` i actualitza també els identificadors de `getAllowedActivities_()` a `Code.gs`. Els `id` han de coincidir exactament.

## 7. Reiniciar les proves

Executa `clearTestVotes()` des de l'editor d'Apps Script per eliminar les files de vot de prova (manté les capçaleres). No executis aquesta funció un cop comenci l'enquesta real.
