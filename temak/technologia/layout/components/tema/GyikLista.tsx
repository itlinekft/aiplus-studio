import type { ReactNode } from 'react';

// A GYIK-LISTA — a „technologia" téma lenyílói (`Megoldas-email-rendelesek.dc.html` #gyik).
//
// A terv: vonallal elválasztott sorok; a kérdés 18 px, közepes súly, jobbra mono akcentus
// `+` / `−`; nyitva a válasz halk szövegként. Az ELSŐ kérdés nyitva indul, ahogy a tervben.
//
// ⚠ A terv állapotot tart (`state.open`, egyszerre egy nyitott kérdés). A téma statikus:
// natív `<details>`, JS nélkül — több kérdés is nyitva lehet egyszerre. A viselkedés nem
// épül újra (l. `.tema/JELENTES.md`).
export function GyikLista({ items }: { items: { key: string; q: ReactNode; a: ReactNode }[] }) {
  return (
    <div className="tema-faq flex flex-col border-t border-border">
      {items.map((item, i) => (
        <details key={item.key} open={i === 0} className="border-b border-border">
          <summary className="flex justify-between gap-6 py-[22px] text-lg font-medium leading-[1.4] transition-colors">
            <h3 className="m-0 text-lg font-medium leading-[1.4]">{item.q}</h3>
            <span className="tema-faq-jel font-mono text-accent" aria-hidden="true" />
          </summary>
          <div className="faq-content">
            <div className="faq-content-inner">
              <p className="m-0 mb-6 max-w-[60ch] text-base leading-[1.6] text-text-secondary">{item.a}</p>
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}
