/**
 * MUNKAMENET-SÜTI SÁVON KÍVÜL — egy TELEPÍTETT Studióhoz (pl. studio.example.com).
 *
 * ## Miért létezik ez, és meddig
 *
 * ⚠⚠ A belépési VÉGPONT ma nem él. A `belepes/page.tsx` ezt ki is mondja, és a fejléce
 * megnevezi az okot: a belépési művelet route handlert kíván, Node runtime-on, mert a
 * jelszó-hash `node:crypto`-t használ — a proxy viszont edge. Amíg az a route nincs meg,
 * a munkamenetet sávon kívül kell megnyitni.
 *
 * A `studio-dev.ts` ezt MEGTESZI, de csak a fejlesztői, eldobható tárhoz: saját titkot
 * és saját `editors.json`-t vet. Egy TELEPÍTETT példányhoz a titok NEM a miénk, és a
 * szerkesztő-rekord a tárban áll. Ez a script ezt a különbséget hidalja át: nem vet
 * semmit, csak aláír.
 *
 * ## Használat
 *
 *     STUDIO_SESSION_SECRET='<a telepítés titka>' \
 *     node --experimental-strip-types scripts/studio-session.ts <editorId> [óra]
 *
 * ⚠ A titok a TELEPÍTÉSÉ. Ha nem egyezik, a süti érvénytelen, és a Studio úgy viselkedik,
 * mintha nem is lennél belépve — nem hibaüzenettel, hanem átirányítással.
 * ⚠ Az `editorId` annak a rekordnak az `id`-ja, ami a tár `editors.json`-jában áll. Ha
 * nincs ott, az aláírás ATTÓL MÉG SIKERÜL: a token érvényes, csak nincs mögötte alany.
 * A szerver ilyenkor nem enged be. Az aláírás nem bizonyítja a rekord létét.
 */
import { signSession, SESSION_COOKIE } from '../src/lib/studio/session.ts';

const [, , editorId, oraRaw] = process.argv;
const titok = process.env.STUDIO_SESSION_SECRET?.trim();

if (titok === undefined || titok === '') {
  console.error('[studio-session] STUDIO_SESSION_SECRET kell — a TELEPÍTÉS titka, nem egy újonnan kitalált.');
  process.exit(1);
}
if (editorId === undefined || editorId.trim() === '') {
  console.error('[studio-session] az első argumentum az editorId (a tár editors.json-jából).');
  process.exit(1);
}

const ora = oraRaw === undefined ? 8 : Number(oraRaw);
if (!Number.isInteger(ora) || ora <= 0) {
  console.error(`[studio-session] az érvényesség pozitív egész óra kell legyen: ${oraRaw}`);
  process.exit(1);
}

const token = await signSession(
  {
    purpose: 'session',
    editorId: editorId.trim(),
    tokenVersion: 1,
    // Unix-MÁSODPERC, nem ezredmásodperc.
    expiresAt: Math.floor(Date.now() / 1000) + ora * 3600,
  },
  titok,
);

console.log('');
console.log(`  A süti ${ora} óráig érvényes. A CÉL LAPON, a böngésző konzoljában:`);
console.log('');
console.log(`     document.cookie = '${SESSION_COOKIE}=${token}; path=/; secure; samesite=lax'`);
console.log('');
console.log('  ⚠ A `__Host-` prefix miatt KÖTELEZŐ a `secure` és a `path=/`, és TILOS a `domain`.');
console.log('  ⚠ A süti arra a hosztra szól, amelyiken beírod. HTTPS kell — vagy localhost.');
console.log('  ⚠ A tokenVersion 1. Ha a szerkesztő rekordjában nem 1 áll, ez a süti érvénytelen:');
console.log('     a léptetés épp ezért létezik, és itt is hat.');
console.log('');
