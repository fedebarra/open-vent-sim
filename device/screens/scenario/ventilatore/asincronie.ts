/**
 * Il paziente che respira contro la macchina.
 *
 * Riferimento: de Haro et al., *Patient-ventilator asynchronies during
 * mechanical ventilation*, ICMx 2019 — DOI `10.1186/s40635-019-0234-5`
 * (fig. 1 per le forme d'onda, fig. 2 per i quattro gradi della fame di
 * flusso).
 *
 * ## Il drive è un treno, e non sa niente del ventilatore
 *
 * L'idea che tiene insieme tutto questo file è una sola: lo **sforzo del
 * paziente** è un'onda con una frequenza sua, che va avanti per conto proprio.
 * Il ventilatore ha la sua, impostata da chi lo ha regolato. Le asincronie sono
 * quello che succede quando le due frequenze non coincidono — ed è per questo
 * che si vedono soltanto guardando le onde: nessun numero, da solo, dice che i
 * due treni sono sfasati.
 *
 * Nel simulatore d'origine il termine `Pmusc` esisteva già, ma solo dentro il
 * ramo PSV e legato al ciclo della macchina: era uno sforzo che per costruzione
 * arrivava sempre al momento giusto, cioè un paziente che non può essere
 * asincrono. Qui il treno è indipendente e il trigger è una **conseguenza**:
 * se lo sforzo supera la soglia, l'atto parte; se no, resta una tacca.
 *
 * ## Quello che non sta qui, e non ci deve stare
 *
 * L'etichetta. Il device dei discenti mostra onde deformate e numeri coerenti e
 * **mai** il nome dell'asincronia — è la regola del niente-diagnosi applicata al
 * ventilatore, la stessa per cui il titolo dello stato è stato tolto
 * dall'istantanea. Il nome vive nel pannello della regia e nel registro, cioè
 * dove sta chi la diagnosi ce l'ha già.
 */

import { estrazione } from './caso'

/**
 * I tipi che il motore sa produrre, e la deformazione che li firma.
 *
 * 1. `sforzo-inefficace` — una tacca su flusso e Paw che non arriva al
 *    trigger: la frequenza spontanea è più alta di quella erogata.
 * 2. `doppio-ciclo` — lo sforzo continua oltre il tempo inspiratorio: due atti
 *    attaccati senza espirazione in mezzo, e il volume del primo si somma al
 *    secondo.
 * 3. `reverse-trigger` — è l'insufflazione passiva a innescare il diaframma,
 *    non il contrario: succede da sedati profondi, e a fine inspirazione può
 *    degenerare in doppio ciclo.
 * 4. `fame-di-flusso` — in VC il flusso è fisso e lo sforzo ne chiede di più:
 *    la Paw si scava, e con i gradi cresce la concavità fino al doppio ciclo.
 * 5. `ciclaggio-precoce` e `ciclaggio-ritardato` — la macchina finisce l'atto
 *    prima o dopo il paziente.
 * 6. `auto-trigger` — la macchina parte da sola, per una perdita o per le
 *    oscillazioni del cuore: nessuno sforzo, e l'atto c'è lo stesso.
 */
export type TipoAsincronia =
  | 'sforzo-inefficace'
  | 'doppio-ciclo'
  | 'reverse-trigger'
  | 'fame-di-flusso'
  | 'ciclaggio-precoce'
  | 'ciclaggio-ritardato'
  | 'auto-trigger'

export const TIPI_ASINCRONIA: TipoAsincronia[] = [
  'sforzo-inefficace',
  'doppio-ciclo',
  'reverse-trigger',
  'fame-di-flusso',
  'ciclaggio-precoce',
  'ciclaggio-ritardato',
  'auto-trigger',
]

