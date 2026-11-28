// Gli artefatti della fig. 2 di Castells-Tortosa et al. (Med Clin 2026): la perdita alla cuffia in invasiva e la
// valvola espiratoria che vibra.
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { attiRecenti, campioneMotore, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import { misura, polmoneOra, PRESET_FISIOLOGIA } from '../device/screens/scenario/ventilatore/fisica';

function stato(modalita: string, fis: Record<string, unknown>) {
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

  it('la curva del volume riparte da zero a ogni atto, anche con la perdita grande (non sale all\'infinito)', () => {
    for (const [mod, perdita] of [['VC', 6], ['VC', 30], ['PC', 15], ['PS', 15]] as const) {
      svuotaMemoriaMotore();
      const s = stato(mod, { perditaCuffia: perdita });
      const atti = [...attiRecenti(300, s, 20), ...attiRecenti(600, s, 20)];
      for (const a of atti) expect(campioneMotore(a.inizio + 0.01, s).volume, `${mod} ${perdita} a ${a.inizio.toFixed(1)}`).toBeLessThan(60);
    }
  });

  it('i numeri la vedono anche in volume controllato passivo: VTe sotto il VTi', () => {
    svuotaMemoriaMotore();
    const s = stato('VC', { perditaCuffia: 10 });
    const m = misura(s, 120, 2, null);
    expect(m.volumeExpired!).toBeLessThan(m.volumeInspired! * 0.85);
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
  it('è un artefatto della misura: PEEP totale, VTe e frequenza restano quelli', () => {
    svuotaMemoriaMotore();
    const bpco = { ...PRESET_FISIOLOGIA.bpco.fisiologia };
    const s0 = stato('VC', bpco), s1 = stato('VC', { ...bpco, valvolaEspiratoria: 1 });
    const m = (s: typeof s0) => attiRecenti(100, s, 20);
    const peepTot = (s: typeof s0) => media(m(s).map((a) => a.peepTotale));
    expect(Math.abs(peepTot(s1) - peepTot(s0))).toBeLessThan(0.1);
    expect(Math.abs(media(m(s1).map((a) => a.vte)) - media(m(s0).map((a) => a.vte)))).toBeLessThan(5);
    // in PS non fa partire atti da sola: il trigger filtra
    let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
    ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
    ist = applica(ist, { tipo: 'modalita', modalita: 'PS' as never }, 0).istantanea;
    const ps = (v: number) => polmoneOra(statoDa({ ...ist, drive: { frequenza: 14, intensita: 0.5 }, fisiologia: { ...ist.fisiologia, valvolaEspiratoria: v } }));
    const n = (s: ReturnType<typeof ps>) => [80, 100, 120, 140].reduce((x, t) => x + attiRecenti(t, s, 20).length, 0);
    expect(n(ps(1))).toBe(n(ps(0)));
  });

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
