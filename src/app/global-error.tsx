'use client';

// Root error boundary (task 5.7). Replaces the ROOT layout when a top-level
// render fails, so it must render its own <html>/<body> and cannot rely on the
// [locale] layout, next-intl context, or globals.css. Styles are inlined with
// the site token hex values; copy is Hungarian (the default locale).
// ⚠ A SZÍNEK ITT BE VANNAK ÉGETVE, és ez szándékos: a global-error a saját
// <html>-jét rendereli, tehát a globals.css tokenjei NEM állnak rendelkezésre.
//
// ⚠ 2026-08-27 — JAVÍTVA. A lap a B irány ELŐTTI palettát festette: a gomb
// `#3b82f6` (a visszavont kék akcentus) fehér szöveggel — az ~3,7:1, tehát a
// 16 px-es feliraton BUKJA az AA-t —, a törzsszöveg pedig `#8b8b9e`, az a szürke,
// amit a globals.css 2026-08-19-i kommentje épp azért cserélt le, mert a
// törzsszöveg képaláírásnak olvasódott. Az új értékek a mért B-palettából jönnek:
// `#FF2B2B` a `#16161c`-en 4,8:1, `#a9a9bc` ugyanott 8,5:1. A gomb szövege sötét,
// mert a piros itt FELÜLET — a brief §3 szerint az akcentus nem felület, de egy
// hibaoldal egyetlen gombja a kivétel, amit a kontraszt dönt el.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="hu">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '1.5rem',
          padding: '1.5rem',
          textAlign: 'center',
          backgroundColor: '#16161c',
          color: '#f0f0f0',
          fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif",
        }}
      >
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Hiba történt</h1>
        <p style={{ color: '#a9a9bc', maxWidth: '28rem', margin: 0 }}>
          Váratlan hiba lépett fel. Kérjük, próbálja újra.
        </p>
        <button
          type="button"
          onClick={reset}
          style={{
            padding: '0.75rem 1.5rem',
            // Hardcode, mert a global-error a layout CSS-e NÉLKÜL fut — a
            // `--color-accent` token itt nem elérhető. 2026-08-28: #FF5C5C volt.
            backgroundColor: '#FF2B2B',
            color: '#16161c',
            fontWeight: 600,
            border: 'none',
            borderRadius: '0.5rem',
            cursor: 'pointer',
          }}
        >
          Újrapróbálom
        </button>
      </body>
    </html>
  );
}
