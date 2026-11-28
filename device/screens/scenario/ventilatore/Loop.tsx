/**
 * I loop: pressione–volume e flusso–volume dell'ultimo atto.
 *
 * Si disegnano campionando lo stesso motore delle curve sugli ultimi secondi:
 * l'atto più recente pieno, i due prima più tenui, così si vede se il loop si
 * sposta. «Tieni come riferimento» congela l'atto di adesso in grigio: si
 * cambia la PEEP o il volume e si confrontano i due anelli sullo stesso
 * quadro — è il confronto che al letto si fa a memoria.
 *
 * (Aggiunta di Open Vent Sim 3.1.)
 */
import { useEffect, useRef, useState } from 'react'
import type { StatoVentilatore } from './fisica'
import { polmoneOra, tempiRespiro } from './fisica'
import { puntoOnda } from './onde'
import { attiRecenti, BLOCCO_SEC, campioneMotore, motoreCopre, PASSO } from './motore'
import type { Translate } from '../../../i18n'

type Punto = { paw: number; flusso: number; volume: number }

const COLORE_PV = '#ffb300'
const COLORE_FV = '#4caf50'

function campiona(stato: (t: number) => StatoVentilatore, tFine: number, durata: number, passi = 160): Punto[] {
  const out: Punto[] = []
  for (let i = 0; i <= passi; i++) {
    const t = tFine - durata + (durata * i) / passi
    if (t < 0) continue
    out.push(puntoOnda(t, stato(t)))
  }
  return out
}

/** Sotto questa durata non è un atto: è lo scarto di pochi passi fra due griglie, e il loop sarebbe un punto. */
const ATTO_MINIMO = 0.05

/** Un'inspirazione più corta di così, tagliata dalla fine del blocco, è il gradino fra due blocchi. */
const ATTO_TRONCATO = 0.5

/**
 * L'inizio dell'atto in corso all'istante `t`, con lo stato di quell'istante, com'è disegnato sullo schermo.
 *
 * Dove c'è il motore è l'inizio vero di un atto erogato: quelli dati dal paziente (PS, CPAP, NEURO, gli atti
 * innescati) non stanno su nessuna griglia. Il motore lavora a blocchi di `BLOCCO_SEC`, e un istante lo disegna il
 * blocco in cui cade; un blocco elenca gli atti che vi finiscono, e un atto comincia un passo dopo la fine del
 * precedente. Dunque un inizio è vero se lo dice il blocco che lo disegna: l'inizio di un atto che comincia e
 * finisce nello stesso blocco, o la fine di uno più un passo, se cade ancora lì. Un atto che finisce nel blocco dopo
 * no: quel blocco l'ha rifatto per conto suo, e con la maschera staccata non sempre combacia; se non combacia, sullo
 * schermo l'atto comincia dove comincia il blocco. Si va indietro un blocco alla volta finché un inizio c'è, così
 * anche gli atti lenti.
 *
 * Lo stato vale dalla sua `origineMacchina`: un atto suo che comincerebbe prima non c'è stato. Dove il motore non
 * c'è, la griglia della macchina da `origineMacchina`.
 */
