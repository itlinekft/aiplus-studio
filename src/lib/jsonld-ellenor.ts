/**
 * THE STRUCTURED-DATA CHECK — `kereso-konzol` D9.
 *
 * A focused validator for the JSON-LD nodes the core emits: `Organization` (and `LocalBusiness`), `WebSite`,
 * `FAQPage`, `Article` and `Service`. It checks Google's required properties for each type's rich result (or, for
 * `Service`, which has none, schema.org's meaningful minimum), the value formats (absolute URLs, ISO 8601 dates,
 * `HH:MM` times, schema.org day names, a two-letter country) and empty values.
 *
 * Why our own and not `@adobe/structured-data-validator` (Apache-2.0, read 2026-11-06, v1.7.0): its Google rules cover
 * Organization but not FAQPage, Article, LocalBusiness, WebSite or Service, and its schema.org pass needs the whole
 * vocabulary (a multi-megabyte JSON-LD) fetched or vendored. Here it would have checked one node type of six.
 *
 * A finding names the type and the property, never a value (a value may be personal data). Pure and deterministic:
 * `node --test` loads it. ⚠ Imports RELATIVE with extensions.
 */

export type JsonLdLelet = {
  /** The node's type as written (`Organization+LocalBusiness`, `FAQPage`, …), or `?` when it has none. */
  readonly tipus: string;
  /** The property path inside the node (`address.postalCode`, `mainEntity[2].acceptedAnswer.text`). */
  readonly mezo: string;
  readonly uzenet: string;
};

const ISMERT = new Set(['Organization', 'LocalBusiness', 'WebSite', 'FAQPage', 'Article', 'Service']);
const NAPOK = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
const IDO = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const DATUM = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/;
const ORSZAG = /^[A-Z]{2}$/;
/** Google's guideline for an Article headline. */
export const CIM_MAX = 110;

type O = Record<string, unknown>;
const obj = (v: unknown): v is O => typeof v === 'object' && v !== null && !Array.isArray(v);
const ures = (v: unknown) => typeof v !== 'string' || v.trim() === '';

function absUrl(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.');
  } catch {
    return false;
  }
}

function tipusok(n: O): string[] {
  const t = n['@type'];
  if (typeof t === 'string') return [t];
  if (Array.isArray(t) && t.every((x) => typeof x === 'string')) return t as string[];
  return [];
}

/** Every empty string anywhere in the node, by path. */
function uresMezok(v: unknown, ut: string, ki: string[]): void {
  if (typeof v === 'string' && v.trim() === '') ki.push(ut);
  else if (Array.isArray(v)) v.forEach((x, i) => uresMezok(x, `${ut}[${i}]`, ki));
  else if (obj(v)) for (const [k, x] of Object.entries(v)) uresMezok(x, ut ? `${ut}.${k}` : k, ki);
}

