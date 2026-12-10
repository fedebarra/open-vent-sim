// PTPmus (Telias, AJRCCM 2023) ed entropia campionaria del flusso (Sarlabous, Sci Rep 2020).
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { svuotaMemoriaMotore } from '../device/screens/scenario/ventilatore/motore';
import { polmoneOra } from '../device/screens/scenario/ventilatore/fisica';
import { entropiaCampionaria, entropiaPaw, ptpMus } from '../device/screens/scenario/ventilatore/sforzo';

function stato(modalita: string, drive: { frequenza: number; intensita: number; variabilita?: number }, asincronia: any = null) {
  let ist = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  ist = applica(ist, { tipo: 'modalita', modalita: modalita as never }, 0).istantanea;
  return polmoneOra(statoDa({ ...ist, drive, asincronia }));
}

describe('PTPmus', () => {
  it('zero senza sforzo, cresce col drive', () => {
    svuotaMemoriaMotore();
    expect(ptpMus(stato('VC', { frequenza: 0, intensita: 0 }), 60, 120)!.totale).toBe(0);
    const poco = ptpMus(stato('PS', { frequenza: 16, intensita: 0.3 }), 60, 120)!.totale;
    const tanto = ptpMus(stato('PS', { frequenza: 16, intensita: 0.8 }), 60, 120)!.totale;
    expect(poco).toBeGreaterThan(20);
    expect(tanto).toBeGreaterThan(poco * 2);
  });

  it('gli sforzi inefficaci in pressione di supporto sono lavoro che la macchina non assiste', () => {
    svuotaMemoriaMotore();
    const pulito = ptpMus(stato('PS', { frequenza: 16, intensita: 0.5 }), 60, 180)!;
    const ie = ptpMus(stato('PS', { frequenza: 16, intensita: 0.5 }, { tipo: 'sforzo-inefficace', quota: 0.5 }), 60, 180)!;
    expect(ie.nonAssistito / ie.totale).toBeGreaterThan(pulito.nonAssistito / Math.max(1e-9, pulito.totale) + 0.1);
  });
});

describe('entropia campionaria', () => {
  it('zero per una serie periodica, alta per il rumore', () => {
    const sin = Array.from({ length: 600 }, (_, i) => Math.sin(i / 5));
    let x = 1;
    const rumore = Array.from({ length: 600 }, () => ((x = (x * 16807) % 2147483647) / 2147483647));
    expect(entropiaCampionaria(sin)!).toBeLessThan(0.4);
    expect(entropiaCampionaria(rumore)!).toBeGreaterThan(1.5);
  });

  it('la Paw del paziente passivo è più regolare di quella di chi lotta, o perde sforzi', () => {
    svuotaMemoriaMotore();
    const passivo = entropiaPaw(stato('VC', { frequenza: 0, intensita: 0 }), 60, 120)!;
    const lotta = entropiaPaw(stato('PS', { frequenza: 22, intensita: 0.7, variabilita: 1 }, { tipo: 'doppio-ciclo', quota: 0.3, insieme: [{ tipo: 'sforzo-inefficace', quota: 0.2 }] }), 60, 120)!;
    // Lo sforzo inefficace non chiude più il circuito (Arnal 2018, §4.1.6): in PS la Paw scende di poco. La lotta
    // resta più irregolare del passivo (circa 1,46×), ma la soglia di 1,5× contava sui cali da occlusione.
    expect(lotta).toBeGreaterThan(passivo * 1.25);
    const ie = entropiaPaw(stato('VC', { frequenza: 14, intensita: 0.5 }, { tipo: 'sforzo-inefficace', quota: 0.5 }), 60, 120)!;
    expect(ie).toBeGreaterThan(passivo * 1.5);
  });
});