/** Lo sforzo respiratorio del paziente: quanto spesso, e quanto forte. */
export interface Drive {
  /** Atti spontanei al minuto. **Zero vuol dire passivo**: nessuno sforzo. */
  frequenza: number
  /** Intensità dello sforzo, da 0 a 1. Uno è uno sforzo massimale. */
  intensita: number
  /**
   * Quanto della sua forza il diaframma ha ancora, da 0 a 1; manca = intera.
   *
   * È la parte che il curaro non ha tolto (`respiroTolto` del motore), e
   * sta accanto al drive invece di riscriverlo: il paziente **vuole** ancora
   * respirare a quella frequenza, e quando il blocco passa riprende da lì. Chi
   * legge il drive per farne fisica passa da `driveEfficace`.
   */
  forza?: number
  /**
   * La forma dello sforzo, in secondi: salita, tenuta, discesa (facoltativa).
   *
   * Manca = le proporzioni delle registrazioni esofagee sul tempo neurale
   * (`durataSforzoSec`): 50% salita, 5% tenuta, 40% discesa. Una salita
   * corta è il paziente che «strappa» (fame d'aria); una discesa lunga che
   * sconfina nell'espirazione è il terreno del ciclaggio precoce.
   */
  forma?: FormaSforzo | null
  /**
   * Lo sforzo **risponde al supporto** (facoltativo, spento se manca).
   *
   * Il paziente vero scarica il lavoro sulla macchina: alzando la pressione di
   * supporto la sua Pmus cala, abbassandola cresce (Carteaux, *Chest* 2016). Da
   * spento lo sforzo è quello scritto, qualunque supporto ci sia — che è il
   * modo giusto per far vedere che cosa fa la macchina da sola.
   */
  responsivo?: boolean
  /**
   * La variabilità naturale atto per atto, da 0 a 1 (facoltativa, 0 se manca).
   *
   * Zero lascia l'ombra del 4% sull'ampiezza che c'è sempre. Uno è un respiro
   * irregolare vero: ampiezza, durata e istante dello sforzo che variano di
   * qualche decina per cento, sempre uguali per lo stesso atto.
   */
  variabilita?: number
  /**
   * L'espirio attivo, da 0 a 1 (facoltativo, 0 se manca): gli addominali che
   * spingono fuori l'aria a fine espirazione. È una Pmus **negativa** dopo ogni
   * sforzo: la Pes sale invece di scendere, il flusso espiratorio si fa più
   * ripido, e il volume di fine espirazione scende sotto la capacità
   * funzionale — che è il motivo per cui il primo pezzo dello sforzo dopo non
   * fa niente (lo «sforzo nascosto» di chi ha fame d'aria).
   */
  espirioAttivo?: number
}

/** Salita, tenuta e discesa dello sforzo, in secondi. */
export interface FormaSforzo {
  salita: number
  tenuta: number
  discesa: number
}

/**
 * Il drive che arriva ai polmoni: lo sforzo scalato dalla forza che resta, e
 * senza forza nessun atto — in pressione di supporto il trigger non parte più
 * ed entra la frequenza di backup, in controllata spariscono le asincronie.
 */
export function driveEfficace(drive: Drive): Drive {
  const forza = Math.min(1, Math.max(0, drive.forza ?? 1))
  if (forza >= 1) return { frequenza: drive.frequenza, intensita: drive.intensita }
  if (forza <= 0) return { frequenza: 0, intensita: 0 }
  return { frequenza: drive.frequenza, intensita: drive.intensita * forza }
}

/** Il paziente curarizzato: niente treno, niente asincronie possibili. */
export const DRIVE_ASSENTE: Drive = { frequenza: 0, intensita: 0 }

/**
 * La depressione muscolare a sforzo pieno, in cmH₂O.
 *
 * Dieci: è l'ordine di grandezza di una Pmusc misurata con il palloncino
 * esofageo in un paziente che tira. L'originale usava sette, ma lì lo sforzo
 * serviva solo ad aiutare il ventilatore in PSV; qui deve anche **non** riuscire
 * a far partire un atto, e per farlo deve poter arrivare abbastanza in alto da
 * rendere visibile la tacca quando non ce la fa.
 */
export const PMUSC_MASSIMA = 10

/**
 * Come si regola l'asincronia dalla regia.
 *
 * La quota è la frazione degli atti coinvolti, non un numero di eventi al
 * minuto: legata agli atti resta vera anche se poi si cambia la frequenza,
 * mentre «sei al minuto» su un paziente portato da 12 a 30 atti diventa
 * un'altra cosa senza che nessuno l'abbia deciso. Chi in regia vuole pensare in
 * eventi al minuto usa `quotaDaEventi()`.
 */
export interface ImpostazioniAsincronia {
  tipo: TipoAsincronia
  /** Frazione degli atti coinvolti, da 0 a 1. */
  quota: number
  /** Gravità della fame di flusso, 1–4 (fig. 2 di de Haro). Uno altrove. */
  grado?: number
  /**
   * Altre asincronie **sugli altri atti** dello stesso paziente (facoltative).
   *
   * Al letto non se ne vede quasi mai una sola: chi ha fame d'aria sotto un Ti
   * lungo spinge per uscire su un atto e fa un doppio ciclo su quello dopo. Le
   * quote si spartiscono gli atti senza sovrapporsi: ogni atto ne ha al più
   * una, e la somma non passa uno.
   */
  insieme?: AsincroniaInsieme[]
  /**
   * Le asincronie a grappoli (facoltativo): la quota non è fissa ma va e viene,
   * come al letto (`pesoGrappolo`). La quota scritta sopra è quella del grappolo.
   * Assente: la quota è fissa, gli atti asincroni sparsi.
   */
  grappoli?: ImpostazioniGrappoli
}

