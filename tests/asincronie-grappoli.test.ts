// Le asincronie a grappoli, con i passaggi di RAMIC-I (Santos-Pulpón et al., CORA 2025, DOI 10.34810/data2509),
// e l'elenco delle asincronie che il motore ha davvero fatto.
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { asincronieNelTempo, attiRecenti, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import { polmoneOra } from '../device/screens/scenario/ventilatore/fisica';
import { livelloGrappolo, pesoGrappolo, presetRamic, RAMIC_PASSAGGI, RAMIC_STAZIONARIA, RAMIC_PESI, GRAPPOLI_COMPRESSI, type ImpostazioniAsincronia } from '../device/screens/scenario/ventilatore/asincronie';

function stato(modalita: string, asincronia: ImpostazioniAsincronia, drive = { frequenza: 16, intensita: 0.5 }) {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  return polmoneOra(statoDa({ ...ist, drive, asincronia }));
}

/** Gli atti cominciati fra `da` e `a`, contati a finestre che i blocchi coprono (ognuno una volta, per l'inizio). */
function atti(da: number, a: number, s: ReturnType<typeof stato>) {
  let n = 0;
  for (let t = da; t < a; t += 10) n += attiRecenti(t + 25, s, 39).filter((x) => x.inizio >= t && x.inizio < Math.min(a, t + 10)).length;
  return n;
}

describe('la catena dei grappoli', () => {
  it('rifà i passaggi e il tempo per livello di RAMIC-I', () => {
    const conta = RAMIC_PASSAGGI.map(() => [0, 0, 0, 0]);
    const tempo = [0, 0, 0, 0];
    const N = 200000;
    let prima = livelloGrappolo(0, 7, 1);
    for (let k = 1; k < N; k++) {
      const l = livelloGrappolo(k, 7, 1);
      conta[prima][l]++;
      tempo[l]++;
      prima = l;
    }
    for (let i = 0; i < 4; i++) {
      const tot = conta[i].reduce((x, y) => x + y, 0);
      for (let j = 0; j < 4; j++) expect(Math.abs(conta[i][j] / tot - RAMIC_PASSAGGI[i][j]), `${i}→${j}`).toBeLessThan(0.02);
      expect(Math.abs(tempo[i] / N - RAMIC_STAZIONARIA[i])).toBeLessThan(0.02);
    }
  });

  it('è la stessa per lo stesso seme, e un\'altra per un altro', () => {
    const a = Array.from({ length: 300 }, (_, k) => livelloGrappolo(k * 60, 3, 60));
    expect(Array.from({ length: 300 }, (_, k) => livelloGrappolo(k * 60, 3, 60))).toEqual(a);
    expect(Array.from({ length: 300 }, (_, k) => livelloGrappolo(k * 60, 4, 60))).not.toEqual(a);
  });

  it('senza grappoli la quota non cambia', () => {
    expect(pesoGrappolo(1234, { tipo: 'reverse-trigger', quota: 0.5 }, 1)).toBe(1);
    expect(pesoGrappolo(1234, null, 1)).toBe(1);
  });
});

describe('il motore a grappoli', () => {
  it('in volume controllato, reverse trigger al 100% nel grappolo: le asincronie seguono il livello', () => {
    svuotaMemoriaMotore();
    const asinc: ImpostazioniAsincronia = { tipo: 'reverse-trigger', quota: 1, grappoli: { intervalloSec: GRAPPOLI_COMPRESSI } };
    const s = stato('VC', asinc, { frequenza: 0, intensita: 0.5 });
    const perLivello = [[0, 0], [0, 0], [0, 0], [0, 0]];
    for (let k = 1; k < 60; k++) {
      const da = k * 60, a = da + 60;
      const l = livelloGrappolo(da, s.seme, 60);
      perLivello[l][0] += asincronieNelTempo(da, a, s).length;
      perLivello[l][1] += atti(da, a, s);
    }
    for (let l = 0; l < 4; l++) {
      const [ev, n] = perLivello[l];
      if (n < 30) continue;
      expect(Math.abs(ev / n - RAMIC_PESI[l]), `livello ${l + 1}: ${ev}/${n}`).toBeLessThan(0.08);
    }
  }, 120000);

  it('senza grappoli l\'indice è la quota', () => {
    svuotaMemoriaMotore();
    for (const [mod, tipo, drive] of [['VC', 'reverse-trigger', 0], ['VC', 'sforzo-inefficace', 12], ['PS', 'sforzo-inefficace', 20], ['PS', 'ciclaggio-precoce', 20]] as const) {
      const s = stato(mod, { tipo, quota: 0.3 }, { frequenza: drive, intensita: 0.5 });
      const ev = asincronieNelTempo(60, 600, s).length;
      // gli sforzi inefficaci non sono atti: si contano sugli sforzi del paziente
      const n = tipo === 'sforzo-inefficace' && mod === 'PS' ? (600 - 60) / (60 / drive) : atti(60, 600, s);
      expect(Math.abs(ev / n - 0.3), `${mod} ${tipo}: ${ev}/${n}`).toBeLessThan(0.08);
    }
  }, 120000);

  it('le preimpostazioni di RAMIC-I ci sono per VC, PC e PS, e vanno a grappoli dal vero', () => {
    for (const m of ['VC', 'PC', 'PS']) {
      const p = presetRamic(m)!;
      expect(p.asincronia.grappoli?.intervalloSec).toBe(600);
      const tot = p.asincronia.quota + (p.asincronia.insieme ?? []).reduce((x, y) => x + y.quota, 0);
      expect(Math.abs(tot - 0.277)).toBeLessThan(0.02);
    }
    expect(presetRamic('CPAP')).toBeNull();
  });
});

describe('l\'indice per il docente, dal battito', () => {
  it('con reverse trigger al 50% l\'indice è la metà e il carico è sostenuto; senza, zero', async () => {
    const { battiFino } = await import('../device/screens/scenario/ventilatore/istantanea');
    const { indiceUltimi, caricoSostenuto } = await import('../device/screens/scenario/ventilatore/asincronie');
    for (const quota of [0.5, 0]) {
      svuotaMemoriaMotore();
      let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
      ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
      ist = { ...ist, drive: { frequenza: 0, intensita: 0.5 }, asincronia: quota ? { tipo: 'reverse-trigger', quota } : null };
      for (let t = 2; t <= 420; t += 2) ist = battiFino(ist, t - 2, t, (x) => x);
      const ai = indiceUltimi(ist.asincronieMinuti, 420, 5)!;
      expect(ai.atti).toBeGreaterThan(50);
      expect(Math.abs(ai.indice - quota), `quota ${quota}: ${ai.indice}`).toBeLessThan(0.12);
      expect(caricoSostenuto(ist.asincronieMinuti, 420)).toBe(quota > 0);
    }
  }, 120000);
});
