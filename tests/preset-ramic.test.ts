// I preset del paziente dentro quello che si vede in terapia intensiva: l'1°–99° percentile di RAMIC-I in volume e
// pressione controllata (Santos-Pulpón et al., RAMIC-I v3.0, CORA 2025, DOI 10.34810/data2509, CC BY 4.0; 155 pazienti,
// intervalli di 10 minuti). È una popolazione, non una malattia: il percentile largo lascia ai preset le loro
// caratteristiche — la BPCO ha la resistenza alta — e ferma i numeri che in un paziente vero non ci sono.
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { attiRecenti, svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import { polmoneOra, PRESET_FISIOLOGIA } from '../device/screens/scenario/ventilatore/fisica';

const RAMIC = {
  compliance: [15.03, 122.11],
  resistenza: [2.29, 29.88],
  plateau: [8.6, 28.8],
  stressIndex: [0.66, 1.23],
} as const;

/** Fuori dalla popolazione per scelta: il broncoscopio nel tubo, che in RAMIC-I non c'è. */
const ECCEZIONI: Record<string, string[]> = { fibroscopia: ['resistenza'] };

describe('i preset contro RAMIC-I', () => {
  for (const [nome, p] of Object.entries(PRESET_FISIOLOGIA)) {
    it(`${nome}: meccanica e misure in VC dentro l'1°–99° percentile`, () => {
      const salta = ECCEZIONI[nome] ?? [];
      const f = p.fisiologia;
      expect(f.compliance).toBeGreaterThanOrEqual(RAMIC.compliance[0]);
      expect(f.compliance).toBeLessThanOrEqual(RAMIC.compliance[1]);
      if (!salta.includes('resistenza')) {
        expect(f.resistenza).toBeGreaterThanOrEqual(RAMIC.resistenza[0]);
        expect(f.resistenza).toBeLessThanOrEqual(RAMIC.resistenza[1]);
      }
      svuotaMemoriaMotore();
      let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
      ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
      ist = applica(ist, { tipo: 'modalita', modalita: 'VC' as never }, 0).istantanea;
      // passivo, come i pazienti dove RAMIC-I misura plateau e stress index
      const s = polmoneOra(statoDa({ ...ist, fisiologia: { ...ist.fisiologia, ...f }, drive: { frequenza: 0, intensita: 0 } }));
      const atti = attiRecenti(100, s, 20);
      const plat = atti.reduce((x, a) => x + a.palvFineInsp, 0) / atti.length;
      expect(plat).toBeGreaterThanOrEqual(RAMIC.plateau[0]);
      expect(plat).toBeLessThanOrEqual(RAMIC.plateau[1]);
      const si = atti.map((a) => a.stressIndex).filter((x): x is number => x !== null);
      for (const x of si) {
        expect(x).toBeGreaterThanOrEqual(RAMIC.stressIndex[0]);
        expect(x).toBeLessThanOrEqual(RAMIC.stressIndex[1]);
      }
    });
  }
});
