/**
 * Realismo del motore: il regolatore di pressione aggiunge flusso solo alla velocità che la pressurizzazione
 * consente (fame di flusso anche in pressione); l'auto-trigger non sposta la griglia degli atti obbligati e non si perde se cade in inspirazione.
 */
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { svuotaMemoriaMotore, campioneMotore, attiRecenti, asincronieNelTempo } from '../device/screens/scenario/ventilatore/motore';
import { polmoneOra, type StatoVentilatore } from '../device/screens/scenario/ventilatore/fisica';
import { asincroniaPossibile } from '../device/screens/scenario/ventilatore/asincronie';

function stato(modalita: string, imp: Record<string, unknown>, drive: any, asincronia: any = null): StatoVentilatore {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  const s = polmoneOra(statoDa({ ...ist, drive, asincronia }));
  return { ...s, impostazioni: { ...s.impostazioni, ...imp }, fisiologia: { ...s.fisiologia, compliance: 45, resistenza: 10, reclutabilita: 0, limitazioneFlusso: 0, secrezioni: 0 }, umidificatore: null };
}
function atti(da: number, a: number, s: StatoVentilatore) {
  const out: ReturnType<typeof attiRecenti> = [];
  for (let t = da; t < a; t += 10) out.push(...attiRecenti(t + 25, s, 39).filter((x) => x.inizio >= t && x.inizio < Math.min(a, t + 10)));
  return out;
}
/** Lo scavo medio della Paw sotto il livello impostato, nella prima metà degli atti innescati. */
function scavo(s: StatoVentilatore, livello: number) {
  const v: number[] = [];
  for (const a of atti(60, 120, s).filter((x) => x.innescato)) {
    let peggio = 0;
    for (let t = a.inizio + 0.25; t < a.inizio + (a.fineInsp - a.inizio) / 2; t += 0.005) peggio = Math.max(peggio, livello - campioneMotore(t, s).paw);
    v.push(peggio);
  }
  return v.reduce((x, y) => x + y, 0) / Math.max(1, v.length);
}

describe('regolatore di pressione e pressurizzazione', () => {
  it('la fame di flusso è possibile anche in PC, PRVC e PS', () => {
    for (const m of ['PC', 'PRVC', 'PS']) expect(asincroniaPossibile('fame-di-flusso', m), m).toBe(true);
  });

  it('gli atti normali di un paziente attivo non cambiano: lo scavo resta sotto 0,5 cmH₂O con salita fino a 0,2 s', () => {
    svuotaMemoriaMotore();
    for (const r of [0.1, 0.2]) expect(scavo(stato('PS', { psLevel: 10, peep: 5, triggerFlow: 2, flowCycleOffPercent: 25, inspiratoryRiseTimeSeconds: r }, { frequenza: 16, intensita: 0.7 }), 15)).toBeLessThan(0.5);
  });

  it('in PS uno sforzo rapido scava la Paw più con una salita lenta che con una rapida', () => {
    svuotaMemoriaMotore();
    const imp = { psLevel: 10, peep: 5, triggerFlow: 2, flowCycleOffPercent: 25 };
    const drive = { frequenza: 16, intensita: 0.7 };
    const fame = { tipo: 'fame-di-flusso', quota: 1, grado: 3 };
    const lenta = scavo(stato('PS', { ...imp, inspiratoryRiseTimeSeconds: 0.4 }, drive, fame), 15);
    const rapida = scavo(stato('PS', { ...imp, inspiratoryRiseTimeSeconds: 0.05 }, drive, fame), 15);
    expect(lenta).toBeGreaterThan(6);
    expect(rapida).toBeLessThan(1);
  });
});

describe('auto-trigger in volume controllato', () => {
  it('gli auto-trigger chiesti compaiono come atti innescati, e la griglia degli obbligati resta ferma', () => {
    svuotaMemoriaMotore();
    const s = stato('VC', { volume: 450, frequency: 12, ratio: '1:2', peep: 5, triggerFlow: 2, triggerControllata: 1 }, { frequenza: 0, intensita: 0 }, { tipo: 'auto-trigger', quota: 0.3 });
    const ev = asincronieNelTempo(60, 360, s).filter((e) => e.tipo === 'auto-trigger').length;
    const a = atti(60, 360, s);
    const innescati = a.filter((x) => x.innescato).length;
    expect(ev).toBeGreaterThan(10);
    expect(innescati / ev).toBeGreaterThan(0.8);
    // gli obbligati restano a passo 5 s (12/min): nessun intervallo fra obbligati vicini scende sotto il periodo
    const obbl = a.filter((x) => !x.innescato).map((x) => x.inizio);
    const passi = obbl.slice(1).map((t, i) => t - obbl[i]);
    for (const p of passi) expect(Math.abs(p / 5 - Math.round(p / 5))).toBeLessThan(0.05);
  }, 60000);
});
