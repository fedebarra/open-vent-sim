// I blocchi del motore in catena da `motoreDal`: nessun salto sul confine, anche dove il paziente e il trigger hanno
// più di un ritmo possibile (la maschera che perde molto), e su ogni schermo la stessa curva.
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa, batti } from '../device/screens/scenario/ventilatore/istantanea';
import { attiRecenti, campioneMotore, PASSO, BLOCCO_SEC, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import { polmoneOra } from '../device/screens/scenario/ventilatore/fisica';

function stato(niv: boolean, modalita: string, drive: number, perdita: number | null, motoreDal?: number) {
  let ist = istantaneaIniziale(niv ? 'niv' : 'invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  ist = { ...ist, drive: { ...ist.drive, frequenza: drive, intensita: 0.6 }, ...(motoreDal !== undefined ? { motoreDal } : {}) };
  if (perdita !== null) ist = { ...ist, fisiologia: { ...ist.fisiologia, perditaMaschera: perdita } };
  return polmoneOra(statoDa(ist));
}

/** I confini in cui il blocco prima e quello dopo raccontano diversamente l'atto a cavallo, e il salto della Paw. */
function confini(s: ReturnType<typeof stato>, da: number, a: number) {
  let disaccordi = 0;
  let salto = 0;
  for (let X = da; X <= a; X += BLOCCO_SEC) {
    const prima = attiRecenti(X - 1e-3, s, Infinity).filter((x) => x.fine >= X - BLOCCO_SEC);
    const dopo = attiRecenti(X + BLOCCO_SEC - 1e-3, s, Infinity).filter((x) => x.fine >= X && x.inizio < X);
    const pUlt = prima.length ? prima[prima.length - 1].fine + PASSO : null;
    const dPrimo = dopo.length ? dopo[0].inizio : null;
    if (pUlt !== null && dPrimo !== null && Math.abs(pUlt - dPrimo) > 0.011) disaccordi++;
    salto = Math.max(salto, Math.abs(campioneMotore(X - 1e-7, s).paw - campioneMotore(X, s).paw));
  }
  return { disaccordi, salto };
}

const MULTISTABILI: [string, boolean, string, number, number | null][] = [
  ['NIV PS, perdita 400, paziente a 20', true, 'PS', 20, 400],
  ['NIV PS, perdita 300, paziente a 12', true, 'PS', 12, 300],
  ['NIV PC, perdita 150, paziente a 6', true, 'PC', 6, 150],
];

describe('il motore in catena', () => {
  for (const [nome, niv, mod, drive, perdita] of MULTISTABILI) {
    it(`${nome}: senza catena i blocchi saltano, in catena mai`, () => {
      svuotaMemoriaMotore();
      const soli = confini(stato(niv, mod, drive, perdita), 100, 1100);
      expect(soli.disaccordi, 'il caso deve essere davvero multistabile').toBeGreaterThan(0);
      const inCatena = confini(stato(niv, mod, drive, perdita, 0), 100, 1100);
      expect(inCatena.disaccordi).toBe(0);
      expect(inCatena.salto).toBeLessThan(1e-3);
    }, 120000);
  }

  it('lo stesso blocco su ogni schermo: chi arriva tardi, o ha perso la cache, ritrova la stessa curva', () => {
    const s = stato(true, 'PS', 20, 400, 0);
    svuotaMemoriaMotore();
    const seguito: number[] = [];
    for (let t = 0; t < 700; t += 0.37) seguito.push(campioneMotore(t, s).paw);
    svuotaMemoriaMotore();
    // lo specchio arriva a 600 s, poi guarda indietro
    const tardi: number[] = [];
    for (let t = 0; t < 700; t += 0.37) tardi.push(campioneMotore(t, s).paw);
    expect(tardi).toEqual(seguito);
  }, 120000);

  it('prima dell\'ancora, e senza, i blocchi sono quelli di sempre', () => {
    svuotaMemoriaMotore();
    const senza = stato(false, 'VC', 14, null);
    const conAncora = stato(false, 'VC', 14, null, 500);
    for (let t = 300; t < 480; t += 0.41) expect(campioneMotore(t, conAncora).paw).toBe(campioneMotore(t, senza).paw);
  });

  it('un atto innescato proprio sul confine colora il suo sforzo anche nel blocco che si è appena chiuso', () => {
    svuotaMemoriaMotore();
    let ist = istantaneaIniziale('niv', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
    ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
    ist = applica(ist, { tipo: 'modalita', modalita: 'PC' as never }, 0).istantanea;
    ist = { ...ist, seme: 3, drive: { ...ist.drive, frequenza: 8, intensita: 0.5 }, fisiologia: { ...ist.fisiologia, perditaMaschera: 100 } };
    const s = polmoneOra(statoDa(ist));
    expect(campioneMotore(1760, s).inTrigger).toBe(true);
    for (const t of [1759.92, 1759.97, 1759.999]) expect(campioneMotore(t, s).inTrigger, `a ${t}`).toBe(true);
  });

  it('batti mette l\'ancora quando cambia quello che il motore integra, e solo allora', () => {
    let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
    ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
    ist = batti(ist, 2, 2);
    const dal = ist.motoreDal;
    expect(dal).toBe(2);
    for (let t = 4; t <= 40; t += 2) ist = batti(ist, t, 2);
    const fermo = ist.motoreDal;
    ist = batti(applica(ist, { tipo: 'parametro', chiave: 'peep' as never, valore: 8 }, 41).istantanea, 41, 0.1);
    expect(ist.motoreDal).toBe(41);
    expect(fermo).toBeLessThanOrEqual(40);
  });
});