/** Il ritmo dei grappoli: quanto dura un intervallo della catena, in secondi. */
export interface ImpostazioniGrappoli {
  intervalloSec: number
  /**
   * Da quando, nel tempo del ventilatore (facoltativo): la catena parte da lì,
   * nel grappolo — chi applica le asincronie le vuole vedere subito, e poi le
   * vede andare e venire. Assente: la catena parte dall'accensione, da un
   * livello qualunque.
   */
  dal?: number
}

/** L'intervallo di RAMIC-I: dieci minuti, i grappoli come al letto. */
export const GRAPPOLI_DAL_VERO = 600
/** Compresso per una lezione: un minuto, i grappoli si vedono in un'ora. */
export const GRAPPOLI_COMPRESSI = 60

/** Una delle asincronie aggiunte: tipo, quota e grado, senza altre dentro. */
export interface AsincroniaInsieme {
  tipo: TipoAsincronia
  quota: number
  grado?: number
}

/** Quante asincronie insieme al massimo: la principale e due. */
export const MASSIMO_INSIEME = 2

/**
 * Le asincronie della regia in fila: la principale, poi quelle insieme, senza
 * doppioni di tipo e senza quote a zero. Vuota se non c'è niente.
 */
export function elencoAsincronie(a: ImpostazioniAsincronia | null | undefined): AsincroniaInsieme[] {
  if (!a) return []
  const fuori: AsincroniaInsieme[] = []
  const visti = new Set<TipoAsincronia>()
  for (const x of [a, ...(a.insieme ?? []).slice(0, MASSIMO_INSIEME)]) {
    if (!x || !(x.quota > 0) || visti.has(x.tipo)) continue
    visti.add(x.tipo)
    fuori.push({ tipo: x.tipo, quota: Math.min(1, x.quota), ...(x.grado !== undefined ? { grado: x.grado } : {}) })
  }
  return fuori
}

/**
 * Quale asincronia tocca a **questo** atto, o nessuna.
 *
 * Una sola estrazione per atto, e le quote messe in fila: con il 50% di una e
 * il 25% dell'altra, metà degli atti ha la prima, un quarto la seconda, il
 * resto niente. Con una sola asincronia è esattamente `attoAsincrono`.
 */
export function asincroniaDellAtto(
  indice: number,
  elenco: AsincroniaInsieme[],
  seme = 1,
): AsincroniaInsieme | null {
  if (!elenco.length || indice < 0) return null
  const u = estrazione(seme, indice)
  let soglia = 0
  for (const x of elenco) {
    if (x.quota <= 0) continue
    if (x.quota >= 1 && soglia === 0) return x
    soglia += x.quota
    if (u < soglia) return x
  }
  return null
}

/**
 * ## Le asincronie vengono a grappoli
 *
 * Al letto non si vedono sparse: ci sono ore tranquille e periodi in cui il
 * paziente lotta, e chi è in un periodo brutto tende a restarci (Blanch, *Int
 * Care Med* 2015; Vaporidi 2017; Marchuk, *Sci Rep* 2018, con un modello a
 * stati nascosti su dieci milioni di atti). Qui è una catena di Markov a
 * quattro livelli dell'indice di asincronia — sotto l'1%, 1–5%, 5–10%, sopra il
 * 10% — con i passaggi misurati su RAMIC-I: 155 pazienti ventilati per otto
 * giorni a Parc Taulí, asincronie contate ogni dieci minuti, 99 mila passaggi
 * fra intervalli consecutivi dello stesso paziente (Santos-Pulpón et al.,
 * *RAMIC-I* v3.0, CORA 2025, DOI 10.34810/data2509, CC BY 4.0).
 *
 * La quota della regia è quella del grappolo (il livello più alto, dove in
 * RAMIC-I l'indice medio è il 27,7%); gli altri livelli ne tengono la parte che
 * hanno nei dati. La catena dipende dal seme e dall'istante: ogni schermo vede
 * gli stessi grappoli negli stessi punti.
 */
