#!/usr/bin/env node
/**
 * A STUDIO ÉLES ELLENŐRZÉSE — egy parancs, nyolc állítás, nevesített bukás.
 *
 * ```bash
 * STUDIO_ELO_URL=https://studio.valami.hu STUDIO_ELO_PUBLIC_URL=https://www.valami.hu npm run check:studio-elo
 * ```
 *
 * Az alapértékek (`studio.example.com`, `www.example.com`) csak helykitöltők: kézi futtatáskor
 * mindkét címet meg kell adni.
 *
 * ## Bérlő-paraméterek (S6) — `hosted-tenants` 6.5b
 *
 * A mag nem tudja, melyik cikkeknek kell élniük egy bérlőn, és hány URL-t sorol a sitemapje:
 * `STUDIO_ELO_CIKKEK` (vesszős slug-lista; üres ⇒ a cikk-rész kimarad, `INFO` sorral) és
 * `STUDIO_ELO_SITEMAP_MIN` (pozitív egész, alap 100; érvénytelen ⇒ `ERROR S6`). Az értelmezés
 * a `check-studio-elo-beallitas.mjs`-ben, a tesztje mellette.
 *
 * ## ⚠ MIÉRT NEM RÉSZE A `npm run check`-nek
 *
 * Hálózatot üt, tehát offline pirosra váltana, és a `check` lánc minden kapuja
 * determinisztikus. Ez MÉRÉS, nem kapu — külön hívandó.
 *
 * ## ⚠⚠ A KÉT ÁLLÍTÁS, AMI NÉLKÜL EZ NEM ÉRNE SEMMIT
 *
 * 1. **S5 — a HATÓKÖR.** Nem elég, hogy a Studio KINYÍLT a deven: azt is mérni kell,
 *    hogy a `www`-n NEM nyílt ki. Egy „Production and Preview" hatókörű
 *    `STUDIO_ENABLED` mindkettőn nyit, és a dev-ellenőrzés ettől még ZÖLD lenne.
 *    Ez a szkript egyetlen olyan állítása, ami a SIKER esetén is tud bukni.
 *
 * 2. **A KONTROLL-ÖSSZEHASONLÍTÁS.** Egy kikapcsolt Studio útjának
 *    megkülönböztethetetlennek kell lennie egy NEM LÉTEZŐ úttól — nem elég, hogy 404.
 *    Ezért minden Studio-utat egy `/api/nemletezik/` kontrollhoz mérünk, MIND A HAT
 *    metóduson. Egyetlen URL egyetlen metódusa nem mond semmit.
 *
 * ## ⚠ A bukás a KONKRÉT állítást nevezi meg (`ERROR S<n>`), nem csak a kilépési kódot
 *
 * `.claude/rules/mutation-proof.md`: egy `exit != 0`-ra épülő bizonyítás annyit mond,
 * hogy „valami elromlott" — azt nem, hogy amit mérni akartál, az mér.
 */
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import { s6Beallitas } from './check-studio-elo-beallitas.mjs';

const DEV = (process.env.STUDIO_ELO_URL ?? 'https://studio.example.com').replace(/\/+$/, '');
const WWW = (process.env.STUDIO_ELO_PUBLIC_URL ?? 'https://www.example.com').replace(/\/+$/, '');
/** A publikus hosztot kiszolgáló ÁG — az S5 hamis-biztonság őre ezt nézi meg. */
const PUBLIC_REF = process.env.STUDIO_ELO_PUBLIC_REF ?? 'origin/master';
const METODUSOK = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const STUDIO_API = [
  '/api/studio/mcp/',
  '/api/studio/belepes/',
  '/api/studio/belepes/valto/',
  '/api/studio/oauth/authorize/',
  '/api/studio/oauth/token/',
];
/** Az S6 bérlő-paraméterei — a bérlő tartalma, nem a magé (6.5b). */
const S6 = s6Beallitas({
  cikkek: process.env.STUDIO_ELO_CIKKEK,
  sitemapMin: process.env.STUDIO_ELO_SITEMAP_MIN,
});
const CIKKEK = S6.cikkek;

let bukas = 0;
const log = (s) => process.stdout.write(`${s}\n`);

