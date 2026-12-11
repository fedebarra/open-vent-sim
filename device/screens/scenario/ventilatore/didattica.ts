/**
 * ## La modalità didattica delle asincronie (OVS 3.11)
 *
 * Un'eccezione dichiarata alla regola del niente-diagnosi sul device
 * (`asincronie.ts`): la accende solo la regia, è spenta di serie, e chi
 * incorpora il device senza una regia non la vede — in uno scenario di
 * simulazione non c'è. Accesa, gli atti asincroni si colorano sulle curve, e a
 * curve congelate ogni tratto colorato si tocca e spiega cosa è successo.
 *
 * Le zone vengono dal motore: le asincronie che la regia ha impostato, nel
 * punto in cui hanno preso effetto (`asincronieNelTempo`), fino all'atto dopo
 * com'è disegnato (`prossimoInizioDisegnato`). Il doppio ciclo prende i due
 * atti; lo sforzo inefficace, che un atto non ce l'ha, lo sforzo.
 */

import type { StatoVentilatore } from './fisica'
import { polmoneOra } from './fisica'
import type { TipoAsincronia } from './asincronie'
import { asincronieNelTempo, BLOCCO_SEC, prossimoInizioDisegnato } from './motore'

/**
 * Le curve che il device disegna. Di serie sono realistiche (`ARTEFATTI_DI_SERIE` in `motore.ts`): il rumore fine
 * del sensore e la Paw che si assesta dopo il ciclaggio, come sugli schermi veri, perché è lì che si impara a
 * leggerle. In modalità didattica invece si guarda un segno preciso — la tacca dello sforzo perso, la deviazione del
 * flusso — e il rumore lo confonderebbe: le curve tornano pulite, qualunque cosa abbia scelto la regia. Si spegne la
 * modalità e il realismo torna. È solo ciò che si vede: polmone, trigger e valori misurati non cambiano.
 */
export function curveDaMostrare(stato: StatoVentilatore, didattica: boolean): StatoVentilatore {
  if (!didattica || stato.fisiologia.artefattiMisura === 0) return stato
  return { ...stato, fisiologia: { ...stato.fisiologia, artefattiMisura: 0 } }
}

/** Il colore dei tratti asincroni: non è di nessuna curva, e si vede su tutte. */
export const COLORE_ASINCRONIA = '#f0abfc'

export interface ZonaAsincronia {
  inizio: number
  fine: number
  tipo: TipoAsincronia
}

const MEMORIA = new WeakMap<StatoVentilatore, Map<number, ZonaAsincronia[]>>()

function zoneDelBlocco(stato: StatoVentilatore, X: number): ZonaAsincronia[] {
  let perBlocco = MEMORIA.get(stato)
  if (!perBlocco) {
    perBlocco = new Map()
    MEMORIA.set(stato, perBlocco)
  }
  const viste = perBlocco.get(X)
  if (viste) return viste
  const m = polmoneOra(stato)
  const fuori: ZonaAsincronia[] = []
  for (const e of asincronieNelTempo(X, X + BLOCCO_SEC, m)) {
    let fine: number
    if (e.tipo === 'sforzo-inefficace') fine = e.t + 0.9
    else {
      fine = prossimoInizioDisegnato(e.t + 0.3, m, 8) ?? e.t + 1.5
      if (e.tipo === 'doppio-ciclo') fine = prossimoInizioDisegnato(fine + 0.2, m, 8) ?? fine + 1.5
    }
    fuori.push({ inizio: e.t - 0.05, fine, tipo: e.tipo })
  }
  perBlocco.set(X, fuori)
  if (perBlocco.size > 12) perBlocco.delete(perBlocco.keys().next().value as number)
  return fuori
}

/** Le zone asincrone che toccano `[da, a]`, con lo stato di ogni istante (`statoAl`). */
export function zoneNelTempo(da: number, a: number, statoAl: (t: number) => StatoVentilatore): ZonaAsincronia[] {
  // prima dell'accensione non si disegna niente: il motore lì ha solo il riscaldamento
  da = Math.max(0, da)
  if (a <= da) return []
  const fuori: ZonaAsincronia[] = []
  for (let X = Math.floor((da - BLOCCO_SEC) / BLOCCO_SEC) * BLOCCO_SEC; X < a; X += BLOCCO_SEC) {
    const stato = statoAl(Math.max(0, X + BLOCCO_SEC / 2))
    if (!stato.asincronia) continue
    for (const z of zoneDelBlocco(stato, X)) if (z.fine > da && z.inizio < a) fuori.push(z)
  }
  return fuori.sort((x, y) => x.inizio - y.inizio)
}

/** Il tipo dell'asincronia in corso a `t`, o null. */
export function asincroniaAl(t: number, statoAl: (t: number) => StatoVentilatore): TipoAsincronia | null {
  const stato = statoAl(t)
  if (!stato.asincronia) return null
  const X = Math.floor(t / BLOCCO_SEC) * BLOCCO_SEC
  for (const blocco of [X, X - BLOCCO_SEC])
    for (const z of zoneDelBlocco(stato, blocco)) if (t >= z.inizio && t < z.fine) return z.tipo
  return null
}
