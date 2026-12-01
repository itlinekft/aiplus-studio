import type { Scene, SceneParams } from './types';
import { el, prng, clamp, smooth, RED, GREEN, W, H } from './util';

// ÁLLOMÁSOK — a folyamat a VONALON áll, a munkatárgy halad rajta.
//
// A /hogyan-dolgozunk lap állítása: a munka állomásokra van bontva, és MINDEN
// állomásnál ott marad egy kézzelfogható dolog — a dokumentum, a lista, a láda,
// a pecsét. Ezért a négy tárgy a ciklus ELEJÉN is készen áll: nem a mozgás
// közben keletkeznek, hanem a munkatárgy megállójában ÚJRARAJZOLÓDNAK, mint
// egy felülvizsgálat — törlődnek, majd vonalról vonalra visszaépülnek. A sín
// és az állomásjelek a fix horgony (azokon semmi nem mozog); a munkatárgy és
// az éppen rajzolódó vonalvezetés az actor. A rajzoló gesztus a vonalé: a
// tárgy a kezdőpontjától KiTÖLTŐDIK, sosem beleúsztatva.
//
// A kör u=1-kor UGYANAZ, mint u=0-kor: minden tárgy kész, a munkatárgy a bal
// szélen kívül érkezik. Így a reduced-motion egyetlen képkockája (t=0) a KÉSZ
// műhely — négy tárgy a sín felett, nem üres lap (brief §6/5).
//
// A mozgás a látogatótól FÜGGETLEN és konstans sebességű — a megállók élei
// kemények, mert a determinizmus itt nem dísz, hanem a lap mondata.

const RAIL_Y = Math.round(H * 0.58);