/** ⚠ `redirect: 'manual'` — a 308 MAGA a mérés, nem az, ahová vezet. */
async function statusz(url, metodus = 'GET', body) {
  try {
    const r = await fetch(url, {
      method: metodus,
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      body: metodus === 'GET' || metodus === 'OPTIONS' || metodus === 'DELETE' ? undefined : (body ?? '{}'),
    });
    return { kod: r.status, hova: r.headers.get('location') ?? '', valasz: r };
  } catch (hiba) {
    // ⚠ NEM némán: egy hálózati hiba nem „zöld", és nem is ugyanaz, mint egy 404.
    return { kod: 0, hova: '', hiba: String(hiba?.message ?? hiba) };
  }
}

/** Egy út UJJLENYOMATA mind a hat metóduson — ez a kontroll-összehasonlítás egysége. */
async function ujjlenyomat(base, ut) {
  const darabok = [];
  for (const m of METODUSOK) darabok.push(`${m}=${(await statusz(base + ut, m)).kod}`);
  return darabok.join(' ');
}

function all(n, cim, rendben, reszlet) {
  if (rendben) {
    log(`  ✅ S${n} — ${cim}`);
    if (reszlet) log(`        ${reszlet}`);
  } else {
    bukas += 1;
    log(`  ❌ ERROR S${n} — ${cim}`);
    if (reszlet) log(`        ${reszlet}`);
  }
}

log(`[check:studio-elo] dev = ${DEV} · publikus = ${WWW}`);
log(`[check:studio-elo] mérve ${new Date().toISOString()}`);
log('');

/* ═══ S1 — A KAPU ═══════════════════════════════════════════════════════════
 * A három válasz HÁROM KÜLÖN OKOT jelent, és ezt ki is mondjuk. Egy „nem 308"
 * üzenet itt használhatatlan volna: a 404 és az 503 más-más beállítást hibáztat. */
log('S1 · a kapu a deven');
{
  const { kod, hova, hiba } = await statusz(`${DEV}/studio/`);
  const jo = kod === 307 || kod === 308;
  let miert;
  if (hiba) miert = `hálózati hiba: ${hiba}`;
  else if (kod === 404) miert = 'a STUDIO_ENABLED nem pontosan `true` — VAGY a deployment nem ezt a hosztot szolgálja ki. Ellenőrizd, hogy a Preview-változó a `dev` ÁGRA szól, és hogy a legutóbbi `dev` ági deployment fut';
  else if (kod === 503) miert = 'a STUDIO_SESSION_SECRET hiányzik vagy üres (a törzs megmondja)';
  else if (jo) miert = `→ ${hova || '(nincs Location)'} — a kapu NYITVA, és nincs munkamenet`;
  else miert = `váratlan státusz: ${kod}`;
  all(1, `GET /studio/ → ${kod}`, jo, miert);
}

/* ═══ S2 — A BELÉPŐ LAP ════════════════════════════════════════════════════ */
log('');
log('S2 · a belépő lap');
{
  const { kod } = await statusz(`${DEV}/studio/belepes/`);
  all(2, `GET /studio/belepes/ → ${kod}`, kod === 200, kod === 404 ? 'a kapu zárva (l. S1)' : undefined);
}

/* ═══ S3 — A BELÉPÉS-KÉRÉS ÉS AZ ENUMERÁCIÓ ════════════════════════════════
 * ⚠ A 204 önmagában kevés: az ÁLLÍTÁS az, hogy LÉTEZŐ és NEM LÉTEZŐ címre UGYANAZ.
 * Egy egycímes próba pont azt nem mérné, amiért a végpont így épült. */
log('');
log('S3 · a belépés-kérés — és hogy nem árulja el, ki szerkesztő');
{
  const a = await statusz(`${DEV}/api/studio/belepes/`, 'POST', '{"email":"nincs-ilyen-cim@example.invalid"}');
  const b = await statusz(`${DEV}/api/studio/belepes/`, 'POST', '{"email":"masik-nincs-ilyen@example.invalid"}');
  all(
    3,
    `POST /api/studio/belepes/ → ${a.kod} és ${b.kod}`,
    a.kod === 204 && b.kod === 204,
    a.kod === 204 && b.kod === 204
      ? 'két ismeretlen címre azonos válasz — ennyit tud ez a próba; a válaszidő-kiegyenlítést a login.ts selftestje méri'
      : a.kod === 500 || b.kod === 500
        ? '⚠ 500 — a leggyakoribb ok: az `editors.json` HIÁNYZIK a tárból. A szerkesztő-tár\n        ' +
          'fail-closed (`EditorStoreMissingError`): a hiány HIBA, nem üres lista, különben a\n        ' +
          '„nincs egyetlen admin sem" állapotra épülő bootstrap maga volna az önregisztráció.\n        ' +
          'Második jelölt: elgépelt `STUDIO_MAIL` vagy `STUDIO_LOGIN_THROTTLE` — mindkettő DOB.\n        ' +
          '⚠ A kettőt ez a próba NEM különbözteti meg; a függvény-napló igen.'
        : 'a 204 a várt válasz MINDEN címre. Eltérés ⇒ vagy a kapu zárva (l. S1), vagy a végpont különbséget tesz',
  );
}

