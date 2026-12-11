/**
 * I confondenti delle curve (Arnal, Monitoring Mechanical Ventilation Using Ventilator Waveforms, Springer 2018):
 * segni che non sono asincronie ma possono sembrarle. Ognuno in una situazione, con il segno che Arnal descrive.
 * Indice di stress (§2.1.6) e auto-PEEP (§3.12–3.13) hanno già le loro prove in `motore-32` e `riferimento-rtmaven`.
 */
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { attiRecenti, campioneMotore, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import { puntoOnda } from '../device/screens/scenario/ventilatore/onde';
import type { StatoVentilatore } from '../device/screens/scenario/ventilatore/fisica';

function stato(modalita: string, imp: Record<string, unknown>, fis: Record<string, unknown>, drive: Record<string, number> = { frequenza: 0, intensita: 0 }, heartRate = 80): StatoVentilatore {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  const s = statoDa(ist);
  return { ...s, impostazioni: { ...s.impostazioni, ...imp }, fisiologia: { ...s.fisiologia, reclutabilita: 0, limitazioneFlusso: 0, secrezioni: 0, artefattiMisura: 0, ...fis }, drive: drive as never, asincronia: null, umidificatore: null } as StatoVentilatore;
}
const ultimo = (s: StatoVentilatore) => attiRecenti(100, s, 30).at(-1)!;
function inspirazione(s: StatoVentilatore) {
  const a = ultimo(s), f: number[] = [];
  for (let t = a.inizio; t < a.fineInsp; t += 0.005) f.push(campioneMotore(t, s).flusso);
  const pk = Math.max(...f);
  return { pk, dopo: f[f.indexOf(pk) + 20] };
}

describe('punta di flusso a inizio insufflazione (§2.2.3)', () => {
  // la figura di Arnal: PC 44 su PEEP 1, impedenza altissima; punta a 95 l/min, poi 30 quasi costanti
  const arnal = { pressureTarget: 43, peep: 1, frequency: 7, ratio: '1:2' };
  const bpco = { compliance: 60, resistenza: 60 };
  it('con impedenza alta il flusso fa una punta e poi cade di colpo su un valore quasi costante', () => {
    svuotaMemoriaMotore();
    const { pk, dopo } = inspirazione(stato('PC', arnal, { ...bpco, artefattiMisura: 1 }));
    expect(pk / dopo).toBeGreaterThan(1.6);
    // senza la catena di misura la punta non c'è: è quello che vede il sensore
    const pulito = inspirazione(stato('PC', arnal, bpco));
    expect(pulito.pk / pulito.dopo).toBeLessThan(1.1);
  });
  it('nel polmone normale la punta non si stacca: il polmone prende già il suo picco a fine salita', () => {
    svuotaMemoriaMotore();
    const imp = { pressureTarget: 15, peep: 5, frequency: 20, ratio: '1:2' }, fis = { compliance: 50, resistenza: 10 };
    const vero = inspirazione(stato('PC', imp, { ...fis, artefattiMisura: 1 })), pulito = inspirazione(stato('PC', imp, fis));
    expect(Math.abs(vero.dopo / pulito.dopo - 1)).toBeLessThan(0.05);
    expect(vero.pk / pulito.pk).toBeLessThan(1.2);
  });
  it('in volume controllato niente punta: la macchina dà il suo flusso', () => {
    svuotaMemoriaMotore();
    const imp = { volume: 500, frequency: 12, peep: 5, ratio: '1:2' };
    const vero = inspirazione(stato('VC', imp, { ...bpco, artefattiMisura: 1 })), pulito = inspirazione(stato('VC', imp, bpco));
    expect(Math.abs(vero.pk - pulito.pk)).toBeLessThan(2);
  });
});

describe('espirazione attiva (§3.4)', () => {
  it('spinge il flusso espiratorio verso il negativo', () => {
    svuotaMemoriaMotore();
    const ps = { psLevel: 10, peep: 5, triggerFlow: 2 }, fis = { compliance: 60, resistenza: 15 };
    const esp = (ea: number) => {
      const s = stato('PS', ps, fis, { frequenza: 15, intensita: 0.6, espirioAttivo: ea });
      const a = ultimo(s);
      return campioneMotore(a.fineInsp + 1, s).flusso;
    };
    // passiva −11 l/min a un secondo dal ciclaggio, attiva −19
    expect(esp(1)).toBeLessThan(esp(0) - 5);
  });
});

describe('limitazione al flusso espiratorio (§3.8)', () => {
  it('togliendo la PEEP il flusso espiratorio cresce nel polmone normale e non nel limitato', () => {
    svuotaMemoriaMotore();
    // stessa pressione di fine insufflazione (20), PEEP 8 o zero
    const flusso = (lim: number, peep: number) => {
      const s = stato('PC', { peep, pressureTarget: 20 - peep, frequency: 12, ratio: '1:3' }, { compliance: 70, resistenza: 20, limitazioneFlusso: lim });
      return -campioneMotore(ultimo(s).fineInsp + 0.3, s).flusso;
    };
    expect(flusso(0, 0) / flusso(0, 8)).toBeGreaterThan(1.4);
    expect(flusso(0.7, 0) / flusso(0.7, 8)).toBeLessThan(1.05);
  });
  // la punta: picco, flusso 0,1 s dopo il picco, e il gas uscito in più nei primi 0,2 s
  function punta(modalita: string, imp: Record<string, unknown>, fis: Record<string, unknown>) {
    const s = stato(modalita, imp, fis);
    const a = ultimo(s), f: number[] = [];
    for (let t = a.fineInsp; t < a.fineInsp + 1; t += 0.005) f.push(campioneMotore(t, s).flusso);
    const pk = Math.min(...f), i = f.indexOf(pk);
    let ml = 0;
    for (let k = 0; k < 40; k++) ml += ((f[40] - f[k]) * 0.005 * 1000) / 60;
    return { pk, dopo: f[i + 20], ml, coda: f[100] };
  }
  const BPCO = { compliance: 80, resistenza: 25 };
  it('con la limitazione il flusso espiratorio fa una punta e cade sulla coda in un decimo di secondo (fig. 3.8)', () => {
    svuotaMemoriaMotore();
    // la figura 3.8: VC a 20 l/min circa, punta −46, poi −15
    const p = punta('VC', { volume: 500, peep: 5, frequency: 12, ratio: '1:3' }, { ...BPCO, limitazioneFlusso: 0.6 });
    expect(p.pk).toBeLessThan(-40);
    expect(p.dopo / p.pk).toBeLessThan(0.45);
    // l'area della punta nei BPCO ventilati: 21–27 ml (Lourens, Intensive Care Med 2001)
    expect(p.ml).toBeGreaterThan(15);
    expect(p.ml).toBeLessThan(35);
  });
  it('senza limitazione niente punta: polmone normale, ARDS, BPCO senza limitazione', () => {
    svuotaMemoriaMotore();
    for (const [imp, fis] of [
      [{ pressureTarget: 15, peep: 5, frequency: 15, ratio: '1:2' }, { compliance: 50, resistenza: 10 }],
      [{ pressureTarget: 15, peep: 10, frequency: 25, ratio: '1:2' }, { compliance: 25, resistenza: 12 }],
      [{ pressureTarget: 20, peep: 5, frequency: 12, ratio: '1:3' }, BPCO],
    ] as const) {
      const p = punta('PC', imp, fis);
      expect(p.dopo / p.pk).toBeGreaterThan(0.7);
    }
  });
  it('togliendo la PEEP la punta cresce e la coda no; con la PEEP sopra la pressione critica la punta sparisce', () => {
    svuotaMemoriaMotore();
    const fis = { ...BPCO, limitazioneFlusso: 0.6 };
    const p5 = punta('PC', { pressureTarget: 20, peep: 5, frequency: 12, ratio: '1:3' }, fis);
    const p0 = punta('PC', { pressureTarget: 25, peep: 0, frequency: 12, ratio: '1:3' }, fis);
    const p10 = punta('PC', { pressureTarget: 15, peep: 10, frequency: 12, ratio: '1:3' }, fis);
    expect(p0.ml).toBeGreaterThan(p5.ml);
    expect(Math.abs(p0.coda / p5.coda - 1)).toBeLessThan(0.1);
    expect(p10.dopo / p10.pk).toBeGreaterThan(0.85);
  });
});

describe('secrezioni (§3.9)', () => {
  it('oscillazioni veloci sul flusso espiratorio e sulla pressione, tanto più ampie quante più secrezioni', () => {
    svuotaMemoriaMotore();
    const osc = (sec: number, k: 'flusso' | 'paw') => {
      const s = stato('VC', { volume: 500, frequency: 12, peep: 5, ratio: '1:2' }, { compliance: 50, resistenza: 10, secrezioni: sec });
      const a = ultimo(s);
      let sq = 0, n = 0;
      for (let t = a.fineInsp + 1; t < a.fineInsp + 3; t += 0.005, n++) sq += (puntoOnda(t, s)[k] - (puntoOnda(t - 0.05, s)[k] + puntoOnda(t + 0.05, s)[k]) / 2) ** 2;
      return Math.sqrt(sq / n);
    };
    expect(osc(0, 'flusso')).toBeLessThan(0.1);
    expect(osc(0.5, 'flusso')).toBeGreaterThan(0.4);
    expect(osc(1, 'flusso')).toBeGreaterThan(osc(0.5, 'flusso') * 1.5);
    expect(osc(1, 'paw')).toBeGreaterThan(0.1);
  });
});

describe('oscillazioni cardiache (§4.1.7)', () => {
  it('distorsioni brevi sul flusso espiratorio, con la frequenza del cuore', () => {
    svuotaMemoriaMotore();
    for (const hr of [70, 110]) {
      const s = stato('VC', { volume: 500, frequency: 8, peep: 5, ratio: '1:3' }, { compliance: 50, resistenza: 10, oscillazioniCardiache: 1 }, undefined, hr);
      const a = ultimo(s), f: number[] = [];
      for (let t = a.fineInsp + 2; t < a.fineInsp + 5.5; t += 0.005) f.push(campioneMotore(t, s).flusso);
      // tolto l'andamento lento, il periodo che si ripete di più
      const h = f.map((v, i) => v - f.slice(Math.max(0, i - 30), i + 31).reduce((x, y) => x + y, 0) / (Math.min(f.length, i + 31) - Math.max(0, i - 30)));
      let best = 0, lagBest = 0;
      for (let lag = 60; lag <= 240; lag++) {
        let c = 0;
        for (let i = 0; i + lag < h.length; i++) c += h[i] * h[i + lag];
        if (c > best) { best = c; lagBest = lag; }
      }
      expect(Math.abs(lagBest * 0.005 - 60 / hr), `${hr} bpm`).toBeLessThan(0.06);
    }
  });
});