export const RAMIC_PASSAGGI: readonly (readonly number[])[] = [
  [0.8681, 0.1053, 0.0172, 0.0093],
  [0.3912, 0.4183, 0.1332, 0.0574],
  [0.1465, 0.2983, 0.3339, 0.2213],
  [0.0389, 0.0659, 0.1115, 0.7837],
]
/** La parte di quota di ogni livello: l'indice medio del livello diviso quello del grappolo (0,1 · 2,53 · 7,24 · 27,72). */
export const RAMIC_PESI = [0.1 / 27.72, 2.53 / 27.72, 7.24 / 27.72, 1] as const
/** Quanto tempo si passa in ogni livello, a lungo andare (la distribuzione stazionaria della catena). */
export const RAMIC_STAZIONARIA = [0.6155, 0.1656, 0.0734, 0.1455] as const

const CATENE_GRAPPOLI = new Map<string, number[]>()

function scegli(u: number, p: readonly number[]): number {
  let somma = 0
  for (let i = 0; i < p.length; i++) {
    somma += p[i]
    if (u < somma) return i
  }
  return p.length - 1
}

/**
 * Il livello di asincronia dell'intervallo in cui cade `tSec`: 0 il più tranquillo, 3 il grappolo. Con `dal` la
 * catena parte da lì, nel grappolo; senza, dall'accensione, da un livello qualunque.
 */
export function livelloGrappolo(tSec: number, seme: number, intervalloSec: number, dal?: number): number {
  const passo = Math.max(1, intervalloSec)
  const zero = dal ?? 0
  const k = Math.max(0, Math.floor((tSec - zero) / passo))
  const chiave = `${seme}|${passo}|${dal ?? '-'}`
  let livelli = CATENE_GRAPPOLI.get(chiave)
  if (!livelli) {
    livelli = [dal !== undefined ? 3 : scegli(estrazione(seme + 41, 0), RAMIC_STAZIONARIA)]
    CATENE_GRAPPOLI.set(chiave, livelli)
  }
  while (livelli.length <= k) livelli.push(scegli(estrazione(seme + 41, livelli.length), RAMIC_PASSAGGI[livelli[livelli.length - 1]]))
  return livelli[k]
}

/** I nomi dei livelli, per chi conduce. */
export const NOMI_LIVELLI = ['calmo', 'basso', 'medio', 'grappolo'] as const

/** Quanto della quota vale a `tSec`: uno senza grappoli, il peso del livello con. */
export function pesoGrappolo(tSec: number, impostazioni: ImpostazioniAsincronia | null | undefined, seme: number): number {
  const g = impostazioni?.grappoli
  if (!g || !(g.intervalloSec > 0)) return 1
  return RAMIC_PESI[livelloGrappolo(tSec, seme, g.intervalloSec, g.dal)]
}

/**
 * Le asincronie come le ha la modalità, in RAMIC-I: quali tipi, in che
 * proporzione, e quante dentro un grappolo (l'indice medio del livello più
 * alto è 27,7%). In volume controllato è il reverse triggering — da solo o con
 * l'impilamento degli atti — con gli sforzi inefficaci e un po' di doppio
 * trigger; in pressione di supporto il ciclaggio precoce e gli sforzi
 * inefficaci. Il reverse triggering con impilamento qui è il reverse
 * triggering: è il motore che lo fa impilare quando lo sforzo dura oltre il Ti.
 *
 * Le quote sono **tarate sul disegnato**, non copiate: le asincronie si
 * contendono gli atti, un doppio ciclo sposta la griglia e un reverse trigger
 * che cade in espirazione non si vede, e l'indice conta solo quello che si vede
 * (`asincronieNelTempo`). Con queste quote, dentro un grappolo, l'indice
 * disegnato è 25–28% in tutte le modalità, e i tipi stanno nelle proporzioni di
 * RAMIC-I (in VCV 55/38/7 contro 54/33/9). Il paziente delle controllate è
 * quello sedato senza un drive suo, dove il reverse triggering è di casa: gli
 * sforzi li mette il motore. A grappoli dal vero. Null dove RAMIC-I non dice
 * abbastanza (CPAP: quasi nessuna asincronia; NEURO, PAV, anestesia: non ci sono).
 */
