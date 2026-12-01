import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveCopy } from '../copy-resolver.ts';

import {
  ALAP_MOD,
  MOD_KULCS,
  MOD_SESSION_KULCS,
  STUDIO_MODOK,
  ervenyesMod,
  feloldMod,
  feloldModParamokbol,
  irjModot,
  ismeretlenModUzenet,
  modEmlekbol,
  modSutiSor,
  modotMegorzo,
  olvasModot,
  type ModTarolo,
} from './mod.ts';

// SELFTEST — `studio-ui` 3.1, 3.3, 3.4.
//
// A tárgy: az ismeretlen mód NEM esik vissza némán, és a mód megőrzése a tárolás
// hibáit is túléli. Mindkettő olyan hiba, ami a felületen NEM látszik — az egyik
// csak az agentnél, a másik csak privát ablakban.

test('a hiányzó mód az alapértelmezés, és NEM ismeretlen', () => {
  for (const nyers of [null, undefined, '', '   ']) {
    assert.deepEqual(feloldMod(nyers), { mod: ALAP_MOD, ismeretlen: null }, `elbukott: ${JSON.stringify(nyers)}`);
  }
});

test('minden ismert mód feloldódik — a teszt ADAT-VEZÉRELT', () => {
  // Új mód felvétele magától lefedett; nincs a tesztben mód-literál.
  for (const m of STUDIO_MODOK) {
    assert.deepEqual(feloldMod(m), { mod: m, ismeretlen: null });
    assert.deepEqual(feloldMod(`  ${m}  `), { mod: m, ismeretlen: null }, 'a trimmelés nem működik');
  }
});

test('⚠ az ISMERETLEN érték visszajön — ez a néma visszaesés kizárása', () => {
  const f = feloldMod('agnet'); // elgépelve
  assert.equal(f.mod, ALAP_MOD, 'renderelhető módot kell adni');
  assert.equal(f.ismeretlen, 'agnet', 'az ismeretlen érték elveszett — a hívó nem tudja meg');
});

test('⚠ a mód-érték KIS-NAGYBETŰ érzékeny — a „Agent" ismeretlen, nem csendes találat', () => {
  // Szándékos: a laza egyeztetés azt sugallná, hogy a paraméter szabadon írható,
  // és a következő elgépelés megint némán menne át.
  assert.equal(feloldMod('Agent').ismeretlen, 'Agent');
});

test('az ismeretlen mód üzenete megnevezi a kapott ÉS a létező értékeket', () => {
  const k = ismeretlenModUzenet('agnet');
  const u = resolveCopy(k.kod, k.vars, 'hu');
  assert.equal(u, 'Ismeretlen nézet-mód: „agnet". A Studio a(z) „teljes" nézetben nyílt meg. Létező módok: teljes, agent.');
  assert.match(u, /agnet/);
  for (const m of STUDIO_MODOK) assert.ok(u.includes(m), `hiányzik az üzenetből: ${m}`);
});

test('a URLSearchParams-os feloldás ugyanazt adja', () => {
  assert.deepEqual(feloldModParamokbol(new URLSearchParams(`${MOD_KULCS}=agent`)), {
    mod: 'agent',
    ismeretlen: null,
  });
  assert.deepEqual(feloldModParamokbol(new URLSearchParams('')), { mod: ALAP_MOD, ismeretlen: null });
  assert.deepEqual(feloldModParamokbol(null), { mod: ALAP_MOD, ismeretlen: null });
});

// ── 3.4 — a munkamenet ──────────────────────────────────────────────────────

function tarolo(kezdeti: Record<string, string> = {}): ModTarolo & { adat: Record<string, string> } {
  const adat = { ...kezdeti };
  return {
    adat,
    getItem: (k) => (k in adat ? adat[k] : null),
    setItem: (k, v) => {
      adat[k] = v;
    },
  };
}

/** Privát ablak: minden hozzáférés dob. */
const dobo: ModTarolo = {
  getItem() {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  },
  setItem() {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  },
};

test('a mód oda-vissza megy a munkameneten', () => {
  const t = tarolo();
  irjModot(t, 'agent');
  assert.equal(t.adat[MOD_SESSION_KULCS], 'agent');
  assert.equal(olvasModot(t), 'agent');
});

test('⚠ a DOBÓ tároló nem töri el a felületet — olvasás és írás egyaránt', () => {
  assert.equal(olvasModot(dobo), null, 'az olvasás felszálló hibát adott');
  assert.doesNotThrow(() => irjModot(dobo, 'agent'), 'az írás felszálló hibát adott');
});