export function inizioAtto(al: (t: number) => StatoVentilatore, t: number): number {
  const s = al(t)
  const o = s.origineMacchina ?? 0
  // il polmone com'è a questa PEEP, come lo disegna `puntoOnda`: con lo stato grezzo il motore farebbe un'altra curva
  const m = polmoneOra(s)
  if (motoreCopre(m)) {
    const blocco = (x: number) => Math.floor(x / BLOCCO_SEC) * BLOCCO_SEC
    const fase = (x: number) => campioneMotore(x, m).fase
    for (let X = blocco(t), giri = 0; giri < 4 && X >= 0; X -= BLOCCO_SEC, giri++) {
      const suoi = attiRecenti(X + BLOCCO_SEC - 1e-3, m, Infinity).filter((a) => blocco(a.fine) === X)
      const fine = X + BLOCCO_SEC
      // un'inspirazione che il blocco comincia a ridosso della fine e quello dopo non prosegue può essere il gradino
      // fra due blocchi che non combaciano (la maschera staccata): sullo schermo pochi millesimi, non un atto. Ma può
      // anche essere un atto vero e corto che finisce proprio lì: allora il blocco dopo lo elenca anche lui
      const troncata = fine - ATTO_TRONCATO <= t && fase(fine - PASSO) === 0 && fase(fine) !== 0
      const dopo = troncata ? attiRecenti(fine + BLOCCO_SEC - 1e-3, m, Infinity).filter((a) => blocco(a.fine) === fine) : []
      let meglio = -Infinity
      const candida = (c: number) => {
        if (c > t || c <= meglio) return
        if (troncata && c > fine - ATTO_TRONCATO && !dopo.some((a) => Math.abs(a.inizio - c) <= 2 * PASSO)) return
        meglio = c
      }
      for (const a of suoi) {
        if (a.inizio >= X) candida(a.inizio)
        if (a.fine + PASSO < fine) candida(a.fine + PASSO)
      }
      // e al contrario: se all'inizio del blocco la curva salta in un'inspirazione che il blocco prima non aveva,
      // sullo schermo un atto comincia lì
      if (X > 0 && X <= t && fase(X) === 0 && fase(X - PASSO) !== 0) candida(X)
      if (meglio > -Infinity) return o <= t ? Math.max(meglio, o) : meglio
    }
  }
  const Ttot = Math.max(0.5, tempiRespiro(s).Ttot)
  return o + Math.floor((t - o) / Ttot) * Ttot
}

/** Gli inizi dell'atto in corso e degli `n` prima, dal più recente: ognuno con lo stato di quando è stato dato. */
export function iniziAtti(al: (t: number) => StatoVentilatore, ora: number, n: number): number[] {
  const out = [inizioAtto(al, ora)]
  for (let k = 0; k < n; k++) {
    let prima = inizioAtto(al, out[k] - 1e-6)
    for (let i = 0; i < 4 && out[k] - prima < ATTO_MINIMO; i++) prima = inizioAtto(al, prima - 1e-6)
    out.push(prima)
  }
  return out
}

/**
 * `statoAl` dice lo stato di un istante, anche passato: dopo una regolazione, fino all'atto dopo, quello di prima
 * (`seguiRegolazione`), e prima ancora quello della storia (`ricordaStato`, in `onde.ts`). Senza, lo stato di adesso.
 */
