/**
 * La catena di misura come sugli schermi veri (Arnal, Monitoring Mechanical Ventilation Using Ventilator Waveforms,
 * Springer 2018, fig. 2.2.1, 3.12, 4.1.19): appena la valvola espiratoria apre la Paw scende sotto la PEEP e risale,
 * due-tre oscillazioni smorzate in un quarto di secondo; Paw e flusso hanno un rumore fine. Sono la valvola e il
 * sensore: i valori misurati, il polmone e il trigger non cambiano.
 */
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { attiRecenti, campioneMotore, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import type { StatoVentilatore } from '../device/screens/scenario/ventilatore/fisica';

function stato(modalita: string, imp: Record<string, unknown>, artefattiMisura: number, drive = { frequenza: 0, intensita: 0 }): StatoVentilatore {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  const s = statoDa({ ...ist, drive: drive as never });
  return { ...s, impostazioni: { ...s.impostazioni, ...imp }, fisiologia: { ...s.fisiologia, compliance: 50, resistenza: 10, artefattiMisura } } as StatoVentilatore;
}
const VC = { volume: 500, frequency: 15, peep: 5, ratio: '1:2' };
const media = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

describe('la catena di misura (Arnal)', () => {
  it('a 0 le curve sono quelle di prima, a 1 la Paw si assesta sotto la PEEP dopo il ciclaggio', () => {
    svuotaMemoriaMotore();
    const pulito = stato('VC', VC, 0), vero = stato('VC', VC, 1);
    const atto = attiRecenti(100, pulito, 20).at(-1)!;
    let minPulito = Infinity, minVero = Infinity, passaggi = 0, prima = 0;
    for (let u = 0.02; u < 0.6; u += 0.005) {
      const t = atto.fineInsp + u;
      minPulito = Math.min(minPulito, campioneMotore(t, pulito).paw);
      const d = campioneMotore(t, vero).paw - campioneMotore(t, pulito).paw;
      minVero = Math.min(minVero, campioneMotore(t, vero).paw);
      if (Math.sign(d) !== Math.sign(prima) && Math.abs(d) > 0.2) passaggi++;
      if (Math.abs(d) > 0.2) prima = d;
    }
    // il salto è di circa 10 cmH₂O (picco 15, PEEP 5): la Paw va circa 1 cmH₂O sotto la PEEP, non di più di 2
    expect(minPulito - minVero).toBeGreaterThan(0.7);
    expect(minPulito - minVero).toBeLessThan(2);
    // due-tre oscillazioni, non una sola discesa
    expect(passaggi).toBeGreaterThanOrEqual(3);
    // e passato il mezzo secondo resta solo il rumore fine
    for (let u = 0.8; u < 1.8; u += 0.05) {
      const t = atto.fineInsp + u;
      expect(Math.abs(campioneMotore(t, vero).paw - campioneMotore(t, pulito).paw)).toBeLessThan(0.2);
      expect(Math.abs(campioneMotore(t, vero).flusso - campioneMotore(t, pulito).flusso)).toBeLessThan(0.6);
    }
  });

  it('i valori misurati, il polmone e il trigger non cambiano', () => {
    svuotaMemoriaMotore();
    for (const [modalita, imp, drive] of [
      ['VC', VC, { frequenza: 0, intensita: 0 }],
      ['PS', { psLevel: 10, peep: 5, triggerFlow: 2 }, { frequenza: 18, intensita: 0.5 }],
    ] as const) {
      const a0 = attiRecenti(120, stato(modalita, imp, 0, drive), 60), a1 = attiRecenti(120, stato(modalita, imp, 1, drive), 60);
      expect(a1.length).toBe(a0.length);
      expect(a1.map((a) => a.innescato)).toEqual(a0.map((a) => a.innescato));
      const rel = (k: 'vti' | 'vte' | 'palvFineInsp') => Math.abs(media(a1.map((a) => a[k])) / media(a0.map((a) => a[k])) - 1);
      expect(rel('vti')).toBeLessThan(0.005);
      expect(rel('vte')).toBeLessThan(0.005);
      expect(rel('palvFineInsp')).toBeLessThan(0.005);
    }
  });
});

describe('di serie realistiche, pulite in modalità didattica', () => {
  it('senza scelta della regia le curve hanno gli artefatti; la modalità didattica li toglie', async () => {
    const { curveDaMostrare } = await import('../device/screens/scenario/ventilatore/didattica');
    svuotaMemoriaMotore();
    let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
    ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
    const diSerie = statoDa(ist);
    expect(diSerie.fisiologia.artefattiMisura).toBeUndefined();
    const didattica = curveDaMostrare(diSerie, true);
    expect(didattica.fisiologia.artefattiMisura).toBe(0);
    expect(curveDaMostrare(diSerie, false)).toBe(diSerie);
    // di serie, a metà espirio, c'è il rumore: la Paw non è identica a quella pulita; in didattica sì
    const atto = attiRecenti(100, diSerie, 20).at(-1)!;
    let diverso = 0, uguale = 0;
    for (let u = 0.8; u < 1.6; u += 0.02) {
      const t = atto.fineInsp + u;
      const base = campioneMotore(t, { ...diSerie, fisiologia: { ...diSerie.fisiologia, artefattiMisura: 0 } }).paw;
      if (Math.abs(campioneMotore(t, diSerie).paw - base) > 0.01) diverso++;
      if (Math.abs(campioneMotore(t, didattica).paw - base) < 1e-9) uguale++;
    }
    expect(diverso).toBeGreaterThan(10);
    expect(uguale).toBe(40);
  });
});