export function presetRamic(modalita: string): { asincronia: ImpostazioniAsincronia; drive: Drive } | null {
  const grappoli = { intervalloSec: GRAPPOLI_DAL_VERO }
  const sedato: Drive = { frequenza: 0, intensita: 0.45 }
  if (modalita === 'VC' || modalita === 'PRVC')
    return {
      // tipi in VCV: RT 30% + RTBS 24%, IE 33%, DT 9%
      asincronia: { tipo: 'reverse-trigger', quota: 0.19, insieme: [{ tipo: 'sforzo-inefficace', quota: 0.09 }, { tipo: 'doppio-ciclo', quota: 0.02 }], grappoli },
      drive: sedato,
    }
  if (modalita === 'SIMV')
    return {
      // come in VCV, senza il doppio ciclo che in SIMV il motore non fa (`asincroniaPossibile`)
      asincronia: { tipo: 'reverse-trigger', quota: 0.165, insieme: [{ tipo: 'sforzo-inefficace', quota: 0.095 }], grappoli },
      drive: sedato,
    }
  if (modalita === 'PC')
    return {
      // tipi in PCV: IE 50%, RT 9% + RTBS 20%, DT 17%
      asincronia: { tipo: 'sforzo-inefficace', quota: 0.165, insieme: [{ tipo: 'reverse-trigger', quota: 0.075 }, { tipo: 'doppio-ciclo', quota: 0.06 }], grappoli },
      drive: sedato,
    }
  if (modalita === 'PS')
    return {
      // tipi in PSV: SC 41%, IE 32%, DT 25% — il doppio trigger in PS il motore non lo fa: le stesse proporzioni sul resto
      asincronia: { tipo: 'ciclaggio-precoce', quota: 0.21, insieme: [{ tipo: 'sforzo-inefficace', quota: 0.14 }], grappoli },
      drive: { frequenza: 20, intensita: 0.5 },
    }
  return null
}

/**
 * ## Il conto delle asincronie, minuto per minuto
 *
 * Il motore sa quali atti sono asincroni (`asincronieNelTempo`): qui si
 * contano per minuto, gli ultimi dieci, perché il docente veda l'indice e il
 * suo andamento. Conta il carico, non l'atto: un'asincronia sola non dice
 * niente, sopra il 10% per minuti di fila sì (Blanch, *Int Care Med* 2015; la
 * rassegna di Castells-Tortosa et al., *Med Clin* 2026, sugli allarmi che
 * guardano il carico e la persistenza invece del singolo atto).
 */
export interface MinutoAsincronie {
  /** Il minuto, dall'accensione. */
  m: number
  atti: number
  eventi: Partial<Record<TipoAsincronia, number>>
}

/** Quanti minuti si tengono. */
export const MINUTI_TENUTI = 10

/** Aggiunge al conto gli atti e le asincronie di un tratto che finisce a `tSec`. */
export function contaMinuto(minuti: MinutoAsincronie[] | undefined, tSec: number, atti: number, tipi: TipoAsincronia[]): MinutoAsincronie[] {
  const m = Math.floor(tSec / 60)
  const fuori = (minuti ?? []).filter((x) => x.m > m - MINUTI_TENUTI && x.m <= m)
  let ora = fuori.find((x) => x.m === m)
  if (!ora) {
    ora = { m, atti: 0, eventi: {} }
    fuori.push(ora)
  } else {
    ora = { ...ora, eventi: { ...ora.eventi } }
    fuori[fuori.findIndex((x) => x.m === m)] = ora
  }
  ora.atti += atti
  for (const t of tipi) ora.eventi[t] = (ora.eventi[t] ?? 0) + 1
  return fuori.sort((x, y) => x.m - y.m)
}

/** L'indice degli ultimi `quanti` minuti interi prima di `tSec`, e per tipo; null senza atti. `atti` è il denominatore. */
export function indiceUltimi(
  minuti: MinutoAsincronie[] | undefined,
  tSec: number,
  quanti: number,
): { indice: number; perTipo: Partial<Record<TipoAsincronia, number>>; atti: number } | null {
  const m = Math.floor(tSec / 60)
  const dentro = (minuti ?? []).filter((x) => x.m >= m - quanti && x.m < m)
  // gli sforzi inefficaci stanno anche al denominatore: sono cicli del paziente che la macchina non ha visto (Thille,
  // *Int Care Med* 2006: eventi su atti erogati più sforzi inefficaci)
  const atti = dentro.reduce((a, x) => a + x.atti + (x.eventi['sforzo-inefficace'] ?? 0), 0)
  if (atti <= 0) return null
  const perTipo: Partial<Record<TipoAsincronia, number>> = {}
  let eventi = 0
  for (const x of dentro)
    for (const [k, v] of Object.entries(x.eventi) as [TipoAsincronia, number][]) {
      perTipo[k] = (perTipo[k] ?? 0) + v
      eventi += v
    }
  for (const k of Object.keys(perTipo) as TipoAsincronia[]) perTipo[k] = perTipo[k]! / atti
  return { indice: eventi / atti, perTipo, atti }
}

