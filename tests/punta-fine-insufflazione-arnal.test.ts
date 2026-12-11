/**
 * La punta di pressione a fine insufflazione in supporto (Arnal, Monitoring Mechanical Ventilation Using Ventilator
 * Waveforms, Springer 2018, §4.1.19, §4.1.20, §5.13, §5.14): la Paw sale di 2–5 cmH₂O sopra il bersaglio quando il
 * paziente molla di colpo un grande sforzo o spinge per uscire. A valvola espiratoria chiusa la macchina non sa
 * togliere gas. Niente punta nell'atto passivo, né coi rilasci lenti.
 */
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { attiRecenti, campioneMotore, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import type { StatoVentilatore } from '../device/screens/scenario/ventilatore/fisica';

function stato(drive: Record<string, number>, asincronia: unknown = null): StatoVentilatore {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: 'PS' as never }, 0).istantanea;
  const s = statoDa({ ...ist, drive: drive as never, asincronia: asincronia as never });
  return { ...s, impostazioni: { ...s.impostazioni, psLevel: 10, peep: 5, triggerFlow: 2 }, fisiologia: { ...s.fisiologia, compliance: 50, resistenza: 10 } } as StatoVentilatore;
}
/** Di quanto la Paw supera, nell'insufflazione, il valore che tiene a metà atto: la punta di ogni atto. */
function punte(s: StatoVentilatore): number[] {
  return attiRecenti(120, s, 30).slice(-6).filter((a) => a.innescato).map((a) => {
    const meta = campioneMotore((a.inizio + a.fineInsp) / 2, s).paw;
    let mx = -Infinity;
    for (let t = (a.inizio + a.fineInsp) / 2; t < a.fineInsp; t += 0.005) mx = Math.max(mx, campioneMotore(t, s).paw);
    return mx - Math.min(meta, 15);
  });
}
const max = (x: number[]) => Math.max(...x);

describe('la punta a fine insufflazione (Arnal)', () => {
  it('nessuna punta col rilascio lento di uno sforzo moderato', () => {
    svuotaMemoriaMotore();
    expect(max(punte(stato({ frequenza: 16, intensita: 0.5 })))).toBeLessThan(0.5);
  });
  it('2–5 cmH₂O quando il paziente molla di colpo un grande sforzo', () => {
    svuotaMemoriaMotore();
    const p = punte(stato({ frequenza: 16, intensita: 0.9 }));
    expect(p.length).toBeGreaterThan(2);
    expect(Math.min(...p)).toBeGreaterThan(1.5);
    expect(max(p)).toBeLessThan(5);
  });
  it('e quando spinge per uscire nel ciclaggio ritardato', () => {
    svuotaMemoriaMotore();
    const p = punte(stato({ frequenza: 16, intensita: 0.6, espirioAttivo: 0.7 }, { tipo: 'ciclaggio-ritardato', quota: 1 }));
    expect(max(p)).toBeGreaterThan(2);
    expect(max(p)).toBeLessThan(5);
  });
});