test('a hiányzó tároló (szerver-oldali render) sem törik el', () => {
  assert.equal(olvasModot(null), null);
  assert.equal(olvasModot(undefined), null);
  assert.doesNotThrow(() => irjModot(undefined, 'agent'));
});

test('a munkamenetben ROSSZ érték ugyanolyan, mint a hiányzó', () => {
  assert.equal(olvasModot(tarolo({ [MOD_SESSION_KULCS]: 'agnet' })), null);
});

test('⚠ az URL erősebb a munkamenetnél — a megosztott link azt adja, amit mond', () => {
  const sessionben = 'agent' as const;

  // Az URL kimondottan teljes nézetet kér? Az URL-ben ez az alapértelmezés hiánya,
  // tehát a munkamenet jön.
  assert.deepEqual(ervenyesMod(feloldMod(null), sessionben), { mod: 'agent', ismeretlen: null });

  // Az URL nem-alapértelmezett módot mond → az nyer.
  assert.deepEqual(ervenyesMod(feloldMod('agent'), null), { mod: 'agent', ismeretlen: null });

  // ⚠ Az ismeretlen érték ÁTMEGY a munkameneten: a közlendő nem veszhet el attól,
  // hogy a munkamenetben történetesen van egy érvényes mód.
  assert.deepEqual(ervenyesMod(feloldMod('agnet'), sessionben), { mod: ALAP_MOD, ismeretlen: 'agnet' });
});

// ── a linkek ────────────────────────────────────────────────────────────────

test('a belső link megtartja a nem alapértelmezett módot', () => {
  assert.equal(modotMegorzo('/studio', 'agent'), `/studio?${MOD_KULCS}=agent`);
  assert.equal(modotMegorzo('/studio?lap=megoldasok', 'agent'), `/studio?lap=megoldasok&${MOD_KULCS}=agent`);
});

test('az ALAPÉRTELMEZETT mód nem ragad a linkre, és a meglévőt LEVESZI', () => {
  assert.equal(modotMegorzo('/studio', ALAP_MOD), '/studio');
  assert.equal(modotMegorzo(`/studio?${MOD_KULCS}=agent`, ALAP_MOD), '/studio');
});

test('a meglévő mód-paraméter FELÜLÍRÓDIK, nem duplikálódik', () => {
  const ki = modotMegorzo(`/studio?${MOD_KULCS}=teljes&lap=x`, 'agent');
  assert.equal(new URLSearchParams(ki.split('?')[1]).getAll(MOD_KULCS).length, 1);
  assert.match(ki, new RegExp(`${MOD_KULCS}=agent`));
});

test('⚠ a KÜLSŐ URL érintetlen — a mód nem szivárog ki idegen oldalra', () => {
  for (const kulso of ['https://example.com/x', 'mailto:a@b.hu', '//example.com/x', 'tel:+3611234567']) {
    assert.equal(modotMegorzo(kulso, 'agent'), kulso, `átírta: ${kulso}`);
  }
});

test('a horgony a lekérdezés UTÁN marad', () => {
  assert.equal(modotMegorzo('/studio#blokkok', 'agent'), `/studio?${MOD_KULCS}=agent#blokkok`);
  assert.equal(modotMegorzo('/studio?lap=x#blokkok', 'agent'), `/studio?lap=x&${MOD_KULCS}=agent#blokkok`);
});

test('az üres href érintetlen', () => {
  assert.equal(modotMegorzo('', 'agent'), '');
});

// ── studio-cowork-view 2.1: a mód-emlék ─────────────────────────────────────

test('mód-emlék: mód nélküli kérés + agent süti → agent; a kiírt mód mindig nyer', () => {
  assert.equal(modEmlekbol(null, 'agent'), 'agent');
  assert.equal(modEmlekbol('', 'agent'), 'agent');
  assert.equal(modEmlekbol('  ', 'agent'), 'agent');
  assert.equal(modEmlekbol('teljes', 'agent'), null);
  assert.equal(modEmlekbol('agent', 'agent'), null);
  assert.equal(modEmlekbol('xyz', 'agent'), null);
  assert.equal(modEmlekbol(null, undefined), null);
  assert.equal(modEmlekbol(null, 'teljes'), null);
});

test('mód-süti: agent beír, teljes töröl — nem titok, nem httpOnly', () => {
  assert.match(modSutiSor('agent'), /^studio_mod=agent; Path=\/; SameSite=Lax$/);
  assert.match(modSutiSor('teljes'), /Max-Age=0/);
  assert.doesNotMatch(modSutiSor('agent'), /HttpOnly/i);
});