/** Il carico è sostenuto: gli ultimi `minuti` minuti interi tutti sopra la soglia, con atti a sufficienza. */
export function caricoSostenuto(minuti: MinutoAsincronie[] | undefined, tSec: number, quanti = 3): boolean {
  const m = Math.floor(tSec / 60)
  for (let k = 1; k <= quanti; k++) {
    const x = (minuti ?? []).find((y) => y.m === m - k)
    if (!x || x.atti < 4) return false
    const ev = Object.values(x.eventi).reduce((a, v) => a + (v ?? 0), 0)
    if (ev / (x.atti + (x.eventi['sforzo-inefficace'] ?? 0)) <= SOGLIA_INDICE) return false
  }
  return true
}

/**
 * Se un'asincronia **si vede** in questa modalità. Il motore la mette dove può,
 * ma non tutte hanno senso dappertutto: il doppio ciclo nasce da un Ti della
 * macchina più corto dello sforzo, e nelle modalità che seguono il paziente
 * (PS, CPAP, PAV, NEURO) non c'è; il reverse triggering lo innesca
 * un'insufflazione della macchina, solo nelle controllate; la fame di flusso è
 * del flusso fisso del volume; in CPAP non c'è un trigger da mancare né un atto
 * da far partire. La regia propone solo quelle che si vedono, e l'indice conta
 * solo quelle disegnate (`asincronieNelTempo`).
 */
export function asincroniaPossibile(tipo: TipoAsincronia, modalita: string): boolean {
  if (modalita === 'CPAP') return false
  switch (tipo) {
    case 'doppio-ciclo':
      return modalita === 'VC' || modalita === 'PC' || modalita === 'PRVC'
    case 'reverse-trigger':
      return modalita === 'VC' || modalita === 'PC' || modalita === 'PRVC' || modalita === 'SIMV'
    case 'fame-di-flusso': // anche in pressione: uno sforzo più rapido della pressurizzazione scava la Paw
      return modalita === 'VC' || modalita === 'SIMV' || modalita === 'PC' || modalita === 'PRVC' || modalita === 'PS'
    default:
      return true
  }
}

/** Da «sei eventi al minuto» alla quota, che è quello che il motore usa. */
export function quotaDaEventi(eventiAlMinuto: number, attiAlMinuto: number): number {
  if (attiAlMinuto <= 0) return 0
  return Math.min(1, Math.max(0, eventiAlMinuto / attiAlMinuto))
}

/**
 * Una rampa: un valore che si sposta in un tempo invece di saltare.
 *
 * Serve all'addormentamento — «frequenza spontanea da 15 a 0 in trenta
 * secondi» è l'induzione, e va guardata mentre succede — e al risveglio, che è
 * la stessa cosa al contrario. È anche il comando che governa la Paw della
 * ventilazione manuale: gli atti si diradano e l'onda si appiattisce sull'APL.
 *
 * Uno scatto secco non è la stessa cosa raccontata più in fretta: in aula
 * insegna che il paziente si ferma di colpo, che non succede mai.
 */
export interface Rampa {
  da: number
  a: number
  /** Quando comincia, nel tempo del ventilatore (secondi). */
  inizioSec: number
  durataSec: number
}

/** Dove sta la rampa a quell'istante. Senza rampa, il valore fermo. */
export function valoreRampa(rampa: Rampa | null, tSec: number, fermo: number): number {
  if (!rampa) return fermo
  if (rampa.durataSec <= 0) return rampa.a
  const avanzamento = (tSec - rampa.inizioSec) / rampa.durataSec
  if (avanzamento <= 0) return rampa.da
  if (avanzamento >= 1) return rampa.a
  return rampa.da + (rampa.a - rampa.da) * avanzamento
}

/** Il periodo del treno spontaneo, in secondi. Senza drive, infinito. */
export function periodoSpontaneoSec(drive: Drive): number {
  const { frequenza } = driveEfficace(drive)
  if (frequenza <= 0) return Number.POSITIVE_INFINITY
  return 60 / frequenza
}

