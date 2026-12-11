/**
 * L'apparecchio: un solo telaio per quattro macchine diverse.
 *
 * ## Un layout, quattro ambienti
 *
 * Anestesia, intensiva invasiva, non invasiva e alto flusso non sono quattro
 * schermate: sono **quattro insiemi di parametri** dentro lo stesso telaio.
 * Testata, curve, colonna di monitoraggio, maniglie, barra dei parametri
 * stanno sempre dove stanno; quello che cambia è che cosa ci compare dentro, e
 * lo decide `visibile()` in `parametri.ts`, non un `if` in questo file.
 *
 * La ragione è la decisione «un solo layout», presa aprendo il ventilatore:
 * chi in aula passa dall'anestesia alla terapia intensiva non deve
 * reimparare dove sono le cose. E dal lato di chi scrive il codice, quattro
 * markup diversi vogliono dire che una correzione si fa quattro volte e la
 * quarta si dimentica.
 *
 * ## Non applica niente
 *
 * Ogni tocco esce da qui come `AzioneVentilatore` e basta (`azioni.ts`): non si
 * muove un parametro, non si silenzia un allarme, non si accende una macchina.
 * La regia è l'unico produttore dell'istantanea, e un device che si aggiustasse
 * da solo mostrerebbe qualcosa di diverso da quello che vede chi conduce. È la
 * stessa regola del monitor, applicata a una superficie che di comandi ne ha
 * molti di più.
 *
 * ## Il pennello è quello del monitor
 *
 * Le curve si disegnano con `<Sweep>` — lo stesso componente delle tracce del
 * monitor, con la stessa cancellazione davanti alla punta. Riscriverne un
 * secondo per avere le corsie dentro delle schede sarebbe stato un secondo
 * posto dove sbagliare il campionamento; le schede sono CSS.
 *
 * ## Niente diagnosi, e niente spiegazioni
 *
 * Il device mostra impostazioni e misure. Non scrive mai che asincronia sta
 * facendo il paziente — riconoscerla è il compito dei discenti — e attorno ai
 * consumabili non scrive niente del tutto: la cartuccia quasi vuota si vede che
 * è quasi vuota (`Consumabili.tsx`). Riempire a gas aperti riesce senza un
 * avviso: quella riga la scrive il registro.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { oraDellAula } from '../monitor/orologio'
import { Sweep, type SweepChannel } from '../monitor/Sweep'

import { createCapnoWaveform, VITALS_VUOTI } from '../monitor/sources'
import { Icon } from '../../../components/Icon'
import { useT, type Translate } from '../../../i18n'
import { Cartuccia, Canister, CameraAcqua } from './Consumabili'
import type { AzioneVentilatore } from './azioni'
import {
  NOME_CASSETTO,
  VELOCITA_PREDEFINITA,
  VELOCITA_SCHERMO,
  assestaScala,
  gruppiMonitoraggio,
  impostazioniDaMostrare,
  maniglie,
  scaleOnde,
  scalaDaVisto,
  tacche,
  tempoDalTocco,
  type Cassetto,
} from './pannello'
import {
  NOME_AMBIENTE,
  NOME_ESITO,
  NOME_DISINFEZIONE,
  NOME_INTERFACCIA,
  NOME_MANOVRA,
  NOME_MODALITA,
  NOME_RESPIRO,
} from './nomi'
import { ATTESA_CONFERMA_MS, Nastro, passoDa, type ValoreImpostazione } from './Nastro'
import { creaSuono, leggiVolumi, scriviVolumi, type Volumi } from './suono'
import { RigheAllarmi, type Escursioni } from './RigheAllarmi'
import {
  ALLARMI,
  gravitaDi,
  gravitaMassima,
  valoreDa,
  silenzioRimasto,
  type AllarmeAttivo,
  type ChiaveAllarme,
  type LimitiAllarme,
} from './allarmi'
import {
  AGENTI,
  MASSIMO_AGENTI,
  ORDINE_AGENTI,
  RIEMPIMENTO_SECONDI,
  type Agente,
  type Consumabile,
} from './gas'
import { creaOnde, nelTrigger, puntoOnda, SEGUITO_VUOTO, seguiStato, statoAllIstante, type Seguito } from './onde'
// OVS 3.1: loop e pressioni alveolare/muscolare
import { Loop } from './Loop'
import { asincroniaAl, COLORE_ASINCRONIA, curveDaMostrare, zoneNelTempo } from './didattica'
import type { TipoAsincronia } from './asincronie'
import { Eit } from './VistaEit'
import { PosizionamentoCatetere } from './VistaCatetere'
import { attivitaDiaframma, pressioneAlveolare, pressioneEsofagea, pressioneMuscolare, pressioneTranspolmonare } from './pressioni'
import { PEEP_MINIMA_RI, RECLUTAMENTO_SECONDI, autoPeep, polmoneOra, type Manovra, type StatoVentilatore } from './fisica'
import { attiRecenti } from './motore'
import { pendenzaCapnogramma } from './scambio'
import { CIRCUITI_PER_AMBIENTE, MANOVRA_SECONDI, type VentIstantanea } from './istantanea'
import type { TranslationKey } from '../../../i18n/it'
import type { Circuito } from '../../paziente/presidiFigura'
import {
  MODALITA_PER_AMBIENTE,
  modalitaDisponibile,
  PARAMETRI,
  limitiAltoFlusso,
  scriviValore,
  type ChiaveImpostazione,
  type ChiaveMisura,
  type ContestoVista,
  type Misure,
  type Modalita,
} from './parametri'

/** I colori delle tre curve: sono quelli convenzionali, non una scelta. */
/**
 * Il colore dell'EAdi: nostro, lontano da quelli delle altre corsie. Il fondo scala dell'EAdi si sceglie fra questi, µV.
 */
const COLORE_EADI = '#d9f99d'
const SCALE_EADI = [12, 20, 40, 80, 120]

const COLORI = { paw: '#ffb300', flusso: '#4caf50', volume: '#00b0ff', co2: '#e5e7eb' }

/** Il padding orizzontale della corsia più il bordo, in pixel: serve al cursore. */
const CORNICE_CORSIA = 15

/**
 * La colonna della scala, a sinistra della curva, in pixel: i numeri delle
 * tacche ci stanno dentro invece che sopra la traccia. Deve valere quanto il
 * margine di `.simvent__onde .simmon__lane-tela` in `device.css`.
 */
const COLONNA_SCALA = 30

/** Il grigio della griglia e dei suoi numeri: neutro, come sulle macchine vere. */
const COLORE_SCALA = '#7d8896'

/** Le corsie la cui scala si ricalcola a ogni giro della spazzata. */
const SCALA_AL_GIRO = new Set(['paw', 'flusso', 'volume', 'palv', 'pl'])

/**
 * ## Le righe di riferimento, come sui Servo e sugli Hamilton
 *
 * Senza, la curva galleggia: non si vede se il flusso torna a zero prima
 * dell'atto dopo — l'intrappolamento si riconosce proprio da lì — né a che
 * altezza sta la pressione. Su ogni corsia: lo zero continuo, gli estremi e
 * pochi valori tondi punteggiati, i numeri in una colonna a sinistra, tutto in
 * grigio neutro perché non si confonda con la traccia.
 *
 * La scala di pressione, flusso e volume si ricalcola **al giro** della
 * spazzata, su quello che il paziente ha fatto nel giro appena finito
 * (`scalaDaVisto`): sta ferma mentre il pennello scrive, e griglia e traccia
 * sono sempre sulla stessa scala.
 */
function conScala(c: SweepChannel): SweepChannel {
  return {
    ...c,
    griglia: tacche,
    coloreGriglia: COLORE_SCALA,
    ...(SCALA_AL_GIRO.has(c.key)
      ? { scalaAlGiro: (visto: [number, number] | null, prima: [number, number]) => scalaDaVisto(c.range(), visto, prima) }
      : {}),
  }
}

export interface VentilatoreProps {
  /** Gli atti dati col pallone; null quando il respiro non passa dalle mani di nessuno. */
  attiManuali?: number | null
  stato: StatoVentilatore
  misure: Misure
  allarmi: AllarmeAttivo[]
  limiti: LimitiAllarme
  /** Fino a quando gli allarmi tacciono, nel tempo del ventilatore. */
  silenziatoFinoA: number
  /**
   * La voce degli schermi, decisa dalla regia e globale sulla sessione.
   *
   * Spenta, questo apparecchio tace del tutto — allarmi compresi — qualunque
   * cosa dica il permesso del browser. Vera per default: le istantanee di
   * prima non portano il campo.
   */
  suoniAttivi?: boolean
  /** Se una regia sta ascoltando: senza, i comandi restano in attesa. */
  regiaViva?: boolean
  /**
   * Il pieno schermo della pagina, e il suo tasto in testata.
   *
   * Come sul monitor: al primo tocco ci si va da sé, ma una cosa che succede
   * da sola deve avere anche un modo di farla — chi esce col gesto di sistema
   * resta con le barre del browser attorno a un apparecchio da sala operatoria.
   * Assente (l'anteprima, un riquadro di parete): il tasto non c'è.
   */
  pienoSchermo?: boolean
  onPienoSchermo?: () => void
  /** Il tempo del ventilatore in secondi: uno solo per tutte le curve. */
  clock: () => number
  /** Quando la manovra in corso è cominciata, o nulla. Vedi `VentIstantanea`. */
  manovraDa: number | null
  /** Quando è cominciato il cambio di un consumabile, o niente. */
  riempimentoDa?: number | null
  /** Che cosa si sta cambiando, finché dura. */
  riempimentoCosa?: Consumabile | null
  /** L'ultima misura di manovra completata, condivisa fra gli schermi. */
  manovraEsito: VentIstantanea['manovraEsito']
  /** Quando è stato fatto l'ultimo autotest, in millisecondi epoch, o nulla. */
  autotestMs: number | null
  /**
   * Falso: schermo in sola visione.
   *
   * Non è un permesso amministrativo: è la differenza fra il tablet in mano al
   * discente e lo specchio appeso in fondo alla sala, che deve mostrare la
   * stessa macchina senza che passandoci davanti qualcuno la cambi.
   */
  operabile: boolean
  onAzione: (azione: AzioneVentilatore) => void
  /** L'uscita in testa. Chi non ha telaio attorno se la porta. */
  onEsci?: () => void
  /** Classi in più sulla radice: oggi la riserva d'angolo per la X di Safari. */
  riserva?: string
  /**
   * OVS 3.1: le tracce didattiche Palv e Pmus. Spente di serie — su una
   * macchina vera non ci sono — e il tasto compare solo se chi conduce le abilita.
   */
  pressioniDidattiche?: boolean
  /**
   * OVS 3.11: la modalità didattica delle asincronie (`didattica.ts`): gli atti
   * asincroni colorati sulle curve, e a curve congelate un tratto da toccare
   * che li spiega. Spenta di serie; la accende solo la regia.
   */
  asincronieDidattiche?: boolean
}

