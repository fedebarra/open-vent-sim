/**
 * Lo sforzo inefficace come appare sulle schermate vere (Arnal, Monitoring Mechanical Ventilation Using Ventilator
 * Waveforms, Springer 2018, §4.1.6 e §5.7): il flusso espiratorio devia verso lo zero senza attraversarlo, o lo
 * supera di poco, e la Paw scende di circa 1 cmH₂O. Non è un'occlusione: col trigger aperto il paziente prende dal
 * flusso continuo meno della soglia, e lo sforzo perso è debole e cade presto nell'espirazione.
 */
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { asincronieNelTempo, campioneMotore, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import type { StatoVentilatore } from '../device/screens/scenario/ventilatore/fisica';

function stato(modalita: string, imp: Record<string, unknown>, drive: Record<string, number>): StatoVentilatore {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  const s = statoDa({ ...ist, drive: drive as never, asincronia: { tipo: 'sforzo-inefficace', quota: 0.4 } as never });
  return { ...s, impostazioni: { ...s.impostazioni, ...imp }, fisiologia: { ...s.fisiologia, compliance: 50, resistenza: 12 } } as StatoVentilatore;
}

/** Per ogni sforzo inefficace che resta in espirazione: calo della Paw e flusso massimo nei 0,8 s dopo l'inizio. */
export function segniSforziPersi(s: StatoVentilatore, da = 60, a = 180) {
  const out: { calo: number; flussoMax: number }[] = [];
  for (const e of asincronieNelTempo(da, a, s)) {
    if (e.tipo !== 'sforzo-inefficace') continue;
    const c0 = campioneMotore(e.t, s);
    if (c0.fase !== 2) continue;
    let pawMin = c0.paw, qMax = c0.flusso, tutta = true;
    for (let t = e.t; t <= e.t + 0.8; t += 0.01) {
      const c = campioneMotore(t, s);
      if (c.fase !== 2) { tutta = false; break; }
      pawMin = Math.min(pawMin, c.paw);
      qMax = Math.max(qMax, c.flusso);
    }
    if (tutta) out.push({ calo: c0.paw - pawMin, flussoMax: qMax });
  }
  return out;
}
const mediana = (x: number[]) => [...x].sort((p, q) => p - q)[Math.floor(x.length / 2)];

describe('sforzo inefficace come nelle schermate di Arnal', () => {
  for (const [modalita, imp] of [
    ['PS', { psLevel: 10, peep: 5, triggerFlow: 2 }],
    ['VC', { volume: 450, frequency: 14, peep: 5, triggerFlow: 2, ratio: '1:2', triggerControllata: 1 }],
    ['PC', { pressureTarget: 15, frequency: 14, peep: 5, triggerFlow: 2, ratio: '1:2', triggerControllata: 1 }],
  ] as const) {
    it(`${modalita}: la Paw scende di poco e il flusso resta sotto la soglia di trigger`, () => {
      svuotaMemoriaMotore();
      const segni = segniSforziPersi(stato(modalita, imp, { frequenza: 22, intensita: 0.6 }));
      expect(segni.length).toBeGreaterThan(5);
      // Arnal: circa 1 cmH₂O; prima, col circuito chiuso, 3–5.
      expect(mediana(segni.map((x) => x.calo))).toBeLessThan(2);
      // Mai oltre la soglia di trigger (2 l/min): altrimenti l'atto partirebbe.
      expect(Math.max(...segni.map((x) => x.flussoMax))).toBeLessThan(2);
    });
  }
});