/**
 * Quanto dura una contrazione, in secondi.
 *
 * Il tempo neurale inspiratorio non segue la frequenza in modo proporzionale:
 * chi respira a trenta non fa inspirazioni da un secondo. Si tiene il più corto
 * fra un secondo e il quaranta per cento del ciclo.
 */
export function durataSforzoSec(drive: Drive): number {
  const periodo = periodoSpontaneoSec(drive)
  if (!isFinite(periodo)) return 0
  return Math.min(1, periodo * 0.4)
}

/** A quale atto spontaneo appartiene questo istante. Senza drive, -1. */
export function indiceAtto(tSec: number, drive: Drive, sfasamentoSec = 0): number {
  const periodo = periodoSpontaneoSec(drive)
  if (!isFinite(periodo)) return -1
  return Math.floor((tSec - sfasamentoSec) / periodo)
}

/**
 * La pressione muscolare a quell'istante, in cmH₂O — positiva mentre tira.
 *
 * Mezza sinusoide sulla durata dello sforzo, zero per il resto del ciclo: è la
 * forma con cui la Pmusc compare nelle figure, e basta a generare tutte le
 * deformazioni che servono. Chi la usa la sottrae alla pressione delle vie
 * aeree o la divide per la resistenza, secondo che gli serva una pressione o
 * un flusso.
 */
export function pmusc(tSec: number, drive: Drive, sfasamentoSec = 0): number {
  const periodo = periodoSpontaneoSec(drive)
  const { intensita } = driveEfficace(drive)
  if (!isFinite(periodo) || intensita <= 0) return 0
  const dentro = (((tSec - sfasamentoSec) % periodo) + periodo) % periodo
  const durata = durataSforzoSec(drive)
  if (dentro >= durata || durata <= 0) return 0
  return intensita * PMUSC_MASSIMA * Math.sin((Math.PI * dentro) / durata)
}

/**
 * Se **questo** atto è asincrono.
 *
 * Deterministico sull'indice dell'atto: la stessa sessione riguardata due volte
 * mostra le stesse tacche negli stessi punti, e una prova può contarle. Con una
 * quota a 0,3 gli atti asincroni non sono uno ogni tre in fila — sono sparsi,
 * come succede davvero — ma sono sempre gli stessi.
 */
export function attoAsincrono(
  indice: number,
  impostazioni: ImpostazioniAsincronia | null,
  seme = 1,
): boolean {
  if (!impostazioni || impostazioni.quota <= 0 || indice < 0) return false
  if (impostazioni.quota >= 1) return true
  return estrazione(seme, indice) < impostazioni.quota
}

/**
 * Il trigger a cui la quota chiesta dalla regia vale **così com'è**.
 *
 * Due litri al minuto è la regolazione con cui una macchina si accende, ed è
 * il punto in cui «sforzi inefficaci al 50%» vuol dire davvero la metà.
 */
export const TRIGGER_RIFERIMENTO = 2

/**
 * Quanti atti sono asincroni davvero, contando **come è regolato il trigger**.
 *
 * La regia dice il quadro clinico — «questo paziente perde metà degli sforzi» —
 * ma perderli o no dipende anche dalla macchina, ed è la cosa che al letto si
 * fa per prima: si tocca la sensibilità. Finché la quota era un numero fisso,
 * rendere il trigger sensibilissimo non cambiava niente e l'apparecchio
 * insegnava che quella manopola non serve.
 *
 * I due versi sono **opposti**, e sono la coppia che si insegna insieme:
 *
 * * **sforzi inefficaci** — un trigger duro li fa perdere, uno sensibile li
 *   fa passare. A 0,5 l/min ne resta un quarto di quelli chiesti, e la
 *   frequenza erogata risale verso quella nativa del paziente;
 * * **auto-trigger** — il rovescio esatto: un trigger troppo sensibile fa
 *   partire atti che nessuno ha chiesto, e indurirlo li spegne.
 *
 * Le altre asincronie non passano dal trigger — un doppio ciclo o un ciclaggio
 * ritardato nascono altrove — e tornano com'erano.
 */
export function quotaEfficace(
  impostazione: ImpostazioniAsincronia | null,
  triggerFlow: number,
): number {
  if (!impostazione || impostazione.quota <= 0) return 0
  const trigger = Math.max(0.1, triggerFlow)
  if (impostazione.tipo === 'sforzo-inefficace') {
    // **Non arriva mai a uno**, e il fermo non è prudenza numerica: una quota
    // piena vorrebbe dire zero atti erogati, cioè un paziente che tira e una
    // macchina che non risponde **mai**. Su un apparecchio vero a quel punto
    // parte la ventilazione di apnea; qui resta un filo di atti, l'allarme
    // della frequenza scatta, e chi guarda ha qualcosa da vedere invece di una
    // linea piatta che sembra un guasto del simulatore.
    return Math.min(0.95, impostazione.quota * (trigger / TRIGGER_RIFERIMENTO))
  }
  if (impostazione.tipo === 'auto-trigger') {
    return Math.min(1, impostazione.quota * (TRIGGER_RIFERIMENTO / trigger))
  }
  return impostazione.quota
}