/** Dove sta l'istante `t` sulla spazzata: ((t − origine) mod finestra) / finestra, come il pennello di `Sweep`. */
function frazioneSweep(t: number, origine: number, finestra: number): number {
  return ((((t - origine) % finestra) + finestra) % finestra) / finestra
}

export function Ventilatore({
  stato: statoRegia,
  attiManuali = null,
  misure,
  allarmi,
  limiti,
  silenziatoFinoA,
  suoniAttivi = true,
  regiaViva = true,
  pienoSchermo = false,
  onPienoSchermo,
  clock,
  manovraDa,
  riempimentoDa = null,
  riempimentoCosa = null,
  manovraEsito,
  autotestMs,
  operabile,
  onAzione,
  onEsci,
  riserva = '',
  pressioniDidattiche = false,
  asincronieDidattiche = false,
}: VentilatoreProps) {
  // In modalità didattica delle asincronie le curve sono pulite (`curveDaMostrare` in `didattica.ts`).
  const stato = useMemo(() => curveDaMostrare(statoRegia, asincronieDidattiche), [statoRegia, asincronieDidattiche])
  const t = useT()
  const [cassetto, setCassetto] = useState<Cassetto | null>(null)
  /**
   * Il cassetto che sta **uscendo di scena**: chiuderlo non lo smonta subito.
   *
   * Un cassetto è un oggetto fisico e si deve vedere scorrere: dentro dal
   * fianco sinistro all'apertura, fuori dallo stesso fianco alla chiusura. Lo
   * scivolo d'ingresso lo fa il CSS sul montaggio; quello d'uscita ha bisogno
   * che il pannello resti montato per la durata dell'animazione, ed è quello
   * che questo stato tiene: il contenuto da mostrare mentre scivola via.
   */
  const [cassettoVia, setCassettoVia] = useState<Cassetto | null>(null)
  const chiudiCassetto = () => {
    setCassetto((aperto) => {
      if (aperto) setCassettoVia(aperto)
      return null
    })
  }
  const [scelta, setScelta] = useState<ChiaveImpostazione | null>(null)
  /**
   * Il valore girato e **non ancora confermato**: la macchina non lo sa.
   *
   * Sta qui e non nell'istantanea: finché non si conferma è una cosa di questo
   * schermo. Toccare fuori, Esc o sei secondi fermi lo buttano.
   */
  const [attesa, setAttesa] = useState<ValoreImpostazione | null>(null)
  /** Riarma la miccia a ogni tocco. */
  const [giri, setGiri] = useState(0)
  const chiudiNastro = () => {
    setScelta(null)
    setAttesa(null)
  }
  useEffect(() => {
    if (scelta === null) return
    const id = window.setTimeout(chiudiNastro, ATTESA_CONFERMA_MS)
    return () => window.clearTimeout(id)
  }, [scelta, giri])
  // Chi conduce ha cambiato lo stesso parametro, o la tessera non c'è più: la modifica decade.
  const valoreMacchina = scelta === null ? null : stato.impostazioni[scelta]
  const vistoPrima = useRef<{ chiave: ChiaveImpostazione | null; valore: ValoreImpostazione | null }>({ chiave: null, valore: null })
  useEffect(() => {
    const prima = vistoPrima.current
    vistoPrima.current = { chiave: scelta, valore: valoreMacchina }
    if (scelta !== null && prima.chiave === scelta && prima.valore !== valoreMacchina) chiudiNastro()
  }, [scelta, valoreMacchina])
  useEffect(() => {
    if (scelta !== null) chiudiNastro()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo quando cambia la macchina
  }, [stato.modalita, stato.respiro, stato.ambiente])

  // ## Il quadro delle curve è **dell'apparecchio**, non del paziente
  //
  // Velocità dello schermo, congelamento e cursore sono regolazioni di questo
  // schermo: due apparecchi sullo stesso letto possono averle diverse e avere
  // tutti e due ragione. È la distinzione di `monitor/apparecchio.ts`, e per
  // questo vivono qui e non nell'istantanea.
  const [velocita, setVelocita] = useState(VELOCITA_PREDEFINITA)
  // OVS 3.1: che cosa mostra il quadro, e se aggiungere Palv e Pmus.
  const [vista, setVista] = useState<'curve' | 'loop' | 'eit' | 'catetere'>('curve')
  const [pressioniExtraScelte, setPressioniExtra] = useState(false)
  const pressioniExtra = pressioniDidattiche && pressioniExtraScelte
  // OVS 3.2: la pressione esofagea e la transpolmonare, dal motore.
  const [esofageaScelta, setEsofagea] = useState(false)
  const esofagea = pressioniDidattiche && esofageaScelta
  // OVS 3.8: l'EAdi si vede in assistenza neurale, con il catetere montato.
  const conCatetere = !!stato.fisiologia.catetereEAdi && stato.modalita === 'NEURO'
  const [congelato, setCongelato] = useState<number | null>(null)
  const [cursore, setCursore] = useState<number | null>(null)

  // L'orologio per il pennello deve essere **stabile**: una funzione nuova ad
  // ogni istantanea farebbe ripartire l'effetto del disegno ogni due secondi.
  // Congelato vuol dire fermo: il pennello resta dov'è, senza casi in più.
  const clockRef = useRef(clock)
  clockRef.current = clock
  const congelatoRef = useRef(congelato)
  congelatoRef.current = congelato
  const clockQuadro = useCallback(() => congelatoRef.current ?? clockRef.current(), [])

  const congela = () => {
    accendiSuono()
    if (congelato === null) {
      setCongelato(clock())
    } else {
      setCongelato(null)
      setCursore(null)
    }
  }

  /**
   * Il tocco sullo schermo fermo: il cursore va lì.
   *
   * La cornice della corsia è larga 15 px per lato (padding più bordo): il
   * conto della frazione li toglie, così il cursore cade esattamente sul punto
   * della curva che sta sotto il dito e non un dito più in là.
   */
  const toccaQuadro = (e: { currentTarget: HTMLDivElement; clientX: number; clientY: number }) => {
    if (congelato === null) return
    const rect = e.currentTarget.getBoundingClientRect()
    const f = (e.clientX - rect.left - CORNICE_CORSIA - COLONNA_SCALA) / (rect.width - CORNICE_CORSIA * 2 - COLONNA_SCALA)
    if (f < 0 || f > 1) return
    setCursore(tempoDalTocco(f, congelato, velocita, origineSweep.current))
  }

  const ctx: ContestoVista = {
    ambiente: stato.ambiente,
    modalita: stato.modalita,
    respiro: stato.respiro,
    impostazioni: stato.impostazioni,
    catetereEAdi: conCatetere,
  }
  const inManuale = stato.ambiente === 'anestesia' && stato.respiro === 'manuale'
  const inAltoFlusso = stato.ambiente === 'alto-flusso'

  // ## Il suono è di questo apparecchio: il respiro dal flusso, e due allarmi
  //
  // Si accende **al primo tocco**: un browser non fa suonare niente prima.
  const suono = useMemo(() => creaSuono(), [])
  useEffect(() => () => suono.dispose(), [suono])
  const [volumi, setVolumiStato] = useState<Volumi>(leggiVolumi)
  useEffect(() => suono.setVolumi(volumi), [suono, volumi])
  const cambiaVolumi = (v: Volumi) => {
    setVolumiStato(v)
    scriviVolumi(v)
  }

  // ## Il conto alla rovescia del silenzio deve **scorrere**
  //
  // «Zitto fino al secondo tale» è un numero nello stato, e senza qualcosa che
  // batta il tempo resterebbe scritto quello di quando è stato premuto il
  // tasto. Un secondo per volta, e solo finché c'è un silenzio in corso: un
  // ticchettio che gira sempre farebbe ridisegnare la testata per niente per
  // tutta la sessione.
  const [, batti] = useState(0)
  const zittito = clock() < silenziatoFinoA
  useEffect(() => {
    if (!zittito) return
    const id = window.setInterval(() => batti((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [zittito])

  // La voce la decide la regia, per tutta la sessione: spenta, si tace qualunque
  // cosa dica il permesso del browser. Il silenzio ferma gli allarmi, non il respiro.
  const voceAllarme = suoniAttivi && !zittito ? gravitaMassima(allarmi) : null
  useEffect(() => {
    suono.setAlarm(voceAllarme)
  }, [suono, voceAllarme])

  // La regia ha tolto la voce: si tace subito, non al prossimo allarme.
  useEffect(() => {
    if (!suoniAttivi) suono.disable()
    else if (navigator.userActivation?.hasBeenActive) suono.enable()
  }, [suoniAttivi, suono])

  const accendiSuono = () => {
    if (suoniAttiviRef.current && !suono.enabled()) suono.enable()
  }
  const suoniAttiviRef = useRef(suoniAttivi)
  suoniAttiviRef.current = suoniAttivi
  const agisci = (azione: AzioneVentilatore) => {
    accendiSuono()
    if (operabile) onAzione(azione)
  }

  const confermaNastro = () => {
    if (scelta !== null && attesa !== null) agisci({ tipo: 'parametro', chiave: scelta, valore: attesa })
    chiudiNastro()
  }
  // Da tastiera: frecce, Invio, Esc. L'ascoltatore legge sempre l'ultima versione.
  const tastiera = useRef<(e: KeyboardEvent) => void>(() => {})
  tastiera.current = (e) => {
    if (scelta === null || !operabile || e.target instanceof HTMLInputElement) return
    const verso = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0
    if (e.key === 'Escape') chiudiNastro()
    else if (e.key === 'Enter') confermaNastro()
    else if (verso) {
      const v = passoDa(scelta, stato, attesa ?? stato.impostazioni[scelta], verso)
      setGiri((n) => n + 1)
      setAttesa(v === stato.impostazioni[scelta] ? null : v)
    } else return
    e.preventDefault()
  }
  useEffect(() => {
    const ascolta = (e: KeyboardEvent) => tastiera.current(e)
    window.addEventListener('keydown', ascolta)
    return () => window.removeEventListener('keydown', ascolta)
  }, [])

  // Le curve si rifanno solo quando cambia qualcosa che le riguarda: `creaOnde`
  // chiude sopra lo stato, e ricrearla ad ogni render azzererebbe la memoria di
  // un istante che le tiene allineate fra loro.
  // ## Fino all'atto dopo, le curve di prima (`seguiRegolazione` in `onde.ts`)
  // e la storia per chi rilegge il passato (`ricordaStato`)
  const seguitoRef = useRef<Seguito>(SEGUITO_VUOTO)
  const { transizione, storia: storiaStati } = useMemo(() => {
    seguitoRef.current = seguiStato(seguitoRef.current, stato, clockRef.current())
    return seguitoRef.current
  }, [stato])
  const statoAl = useCallback((tt: number) => statoAllIstante(tt, stato, transizione, storiaStati), [transizione, stato, storiaStati])
  const ondeNuove = useMemo(() => creaOnde(stato), [stato])
  const ondeVecchie = useMemo(() => (transizione ? creaOnde(transizione.vecchio) : null), [transizione])
  const onde = useMemo(() => {
    if (!transizione || !ondeVecchie) return ondeNuove
    const quale = (tt: number) => (tt < transizione.fino ? ondeVecchie : ondeNuove)
    return {
      paw: (tt: number) => quale(tt).paw(tt),
      flusso: (tt: number) => quale(tt).flusso(tt),
      volume: (tt: number) => quale(tt).volume(tt),
    }
  }, [transizione, ondeVecchie, ondeNuove])
  // La sorgente resta la stessa e legge da un riferimento: rifarla a ogni misura
  // dimenticherebbe l'atto a mano in corso e troncherebbe la gobba a metà.
  const misureOra = useRef(misure)
  misureOra.current = misure
  const attiOra = useRef(attiManuali)
  attiOra.current = attiManuali
  const pendenzaOra = useRef(0)
  pendenzaOra.current = pendenzaCapnogramma(stato.fisiologia, autoPeep(stato))
  const capno = useMemo(
    () =>
      createCapnoWaveform(
        () => ({
          ...VITALS_VUOTI,
          etco2: misureOra.current.etco2,
          respiratoryRate: misureOra.current.spontaneousRate ?? misureOra.current.measuredFrequency,
        }),
        () => attiOra.current,
        () => pendenzaOra.current,
      ),
    [],
  )
  // La Paw del pallone: la gobba di ogni atto dato a mano, sopra il livello dell'APL.
  const attoPaw = useRef<{ visti: number | null; a: number | null }>({ visti: null, a: null })
  const pawAMano = useCallback(
    (t: number) => {
      const n = attiOra.current
      const m = attoPaw.current
      if (n === null) {
        m.visti = null
        m.a = null
        return onde.paw(t)
      }
      if (m.visti !== null && n > m.visti) m.a = t
      m.visti = n
      const dopo = m.a === null ? -1 : t - m.a
      return onde.paw(t) + (dopo >= 0 && dopo < 1.1 ? 16 * Math.sin((Math.PI * dopo) / 1.1) : 0)
    },
    [onde],
  )
  // ## Il flusso del pallone (OVS 3.3)
  //
  // In manuale la curva del flusso era sparita, e in aula è quella che dice se
  // la compressione del pallone arriva al paziente (rilievo dell'aula). Il
  // flusso è quello del respiro spontaneo (`onde.flusso`) più quello dell'atto
  // dato a mano: entra mentre la Paw sale, esce passivo con la costante di
  // tempo del polmone. Legge l'istante dell'atto da `attoPaw`, che la Paw tiene.
  const flussoAMano = useCallback(
    (t: number) => {
      const a = attoPaw.current.a
      const dopo = a === null ? -1 : t - a
      if (dopo < 0 || dopo > 8) return onde.flusso(t)
      const Ti = 0.8
      const C = Math.max(1, stato.fisiologia.compliance)
      const RC = Math.max(0.1, (stato.fisiologia.resistenza * C) / 1000)
      const vMax = C * 10
      const mlSec =
        dopo < Ti
          ? ((vMax * Math.PI) / (2 * Ti)) * Math.sin((Math.PI * dopo) / Ti)
          : -(vMax / RC) * Math.exp(-(dopo - Ti) / RC)
      return onde.flusso(t) + (mlSec * 60) / 1000
    },
    [onde, stato.fisiologia.compliance, stato.fisiologia.resistenza],
  )

  // Il respiro che si sente è il flusso della curva, con l'orologio **vero**:
  // congelare lo schermo ferma il disegno, non la macchina.
  const flussoSuono = useRef<() => number | null>(() => null)
  flussoSuono.current = () => {
    if (!stato.ventilando) return null
    if (inAltoFlusso) return stato.impostazioni.fgf
    return inManuale ? flussoAMano(clockRef.current()) : onde.flusso(clockRef.current())
  }
  useEffect(() => {
    // Col pallone non ci sono valvole che scattano, e in alto flusso non ci sono fasi.
    suono.setFlusso(() => flussoSuono.current(), !inManuale && !inAltoFlusso)
  }, [suono, inManuale, inAltoFlusso])

  // Memorizzata: un oggetto nuovo ad ogni render rifarebbe le corsie ad ogni
  // render, e con loro tutto quello che ci sta attaccato.
  //
  // ## E **assestata**, o la manopola sembra non fare niente
  //
  // `scaleOnde` dice quale fondo scala vorrebbe adesso; qui si decide se
  // adottarlo. Su un ventilatore vero la scala sta ferma finché la curva ci sta
  // dentro: alzare la pressione di supporto deve far crescere **la curva**, non
  // la corsia insieme a lei — se salgono tutt'e due il disegno resta identico e
  // in aula si legge «se alzo la PS non cambia niente», che è esattamente il
  // rilievo da cui viene questo blocco. Si cresce quando servirebbe uscire, si
  // scende solo quando è rimpicciolita parecchio.
  const scalaTenuta = useRef<ReturnType<typeof scaleOnde> | null>(null)
  const voluta = useMemo(() => scaleOnde(stato, misure), [stato, misure])
  const scale = useMemo(() => {
    const prima = scalaTenuta.current
    const assesta = (
      a: [number, number],
      b: [number, number] | undefined,
    ): [number, number] => [
      -assestaScala(-(b?.[0] ?? a[0]), -a[0]),
      assestaScala(b?.[1] ?? a[1], a[1]),
    ]
    const prossima = {
      paw: assesta(voluta.paw, prima?.paw),
      flusso: assesta(voluta.flusso, prima?.flusso),
      volume: assesta(voluta.volume, prima?.volume),
    }
    scalaTenuta.current = prossima
    return prossima
  }, [voluta])

  // Sotto il cursore i numeri accanto alle curve diventano **quelli di quel
  // punto**: pressione, flusso e volume all'istante toccato. È il motivo per
  // cui si congela: leggere un valore preciso su una curva che scorre non si
  // può, e su una macchina vera si fa esattamente così.
  const alCursore = useMemo(
    () => (cursore !== null && congelato !== null ? puntoOnda(cursore, statoAl(cursore)) : null),
    [cursore, congelato, stato],
  )

  // ## La corsia dell'EAdi
  //
  // C'è quando c'è il catetere, in qualunque modo e anche a macchina ferma: il
  // segnale è del paziente. La scala si sceglie da sola fra pochi fondi scala,
  // e quello che li supera si taglia — un picco fuori scala si legge come tale.
  const corsiaEAdi: SweepChannel | null = useMemo(() => {
    if (!conCatetere) return null
    const motore = polmoneOra(stato)
    const picco = misure.eadiPicco ?? 10
    const fondo = SCALE_EADI.find((x) => x >= picco * 1.15) ?? SCALE_EADI[SCALE_EADI.length - 1]
    return {
      key: 'eadi',
      color: COLORE_EADI,
      at: (tt: number) => attivitaDiaframma(tt, statoAl(tt)) ?? 0,
      range: (): [number, number] => [0, fondo],
      label: 'EAdi',
      scale: t('vent.unit.microV'),
      // Il segno del trigger neurale: un pallino dove il diaframma ha aperto l'atto.
      marks: (da: number, a: number) =>
        stato.ventilando
          ? attiRecenti(a, motore, Math.max(1, a - da) + 1)
              .filter((x) => x.apertura === 'neurale' && x.inizio >= da)
              .map((x) => x.inizio)
          : [],
      value:
        alCursore && cursore !== null
          ? (attivitaDiaframma(cursore, statoAl(cursore)) ?? 0).toFixed(1)
          : scriviValore('eadiPicco', misure.eadiPicco),
    }
  }, [conCatetere, misure, stato, t, alCursore, cursore])

  const corsie: SweepChannel[] = useMemo(() => {
    if (inAltoFlusso) return []
    if (inManuale) {
      // A pallone le curve sono due: la pressione delle vie aeree, che segue
      // gli atti del paziente e si appiattisce sull'APL quando si addormenta, e
      // il capnogramma — che in manuale è **la** curva, perché è l'unica che
      // dice se quello che si sta facendo arriva ai polmoni.
      return [
        {
          key: 'paw',
          color: COLORI.paw,
          at: pawAMano,
          range: () => scale.paw,
          label: 'Paw',
          scale: t('vent.unit.cmH2O'),
          value: alCursore ? alCursore.paw.toFixed(1) : scriviValore('pPeak', misure.pPeak),
        },
        {
          key: 'flusso',
          color: COLORI.flusso,
          at: flussoAMano,
          // Con il pallone in mano l'atto arriva a 60 l/min: la corsia si apre
          // lì, o la compressione esce dal disegno.
          range: (): [number, number] =>
            attoPaw.current.a !== null ? [Math.min(-60, scale.flusso[0]), Math.max(60, scale.flusso[1])] : scale.flusso,
          label: t('vent.wave.flusso'),
          scale: t('vent.unit.lMin'),
          value: alCursore ? alCursore.flusso.toFixed(1) : '',
        },
        {
          key: 'co2',
          color: COLORI.co2,
          at: capno.at,
          range: () => [0, 60],
          label: 'CO₂',
          scale: t('vent.unit.mmHg'),
          value: scriviValore('etco2', misure.etco2),
        },
      ]
    }
    return [
      {
        key: 'paw',
        color: COLORI.paw,
        at: onde.paw,
        range: () => scale.paw,
        label: 'Paw',
        scale: t('vent.unit.cmH2O'),
        value: alCursore ? alCursore.paw.toFixed(1) : scriviValore('pPeak', misure.pPeak),
      },
      {
        key: 'flusso',
        color: COLORI.flusso,
        at: onde.flusso,
        range: () => scale.flusso,
        label: t('vent.wave.flusso'),
        scale: t('vent.unit.lMin'),
        // **Il trigger si vede, e si vede bianco.** Nei cento millisecondi in
        // cui il paziente tira, il flusso va negativo prima che la macchina
        // dia qualcosa: è l'unico punto della curva in cui si legge quanto è
        // sensibile la regolazione, ed è quello che si guarda dopo averla
        // toccata. In volume e pressione controllata non c'è niente da
        // marcare — l'atto lo decide l'orologio — e `nelTrigger` torna falso.
        evidenzia: (istante: number) => nelTrigger(istante, statoAl(istante)),
        value: alCursore ? alCursore.flusso.toFixed(1) : scriviValore('volumeMinute', misure.volumeMinute),
      },
      {
        key: 'volume',
        color: COLORI.volume,
        at: onde.volume,
        range: () => scale.volume,
        label: t('vent.wave.volume'),
        scale: t('vent.unit.ml'),
        value: alCursore ? alCursore.volume.toFixed(0) : scriviValore('volumeExpired', misure.volumeExpired),
      },
      // OVS 3.1: le due pressioni che spiegano le altre (pressioni.ts).
      ...(pressioniExtra
        ? [
            {
              key: 'palv',
              color: '#f472b6',
              at: (tt: number) => pressioneAlveolare(tt, statoAl(tt)),
              range: () => scale.paw,
              label: 'Palv',
              scale: t('vent.unit.cmH2O'),
              value: alCursore && cursore !== null ? pressioneAlveolare(cursore, statoAl(cursore)).toFixed(1) : '',
            },
            {
              key: 'pmus',
              color: '#a78bfa',
              at: (tt: number) => pressioneMuscolare(tt, statoAl(tt)),
              range: (): [number, number] => [0, 12],
              label: 'Pmus',
              scale: t('vent.unit.cmH2O'),
              value: alCursore && cursore !== null ? pressioneMuscolare(cursore, statoAl(cursore)).toFixed(1) : '',
            },
          ]
        : []),
      // OVS 3.2: Pes e PL. La Pes dice quanto della pressione resta alla
      // parete e quanto il paziente tira; la PL è quella che il polmone sente.
      ...(esofagea
        ? [
            {
              key: 'pes',
              color: '#fb923c',
              at: (tt: number) => pressioneEsofagea(tt, statoAl(tt)) ?? 0,
              range: (): [number, number] => [-10, 20],
              label: 'Pes',
              scale: t('vent.unit.cmH2O'),
              value: alCursore && cursore !== null ? (pressioneEsofagea(cursore, statoAl(cursore)) ?? 0).toFixed(1) : '',
            },
            {
              key: 'pl',
              color: '#22d3ee',
              at: (tt: number) => pressioneTranspolmonare(tt, statoAl(tt)) ?? 0,
              range: (): [number, number] => [-10, Math.max(20, scale.paw[1] - 5)],
              label: 'PL',
              scale: t('vent.unit.cmH2O'),
              value: alCursore && cursore !== null ? (pressioneTranspolmonare(cursore, statoAl(cursore)) ?? 0).toFixed(1) : '',
            },
          ]
        : []),
      ...(corsiaEAdi ? [corsiaEAdi] : []),
    ]
  }, [onde, pawAMano, flussoAMano, capno, inManuale, inAltoFlusso, misure, scale, alCursore, t, pressioniExtra, esofagea, stato, cursore, corsiaEAdi])
  // OVS 3.11: la modalità didattica colora gli atti asincroni su Paw, flusso e volume
  const corsieConScala = useMemo(() => {
    const colora = (tt: number) => (asincroniaAl(tt, statoAl) ? COLORE_ASINCRONIA : null)
    return corsie
      .map(conScala)
      .map((c) => (asincronieDidattiche && (c.key === 'paw' || c.key === 'flusso' || c.key === 'volume') ? { ...c, colora } : c))
  }, [corsie, asincronieDidattiche, statoAl])
  // L'origine della spazzata di questo schermo (`Sweep`): il cursore e le zone mettono il tempo dove il pennello
  const origineSweep = useRef<number | null>(null)
  // a curve congelate, i tratti asincroni da toccare
  const [spiegazione, setSpiegazione] = useState<TipoAsincronia | null>(null)
  // a curve ferme le zone non cambiano: si calcolano al congelamento, non a ogni stato nuovo del battito
  const statoAlRef = useRef(statoAl)
  statoAlRef.current = statoAl
  const zoneFerme = useMemo(
    () => (asincronieDidattiche && congelato !== null ? zoneNelTempo(congelato - velocita, congelato, statoAlRef.current) : []),
    [asincronieDidattiche, congelato, velocita],
  )
  useEffect(() => {
    if (congelato === null) setSpiegazione(null)
  }, [congelato])
  const eadiConScala = useMemo(() => (corsiaEAdi ? conScala(corsiaEAdi) : null), [corsiaEAdi])

  // NEURO: su che cosa sta andando la macchina adesso — il supporto su cui ha
  // ripiegato, o il backup. Dall'ultimo atto.
  const statoNeuro = useMemo(() => {
    if (stato.modalita !== 'NEURO' || !stato.ventilando) return null
    const ultimo = attiRecenti(clock(), polmoneOra(stato), 15).pop()
    if (!ultimo) return null
    return ultimo.ripiego ? 'ripiego' : ultimo.apertura === 'macchina' ? 'backup' : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stato, misure])

  const impostazioni = impostazioniDaMostrare(stato)
  const gruppi = gruppiMonitoraggio(ctx, stato.gas?.agenti.length ?? 0)

  const agente = stato.gas?.agenti[0] ?? null

  // Da dove a dove è andata ogni misura negli ultimi due minuti: il pannello allarmi ci
  // disegna l'ombra. Si raccoglie anche a pannello chiuso, o all'apertura sarebbe vuota.
  const storia = useRef<{ sec: number; valori: Partial<Record<ChiaveAllarme, number>> }[]>([])
  useEffect(() => {
    if (!stato.ventilando) {
      storia.current = []
      return
    }
    const sec = clock()
    const valori: Partial<Record<ChiaveAllarme, number>> = {}
    for (const k of Object.keys(ALLARMI) as ChiaveAllarme[]) {
      const v = valoreDa(k, stato, misure)
      if (v !== null) valori[k] = v
    }
    storia.current = [...storia.current.filter((x) => x.sec > sec - 120 && x.sec <= sec), { sec, valori }]
    // eslint-disable-next-line react-hooks/exhaustive-deps -- basta un punto per ogni misura nuova
  }, [misure, stato.ventilando])
  const escursioni = (): Escursioni => {
    const giro: Escursioni = {}
    for (const { valori } of storia.current) {
      for (const [k, v] of Object.entries(valori) as [ChiaveAllarme, number][]) {
        const prima = giro[k]
        giro[k] = prima ? [Math.min(prima[0], v), Math.max(prima[1], v)] : [v, v]
      }
    }
    return giro
  }
  const gravitaMisura = new Map<string, 'giallo' | 'rosso'>()
  for (const a of allarmi) {
    const m = ALLARMI[a.chiave]?.misura
    if (m) gravitaMisura.set(m, gravitaDi(a))
  }

  return (
    <div
      className={`simvent simvent--${stato.ambiente} ${riserva}`.trim()}
      onPointerDown={(e) => {
        accendiSuono()
        // Toccare fuori dal nastro annulla: il valore della macchina resta quello.
        if (scelta !== null && !(e.target as HTMLElement).closest('.simvent__manopola, .simvent__nastro')) {
          chiudiNastro()
        }
      }}
      // Sui tablet il permesso dell'audio arriva al rilascio, non al tocco.
      onClick={accendiSuono}
      data-operabile={operabile ? 'si' : 'no'}
    >
      <header className="simvent__testata">
        {onEsci && (
          <button type="button" className="simvent__tondo" onClick={onEsci} aria-label={t('action.back')} data-tour="esci">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="14 6 8 12 14 18" />
            </svg>
          </button>
        )}
        <span className="simvent__titolo">{t(NOME_AMBIENTE[stato.ambiente])}</span>
        {/* La regia non sta ascoltando: i comandi restano in attesa, e va
            detto dove il dito preme — «avvia» che non fa niente in silenzio è
            il guasto che nessuno diagnostica (memoria: azione senza chi la
            raccoglie). */}
        {operabile && !regiaViva && (
          <span className="simvent__regia-assente">{t('aula.regia.assente')}</span>
        )}
        <span className="simvent__vuoto" />
        <span className={`simvent__pillola simvent__pillola--${stato.ventilando ? 'attiva' : 'ferma'}`}>
          <i />
          {stato.ventilando
            ? inManuale
              ? t('vent.state.manuale')
              : t('vent.state.attiva')
            : t('vent.state.standby')}
        </span>
        {agente && (
          <span className="simvent__pillola simvent__pillola--agente">
            <i style={{ background: AGENTI[agente].colore, boxShadow: `0 0 9px ${AGENTI[agente].colore}` }} />
            {t(AGENTI[agente].etichetta)} · MAC {scriviValore('mac', misure.mac)}
          </span>
        )}
        <span className="simvent__vuoto" />
        {allarmi.length > 0 && (
          <span className={`simvent__allarme${gravitaMassima(allarmi) === 'giallo' ? ' simvent__allarme--giallo' : ''}${zittito ? ' simvent__allarme--zitto' : ''}`}>
            {allarmi.map((a) => t(ALLARMI[a.chiave].etichetta)).join(' · ')}
            {zittito && <em>{silenzioRimasto(silenziatoFinoA, clock())}s</em>}
          </span>
        )}
        {onPienoSchermo && (
          <button
            type="button"
            className="simvent__tondo"
            onClick={onPienoSchermo}
            aria-label={t('mon.fullscreen')}
            title={t('mon.fullscreen')}
          >
            <Icon name={pienoSchermo ? 'close' : 'fullscreen'} size={16} />
          </button>
        )}
        <button
          type="button"
          className="simvent__tondo"
          onClick={() => agisci({ tipo: 'silenzia' })}
          aria-label={t('vent.silenzia')}
          data-fam="silenzia"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
            <path d="M4 4l16 16" />
          </svg>
        </button>
      </header>

      <div className="simvent__corpo">
        <nav className="simvent__maniglie">
          {maniglie(stato).map((m) => (
            <button
              key={m.chiave}
              type="button"
              className={`simvent__maniglia${m.accesa ? ' simvent__maniglia--accesa' : ''}`}
              data-fam={`maniglia-${m.chiave}`}
              onClick={() => {
                accendiSuono()
                if (cassetto === m.chiave) {
                  chiudiCassetto()
                } else {
                  setCassettoVia(null)
                  setCassetto(m.chiave)
                }
              }}
            >
              <span>{t(m.etichetta)}</span>
            </button>
          ))}
        </nav>

        <section className="simvent__onde">
          <div className="simvent__modo">
            <span className="simvent__modo-sigla">
              {inManuale ? t('vent.mode.MAN.short') : stato.modalita}
            </span>
            <span className="simvent__modo-nome">
              {inManuale ? t('vent.mode.MAN') : t(NOME_MODALITA[stato.modalita])}
            </span>
            {statoNeuro && (
              <span className={`simvent__neuro simvent__neuro--${statoNeuro}`} data-testid="neuro-stato">
                {t(statoNeuro === 'ripiego' ? 'vent.neuro.ripiego' : 'vent.neuro.backup')}
              </span>
            )}
            {misure.pausaPerdita === 1 && (
              <span className="simvent__neuro simvent__neuro--pausa" data-testid="pausa-perdita">
                {t('vent.perdita.pausa')}
              </span>
            )}
            {/* NEURO col catetere montato: la schermata per metterlo a posto. */}
            {conCatetere && (
              <button
                type="button"
                data-testid="vista-catetere"
                className={`simvent__catetere-apri${vista === 'catetere' ? ' scelto' : ''}`}
                aria-pressed={vista === 'catetere'}
                onClick={() => setVista((v) => (v === 'catetere' ? 'curve' : 'catetere'))}
              >
                {t('vent.catetere.titolo')}
              </button>
            )}
            <span className="simvent__vuoto" />
            {!inAltoFlusso && stato.ventilando && vista !== 'catetere' && (
              <>
                {/* La velocità dello schermo: secondi da un bordo all'altro.
                    Numeri e basta, come sulla macchina — la UI resta muta. */}
                <div className="simvent__velocita" role="group">
                  {VELOCITA_SCHERMO.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={velocita === v ? 'scelto' : ''}
                      onClick={() => {
                        accendiSuono()
                        setVelocita(v)
                        setCursore(null)
                      }}
                    >
                      {v}s
                    </button>
                  ))}
                </div>
                {/* OVS 3.1: curve o loop, e le pressioni in più. */}
                {!inManuale && (
                  <div className="simvent__velocita" role="group">
                    <button type="button" data-testid="vista-curve" className={vista === 'curve' ? 'scelto' : ''} onClick={() => setVista('curve')}>{t('vent.vista.curve')}</button>
                    <button type="button" data-testid="vista-loop" className={vista === 'loop' ? 'scelto' : ''} onClick={() => setVista('loop')}>{t('vent.vista.loop')}</button>
                    {/* OVS 3.2: l'EIT, in terapia intensiva dove c'è. */}
                    {stato.ambiente === 'invasiva' && (
                      <button type="button" data-testid="vista-eit" className={vista === 'eit' ? 'scelto' : ''} onClick={() => setVista('eit')}>EIT</button>
                    )}
                    {vista === 'curve' && pressioniDidattiche && (
                      <button type="button" data-testid="vista-palv" className={pressioniExtra ? 'scelto' : ''} aria-pressed={pressioniExtra} onClick={() => setPressioniExtra((x) => !x)}>Palv·Pmus</button>
                    )}
                    {vista === 'curve' && pressioniDidattiche && (
                      <button type="button" data-testid="vista-pes" className={esofagea ? 'scelto' : ''} aria-pressed={esofagea} onClick={() => setEsofagea((x) => !x)}>Pes·PL</button>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className={`simvent__congela${congelato !== null ? ' simvent__congela--attivo' : ''}`}
                  onClick={congela}
                  aria-pressed={congelato !== null}
                >
                  {t('vent.congela')}
                </button>
              </>
            )}
          </div>
          {inAltoFlusso ? (
            <PannelloAltoFlusso stato={stato} misure={misure} t={t} />
          ) : vista === 'catetere' && conCatetere ? (
            <PosizionamentoCatetere stato={stato} statoAl={statoAl} misure={misure} clock={clockQuadro} t={t} agisci={agisci} />
          ) : stato.ventilando && vista === 'loop' && !inManuale ? (
            <Loop stato={stato} statoAl={statoAl} clock={clockQuadro} t={t} />
          ) : stato.ventilando && vista === 'eit' && stato.ambiente === 'invasiva' ? (
            <Eit stato={stato} clock={clockQuadro} t={t} />
          ) : stato.ventilando ? (
            <div
              className={`simvent__quadro${congelato !== null ? ' simvent__quadro--fermo' : ''}`}
              onPointerDown={toccaQuadro}
            >
              {/* La chiave rimonta il quadro quando la macchina parte o si
                  ferma: la spazzata riparte dal bordo sinistro — dove l'occhio
                  la cerca — invece di continuare da dove il pennello stava. */}
              <Sweep
                key={stato.ventilando ? 'in-moto' : 'ferma'}
                channels={corsieConScala}
                clock={clockQuadro}
                seconds={velocita}
                onOrigine={(o: number) => (origineSweep.current = o)}
              />
              {zoneFerme.flatMap((z, i) => {
                // la spazzata mette l'istante `t` a (t mod finestra) / finestra; una zona sul bordo si spezza in due
                const pezzi: [number, number][] = []
                // mai prima dell'origine di questo schermo: lì la tela è vuota
                const o = origineSweep.current ?? 0
                const a = Math.max(z.inizio, congelato! - velocita, 0, o)
                const b = Math.min(z.fine, congelato!)
                if (b <= a) return []
                const fa = frazioneSweep(a, o, velocita)
                const fb = frazioneSweep(b, o, velocita)
                if (fb >= fa) pezzi.push([fa, fb])
                else pezzi.push([fa, 1], [0, fb])
                const largo = `(100% - ${CORNICE_CORSIA * 2 + COLONNA_SCALA}px)`
                return pezzi.map(([x0, x1], k) => (
                  <button
                    key={`${i}-${k}`}
                    type="button"
                    className={`simvent__zona-asinc${spiegazione === z.tipo ? ' simvent__zona-asinc--scelta' : ''}`}
                    data-testid="zona-asincronia"
                    data-tipo={z.tipo}
                    style={{ left: `calc(${x0.toFixed(4)} * ${largo} + ${CORNICE_CORSIA + COLONNA_SCALA}px)`, width: `calc(${(x1 - x0).toFixed(4)} * ${largo})` }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setSpiegazione(z.tipo)}
                    aria-label={t(`vent.asinc.${z.tipo}.nome` as TranslationKey)}
                  >
                    {k === 0 && <span>{t(`vent.asinc.${z.tipo}.nome` as TranslationKey)}</span>}
                  </button>
                ))
              })}
              {spiegazione && (
                <div className="simvent__spiegazione" data-testid="spiegazione-asincronia" onPointerDown={(e) => e.stopPropagation()}>
                  <header>
                    <b>{t(`vent.asinc.${spiegazione}.nome` as TranslationKey)}</b>
                    <button type="button" onClick={() => setSpiegazione(null)} aria-label={t('action.close')}>×</button>
                  </header>
                  {(['cosa', 'come', 'fare'] as const).map((k) => (
                    <section key={k}>
                      <h4>{t(`vent.asinc.${k}` as TranslationKey)}</h4>
                      <p>{t(`vent.asinc.${spiegazione}.${k}` as TranslationKey)}</p>
                    </section>
                  ))}
                </div>
              )}
              {asincronieDidattiche && (
                <span className="simvent__badge-didattica" data-testid="badge-didattica">
                  {t('vent.asinc.didattica')}
                  {congelato !== null && zoneFerme.length > 0 ? ` · ${t('vent.asinc.tocca')}` : ''}
                </span>
              )}
              {congelato !== null && cursore !== null && (
                <span
                  className="simvent__cursore"
                  style={{
                    left: `calc(${frazioneSweep(cursore, origineSweep.current ?? 0, velocita).toFixed(4)} * (100% - ${
                      CORNICE_CORSIA * 2 + COLONNA_SCALA
                    }px) + ${CORNICE_CORSIA + COLONNA_SCALA}px)`,
                  }}
                  aria-hidden="true"
                />
              )}
            </div>
          ) : corsiaEAdi ? (
            // In standby in NEURO il paziente respira lo stesso: col catetere si vede.
            <div className="simvent__quadro simvent__quadro--eadi" data-testid="eadi-sola">
              <div className="simvent__spento simvent__spento--sopra">{t('vent.state.standby')}</div>
              <Sweep key="eadi-standby" channels={eadiConScala ? [eadiConScala] : []} clock={clockQuadro} seconds={velocita} />
            </div>
          ) : (
            <div className="simvent__spento">{t('vent.state.standby')}</div>
          )}
        </section>

        <aside className="simvent__monitoraggio">
          <h2>{t('vent.monitoraggio')}</h2>
          <div className="simvent__gruppi">
            {gruppi.map((g) => (
              <div key={g.titolo}>
                <h3>{t(g.titolo)}</h3>
                <div className="simvent__tessere">
                  {g.chiavi.map((k) => (
                    <div key={k} className={`simvent__tessera${gravitaMisura.has(k) ? ` simvent__tessera--${gravitaMisura.get(k)}` : ''}`}>
                      <span className="simvent__etichetta">{t(PARAMETRI[k].etichetta)}</span>
                      <span className="simvent__valore">
                        <b style={coloreDellAgente(k, stato.gas?.agenti)}>
                          {gravitaMisura.has(k) ? (gravitaMisura.get(k) === 'rosso' ? '!! ' : '! ') : ''}
                          {scriviValore(k, misure[k])}
                          {/* compliance dinamica: sugli atti del paziente, quelli che hanno la P0.1 */}
                          {k === 'compliance' && misure.p01 !== null && misure.compliance !== null ? '*' : ''}
                        </b>
                        <em>{t(PARAMETRI[k].unita)}</em>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {stato.gas && (
              <div>
                <h3>{t('vent.group.consumabili')}</h3>
                {/* Disegnati e non in percentuale (dall'utente): sulla
                    macchina vera si guarda il barattolo e la finestrella del
                    vaporizzatore, non un numero. */}
                <div className="simvent__tessere">
                  <div className="simvent__tessera simvent__tessera--disegno">
                    <span className="simvent__etichetta">{t('vent.calce')}</span>
                    <Canister residua={stato.gas.calceResidua} />
                  </div>
                  {agente && (
                    <div className="simvent__tessera simvent__tessera--disegno">
                      <span className="simvent__etichetta">{t('vent.cartuccia')}</span>
                      <Cartuccia agente={agente} livello={stato.gas.livelli[agente]} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      <div className="simvent__barra-cornice">
        {scelta !== null && operabile && impostazioni.includes(scelta) && (
          <Nastro
            key={scelta}
            chiave={scelta}
            stato={stato}
            ora={attesa ?? stato.impostazioni[scelta]}
            inAttesa={attesa !== null}
            giri={giri}
            scrivi={(v) => scriviImpostazione(scelta, v)}
            onValore={(v) => {
              setGiri((n) => n + 1)
              setAttesa(v === stato.impostazioni[scelta] ? null : v)
            }}
            onConferma={confermaNastro}
            t={t}
          />
        )}
        <div className="simvent__barra">
          {impostazioni.map((k) => (
            <Manopola
              key={k}
              chiave={k}
              valore={scelta === k && attesa !== null ? attesa : stato.impostazioni[k]}
              inAttesa={scelta === k && attesa !== null}
              aperta={scelta === k}
              operabile={operabile}
              onTocca={() => {
                accendiSuono()
                // Il secondo tocco sulla tessera vale come la spunta.
                if (scelta === k) confermaNastro()
                else {
                  setAttesa(null)
                  setScelta(k)
                }
              }}
              t={t}
            />
          ))}
        </div>
      </div>

      {(cassetto ?? cassettoVia) && (
        <>
          <button
            type="button"
            className={`simvent__velo${cassetto ? '' : ' simvent__velo--via'}`}
            aria-label={t('action.close')}
            onClick={chiudiCassetto}
          />
          <aside
            className={`simvent__cassetto${(cassetto ?? cassettoVia) === 'allarmi' ? ' simvent__cassetto--allarmi' : ''}${cassetto ? '' : ' simvent__cassetto--via'}`}
            data-fam={`cassetto-${cassetto ?? cassettoVia}`}
            onAnimationEnd={(e) => {
              // Finita la scivolata d'uscita, il pannello si smonta davvero.
              // Solo la propria: le animazioni dei figli risalgono fin qui.
              if (e.target === e.currentTarget && !cassetto) setCassettoVia(null)
            }}
          >
            <header>
              <span>{t(NOME_CASSETTO[(cassetto ?? cassettoVia)!])}</span>
              <button type="button" onClick={chiudiCassetto} aria-label={t('action.close')}>
                ✕
              </button>
            </header>
            <div className="simvent__cassetto-corpo">
              {/* Avviare e scegliere la modalità **chiudono il cassetto**: sono
                  gesti che si fanno per vedere l'effetto, e l'effetto sta
                  dietro. Un cassetto che resta aperto sopra le curve appena
                  partite è il motivo per cui «avvia» sembrava non fare niente. */}
              {(cassetto ?? cassettoVia) === 'ventilazione' && (
                <CassettoVentilazione
                  stato={stato}
                  autotestMs={autotestMs}
                  agisci={(a) => {
                    agisci(a)
                    if (a.tipo === 'standby') chiudiCassetto()
                  }}
                  t={t}
                />
              )}
              {(cassetto ?? cassettoVia) === 'modalita' && (
                <CassettoModalita
                  stato={stato}
                  agisci={(a) => {
                    agisci(a)
                    if (a.tipo === 'modalita') chiudiCassetto()
                  }}
                  t={t}
                />
              )}
              {(cassetto ?? cassettoVia) === 'gas' && (
                <CassettoGas
                  stato={stato}
                  misure={misure}
                  riempimentoDa={riempimentoDa}
                  riempimentoCosa={riempimentoCosa}
                  clock={clockQuadro}
                  agisci={agisci}
                  t={t}
                />
              )}
              {(cassetto ?? cassettoVia) === 'manovre' && (
                <CassettoManovre
                  stato={stato}
                  manovraDa={manovraDa}
                  manovraEsito={manovraEsito}
                  clock={clock}
                  agisci={agisci}
                  t={t}
                />
              )}
              {(cassetto ?? cassettoVia) === 'umidificatore' && (
                <CassettoUmidificatore
                  stato={stato}
                  clock={clockQuadro}
                  agisci={agisci}
                  t={t}
                />
              )}
              {(cassetto ?? cassettoVia) === 'allarmi' && (
                <RigheAllarmi
                  stato={stato}
                  misure={misure}
                  limiti={limiti}
                  attivi={allarmi}
                  escursioni={escursioni()}
                  operabile={operabile}
                  volumi={suoniAttivi ? volumi : null}
                  onVolumi={cambiaVolumi}
                  agisci={agisci}
                  t={t}
                />
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  )
}

/**
 * Che cosa fa la NIV oltre il 95% di perdita, come si scrive sulla tessera:
 * continua, oppure pausa con flusso alto o basso. Per esteso nel `title`.
 */
const SIMBOLI_PERDITA = ['\u25B6', '\u2016 \u25B2', '\u2016 \u25BC']

/** Un'impostazione com'è scritta sulla tessera e sul nastro. */
function scriviImpostazione(chiave: ChiaveImpostazione, valore: ValoreImpostazione): string {
  if (chiave === 'perditaEccessiva') return SIMBOLI_PERDITA[Math.round(Number(valore) || 0)] ?? SIMBOLI_PERDITA[0]
  return scriviValore(chiave, valore)
}

/**
 * Una tessera della barra: si tocca e apre il nastro **sopra**, senza crescere.
 *
 * Niente tastierino: chiede di guardare la tastiera invece del paziente. E
 * niente che si applichi da solo: un dito che scivola su un valore clinico resta
 * una proposta finché non si conferma.
 */
function Manopola({
  chiave,
  valore,
  inAttesa,
  aperta,
  operabile,
  onTocca,
  t,
}: {
  key?: string | number
  chiave: ChiaveImpostazione
  valore: ValoreImpostazione
  inAttesa: boolean
  aperta: boolean
  operabile: boolean
  onTocca: () => void
  t: Translate
}) {
  const def = PARAMETRI[chiave]
  const scelta = Math.round(Number(valore) || 0)
  return (
    <div
      className={`simvent__manopola${aperta ? ' simvent__manopola--aperta' : ''}${inAttesa ? ' simvent__manopola--attesa' : ''}`}
      data-fam={`manopola-${chiave}`}
    >
      <button type="button" className="simvent__manopola-corpo" onClick={onTocca} disabled={!operabile} aria-expanded={aperta}>
        <span className="simvent__etichetta" title={t(def.etichetta)}>{etichettaBreve(t, def.etichetta)}</span>
        <span className="simvent__valore simvent__valore--grande">
          {chiave === 'perditaEccessiva' ? (
            <b title={t(`vent.perdita.scelta${scelta}` as TranslationKey)} data-scelta={scelta}>
              {scriviImpostazione(chiave, valore)}
            </b>
          ) : (
            <b>{scriviImpostazione(chiave, valore)}</b>
          )}
          <em>{t(def.unita)}</em>
        </span>
      </button>
    </div>
  )
}

/** I passaggi dell'autotest, nell'ordine in cui una macchina vera li fa. */
const PASSI_AUTOTEST = [
  'vent.autotest.tenuta',
  'vent.autotest.valvole',
  'vent.autotest.cella',
  'vent.autotest.compliance',
  'vent.autotest.allarmi',
] as const

/** I passaggi con quel circuito: col monotubo la macchina calibra anche la perdita del whisper. */
function passiAutotest(circuito: Circuito | null | undefined): TranslationKey[] {
  if (circuito !== 'monotubo') return [...PASSI_AUTOTEST]
  return [...PASSI_AUTOTEST.slice(0, 4), 'vent.autotest.whisper', ...PASSI_AUTOTEST.slice(4)]
}

/** Quanto dura ogni passaggio dell'animazione, in millisecondi. */
const PASSO_AUTOTEST_MS = 800

/** Standby, autotest, e — in anestesia — il selettore fra pallone e meccanica. */
function CassettoVentilazione({
  stato,
  autotestMs,
  agisci,
  t,
}: {
  stato: StatoVentilatore
  /** Quando è stato fatto l'ultimo autotest, in millisecondi epoch, o nulla. */
  autotestMs: number | null
  agisci: (a: AzioneVentilatore) => void
  t: Translate
}) {
  /**
   * A che passaggio sta l'autotest in corso su **questo** schermo, o nulla.
   *
   * L'animazione è del device che l'ha lanciato — è un teatro di qualche
   * secondo — e solo il completamento diventa un'azione che viaggia: la regia
   * scrive `autotestA` nell'istantanea, e ogni schermo mostra «ultimo
   * autotest» aggiornato. Chiudere il cassetto a metà interrompe il test, come
   * spegnere una macchina vera durante il check: non risulta fatto.
   */
  const [passoTest, setPassoTest] = useState<number | null>(null)
  const passi = passiAutotest(stato.circuito)
  const circuiti = CIRCUITI_PER_AMBIENTE[stato.ambiente] ?? []
  const agisciRef = useRef(agisci)
  agisciRef.current = agisci
  useEffect(() => {
    if (passoTest === null) return
    if (passoTest >= passi.length) {
      agisciRef.current({ tipo: 'autotest' })
      setPassoTest(null)
      return
    }
    const id = window.setTimeout(() => setPassoTest(passoTest + 1), PASSO_AUTOTEST_MS)
    return () => window.clearTimeout(id)
  }, [passoTest, passi.length])

  const oraTest = autotestMs
    ? oraDellAula(autotestMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <>
      <div className="simvent__riga-stato">
        <i className={stato.ventilando ? 'acceso' : ''} />
        <div>
          <small>{t('vent.drawer.stato')}</small>
          <strong>
            {stato.ventilando
              ? stato.respiro === 'manuale'
                ? t('vent.state.manuale')
                : t('vent.state.attiva')
              : t('vent.state.standby')}
          </strong>
        </div>
      </div>

      {stato.ambiente === 'anestesia' && (
        <section data-fam="sorgente">
          <h4>{t('vent.drawer.sorgente')}</h4>
          <div className="simvent__scelte">
            {(['manuale', 'meccanica'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={stato.respiro === r ? 'scelto' : ''}
                onClick={() => agisci({ tipo: 'respiro', respiro: r })}
              >
                {t(NOME_RESPIRO[r])}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ## Il circuito montato
          Si sceglie da fermi, come si monta: cambiarlo azzera l'autotest, che va
          rifatto qui sotto. Ventilando si legge e basta. */}
      {circuiti.length > 0 && (
        <section data-fam="circuito">
          <h4>{t('vent.circuito.titolo')}</h4>
          <div className="simvent__scelte">
            {circuiti.map((c) => (
              <button
                key={c}
                type="button"
                className={stato.circuito === c ? 'scelto' : ''}
                disabled={stato.ventilando || passoTest !== null}
                onClick={() => agisci({ tipo: 'circuito', circuito: c })}
              >
                {t(`vent.circuito.${c}` as TranslationKey)}
              </button>
            ))}
          </div>
          <p className="simvent__autotest-ultimo">{t('vent.circuito.nota')}</p>
        </section>
      )}

      {/* ## L'autotest, da fermi
          Il registro dell'ultima prova sta sopra il pulsante che la rifà, come
          sul pannello vero: chi accende la macchina guarda prima «quando è
          stata provata» e poi decide se riprovarla. Da ventilando il pulsante
          non c'è: nessuna macchina prova le valvole con un paziente attaccato. */}
      {!stato.ventilando && (
        <section data-fam="autotest">
          <h4>{t('vent.autotest.titolo')}</h4>
          <p className="simvent__autotest-ultimo">
            {oraTest
              ? t('vent.autotest.ultimo', { ora: oraTest })
              : t('vent.autotest.mai')}
          </p>
          {passoTest !== null && (
            <ul className="simvent__autotest-passi">
              {passi.map((chiave, i) => (
                <li
                  key={chiave}
                  data-stato={i < passoTest ? 'fatto' : i === passoTest ? 'in-corso' : 'attesa'}
                >
                  <i />
                  {t(chiave)}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="simvent__grosso simvent__grosso--tenue"
            disabled={passoTest !== null}
            onClick={() => setPassoTest(0)}
          >
            {passoTest !== null ? t('vent.autotest.incorso') : t('vent.autotest.esegui')}
          </button>
        </section>
      )}

      <button
        type="button"
        className="simvent__grosso"
        data-fam="avvia"
        disabled={passoTest !== null}
        onClick={() => agisci({ tipo: 'standby', ventilando: !stato.ventilando })}
      >
        {stato.ventilando ? t('vent.drawer.metti-in-standby') : t('vent.drawer.avvia')}
      </button>
    </>
  )
}

/** Le modalità che quell'ambiente offre, e nessun'altra. */
function CassettoModalita({
  stato,
  agisci,
  t,
}: {
  stato: StatoVentilatore
  agisci: (a: AzioneVentilatore) => void
  t: Translate
}) {
  return (
    <div className="simvent__scelte simvent__scelte--colonna">
      {MODALITA_PER_AMBIENTE[stato.ambiente].map((m: Modalita) => {
        // L'assistenza neurale chiede il catetere: senza, la modalità c'è ma
        // non si sceglie.
        const manca = !modalitaDisponibile(m, stato.fisiologia)
        return (
          <button
            key={m}
            type="button"
            className={stato.modalita === m ? 'scelto' : ''}
            data-fam={`modalita-${m}`}
            disabled={manca}
            onClick={() => agisci({ tipo: 'modalita', modalita: m })}
          >
            <b>{m}</b>
            <span>{t(NOME_MODALITA[m])}</span>
            {manca && <small>{t('vent.mode.serveCatetere')}</small>}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Il cassetto dei gas: due vaporizzatori, la calce, e il flush.
 *
 * L'interlock non si vede da nessuna parte, ed è voluto: RIEMPI e SOSTITUISCI
 * si premono sempre, e se i gas sono aperti l'azione riesce lo stesso. La
 * regola vive nel registro e nel debriefing, non in un cartello — un
 * apparecchio vero non spiega perché una cosa non andava fatta.
 */
function CassettoGas({
  stato,
  misure,
  riempimentoDa,
  riempimentoCosa,
  clock,
  agisci,
  t,
}: {
  stato: StatoVentilatore
  misure: Misure
  riempimentoDa: number | null
  riempimentoCosa: Consumabile | null
  clock: () => number
  agisci: (a: AzioneVentilatore) => void
  t: Translate
}) {
  const gas = stato.gas
  if (!gas) return null
  const primario = gas.agenti[0] ?? null
  // ## Il cambio si guarda mentre succede
  //
  // Mezzo minuto è lungo, e un pulsante che si spegne e basta non dice niente:
  // qui il livello **si muove**. La cartuccia si riempie da dov'era fino in
  // cima; il canister prima si svuota — è quello vecchio che esce — e poi si
  // ricarica pieno, che è il gesto vero: non si rabbocca la calce, si cambia
  // il barattolo. Il numero accanto segue il disegno, o direbbe una cosa
  // mentre il disegno ne dice un'altra.
  const cambio = riempimentoDa !== null ? riempimentoCosa : null
  const avanzamento =
    riempimentoDa !== null
      ? Math.max(0, Math.min(1, (clock() - riempimentoDa) / RIEMPIMENTO_SECONDI))
      : 0
  const livelloCartuccia =
    primario === null
      ? 0
      : cambio?.cosa === 'cartuccia'
        ? gas.livelli[primario] + (1 - gas.livelli[primario]) * avanzamento
        : gas.livelli[primario]
  // Il canister: prima metà a scendere fino a vuoto, seconda metà a salire da
  // vuoto a pieno. È il barattolo che esce e quello nuovo che entra.
  const residuaCalce =
    cambio?.cosa === 'calce'
      ? avanzamento < 0.5
        ? gas.calceResidua * (1 - avanzamento * 2)
        : (avanzamento - 0.5) * 2
      : gas.calceResidua
  return (
    <>
      <div className="simvent__riga-stato" data-fam="gas-erogazione">
        <i className={gas.erogazione ? 'acceso' : ''} />
        <div>
          <small>{t('vent.gas.erogazione')}</small>
          <strong>{gas.erogazione ? 'ON' : 'OFF'}</strong>
        </div>
        <button
          type="button"
          className={`simvent__interruttore${gas.erogazione ? ' acceso' : ''}`}
          onClick={() => agisci({ tipo: 'gas-erogazione', erogazione: !gas.erogazione })}
          aria-label={t('vent.gas.erogazione')}
        >
          <span />
        </button>
      </div>

      <section data-fam="gas-agenti">
        <h4>{t('vent.gas.agenti', { max: MASSIMO_AGENTI })}</h4>
        <div className="simvent__scelte">
          {ORDINE_AGENTI.map((a: Agente) => {
            const montato = gas.agenti.includes(a)
            return (
              <button
                key={a}
                type="button"
                className={montato ? 'scelto' : ''}
                style={montato ? { borderColor: AGENTI[a].colore, color: AGENTI[a].colore } : undefined}
                onClick={() => agisci({ tipo: 'gas-agente', agente: a, monta: !montato })}
              >
                {AGENTI[a].sigla}
              </button>
            )
          })}
        </div>
      </section>

      {primario && (
        <section>
          <h4>{t('vent.gas.vaporizzatore')}</h4>
          <div className="simvent__consumabile">
            <Cartuccia agente={primario} livello={livelloCartuccia} />
            <div>
              <div className="simvent__consumabile-riga">
                <span>{t(AGENTI[primario].etichetta)}</span>
                <b>{Math.round(livelloCartuccia * 100)}%</b>
              </div>
              <button
                type="button"
                className="simvent__azione"
                disabled={cambio !== null}
                onClick={() => agisci({ tipo: 'riempi', consumabile: { cosa: 'cartuccia', agente: primario } })}
              >
                {cambio?.cosa === 'cartuccia' ? t('vent.gas.cambioInCorso') : t('vent.gas.riempi')}
              </button>
            </div>
          </div>
        </section>
      )}

      <section data-fam="gas-calce">
        <h4>{t('vent.gas.calce')}</h4>
        <div className="simvent__consumabile">
          <Canister residua={residuaCalce} />
          <div>
            <div className="simvent__consumabile-riga">
              <span>{t('vent.gas.canister')}</span>
              <b>{Math.round(residuaCalce * 100)}%</b>
            </div>
            <div className="simvent__consumabile-riga">
              <span>{t('vent.param.inspiratoryCo2')}</span>
              <b>{scriviValore('inspiratoryCo2', misure.inspiratoryCo2)}</b>
            </div>
            <button
              type="button"
              className="simvent__azione"
              disabled={cambio !== null}
              onClick={() => agisci({ tipo: 'riempi', consumabile: { cosa: 'calce' } })}
            >
              {cambio?.cosa === 'calce' ? t('vent.gas.cambioInCorso') : t('vent.gas.sostituisci')}
            </button>
          </div>
        </div>
      </section>

      <button
        type="button"
        className="simvent__grosso"
        data-fam="gas-flush"
        onClick={() => agisci({ tipo: 'gas-flush' })}
      >
        {t('vent.gas.flush')}
      </button>
    </>
  )
}

/** Le due pause, e quello che misurano. */
function CassettoManovre({
  stato,
  manovraDa,
  manovraEsito,
  clock,
  agisci,
  t,
}: {
  stato: StatoVentilatore
  manovraDa: number | null
  manovraEsito: VentIstantanea['manovraEsito']
  clock: () => number
  agisci: (a: AzioneVentilatore) => void
  t: Translate
}) {
  // ## La misura arriva alla fine, non subito
  //
  // Una pausa tenuta dura cinque secondi: qui si vede la barra che avanza, e i
  // numeri compaiono **allo scadere** — li deposita `batti()` nell'istantanea
  // (`manovraEsito`), così tutti gli schermi leggono la stessa misura. La barra
  // è un'animazione CSS lunga quanto la manovra: il ritardo negativo la fa
  // partire dal punto giusto anche se il cassetto si apre a metà conto.
  // Il reclutamento dura un minuto, le pause cinque secondi: la barra deve
  // sapere quale sta guardando, o corre per un quinto del tempo e poi si ferma.
  const quanto = stato.manovra === 'reclutamento' ? RECLUTAMENTO_SECONDI : MANOVRA_SECONDI
  const trascorso = manovraDa !== null ? Math.max(0, Math.min(quanto, clock() - manovraDa)) : 0
  return (
    <>
      <div className="simvent__scelte simvent__scelte--colonna">
        {(['pausa-inspiratoria', 'pausa-espiratoria', 'reclutamento', 'curva-lenta', 'rapporto-ri'] as Exclude<Manovra, null>[])
          // La curva lenta e il rapporto R/I sono strumenti della terapia
          // intensiva: in anestesia il cassetto resta quello di sempre.
          .filter((m) => stato.ambiente === 'invasiva' || (m !== 'curva-lenta' && m !== 'rapporto-ri'))
          .map((m) => (
          <button
            key={m}
            type="button"
            className={stato.manovra === m ? 'scelto' : ''}
            data-fam={`manovra-${m}`}
            onClick={() => agisci({ tipo: 'manovra', manovra: stato.manovra === m ? null : m })}
            disabled={
              !stato.ventilando ||
              (stato.manovra !== null && stato.manovra !== m) ||
              // Il rapporto R/I scende di dieci: da una PEEP sotto dieci non c'è gradino.
              (m === 'rapporto-ri' && stato.manovra !== m && stato.impostazioni.peep < PEEP_MINIMA_RI)
            }
          >
            <b>{t(NOME_MANOVRA[m])}</b>
            {m === 'rapporto-ri' && stato.impostazioni.peep < PEEP_MINIMA_RI && (
              <small>{t('vent.manovra.rapportoRI.hint')}</small>
            )}
          </button>
        ))}
      </div>
      {stato.manovra !== null && manovraDa !== null && (
        <section>
          <h4>{t('vent.manovra.incorso')}</h4>
          <div className="simvent__progresso" key={manovraDa}>
            <i
              style={{
                animationDuration: `${quanto}s`,
                animationDelay: `-${trascorso}s`,
              }}
            />
          </div>
          <p className="simvent__nota">
            {t(
              stato.manovra === 'reclutamento'
                ? 'vent.manovra.reclutamento.hint'
                : 'vent.manovra.incorso.hint',
            )}
          </p>
        </section>
      )}
      {stato.manovra === null && manovraEsito && (
        <section>
          <h4>{`${t('vent.manovra.esito')} — ${t(NOME_MANOVRA[manovraEsito.manovra])}`}</h4>
          {/* Interrotta: l'apparecchio non si limita a mollare la pressione,
              dice che cosa ha visto. È metà del debriefing. */}
          {manovraEsito.interrotta && (
            <p className="simvent__nota simvent__nota--allarme">
              {`${t('vent.manovra.interrotta')} — ${t(manovraEsito.interrotta)}`}
            </p>
          )}
          <div className="simvent__esito">
            {Object.entries(manovraEsito.valori).map(([nome, valore]) => (
              <div key={nome}>
                <span>{t(NOME_ESITO[nome] ?? 'vent.manovra.esito')}</span>
                <b>{valore === null ? '––' : valore}</b>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

/**
 * L'alto flusso, che curve non ne ha.
 *
 * Tre numeri grandi e una camera d'acqua: è tutto quello che quell'apparecchio
 * mostra, e riempire lo spazio delle curve con un'animazione del flusso
 * sarebbe inventare una macchina. L'interfaccia si sceglie qui perché cambia
 * gli estremi di tutto il resto — un junior a sessanta litri non esiste.
 */
function PannelloAltoFlusso({
  stato,
  misure,
  t,
}: {
  stato: StatoVentilatore
  misure: Misure
  t: Translate
}) {
  const af = stato.altoFlusso
  // La camera dell'acqua è dell'**umidificatore**, non dell'apparecchio: da
  // quando esiste anche in terapia intensiva sta là, e qui si legge da lì.
  const umi = stato.umidificatore
  const limiti = af ? limitiAltoFlusso(af.interfaccia) : null
  // ## Si vede che eroga
  //
  // L'alto flusso non ha curve: senza qualcosa che si muove, «in funzione» e
  // «fermo con i numeri impostati» sono lo stesso schermo. La fascia sotto i
  // numeri scorre quando l'apparecchio eroga, tanto più in fretta quanto più
  // flusso dà; in riscaldamento scorre piano e ambra; ferma in standby.
  // Il numero grande è il flusso **misurato**: con la cannula ostruita scende
  // sotto quello impostato, che resta scritto accanto.
  const impostato = stato.impostazioni.fgf
  const misurato = stato.ventilando ? (misure.flussoMisurato ?? impostato) : impostato
  const eroga = stato.ventilando && misurato > 0
  const scalda = eroga && !!af?.inRiscaldamento
  const durata = Math.min(3, Math.max(0.35, 24 / Math.max(1, misurato)))
  return (
    <div className="simvent__altoflusso">
      <div
        className={`simvent__af-flusso${eroga ? ' simvent__af-flusso--attivo' : ''}${scalda ? ' simvent__af-flusso--scalda' : ''}`}
        style={{ '--af-durata': `${scalda ? durata * 2.5 : durata}s` } as CSSProperties}
        data-testid="af-flusso"
        data-attivo={eroga ? 'si' : 'no'}
        aria-hidden="true"
      >
        <span>{eroga ? (scalda ? t('vent.af.riscalda') : t('vent.af.eroga')) : t('vent.state.standby')}</span>
      </div>
      <div className="simvent__grandi">
        <div>
          <span>{t('vent.param.fgf')}</span>
          <b data-testid="af-flusso-misurato">{scriviValore('fgf', misurato)}</b>
          <em>{t('vent.unit.lMin')}</em>
          {stato.ventilando && Math.abs(misurato - impostato) >= 1 && (
            <small className="simvent__af-impostato">
              {t('vent.af.impostato')} {scriviValore('fgf', impostato)}
            </small>
          )}
        </div>
        <div>
          <span>{t('vent.param.fio2')}</span>
          <b>{scriviValore('fio2', stato.impostazioni.fio2)}</b>
          <em>%</em>
        </div>
        <div>
          <span>{t('vent.param.deliveredTemperature')}</span>
          <b>{scriviValore('deliveredTemperature', misure.deliveredTemperature)}</b>
          <em>{t('vent.unit.celsius')}</em>
        </div>
      </div>
      {af && (
        <div className="simvent__consumabile">
          <CameraAcqua livello={umi?.acqua ?? 0} />
          <div>
            <div className="simvent__consumabile-riga">
              <span>{t('vent.param.waterLevel')}</span>
              <b>{Math.round((umi?.acqua ?? 0) * 100)}%</b>
            </div>
            <div className="simvent__consumabile-riga">
              <span>{t('vent.af.interfaccia')}</span>
              <b>{t(NOME_INTERFACCIA[af.interfaccia])}</b>
            </div>
            {/* La disinfezione: era un campo che nessuno mostrava e nessuno
                cambiava. Su un apparecchio che passa da un paziente all'altro
                è la prima cosa da guardare, e va vista **prima** di attaccarlo. */}
            <div className="simvent__consumabile-riga">
              <span>{t('vent.af.disinfezione')}</span>
              <b className={`simvent__disinfezione simvent__disinfezione--${af.disinfezione}`}>
                {t(NOME_DISINFEZIONE[af.disinfezione])}
              </b>
            </div>
            {limiti && (
              <div className="simvent__consumabile-riga">
                <span>{t('vent.af.portata')}</span>
                <b>
                  {limiti.fgfMin}–{limiti.fgfMax} {t('vent.unit.lMin')}
                </b>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Il cassetto dell'umidificatore: acceso, potenza, acqua.
 *
 * **La potenza è cinque tacche, non un cursore.** Su un umidificatore vero
 * sono cinque posizioni, e la cosa che si insegna è che non è «più è meglio»:
 * sopra la tacca di mezzo il circuito si bagna e le secrezioni si accumulano —
 * si vedono sulle curve, non qui — e il gesto giusto è abbassare. Per questo
 * non c'è nessuna scritta che lo spiega: chi guarda deve accorgersene dalle
 * onde, come al letto.
 *
 * In alto flusso c'è anche la disinfezione, che è il gesto che si fa fra un
 * paziente e l'altro: come l'autotest, i passaggi li anima il device e il
 * fatto viaggia.
 */
function CassettoUmidificatore({
  stato,
  clock,
  agisci,
  t,
}: {
  stato: StatoVentilatore
  clock: () => number
  agisci: (a: AzioneVentilatore) => void
  t: Translate
}) {
  const u = stato.umidificatore
  const af = stato.altoFlusso
  const [disinfettaDa, setDisinfettaDa] = useState<number | null>(null)
  if (!u) return null

  const acqua = Math.round(u.acqua * 100)
  return (
    <div className="simvent__umi">
      <div className="simvent__riga-comando">
        <span>{t('vent.umi')}</span>
        <button
          type="button"
          className={`simvent__tasto${u.acceso ? ' simvent__tasto--on' : ''}`}
          onClick={() => agisci({ tipo: 'umidificatore', acceso: !u.acceso })}
        >
          {t(u.acceso ? 'vent.on' : 'vent.off')}
        </button>
      </div>

      <div className="simvent__riga-comando">
        <span>{t('vent.umi.potenza')}</span>
        <div className="simvent__tacche">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={`simvent__tacca${u.potenza === n ? ' simvent__tacca--on' : ''}`}
              onClick={() => agisci({ tipo: 'potenza', potenza: n })}
              disabled={!u.acceso}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="simvent__riga-comando">
        <span>{t('vent.umi.acqua')}</span>
        <b className={acqua < 10 ? 'simvent__acqua--bassa' : undefined}>{acqua}%</b>
      </div>

      {af && (
        <div className="simvent__riga-comando">
          <span>{t('vent.af.disinfezione')}</span>
          {disinfettaDa === null ? (
            <button
              type="button"
              className="simvent__tasto"
              onClick={() => {
                setDisinfettaDa(clock())
                // Come l'autotest: l'animazione la fa il device, il fatto va
                // in regia allo scadere.
                window.setTimeout(() => {
                  agisci({ tipo: 'disinfezione' })
                  setDisinfettaDa(null)
                }, DISINFEZIONE_SECONDI * 1000)
              }}
            >
              {t('vent.af.disinfetta')}
            </button>
          ) : (
            <span className="simvent__in-corso">{t('vent.af.disinfezioneInCorso')}</span>
          )}
        </div>
      )}
    </div>
  )
}

/** Quanto dura il ciclo di disinfezione a schermo, in secondi. */
const DISINFEZIONE_SECONDI = 20

/**
 * Il colore dell'agente sulle sue misure (dall'utente): giallo il sevo,
 * blu il desflurano, viola l'isoflurano — i colori delle bottiglie e dei
 * vaporizzatori, che in sala si riconoscono prima di leggere.
 */
function coloreDellAgente(k: ChiaveMisura, agenti: Agente[] | undefined): CSSProperties | undefined {
  const quale =
    k === 'etAgentConcentration' || k === 'fiAgentConcentration'
      ? agenti?.[0]
      : k === 'etSecondaryAgentConcentration' || k === 'fiSecondaryAgentConcentration'
        ? agenti?.[1]
        : undefined
  return quale ? { color: AGENTI[quale].colore } : undefined
}

/**
 * OVS 3.1: sulla tessera della barra il nome corto, se c'è (`<chiave>.breve`):
 * «Pausa inspiratoria» andava a capo e allungava tutte le tessere. Il nome
 * intero resta nel tooltip e nei pannelli.
 */
function etichettaBreve(t: Translate, chiave: TranslationKey): string {
  const breve = `${chiave}.breve` as TranslationKey
  const testo = t(breve)
  return testo === breve ? t(chiave) : testo
}
