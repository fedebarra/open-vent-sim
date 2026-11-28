/**
 * Quanto lavora il paziente, e quanto è irregolare il respiro: due letture per
 * il docente, che il ventilatore vero non dà.
 *
 * ## Il PTPmus, e la parte che la macchina non assiste
 *
 * Il prodotto pressione-tempo dei muscoli: l'integrale della Pmus inspiratoria,
 * in cmH₂O·s al minuto. Telias et al. (*Am J Respir Crit Care Med* 2023;207:
 * 1239–1243) lo misurano anche sugli sforzi **fuori fase** con la macchina, che
 * prima nessuno contava: uno sforzo inefficace, la coda di uno sforzo dopo un
 * ciclaggio precoce, il diaframma innescato dal reverse triggering. Qui la Pmus
 * la sa il motore: si somma tutta, e a parte quella che cade mentre la macchina
 * è in espirazione — lo sforzo che nessuno assiste.
 *
 * ## L'entropia campionaria della Paw
 *
 * Quanto il respiro è imprevedibile: bassa per un paziente passivo, sale quando
 * il paziente lotta. Sarlabous et al. (*Sci Rep* 2020;10:13911) l'hanno usata
 * sul flusso e sulla Paw per riconoscere le interazioni complesse
 * paziente-ventilatore: conta come cambia, più che il numero. Qui sulla Paw:
 * il flusso quadro del volume controllato ha spigoli che alzano l'entropia
 * anche al paziente passivo, la Paw no.
 */

import { campioneMotore, motoreCopre } from './motore'
import type { StatoVentilatore } from './fisica'

/** Il passo con cui si legge la curva per l'integrale, in secondi. */
const PASSO_LETTURA = 0.01

/** Il PTPmus fra `da` e `a`, al minuto: tutto, e la parte con la macchina in espirazione. Null senza motore. */
export function ptpMus(stato: StatoVentilatore, da: number, a: number): { totale: number; nonAssistito: number } | null {
  if (!motoreCopre(stato) || a <= da) return null
  let totale = 0
  let nonAssistito = 0
  for (let t = da; t < a; t += PASSO_LETTURA) {
    const c = campioneMotore(t, stato)
    if (c.pmus <= 0) continue
    totale += c.pmus * PASSO_LETTURA
    if (c.fase === 2) nonAssistito += c.pmus * PASSO_LETTURA
  }
  const perMinuto = 60 / (a - da)
  return { totale: totale * perMinuto, nonAssistito: nonAssistito * perMinuto }
}

/**
 * L'entropia campionaria (Richman e Moorman 2000): il logaritmo del rapporto
 * fra le coppie di tratti lunghi `m` che si somigliano entro `r` e quelle che
 * continuano a somigliarsi a `m + 1`. `r` è una frazione della deviazione
 * standard. Null se la serie è troppo corta o piatta.
 */
export function entropiaCampionaria(serie: number[], m = 2, rFrazione = 0.2): number | null {
  const n = serie.length
  if (n < m + 10) return null
  const media = serie.reduce((x, y) => x + y, 0) / n
  const ds = Math.sqrt(serie.reduce((x, y) => x + (y - media) ** 2, 0) / n)
  if (!(ds > 0)) return null
  const r = rFrazione * ds
  let simili = 0
  let continuano = 0
  for (let i = 0; i < n - m; i++) {
    for (let j = i + 1; j < n - m; j++) {
      let k = 0
      while (k < m && Math.abs(serie[i + k] - serie[j + k]) <= r) k++
      if (k < m) continue
      simili++
      if (Math.abs(serie[i + m] - serie[j + m]) <= r) continuano++
    }
  }
  if (simili === 0 || continuano === 0) return null
  return -Math.log(continuano / simili)
}

/** La frequenza con cui si campiona la Paw per l'entropia, in Hz: abbastanza per la forma, poco per il conto. */
export const HZ_ENTROPIA = 25

/** L'entropia campionaria della Paw fra `da` e `a`. */
export function entropiaPaw(stato: StatoVentilatore, da: number, a: number): number | null {
  if (!motoreCopre(stato) || a <= da) return null
  const serie: number[] = []
  for (let t = da; t < a; t += 1 / HZ_ENTROPIA) serie.push(campioneMotore(t, stato).paw)
  return entropiaCampionaria(serie)
}