/* ═══ S4 — A GÉPI AJTÓ ═════════════════════════════════════════════════════ */
log('');
log('S4 · a hitelesített MCP-ajtó válaszol, de nem enged be');
{
  const { kod } = await statusz(`${DEV}/api/studio/mcp/`, 'POST');
  all(
    4,
    `POST /api/studio/mcp/ → ${kod}`,
    kod === 401,
    kod === 404
      ? 'a kapu zárva (l. S1)'
      : kod === 200
        ? '⚠⚠ 200 AZONOSÍTÁS NÉLKÜL — ez szivárgás, azonnal nézd meg'
        : undefined,
  );
}

/* ═══ S5 — ⚠⚠ A HATÓKÖR ════════════════════════════════════════════════════
 * A lap legfontosabb állítása. L. a fejlécet. */
log('');
log('S5 · ⚠ HATÓKÖR — a Studio NE legyen nyitva a publikus hoszton');
{
  const kontroll = await ujjlenyomat(WWW, '/api/nemletezik/');
  const { kod } = await statusz(`${WWW}/studio/`);
  const eltero = [];
  for (const ut of STUDIO_API) {
    const sor = await ujjlenyomat(WWW, ut);
    if (sor !== kontroll) eltero.push(`${ut} :: ${sor}`);
  }
  /* ⚠⚠ A HAMIS BIZTONSÁG ŐRE — mérve 2026-09-25, és ez a szkript legfontosabb ága.
   *
   * Az S5 zöld lehet KÉT OKBÓL, és a kettő NEM ugyanaz:
   *   (a) a `STUDIO_ENABLED` nincs a publikus környezetre állítva  ← ezt hisszük
   *   (b) a publikus ág BUILD-je nem is TARTALMAZZA a Studio kódját ← ez is 404
   *
   * Mérve 2026-09-25: a `master` NULLA Studio-route-ot tartalmaz (a `dev` kilencet),
   * tehát az S5 (b) miatt zöld. Ugyanaznap a `STUDIO_ENABLED` „Production and Preview"
   * hatókörű VOLT — egy master fast-forward így AZONNAL kinyitotta volna a publikus
   * Studiót. (Azóta Preview-ra szűkítve, mérve a dashboardon.)
   *
   * ⚠ A szkript a hatókört NEM látja, és ezért nem is állít róla semmit: csak azt mondja
   * ki, hogy a zöldje (b)-ből jön, tehát a flagről nem bizonyíték. Egy állítás, ami
   * többet állít, mint amit mér, ugyanaz a hiba más alakban.
   *
   * Ezt kívülről egyetlen HTTP-kérés sem különbözteti meg — épp ez a 404 célja. A
   * diszkriminátor a FÁBAN van, ezért ott mérjük. */
  let ora = '';
  try {
    const fa = execFileSync('git', ['ls-tree', '-r', '--name-only', PUBLIC_REF], { encoding: 'utf8' });
    const studioUtak = fa.split('\n').filter((l) => /app\/api\/studio|\(studio\)/.test(l)).length;
    if (studioUtak === 0) {
      ora =
        `\n        ⚠⚠ EZ A ZÖLD NEM A FLAG ÁLLAPOTÁRÓL SZÓL. A(z) ${PUBLIC_REF} NULLA Studio-route-ot ` +
        'tartalmaz,\n        tehát a 404 onnan jön, hogy a KÓD nincs ott. Hogy a STUDIO_ENABLED ki van-e ' +
        'kapcsolva\n        a publikus környezetre, ez a próba NEM tudja megmondani — kívülről egyetlen ' +
        'kérés sem\n        különbözteti meg a kettőt, és épp ez a 404 célja.' +
        '\n        ⇒ A kiadás ELŐTT nézd meg a dashboardon, hogy a STUDIO_ENABLED hatóköre NEM ' +
        'Production.\n          Ha mégis az, a master fast-forward pillanatában kinyílik a publikus Studio.';
    }
  } catch (hiba) {
    ora = `\n        ⚠ a ${PUBLIC_REF} fáját nem tudtam megnézni (${String(hiba?.message ?? hiba).split('\n')[0]}) — az őr NEM futott le.`;
  }

  all(
    5,
    `${WWW}/studio/ → ${kod} · a Studio API-felülete ${eltero.length === 0 ? 'megkülönböztethetetlen a nem létezőtől' : `ELTÉR ${eltero.length} úton`}`,
    kod === 404 && eltero.length === 0,
    eltero.length > 0
      ? `kontroll: ${kontroll}\n        ${eltero.join('\n        ')}\n        ⚠⚠ A STUDIO_ENABLED valószínűleg „Production and Preview" hatókörű. Vedd le a Productionről.`
      : `kontroll: ${kontroll}${ora}`,
  );
}

