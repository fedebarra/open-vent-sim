// Gli artefatti della fig. 2 di Castells-Tortosa et al. (Med Clin 2026): la perdita alla cuffia in invasiva e la
// valvola espiratoria che vibra.
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { attiRecenti, campioneMotore, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import { polmoneOra } from '../device/screens/scenario/ventilatore/fisica';

function stato(modalita: string, fis: Record<string, number>) {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  return polmoneOra(statoDa({ ...ist, drive: { frequenza: 0, intensita: 0 }, fisiologia: { ...ist.fisiologia, ...fis } }));
}
const media = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

describe('la perdita alla cuffia', () => {
  it('in volume controllato: VTe sotto il VTi, meno volume al polmone, e il volume non torna a zero', () => {
    svuotaMemoriaMotore();
    const senza = stato('VC', {}), con = stato('VC', { perditaCuffia: 6 });
    const a0 = attiRecenti(100, senza, 20), a1 = attiRecenti(100, con, 20);
    expect(media(a1.map((a) => a.vti))).toBeCloseTo(media(a0.map((a) => a.vti)), -1); // la macchina dà quello che deve
    expect(media(a1.map((a) => a.vte))).toBeLessThan(media(a1.map((a) => a.vti)) * 0.85);
    // il polmone prende meno: la Pplat è più bassa
    const plat = (s: typeof con) => media(attiRecenti(100, s, 20).map((a) => a.palvFineInsp));
    expect(plat(con)).toBeLessThan(plat(senza) - 0.5);
    // a fine espirazione la curva del volume è ancora sopra lo zero
    const fine = a1[a1.length - 1].fine - 0.05;
    expect(campioneMotore(fine, con).volume).toBeGreaterThan(30);
    expect(campioneMotore(a0[a0.length - 1].fine - 0.05, senza).volume).toBeLessThan(15);
  });

  it('in pressione la macchina la copre: il polmone prende lo stesso, il VTe cala', () => {
    svuotaMemoriaMotore();
    const senza = stato('PC', {}), con = stato('PC', { perditaCuffia: 6 });
    const plat = (s: typeof con) => media(attiRecenti(100, s, 20).map((a) => a.palvFineInsp));
    expect(Math.abs(plat(con) - plat(senza))).toBeLessThan(0.3);
    const a1 = attiRecenti(100, con, 20);
    expect(media(a1.map((a) => a.vte))).toBeLessThan(media(a1.map((a) => a.vti)) * 0.85);
  });

  it('in pressione di supporto una perdita piccola non fa partire atti da sola; una grande sì', () => {
    svuotaMemoriaMotore();
    const freq = (perdita: number) => {
      let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
      ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
      ist = applica(ist, { tipo: 'modalita', modalita: 'PS' as never }, 0).istantanea;
      const s = polmoneOra(statoDa({ ...ist, drive: { frequenza: 14, intensita: 0.5 }, fisiologia: { ...ist.fisiologia, perditaCuffia: perdita } }));
      let n = 0;
      for (let t = 80; t <= 200; t += 20) n += attiRecenti(t, s, 20).length;
      return (n * 60) / 120;
    };
    expect(Math.abs(freq(4) - 14)).toBeLessThan(2.5);
    expect(freq(30)).toBeGreaterThan(freq(4) + 1);
  });

  it('in NIV non c\'è: lì la perdita è la maschera', () => {
    let ist = istantaneaIniziale('niv', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
    ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
    const s = polmoneOra(statoDa({ ...ist, fisiologia: { ...ist.fisiologia, perditaCuffia: 6 } }));
    const n = polmoneOra(statoDa(ist));
    for (let t = 60; t < 80; t += 0.37) expect(campioneMotore(t, s).paw).toBe(campioneMotore(t, n).paw);
  });
});

describe('la valvola espiratoria che vibra', () => {
  it('in espirazione Paw e flusso oscillano a 6–9 Hz; in inspirazione no', () => {
    svuotaMemoriaMotore();
    const s = stato('VC', { valvolaEspiratoria: 1 }), n = stato('VC', {});
    const atto = attiRecenti(100, s, 20)[1];
    const esp: number[] = [], insp: number[] = [];
    for (let t = atto.fineInsp + 0.5; t < atto.fine - 0.1; t += 0.005) esp.push(campioneMotore(t, s).paw - campioneMotore(t, n).paw);
    for (let t = atto.inizio + 0.1; t < atto.fineInsp - 0.05; t += 0.005) insp.push(campioneMotore(t, s).paw - campioneMotore(t, n).paw);
    const ampiezza = (x: number[]) => Math.max(...x) - Math.min(...x);
    expect(ampiezza(esp)).toBeGreaterThan(2);
    expect(ampiezza(insp)).toBeLessThan(0.2);
    // passaggi per lo zero: due per ciclo
    let incroci = 0;
    for (let i = 1; i < esp.length; i++) if (Math.sign(esp[i]) !== Math.sign(esp[i - 1])) incroci++;
    const hz = incroci / 2 / (esp.length * 0.005);
    expect(hz).toBeGreaterThan(5);
    expect(hz).toBeLessThan(10);
  });
});
