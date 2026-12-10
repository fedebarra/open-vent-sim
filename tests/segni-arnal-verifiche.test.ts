/**
 * Segni che il motore già dava e che il confronto con Arnal (Monitoring Mechanical Ventilation Using Ventilator
 * Waveforms, Springer 2018) chiede di non perdere: la forma del flusso con lo sforzo in supporto (§4.1.15), il
 * ciclaggio precoce (§4.1.18) e l'autotrigger (§4.1.8). Misure in `docs/confronto-arnal.md`, punti 4–6.
 * Curve pulite (artefattiMisura 0): si misura il polmone, non il sensore.
 */
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { asincronieNelTempo, attiRecenti, campioneMotore, svuotaMemoriaMotore, type AttoMotore } from '../device/screens/scenario/ventilatore/motore';
import { polmoneOra, type StatoVentilatore } from '../device/screens/scenario/ventilatore/fisica';
import type { ImpostazioniAsincronia } from '../device/screens/scenario/ventilatore/asincronie';

function stato(modalita: string, imp: Record<string, unknown>, drive: { frequenza: number; intensita: number }, asincronia: ImpostazioniAsincronia | null): StatoVentilatore {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  const s = polmoneOra(statoDa({ ...ist, drive: drive as never, asincronia }));
  return { ...s, impostazioni: { ...s.impostazioni, ...imp }, fisiologia: { ...s.fisiologia, compliance: 50, resistenza: 10, artefattiMisura: 0 } } as StatoVentilatore;
}
const IMP: Record<string, Record<string, unknown>> = {
  PS: { psLevel: 10, peep: 5, triggerFlow: 2 },
  PC: { pressureTarget: 15, peep: 5, frequency: 14, ratio: '1:2', triggerFlow: 2, triggerControllata: 1 },
  VC: { volume: 450, peep: 5, frequency: 14, ratio: '1:2', triggerFlow: 2, triggerControllata: 1 },
};
const mediana = (x: number[]) => [...x].sort((a, b) => a - b)[Math.floor(x.length / 2)];

/** Gli atti fra 80 e 320 s, divisi fra quelli dove il motore ha messo l'asincronia e gli altri. */
function atti(s: StatoVentilatore, tipo?: string) {
  const tutti: AttoMotore[] = [];
  for (let T = 80; T < 320; T += 20) for (const a of attiRecenti(T + 20, s, 39)) if (a.inizio >= T && a.inizio < T + 20) tutti.push(a);
  const ev = tipo ? asincronieNelTempo(80, 320, s).filter((e) => e.tipo === tipo) : [];
  const segnati = new Set(ev.map((e) => tutti.find((a) => Math.abs(a.inizio - e.t) < 0.4)).filter(Boolean) as AttoMotore[]);
  return { segnati: [...segnati], altri: tutti.filter((a) => !segnati.has(a)) };
}
function picco(s: StatoVentilatore, a: AttoMotore) {
  let pk = 0, tpk = a.inizio;
  for (let t = a.inizio; t < a.fineInsp; t += 0.005) { const f = campioneMotore(t, s).flusso; if (f > pk) { pk = f; tpk = t; } }
  return { pk, tpk };
}
/** Flusso a metà della discesa sul picco: 0,5 è l'esponenziale passiva, più su il flusso arrotondato dello sforzo. */
function forma(s: StatoVentilatore, a: AttoMotore) {
  const { pk, tpk } = picco(s, a);
  return campioneMotore((tpk + a.fineInsp) / 2, s).flusso / pk;
}
/** Quanto la Paw scende sotto la PEEP nei 0,3 s prima dell'atto. */
function caloPrima(s: StatoVentilatore, a: AttoMotore) {
  let c = 0;
  for (let t = a.inizio - 0.3; t < a.inizio; t += 0.005) c = Math.max(c, 5 - campioneMotore(t, s).paw);
  return c;
}

describe('forma del flusso con lo sforzo in supporto (Arnal §4.1.15)', () => {
  it('lo sforzo arrotonda il flusso; l\'atto passivo scende come un\'esponenziale', () => {
    svuotaMemoriaMotore();
    // gli atti passivi sono gli autotrigger, nello stesso paziente
    const s = stato('PS', IMP.PS, { frequenza: 16, intensita: 0.5 }, { tipo: 'auto-trigger', quota: 0.4 });
    const { segnati, altri } = atti(s, 'auto-trigger');
    const passivo = mediana(segnati.map((a) => forma(s, a)));
    expect(passivo).toBeGreaterThan(0.4);
    expect(passivo).toBeLessThan(0.6);
    for (const intensita of [0.3, 0.8]) {
      const t = stato('PS', IMP.PS, { frequenza: 16, intensita }, null);
      expect(mediana(atti(t).altri.filter((a) => a.innescato).map((a) => forma(t, a))), `intensità ${intensita}`).toBeGreaterThan(passivo + 0.12);
    }
    expect(altri.length).toBeGreaterThan(20);
  });
});

describe('ciclaggio precoce (Arnal §4.1.18)', () => {
  it('il paziente tira ancora quando la macchina stacca: il flusso espiratorio iniziale è più basso', () => {
    svuotaMemoriaMotore();
    for (const modalita of ['PS', 'PC', 'VC']) {
      const s = stato(modalita, IMP[modalita], { frequenza: 16, intensita: 0.5 }, { tipo: 'ciclaggio-precoce', quota: 0.4 });
      const { segnati, altri } = atti(s, 'ciclaggio-precoce');
      expect(segnati.length, modalita).toBeGreaterThan(10);
      const iniziale = (a: AttoMotore) => -campioneMotore(a.fineInsp + 0.15, s).flusso;
      // PS 0,75, PC 0,90, VC 0,46 delle altre espirazioni
      expect(mediana(segnati.map(iniziale)) / mediana(altri.map(iniziale)), modalita).toBeLessThan(0.93);
    }
  });
});

describe('autotrigger (Arnal §4.1.8)', () => {
  it('nessun calo della Paw prima dell\'atto, picco di flusso più basso degli atti innescati dal paziente', () => {
    svuotaMemoriaMotore();
    for (const intensita of [0.3, 0.5, 0.8]) {
      const s = stato('PS', IMP.PS, { frequenza: 16, intensita }, { tipo: 'auto-trigger', quota: 0.4 });
      const { segnati, altri } = atti(s, 'auto-trigger');
      const innescati = altri.filter((a) => a.innescato);
      expect(segnati.length).toBeGreaterThan(10);
      expect(mediana(segnati.map((a) => caloPrima(s, a))), `intensità ${intensita}`).toBeLessThan(0.05);
      expect(mediana(innescati.map((a) => caloPrima(s, a))), `intensità ${intensita}`).toBeGreaterThan(0.25);
      expect(mediana(segnati.map((a) => picco(s, a).pk)) / mediana(innescati.map((a) => picco(s, a).pk)), `intensità ${intensita}`).toBeLessThan(0.9);
    }
  });
});