/* ═══ S6 — A PUBLIKUS LAP NEM SÉRÜLT ═══════════════════════════════════════
 * ⚠ Ez nem díszlet: 2026-09-25 éjjel egy deploy-sorrend HAT lapot vitt 404-be,
 * miközben minden más zöld volt. Egy „a Studio nyitva" mérés ezt nem fogta volna meg. */
log('');
log('S6 · a publikus dev nem sérült');
for (const sor of S6.info) log(`  INFO S6 — ${sor}`);
{
  const fo = await statusz(`${DEV}/`);
  const cikkKodok = [];
  for (const s of CIKKEK) cikkKodok.push((await statusz(`${DEV}/articles/${s}.html`)).kod);
  const rosszCikk = cikkKodok.filter((k) => k !== 200).length;

  // ⚠ Up to three reads, 5 s apart, and the status is named. Measured 2026-11-06 (v0.10.6 rollout, a test tenant): right
  // after Vercel reported the deployment ready, this read gave 0 URLs, and a minute later 9 — with no status in the
  // message, a cold start and a broken sitemap looked the same. A sitemap still empty after three reads stays red.
  let locCount = 0;
  let sitemapKod = 'hiba';
  for (let proba = 0; proba < 3; proba += 1) {
    if (proba > 0) await new Promise((r) => setTimeout(r, 5_000));
    try {
      const v = await fetch(`${DEV}/sitemap.xml`);
      sitemapKod = String(v.status);
      locCount = ((await v.text()).match(/<loc>/g) ?? []).length;
    } catch (err) {
      sitemapKod = `hiba (${err instanceof Error ? err.name : 'ismeretlen'})`;
      locCount = 0;
    }
    if (sitemapKod === '200' && locCount > 0) break;
  }
  const llms = await statusz(`${DEV}/llms.txt`);

  const sitemapRendben = S6.sitemapMin !== null && locCount >= S6.sitemapMin;
  const reszletek = [...S6.hibak];
  if (rosszCikk > 0)
    reszletek.push('⚠⚠ Cikk 404 ⇒ a TÁR és a KÓD sorrendje. A build-időben article-mentes tárat látott build nem hozható helyre webhookkal — ÚJRAÉPÍTÉS kell.');
  if (S6.sitemapMin !== null && !sitemapRendben)
    reszletek.push(`a sitemap ${locCount} URL-t sorol, a minimum ${S6.sitemapMin} (STUDIO_ELO_SITEMAP_MIN)`);
  all(
    6,
    `/ → ${fo.kod} · cikkek ${CIKKEK.length - rosszCikk}/${CIKKEK.length} · sitemap ${locCount} URL (HTTP ${sitemapKod}) · llms.txt → ${llms.kod}`,
    S6.hibak.length === 0 && fo.kod === 200 && rosszCikk === 0 && sitemapRendben && llms.kod === 200,
    reszletek.length > 0 ? reszletek.join('\n        ') : undefined,
  );
}

/* ═══ S7 — A REVALIDÁCIÓS WEBHOOK TITKA LÉTEZIK ════════════════════════════
 * ⚠ A 401 A MÉRÉS, nem a 200. A tar-webhook.ts 401-et (`missing-signature`) élesen
 * elválaszt az 500-tól (`missing-secret`) — tehát a 401 a titok LÉTÉT bizonyítja.
 * ⚠ Amit NEM bizonyít: a hívásszámot. Az a függvény-naplóból olvasható. */
