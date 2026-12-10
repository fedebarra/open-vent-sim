// Una regolazione confermata vale dall'atto dopo: l'atto in corso non si spezza.
import { describe, it, expect } from 'vitest';
import { istantaneaIniziale, applica, statoDa } from '../device/screens/scenario/ventilatore/istantanea';
import { attiRecenti, campioneMotore } from '../device/screens/scenario/ventilatore/motore';
import { polmoneOra, PRESET_FISIOLOGIA } from '../device/screens/scenario/ventilatore/fisica';

function partito(ambiente: 'invasiva' | 'niv' = 'invasiva') {
  let ist = istantaneaIniziale(ambiente, 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
  ist = applica(ist, { tipo: 'standby', ventilando: true }, 0).istantanea;
  return applica(ist, { tipo: 'modalita', modalita: (ambiente === 'niv' ? 'PS' : 'VC') as never }, 0).istantanea;
}

describe('la frequenza nuova parte dall\'atto dopo', () => {
  it('in VC 12 → 14 a metà espirio: la griglia nuova comincia sul prossimo atto della vecchia', () => {
    const prima = partito();
    const tSec = 101.7; // gli atti a 12/min cadono ogni 5 s: 100, 105, ...
    const dopo = applica(prima, { tipo: 'parametro', chiave: 'frequency', valore: 14 }, tSec).istantanea;
    const o = dopo.origineMacchina!;
    const vecchi = attiRecenti(tSec + 15, statoDa(prima), 15).map((a) => a.inizio);
    expect(o).toBeCloseTo(vecchi.find((t) => t > tSec)!, 3);
    // con le impostazioni nuove c'è un atto che comincia proprio lì, e poi ogni 60/14 s
    const nuovi = attiRecenti(o + 12, statoDa(dopo), 12.01).map((a) => a.inizio);
    expect(nuovi[0]).toBeCloseTo(o, 2);
    expect(nuovi[1] - nuovi[0]).toBeCloseTo(60 / 14, 2);
    // e sul fronte le due curve si incontrano: la vecchia finisce l'espirio
    // alla PEEP, la nuova comincia lì l'insufflazione col volume da zero.
    const vecchio = campioneMotore(o - 0.01, statoDa(prima));
    const nuovo = campioneMotore(o + 0.02, statoDa(dopo));
    expect(Math.abs(vecchio.paw - 5)).toBeLessThan(0.5);
    // a fine espirio il flusso è a zero: sul display, entro il rumore fine del sensore (curve realistiche)
    expect(vecchio.flusso).toBeLessThanOrEqual(0.5);
    expect(nuovo.flusso).toBeGreaterThan(10);
    expect(nuovo.volume).toBeLessThan(25);
  });

  it('una seconda regolazione prima che la prima parta non sposta l\'origine', () => {
    const prima = partito();
    const a = applica(prima, { tipo: 'parametro', chiave: 'frequency', valore: 14 }, 101.7).istantanea;
    const b = applica(a, { tipo: 'parametro', chiave: 'volume', valore: 450 }, 102.5).istantanea;
    expect(b.origineMacchina).toBe(a.origineMacchina);
  });

  it('a macchina ferma non c\'è un atto da aspettare: la griglia resta quella di sempre', () => {
    const ferma = istantaneaIniziale('invasiva', 0, { pesoKg: 70, etco2: null, spo2: null, heartRate: 80, map: null });
    const dopo = applica(ferma, { tipo: 'parametro', chiave: 'frequency', valore: 14 }, 50).istantanea;
    expect(dopo.origineMacchina ?? 0).toBe(0);
  });
});

describe('seguiRegolazione: chi disegna tiene lo stato di prima fino all\'atto dopo', () => {
  it('fino all\'origine lo stato vecchio, poi il nuovo; una seconda regolazione tiene il primo', async () => {
    const { seguiRegolazione, statoAllIstante } = await import('../device/screens/scenario/ventilatore/onde');
    const ist0 = partito();
    const ist1 = applica(ist0, { tipo: 'parametro', chiave: 'frequency', valore: 14 }, 101.7).istantanea;
    const ist2 = applica(ist1, { tipo: 'parametro', chiave: 'volume', valore: 450 }, 102.5).istantanea;
    const [s0, s1, s2] = [ist0, ist1, ist2].map(statoDa);
    const t1 = seguiRegolazione(s0, s1, null, 101.8)!;
    expect(t1.vecchio).toBe(s0);
    expect(statoAllIstante(104, s1, t1)).toBe(s0);
    expect(statoAllIstante(t1.fino + 0.01, s1, t1)).toBe(s1);
    const t2 = seguiRegolazione(s1, s2, t1, 102.6);
    expect(t2?.vecchio).toBe(s0);
    // passata l'origine, nessuna transizione
    expect(seguiRegolazione(s2, s2, t2, t1.fino + 1)).toBeNull();
  });
});

describe('i loop: ogni atto con lo stato e sulla griglia di quando è stato dato', () => {
  // Come nell'app: uno stato nuovo a ogni battito (2 s) e a ogni regolazione, la transizione rifatta da
  // Ventilatore.tsx, e Loop.tsx che a ogni fotogramma ricorda lo stato e taglia gli atti.
  type Cambi = Record<string, number | string>
  const applicaCambi = (ist: ReturnType<typeof partito>, imp: Cambi, t: number) => {
    for (const [chiave, valore] of Object.entries(imp))
      if (chiave === 'drive') ist = { ...ist, drive: { ...ist.drive, frequenza: valore as number, intensita: 0.6 } };
      else if (chiave === 'perditaMaschera') ist = { ...ist, fisiologia: { ...ist.fisiologia, perditaMaschera: valore as number } };
      else if (chiave === 'niv') continue;
      else if (chiave === 'asincronia') ist = { ...ist, asincronia: { tipo: valore as never, quota: 1 } };
      else if (chiave === 'preset') {
        const pr = PRESET_FISIOLOGIA[valore as keyof typeof PRESET_FISIOLOGIA];
        ist = { ...ist, fisiologia: { ...ist.fisiologia, ...pr.fisiologia }, drive: pr.drive };
      } else if (chiave.startsWith('fis.')) ist = { ...ist, fisiologia: { ...ist.fisiologia, [chiave.slice(4)]: valore as number } };
      else if (chiave === 'sfasamentoSpontaneo') ist = { ...ist, sfasamentoSpontaneo: valore as number, frequenzaFase: ist.drive.frequenza };
      else ist = applica(ist, chiave === 'modalita' ? { tipo: 'modalita', modalita: valore as never } : { tipo: 'parametro', chiave: chiave as never, valore: valore as number }, t).istantanea;
    return ist;
  };
  // `catena`: il motore coi blocchi in catena da `motoreDal`, come nell'app (batti lo mette a ogni cambio)
  async function prova(catena: boolean, cambi: [number, Cambi][], iniziali: Cambi = {}, da = 90, a = 140) {
    const { SEGUITO_VUOTO, seguiStato, statoAllIstante } = await import('../device/screens/scenario/ventilatore/onde');
    const { iniziAtti } = await import('../device/screens/scenario/ventilatore/Loop');
    let ist = applicaCambi(partito(iniziali.niv ? 'niv' : 'invasiva'), iniziali, 0);
    if (catena) ist = { ...ist, motoreDal: 0 };
    let stato = statoDa(ist);
    // la verità: lo stato con cui la macchina dà gli atti da ogni origine in poi
    const veri: { o: number; s: ReturnType<typeof statoDa> }[] = [{ o: -Infinity, s: stato }];
    const vero = (t: number) => veri.filter((x) => x.o <= t).pop()!.s;
    // gli inizi veri sono quelli che lo schermo disegna: dove la curva del motore passa a inspirare, un passo alla
    // volta, ognuno dal blocco che lo disegna; e l'origine, dove lo stato cambia
    const memo = new Map<string, number[]>();
    const disegnati = (x: (typeof veri)[number], i: number) => {
      const dopo = veri[i + 1]?.o ?? Infinity;
      const k = `${i}:${dopo}`;
      if (!memo.has(k)) {
        const out: number[] = [x.o, x.s.origineMacchina ?? 0].filter(Number.isFinite);
        // il polmone com'è a questa PEEP, come lo disegna puntoOnda
        const m = polmoneOra(x.s);
        const dalla: number[] = [];
        let fase = -1;
        let n = 0;
        const da0 = Math.round(Math.max(0, x.o, da - 100) / 0.005);
        for (let i = da0; i * 0.005 < Math.min(dopo, a + 40); i++, n++) {
          const t = i * 0.005;
          const f = campioneMotore(t, m).fase;
          if (f === 0 && fase > 0) dalla.push(t);
          // un'inspirazione troncata dalla fine di un blocco, che il blocco dopo non prosegue, è il gradino fra due
          // blocchi che non combaciano, non un atto; a meno che il blocco dopo non abbia anche lui un atto lì: allora
          // è un atto vero e corto che finisce sul confine
          if (fase === 0 && f !== 0 && i % 4000 === 0 && dalla.length && t - dalla[dalla.length - 1] < 0.5) {
            const c = dalla[dalla.length - 1];
            const suoi = attiRecenti(t + 19.999, m, Infinity).filter((at) => at.fine >= t);
            if (!suoi.some((at) => Math.abs(at.inizio - c) <= 0.011)) dalla.pop();
          }
          fase = f;
        }
        // in CPAP la macchina non inspira mai: gli atti sono solo del paziente, e si prendono dal motore
        if (dalla.length) out.push(...dalla);
        else for (let t = Math.floor(Math.max(0, x.o) / 20) * 20 + 19.999; t < Math.min(dopo, a) + 40; t += 20) out.push(...attiRecenti(t, m, Infinity).map((at) => at.inizio));
        memo.set(k, out.filter((t) => t >= x.o - 1e-3 && t < dopo - 1e-3));
      }
      return memo.get(k)!;
    };
    const attiVeri = (fino: number) => veri.flatMap((x, i) => disegnati(x, i)).filter((t) => t < fino);
    // come Ventilatore.tsx a ogni stato nuovo
    let seguito = seguiStato(SEGUITO_VUOTO, stato, da);
    const nuovoStato = (adesso: number) => {
      stato = statoDa(ist);
      seguito = seguiStato(seguito, stato, adesso);
    };
    let prossimoBattito = 2 * Math.ceil(da / 2);
    const resti = [...cambi];
    let controllati = 0;
    for (let ora = da; ora < a; ora += 0.05) {
      while (resti.length && resti[0][0] <= ora) {
        const [t, imp] = resti.shift()!;
        ist = applicaCambi(ist, imp, t);
        if (catena) ist = { ...ist, motoreDal: t };
        nuovoStato(t);
        veri.push({ o: ist.origineMacchina!, s: statoDa(ist) });
      }
      if (ora >= prossimoBattito) { nuovoStato(ora); prossimoBattito += 2; }
      const { stato: s, transizione, storia } = seguito;
      const al = (t: number) => statoAllIstante(t, s!, transizione, storia);
      if (ora < da + 16) continue; // la storia si fa da quando il ventilatore è sullo schermo
      const inizi = iniziAtti(al, ora, 3);
      const atti = attiVeri(ora + 20); // attiRecenti dà solo gli atti finiti: anche quello in corso
      for (const t of inizi.filter((t) => t >= 0)) { // prima di zero non si disegna niente
        const vicino = Math.min(...atti.map((v) => Math.abs(v - t)));
        expect(vicino, `ora ${ora.toFixed(2)}, inizio ${t.toFixed(3)}`).toBeLessThan(0.01);
      }
      expect(inizi[0]).toBeLessThanOrEqual(ora);
      // e sono gli ultimi: nessun atto vero cominciato dopo l'atto in corso, né saltato fra due loop
      const limiti = [ora, ...inizi];
      for (let k = 0; k < 4 && limiti[k] > 0; k++) {
        const saltato = atti.find((v) => v > limiti[k + 1] + 0.05 && v < limiti[k] - 0.05 && (k > 0 || v <= ora));
        expect(saltato, `ora ${ora.toFixed(2)}: un atto a ${saltato?.toFixed(3)} fra ${limiti[k + 1].toFixed(3)} e ${limiti[k].toFixed(3)}`).toBeUndefined();
      }
      // atti interi: mai uno scarto di pochi millisecondi fra due griglie al posto di un atto (un doppio ciclo vero
      // dura poco più di un decimo: gli inizi li controlla la curva disegnata, qui solo lo scarto)
      for (let k = 0; k < 3; k++) expect(inizi[k] - inizi[k + 1], `atto ${k} a ${ora.toFixed(2)}`).toBeGreaterThan(0.05);
      // e ogni punto dei tre atti si campiona con lo stato con cui la macchina l'ha dato
      for (let t = inizi[3]; t <= ora; t += 0.2) {
        expect(al(t).impostazioni, `campione a ${t.toFixed(2)} (ora ${ora.toFixed(2)})`).toEqual(vero(t).impostazioni);
        expect(al(t).origineMacchina ?? 0).toBe(vero(t).origineMacchina ?? 0);
      }
      controllati++;
    }
    expect(controllati).toBeGreaterThan(500);
  }

  const scenari = (p: (...a: Parameters<typeof prova> extends [boolean, ...infer R] ? R : never) => Promise<void>) => {
    it('12 → 14', () => p([[111.7, { frequency: 14 }]]));
    it('12 → 8', () => p([[111.7, { frequency: 8 }]]));
    it('12 → 14 e, un atto dopo, → 20', () => p([[111.7, { frequency: 14 }], [119.2, { frequency: 20 }]]));
    it('due regolazioni prima che parta la prima', () => p([[111.7, { frequency: 14 }], [112.5, { volume: 450 }]]));
    it('solo il volume', () => p([[111.7, { volume: 450 }]]));
    // la prima parte a 115 e la seconda arriva prima del battito delle 116: lo stato della prima non è mai stato
    // ricordato da solo, si ricorda come stato di prima
    it('12 → 14, e il volume dopo che è partita ma prima del battito', () => p([[111.7, { frequency: 14 }], [115.5, { volume: 450 }]]));
    // a 14/min l'atto non cade sul passo del motore: l'origine è qualche millisecondo dopo la griglia
    it('a 14/min, solo il volume', () => p([[111.7, { volume: 450 }]], { frequency: 14 }));
    it('a 14/min, → 20 → 9', () => p([[111.7, { frequency: 20 }], [118.3, { frequency: 9 }]], { frequency: 14 }));
    it('da VC a PC', () => p([[111.7, { modalita: 'PC' }]]));
    it('da VC a PS: gli atti del paziente', () => p([[111.7, { modalita: 'PS' }]]));
    // in PS gli atti li apre il paziente quando vuole: nessuna griglia della macchina li taglia
    // dal controllato allo spontaneo il motore nuovo si rifà un passato: prima dell'origine valgono gli atti di prima
    it('da VC a PS col paziente a 18', () => p([[111.7, { modalita: 'PS' }]], { drive: 18 }));
    it('da VC a CPAP col paziente a 12', () => p([[111.7, { modalita: 'CPAP' }]], { drive: 12 }));
    // atti lenti, più lunghi di un blocco
    it('PS col paziente a 3/min', () => p([[111.7, { psLevel: 12 }]], { modalita: 'PS', drive: 3 }, 60, 170));
    it('PS col paziente a 2/min', () => p([[111.7, { psLevel: 12 }]], { modalita: 'PS', drive: 2 }, 60, 170));
    it('CPAP col paziente a 2/min', () => p([[111.7, { peep: 8 }]], { modalita: 'CPAP', drive: 2 }, 60, 200));
    it('VC a 2/min', () => p([[131.7, { volume: 450 }]], { frequency: 2 }, 60, 230));
    // la maschera staccata: due blocchi vicini non sono d'accordo sull'atto a cavallo del confine
    it('NIV in PS con la maschera staccata', () => p([[111.7, { psLevel: 12 }]], { niv: 1, drive: 18, perditaMaschera: 400 }));
    it('NIV in PS con la maschera che perde', () => p([[111.7, { psLevel: 12 }]], { niv: 1, drive: 18, perditaMaschera: 200 }));
    for (const [perdita, drive] of [[300, 10], [300, 12], [300, 14], [300, 20], [400, 10], [400, 14], [400, 20]])
      it(`NIV in PS, perdita ${perdita}, paziente a ${drive}`, () => p([[111.7, { psLevel: 12 }]], { niv: 1, drive, perditaMaschera: perdita }, 90, 200));
    // il polmone com'è alla PEEP (polmoneOra): la compliance cambia con la PEEP, e con lei i tempi degli atti del paziente
    it('BPCO in PS, PEEP a 10', () => p([[111.7, { peep: 10 }]], { preset: 'bpco', modalita: 'PS', peep: 10 }));
    it('edema polmonare in SIMV, PEEP 10', () => p([[111.7, { frequency: 14 }]], { preset: 'edema-polmonare', modalita: 'SIMV', peep: 10 }));
    it('ARDS in SIMV, PEEP 10', () => p([[111.7, { frequency: 14 }]], { preset: 'ards', modalita: 'SIMV', peep: 10 }));
    it('anafilassi in SIMV, PEEP 10', () => p([[111.7, { frequency: 14 }]], { preset: 'anafilassi', modalita: 'SIMV', peep: 10 }));
    it('PS, resistenza 30, reclutabile, paziente a 24', () => p([[111.7, { psLevel: 12 }]], { modalita: 'PS', drive: 24, 'fis.resistenza': 30, 'fis.reclutabilita': 0.6, peep: 10 }));
    // il gradino fra due blocchi che non combaciano, dove il red team l'ha trovato
    it('NIV in PS, perdita 300, paziente a 12, sul confine dei 320 s', () => p([], { niv: 1, drive: 12, perditaMaschera: 300 }, 290, 345));
    it('NIV in PC, perdita 400, paziente a 16, dai 250 ai 305 s', () => p([], { niv: 1, modalita: 'PC', drive: 16, perditaMaschera: 400 }, 235, 305));
    it('NIV in PC, perdita 150, paziente a 2, sul confine dei 960 s', () => p([], { niv: 1, modalita: 'PC', drive: 2, perditaMaschera: 150 }, 900, 1000));
    it('NIV in PC, perdita 400, paziente a 16', () => p([[111.7, { pressureTarget: 12 }]], { niv: 1, modalita: 'PC', drive: 16, perditaMaschera: 400 }, 90, 200));
    // un atto vero e corto che finisce proprio sul confine di un blocco: non è il gradino, resta un loop suo
    it('PS a 30, ciclaggio al 70 %, atti corti sul confine', () => p([], { modalita: 'PS', flowCycleOffPercent: 70, drive: 30, sfasamentoSpontaneo: 1.52 }, 40, 125));
    // le asincronie: un auto-trigger in piena espirazione il motore lo conta, ma non inspira, e sullo schermo non c'è
    for (const [mod, asinc] of [['PS', 'auto-trigger'], ['VC', 'auto-trigger'], ['PS', 'doppio-ciclo'], ['VC', 'doppio-ciclo'], ['PS', 'ciclaggio-precoce'], ['PS', 'ciclaggio-ritardato'], ['VC', 'reverse-trigger'], ['PS', 'sforzo-inefficace'], ['VC', 'fame-di-flusso']])
      it(`${mod} con ${asinc}`, () => p([[111.7, { peep: 7 }]], { modalita: mod, drive: 24, asincronia: asinc }));
    it('PS col paziente a 18, sfasato', () => p([[111.7, { psLevel: 12 }]], { modalita: 'PS', drive: 18, sfasamentoSpontaneo: 3 }));
  };
  describe('blocchi da soli', () => scenari((...a) => prova(false, ...a)));
  describe('blocchi in catena', () => scenari((...a) => prova(true, ...a)));
});