/** La soglia clinica dell'indice di asincronia: sopra il 10% conta. */
export const SOGLIA_INDICE = 0.1

/**
 * L'indice di asincronia: atti asincroni su atti totali.
 *
 * Sopra il dieci per cento è il valore che in letteratura si associa a una
 * prognosi peggiore, ed è il numero che il report di sessione mette accanto a
 * quello che i discenti hanno fatto per correggerlo. Zero atti totali non fa
 * un indice: fa `null`, perché «zero per cento di niente» è una risposta valida
 * che non dice niente.
 */
export function indiceAsincronia(asincroni: number, totali: number): number | null {
  if (totali <= 0) return null
  return asincroni / totali
}

/**
 * I grappoli: dove le asincronie si sono addensate.
 *
 * Un grappolo è una serie di almeno `minimo` eventi che stanno dentro
 * `finestraSec` l'uno dall'altro. Il senso è clinico, non statistico: trenta
 * asincronie sparse in un'ora sono rumore di fondo, trenta in due minuti sono
 * un paziente che sta lottando, e in debriefing la differenza è tutta lì.
 */
export function grappoli(
  istantiSec: number[],
  finestraSec = 60,
  minimo = 3,
): { inizio: number; fine: number; eventi: number }[] {
  const ordinati = [...istantiSec].sort((a, b) => a - b)
  const fuori: { inizio: number; fine: number; eventi: number }[] = []
  let corrente: number[] = []
  for (const t of ordinati) {
    if (corrente.length === 0 || t - corrente[corrente.length - 1] <= finestraSec) {
      corrente.push(t)
    } else {
      if (corrente.length >= minimo)
        fuori.push({ inizio: corrente[0], fine: corrente[corrente.length - 1], eventi: corrente.length })
      corrente = [t]
    }
  }
  if (corrente.length >= minimo)
    fuori.push({ inizio: corrente[0], fine: corrente[corrente.length - 1], eventi: corrente.length })
  return fuori
}

/**
 * I casi d'uso, pronti da premere in regia.
 *
 * Non sono «esempi»: sono i tre momenti in cui un istruttore vuole davvero
 * un'asincronia, e averli su un pulsante è la differenza fra usarla e
 * dimenticarsene mentre si conduce.
 */
export const PRESET_ASINCRONIA: Record<
  string,
  { drive: Drive; asincronia: ImpostazioniAsincronia }
> = {
  // Il curaro se ne va sotto un volume controllato: il drive riappare, non
  // arriva al trigger, e gli atti si accavallano.
  decurarizzazione: {
    drive: { frequenza: 12, intensita: 0.45 },
    asincronia: { tipo: 'sforzo-inefficace', quota: 0.5 },
  },
  // Sedazione profonda: il paziente non ha un drive suo, è la macchina che gli
  // innesca il diaframma.
  'sedazione-profonda': {
    drive: { frequenza: 0, intensita: 0.5 },
    asincronia: { tipo: 'reverse-trigger', quota: 0.6 },
  },
  // Fame d'aria in volume controllato: il flusso è fisso e non basta.
  'fame-d-aria': {
    drive: { frequenza: 22, intensita: 0.9 },
    asincronia: { tipo: 'fame-di-flusso', quota: 1, grado: 3 },
  },
  // Fame d'aria in pressione controllata con un Ti lungo: lo sforzo è corto e
  // forte, il paziente spinge per uscire mentre la macchina tiene — punta di
  // Paw a fine inspirazione, flusso che si inverte prima del ciclaggio — e un
  // atto su quattro tira ancora quando la macchina stacca: doppio ciclo.
  'spinge-per-uscire': {
    drive: { frequenza: 23, intensita: 0.9, forma: { salita: 0.35, tenuta: 0.05, discesa: 0.3 }, espirioAttivo: 0.8 },
    asincronia: { tipo: 'ciclaggio-ritardato', quota: 0.5, insieme: [{ tipo: 'doppio-ciclo', quota: 0.25 }] },
  },
}