log('');
log('S7 · a revalidációs webhook titka a deploymenten');
{
  const { kod } = await statusz(`${DEV}/api/cms/revalidate/`, 'POST');
  all(
    7,
    `POST /api/cms/revalidate/ (aláírás nélkül) → ${kod}`,
    kod === 401,
    kod === 500 ? 'a STUDIO_TAR_WEBHOOK_SECRET HIÁNYZIK a deploymentről' : undefined,
  );
}

/* ═══ S8 — A JELSZAVAS BELÉPÉS ÉS AZ ENUMERÁCIÓ ════════════════════════════
 * `studio-password-login` 5.3. A server actiont JS NÉLKÜL hívjuk, ahogy egy hidratálatlan
 * böngésző: a lap `$ACTION_ID_…` mezőjével, multipart POST-tal. A válasz egy 303 a belépő
 * lapra, EGY kóddal.
 * ⚠ Az állítás az, hogy egy LÉTEZŐ cím rossz jelszóval és egy NEM LÉTEZŐ cím UGYANAZT
 * kapja. Létező címet a szkript nem ismer: `STUDIO_ELO_JELSZO_EMAIL`-lel adható meg. Nélküle
 * két ismeretlen címet hasonlít — és ezt KIMONDJA, mert az kevesebbet bizonyít.
 * ⚠ Minden futás címenként EGY kísérletet fogyaszt a fékből (5 / 300 s). */
log('');
log('S8 · a jelszavas belépés — és hogy nem árulja el, ki szerkesztő');
{
  const lap = await statusz(`${DEV}/studio/belepes/`);
  const html = lap.valasz ? await lap.valasz.text() : '';
  const actionMezo = /name="(\$ACTION_ID_[0-9a-f]+)"/.exec(html)?.[1];
  if (actionMezo === undefined) {
    all(
      8,
      'a belépő lapon NINCS jelszavas űrlap (server action mező)',
      false,
      lap.kod === 200
        ? 'a deployment a jelszavas út ELŐTTI kódot futtatja — vagy a lap szerkezete változott'
        : `a belépő lap maga sem töltődik (${lap.kod}) — l. S2`,
    );
  } else {
    const ismert = process.env.STUDIO_ELO_JELSZO_EMAIL?.trim();
    const probak = [ismert || 'jelszo-nincs-ilyen@example.invalid', 'jelszo-masik-nincs@example.invalid'];
    const valaszok = [];
    for (const email of probak) {
      const form = new FormData();
      form.set(actionMezo, '');
      form.set('email', email);
      form.set('jelszo', 'biztosan-rossz-jelszo-S8');
      try {
        const r = await fetch(`${DEV}/studio/belepes/`, { method: 'POST', body: form, redirect: 'manual' });
        valaszok.push({ kod: r.status, hova: r.headers.get('location') ?? '' });
      } catch (hiba) {
        valaszok.push({ kod: 0, hova: `hálózati hiba: ${hiba?.message ?? hiba}` });
      }
    }
    const [a, b] = valaszok;
    const kodja = (h) => {
      try {
        const u = new URL(h, DEV);
        return [...u.searchParams.keys()].join(',') === 'hiba' ? u.searchParams.get('hiba') : `(más paraméter: ${u.search})`;
      } catch {
        return '(értelmezhetetlen Location)';
      }
    };
    const jo = a.kod === 303 && b.kod === 303 && a.hova === b.hova && kodja(a.hova) === 'nincs-belepes';
    all(
      8,
      `jelszavas POST → ${a.kod} ${a.hova || '(nincs Location)'} · ${b.kod} ${b.hova || '(nincs Location)'}`,
      jo,
      !jo
        ? 'a várt: mindkettőre 303, UGYANAZ a Location, egyetlen `hiba=nincs-belepes` paraméterrel. ' +
            'Eltérés ⇒ a végpont különbséget tesz a címek között, vagy szabad szöveg került az URL-be'
        : ismert
          ? 'LÉTEZŐ cím rossz jelszóval = ismeretlen cím — a válaszidőt a jelszavas-belepes selftest méri'
          : '⚠ két ISMERETLEN címre azonos válasz — ennyit tud ez a próba. Létező címmel: STUDIO_ELO_JELSZO_EMAIL=…',
    );
  }
}

log('');
if (bukas === 0) {
  log('[check:studio-elo] ✅ mind a 8 állítás áll.');
  process.exit(0);
}
log(`[check:studio-elo] ❌ ${bukas} állítás bukott — a nevük fent, ERROR S<n> alakban.`);
process.exit(1);