export function stations(root: SVGSVGElement): Scene {
  const rng = prng(8420);
  root.appendChild(el('rect', { width: W, height: H, fill: '#0e0f12' }));

  const gStatic = el('g'); // sín + állomásjelek — fix horgony, semmi animáció
  const gArt = el('g'); // a készen álló tárgyak
  const gHot = el('g', { filter: 'url(#hb-soft)' }); // a munkatárgy
  root.appendChild(gStatic);
  root.appendChild(gArt);
  root.appendChild(gHot);

  // A sín — a márka tézise: a vonal maga a folyamat. Végigfut, nem elhalványul.
  gStatic.appendChild(
    el('line', { x1: 36, y1: RAIL_Y, x2: W - 36, y2: RAIL_Y, stroke: '#3a3d44', 'stroke-width': 2 }),
  );

  // Négy állomás a jobb kétharmadban — balra a prózoszlopot a CSS-maszk védi,
  // oda négy tárgy nem fér anélkül, hogy a szöveggel egy sorba csúszna.
  const X0 = 540;
  const X1 = 1252;
  const N = 4;

  // A tárgyak NEM találmányok: a lap szakaszai mind valami KÉZBEFARTHATÓT
  // hagynak hátra (hogyan-dolgozunk: „mi lesz a kezemben"), ez a négy az:
  // dokumentum · lista · láda · pecsét.
  const shapes: ((cx: number, ty: number) => string)[] = [
    (cx, ty) => {
      const x = cx - 32;
      let d = `M${x} ${ty} h48 l16 16 v52 h-64 z M${x + 48} ${ty} v16 h16 `;
      for (let i = 0; i < 3; i++) d += `M${x + 12} ${ty + 32 + i * 14} h${i === 2 ? 24 : 40} `;
      return d;
    },
    (cx, ty) => {
      const x = cx - 36;
      let d = `M${x} ${ty} h72 v84 h-72 z `;
      for (let i = 0; i < 3; i++) d += `M${x + 10} ${ty + 22 + i * 20} l8 8 l16 -18 `;
      return d;
    },
    (cx, ty) => {
      const x = cx - 42;
      return (
        `M${x} ${ty + 16} h84 v64 h-84 z ` +
        `M${x} ${ty + 16} l12 -14 h60 l12 14 ` +
        `M${x + 18} ${ty + 32} l48 36`
      );
    },
    (cx, ty) => {
      const cy = ty + 36;
      return (
        `M${cx - 30} ${cy} a30 30 0 1 0 60 0 a30 30 0 1 0 -60 0 ` +
        `M${cx - 16} ${cy} a16 16 0 1 0 32 0 a16 16 0 1 0 -32 0 ` +
        `M${cx - 12} ${cy + 26} l-8 34 l20 -12 l20 12 l-8 -34`
      );
    },
  ];

  type Artifact = { path: SVGPathElement; total: number };
  const artifacts: Artifact[] = [];
  const pads: SVGCircleElement[] = [];

  for (let i = 0; i < N; i++) {
    const cx = X0 + ((X1 - X0) * i) / (N - 1);
    const j = rng() * 10 - 5; // enyhe szinteltérés — nem egyengetett sor
    const ty = RAIL_Y - 200 + j;

    // állomásjel: tüske a síntén + párna — RED, mert a megálló a márkavonalé
    gStatic.appendChild(
      el('line', { x1: cx, y1: RAIL_Y - 12, x2: cx, y2: RAIL_Y + 12, stroke: RED, 'stroke-width': 2, opacity: 0.5 }),
    );
    const pad = el('circle', { cx, cy: RAIL_Y, r: 3.4, fill: RED, opacity: 0.8 });
    gStatic.appendChild(pad);
    pads.push(pad);

    const path = el('path', {
      d: shapes[i](cx, ty),
      fill: 'none',
      stroke: GREEN,
      'stroke-width': 1.6,
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round',
    });
    gArt.appendChild(path);
    artifacts.push({ path, total: path.getTotalLength() });
    path.setAttribute('stroke-dasharray', `${path.getTotalLength()} ${path.getTotalLength()}`);
    path.setAttribute('stroke-dashoffset', '0'); // a ciklus elején MIND készen áll
  }

  // A munkatárgy — a zöld szállítmány a sínen. A homályfilter azért rá, mert
  // ez az egyetlen elem, amit a szemnek követnie kell.
  const token = el('g');
  token.appendChild(el('rect', { x: -8, y: -5, width: 16, height: 10, rx: 2.5, fill: GREEN }));
  gHot.appendChild(token);

  // Útvonal: bal szélen KÍVÜLRŐL érkezik, jobb szélen kívül távozik — a kör
  // zárásakor mindkét végpont a vásznon kívül van, a varrás nem látszik.
  const wps = [-90, ...artifacts.map((_, i) => X0 + ((X1 - X0) * i) / (N - 1)), W + 90];

  return {
    draw(t: number, p: SceneParams) {
      const u = (((t / p.period) % 1) + 1) % 1;
      const dwell = p.dwell; // EGY megálló hossza, a ciklus törtjeként
      const travel = 1 - dwell * N; // az öt út összesen ennyi

      // idővonal: út → megálló → út → … → kilépés. A utak hossza a távolsággal
      // arányos (konstans sebesség — a gyorsulás itt hazugság lenne).
      const dist: number[] = [];
      let dTot = 0;
      for (let i = 0; i < wps.length - 1; i++) {
        dist.push(wps[i + 1] - wps[i]);
        dTot += wps[i + 1] - wps[i];
      }
      const marks: number[] = []; // a megállók KEZDETE u-ban
      let acc = 0;
      for (let i = 0; i < N; i++) {
        acc += (travel * dist[i]) / dTot;
        marks.push(acc);
        acc += dwell;
      }

      // hol jár a munkatárgy
      let x = wps[0];
      let atStation = -1;
      let dwellV = 0;
      if (u < marks[0]) {
        x = wps[0] + ((wps[1] - wps[0]) * u) / marks[0];
      } else {
        for (let i = 0; i < N; i++) {
          const start = marks[i];
          const end = i < N - 1 ? marks[i + 1] : 1;
          const leave = start + dwell;
          if (u >= start && u < leave) {
            atStation = i;
            dwellV = (u - start) / dwell;
            x = wps[i + 1];
            break;
          }
          if (u >= leave && u < end) {
            const v = (u - leave) / (end - leave);
            x = wps[i + 1] + (wps[i + 2] - wps[i + 1]) * v;
            break;
          }
        }
      }
      token.setAttribute('transform', `translate(${x.toFixed(1)} ${RAIL_Y})`);

      // a tárgyak: készen állnak; az ÉPPEN MEGÁLLÓ állomásé törlődik és visszaépül
      const life = 0.42 + 0.3 * Math.min(1, p.amount * 12);
      artifacts.forEach((a, i) => {
        if (i === atStation) {
          const ERASE = 0.45; // a megálló első része a törlésé
          const off =
            dwellV < ERASE
              ? a.total * (dwellV / ERASE)
              : a.total * (1 - smooth((dwellV - ERASE) / (1 - ERASE)));
          a.path.setAttribute('stroke-dashoffset', off.toFixed(1));
          a.path.setAttribute('opacity', '0.95');
        } else {
          a.path.setAttribute('stroke-dashoffset', '0');
          a.path.setAttribute('opacity', life.toFixed(2));
        }
      });

      // a párna pulzusa a visszaépülés pillanatában — a pecsét nyoma
      pads.forEach((pad, i) => {
        if (i === atStation) {
          const p1 = clamp((dwellV - 0.86) / 0.14, 0, 1);
          pad.setAttribute('r', (3.4 + 2.2 * Math.sin(p1 * Math.PI)).toFixed(2));
        } else {
          pad.setAttribute('r', '3.4');
        }
      });

      token.setAttribute('opacity', (0.55 + 0.4 * Math.min(1, p.amount * 12)).toFixed(2));
    },
  };
}