export function Loop({ stato, statoAl, clock, t }: { stato: StatoVentilatore; statoAl?: (t: number) => StatoVentilatore; clock: () => number; t: Translate }) {
  const pvRef = useRef<HTMLCanvasElement>(null)
  const fvRef = useRef<HTMLCanvasElement>(null)
  const statoRef = useRef(stato)
  statoRef.current = stato
  const statoAlRef = useRef(statoAl)
  statoAlRef.current = statoAl
  const [riferimento, setRiferimento] = useState<Punto[] | null>(null)
  const riferimentoRef = useRef(riferimento)
  riferimentoRef.current = riferimento
  const ultimoRef = useRef<Punto[]>([])

  useEffect(() => {
    let raf = 0
    const disegna = () => {
      raf = requestAnimationFrame(disegna)
      const ora = clock()
      const al = statoAlRef.current ?? (() => statoRef.current)
      // L'ultimo atto chiuso e i due prima, ognuno con lo stato di quando è stato dato (la storia in `onde.ts`)
      const inizi = iniziAtti(al, ora, 3)
      const inizio = inizi[0]
      const atti = [0, 1, 2].map((k) => campiona(al, inizi[k], inizi[k] - inizi[k + 1]))
      ultimoRef.current = atti[0]
      const corrente = campiona(al, ora, Math.max(0.05, ora - inizio), 80)
      const tutti = [...atti.flat(), ...corrente, ...(riferimentoRef.current ?? [])]
      const vMax = Math.max(100, ...tutti.map((p) => p.volume)) * 1.1
      const pMax = Math.max(10, ...tutti.map((p) => p.paw)) * 1.1
      const pMin = Math.min(0, ...tutti.map((p) => p.paw))
      const fAbs = Math.max(10, ...tutti.map((p) => Math.abs(p.flusso))) * 1.1
      quadro(pvRef.current, (p) => [p.paw, p.volume], [pMin, pMax], [0, vMax], 'Paw cmH₂O', 'Vol ml', COLORE_PV, atti, corrente, riferimentoRef.current)
      quadro(fvRef.current, (p) => [p.volume, p.flusso], [0, vMax], [-fAbs, fAbs], 'Vol ml', t('vent.wave.flusso') + ' l/min', COLORE_FV, atti, corrente, riferimentoRef.current)
    }
    raf = requestAnimationFrame(disegna)
    return () => cancelAnimationFrame(raf)
  }, [clock, t])

  return (
    <div className="simvent__loop" data-testid="loop">
      <div className="simvent__loop-quadri">
        <figure><figcaption>{t('vent.loop.pv')}</figcaption><canvas ref={pvRef} /></figure>
        <figure><figcaption>{t('vent.loop.fv')}</figcaption><canvas ref={fvRef} /></figure>
      </div>
      <div className="simvent__loop-comandi">
        <button type="button" data-testid="loop-riferimento" onClick={() => setRiferimento(ultimoRef.current.slice())}>
          {t('vent.loop.tieni')}
        </button>
        {riferimento && (
          <button type="button" onClick={() => setRiferimento(null)}>{t('vent.loop.togli')}</button>
        )}
        <span className="simvent__loop-legenda">{riferimento ? t('vent.loop.legenda') : ''}</span>
      </div>
    </div>
  )
}

function quadro(
  canvas: HTMLCanvasElement | null,
  xy: (p: Punto) => [number, number],
  rx: [number, number],
  ry: [number, number],
  etX: string,
  etY: string,
  colore: string,
  atti: Punto[][],
  corrente: Punto[],
  riferimento: Punto[] | null,
) {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const dpr = window.devicePixelRatio || 1
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const m = 34
  const X = (v: number) => m + ((v - rx[0]) / (rx[1] - rx[0] || 1)) * (w - m - 10)
  const Y = (v: number) => h - m - ((v - ry[0]) / (ry[1] - ry[0] || 1)) * (h - m - 10)
  // assi
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(X(Math.max(rx[0], 0)), 8); ctx.lineTo(X(Math.max(rx[0], 0)), h - m)
  ctx.moveTo(m, Y(Math.max(ry[0], 0))); ctx.lineTo(w - 8, Y(Math.max(ry[0], 0)))
  ctx.stroke()
  ctx.fillStyle = '#8a97ad'
  ctx.font = '11px system-ui, sans-serif'
  ctx.fillText(etX, w - 8 - ctx.measureText(etX).width, h - m + 16)
  ctx.fillText(etY, m + 4, 18)
  const traccia = (pts: Punto[], col: string, larg: number, alfa: number) => {
    if (pts.length < 2) return
    ctx.globalAlpha = alfa
    ctx.strokeStyle = col
    ctx.lineWidth = larg
    ctx.beginPath()
    pts.forEach((p, i) => { const [a, b] = xy(p); if (i) ctx.lineTo(X(a), Y(b)); else ctx.moveTo(X(a), Y(b)) })
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (riferimento) traccia(riferimento, '#cbd5e1', 2, 0.55)
  traccia(atti[2], colore, 1.5, 0.18)
  traccia(atti[1], colore, 1.5, 0.35)
  traccia(atti[0], colore, 2.2, 0.75)
  traccia(corrente, '#ffffff', 2.4, 1)
}