export function jsonLdEllenoriz(node: unknown): JsonLdLelet[] {
  if (!obj(node)) return [{ tipus: '?', mezo: '', uzenet: 'A JSON-LD nem objektum.' }];
  const t = tipusok(node);
  const tipus = t.length ? t.join('+') : '?';
  const l: JsonLdLelet[] = [];
  const lel = (mezo: string, uzenet: string) => l.push({ tipus, mezo, uzenet });

  const ctx = node['@context'];
  if (ctx !== 'https://schema.org' && ctx !== 'http://schema.org' && ctx !== 'https://schema.org/' && ctx !== 'http://schema.org/') {
    lel('@context', 'A @context nem a schema.org.');
  }
  if (t.length === 0) {
    lel('@type', 'Hiányzik a @type.');
    return l;
  }
  if (!t.some((x) => ISMERT.has(x))) lel('@type', `Ismeretlen típus ehhez az ellenőrzéshez: ${tipus}.`);
  const uresek: string[] = [];
  uresMezok(node, '', uresek);
  for (const u of uresek) lel(u, 'Üres szöveg: a mezőt hagyd ki, ha nincs értéke.');

  const kellNev = (mezo = 'name') => {
    if (ures(node[mezo])) lel(mezo, `Hiányzik a(z) ${mezo}.`);
  };
  const urlMezo = (mezo: string, kotelezo: boolean) => {
    const v = node[mezo];
    if (v === undefined) {
      if (kotelezo) lel(mezo, `Hiányzik a(z) ${mezo}.`);
      return;
    }
    if (!absUrl(v)) lel(mezo, `A(z) ${mezo} nem teljes (https://…) cím.`);
  };

  if (t.includes('Organization') || t.includes('LocalBusiness')) {
    kellNev();
    urlMezo('url', true);
    const logo = node.logo;
    if (logo !== undefined && !absUrl(logo) && !(obj(logo) && absUrl(logo.url))) lel('logo', 'A logo nem teljes cím (vagy url-es ImageObject).');
    if (node.sameAs !== undefined) {
      const s = Array.isArray(node.sameAs) ? node.sameAs : [node.sameAs];
      s.forEach((x, i) => {
        if (!absUrl(x)) lel(`sameAs[${i}]`, 'A sameAs eleme nem teljes cím.');
      });
    }
    if (typeof node.email === 'string' && /^mailto:/i.test(node.email)) lel('email', 'Az email mezőbe a cím kell, mailto: nélkül.');
  }

  if (t.includes('LocalBusiness')) {
    const a = node.address;
    if (!obj(a)) lel('address', 'A LocalBusiness-hez cím kell (address, PostalAddress).');
    else {
      if (a['@type'] !== 'PostalAddress') lel('address.@type', 'Az address típusa PostalAddress legyen.');
      for (const m of ['streetAddress', 'addressLocality', 'postalCode']) if (ures(a[m])) lel(`address.${m}`, `Hiányzik a cím része: ${m}.`);
      if (typeof a.addressCountry !== 'string' || !ORSZAG.test(a.addressCountry)) lel('address.addressCountry', 'Az ország kétbetűs kód legyen (pl. HU).');
    }
    const ny = node.openingHoursSpecification;
    if (ny !== undefined) {
      if (!Array.isArray(ny) || ny.length === 0) lel('openingHoursSpecification', 'A nyitvatartás nem lista.');
      else
        ny.forEach((e, i) => {
          const hol = `openingHoursSpecification[${i}]`;
          if (!obj(e)) return lel(hol, 'A nyitvatartás eleme nem objektum.');
          const napok = Array.isArray(e.dayOfWeek) ? e.dayOfWeek : [e.dayOfWeek];
          if (napok.length === 0 || !napok.every((d) => typeof d === 'string' && NAPOK.has(d.replace(/^https?:\/\/schema\.org\//, '')))) {
            lel(`${hol}.dayOfWeek`, 'A nap nem schema.org napnév (Monday … Sunday).');
          }
          for (const m of ['opens', 'closes']) if (typeof e[m] !== 'string' || !IDO.test(e[m] as string)) lel(`${hol}.${m}`, `A(z) ${m} nem ÓÓ:PP alakú.`);
          if (typeof e.opens === 'string' && typeof e.closes === 'string' && IDO.test(e.opens) && IDO.test(e.closes) && e.opens >= e.closes) {
            lel(hol, 'A nyitás nem korábbi a zárásnál.');
          }
        });
    }
  }

  if (t.includes('WebSite')) {
    kellNev();
    urlMezo('url', true);
  }

  if (t.includes('FAQPage')) {
    const me = node.mainEntity;
    if (!Array.isArray(me) || me.length === 0) lel('mainEntity', 'A FAQPage-ből hiányzik a kérdések listája (mainEntity).');
    else
      me.forEach((q, i) => {
        const hol = `mainEntity[${i}]`;
        if (!obj(q) || q['@type'] !== 'Question') return lel(hol, 'A mainEntity eleme nem Question.');
        if (ures(q.name)) lel(`${hol}.name`, 'A kérdés szövege (name) hiányzik.');
        const a = q.acceptedAnswer;
        if (!obj(a) || a['@type'] !== 'Answer') return lel(`${hol}.acceptedAnswer`, 'A kérdéshez nincs Answer (acceptedAnswer).');
        if (ures(a.text)) lel(`${hol}.acceptedAnswer.text`, 'A válasz szövege (acceptedAnswer.text) hiányzik.');
      });
  }

  if (t.includes('Article')) {
    if (ures(node.headline)) lel('headline', 'Hiányzik a cím (headline).');
    else if ((node.headline as string).length > CIM_MAX) lel('headline', `A cím (headline) hosszabb ${CIM_MAX} karakternél; a Google levághatja.`);
    if (node.datePublished === undefined) lel('datePublished', 'Hiányzik a megjelenés dátuma (datePublished).');
    else if (typeof node.datePublished !== 'string' || !DATUM.test(node.datePublished)) lel('datePublished', 'A datePublished nem ISO 8601 dátum.');
    if (node.dateModified !== undefined && (typeof node.dateModified !== 'string' || !DATUM.test(node.dateModified))) lel('dateModified', 'A dateModified nem ISO 8601 dátum.');
    const szerzok = Array.isArray(node.author) ? node.author : [node.author];
    if (node.author === undefined || szerzok.some((s) => !obj(s) || ures(s.name))) lel('author', 'A szerzőnek (author) név kell.');
    if (node.image !== undefined && !absUrl(node.image)) lel('image', 'Az image nem teljes cím.');
    if (node.mainEntityOfPage !== undefined && typeof node.mainEntityOfPage === 'string' && !absUrl(node.mainEntityOfPage)) lel('mainEntityOfPage', 'A mainEntityOfPage nem teljes cím.');
  }

  if (t.includes('Service')) {
    kellNev();
    urlMezo('url', false);
    const p = node.provider;
    if (!obj(p) || ures(p.name)) lel('provider', 'A szolgáltatónak (provider) név kell.');
  }
  return l;
}

/** Several nodes, each with where it was emitted (`hol`: `oldal`, `/rolunk (hu)`, …). */
export function jsonLdEllenorizMind(nodes: readonly { readonly hol: string; readonly node: unknown }[]): (JsonLdLelet & { readonly hol: string })[] {
  return nodes.flatMap((n) => jsonLdEllenoriz(n.node).map((x) => ({ ...x, hol: n.hol })));
}
