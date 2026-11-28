/**
 * What the classroom layer can send to a running device, and what the device
 * reports back. Italian names in the engine are kept on purpose.
 */
import type { AzioneVentilatore } from './screens/scenario/ventilatore/azioni'
import type { Fisiologia, PresetFisiologia } from './screens/scenario/ventilatore/fisica'
import type { Drive, ImpostazioniAsincronia } from './screens/scenario/ventilatore/asincronie'
import type { VentIstantanea } from './screens/scenario/ventilatore/istantanea'
import type { Ambiente } from './screens/scenario/ventilatore/parametri'
import type { ParametriScambio } from './screens/scenario/ventilatore/scambio'

export type { AzioneVentilatore, Fisiologia, PresetFisiologia, Drive, ImpostazioniAsincronia, VentIstantanea, Ambiente, ParametriScambio }

/** A machine command, applied exactly as if the learner had touched the screen. */
export interface ComandoAzione {
  type: 'azione'
  azione: AzioneVentilatore
}

/**
 * A change to the patient. Every field is optional: only what is sent changes.
 *  - `preset` loads lung mechanics AND the matching spontaneous drive.
 *  - `fisiologia` / `drive` are merged over the current values.
 *  - `rampaFrequenza` moves the spontaneous rate gradually
 *    ("addormenta / risveglia": e.g. 15 → 0 over 30 s for induction).
 *  - `asincronia: null` removes any asynchrony.
 *  - `tosse` makes the patient cough on the machine (OVS 3.4).
 *  - `vitali` are the monitor values the ventilator receives (SpO₂, EtCO₂
 *    the capnograph tracks, HR and MAP used by the recruitment stop criteria).
 */
export interface ComandoPaziente {
  type: 'paziente'
  preset?: PresetFisiologia
  fisiologia?: Partial<Omit<Fisiologia, 'preset'>>
  drive?: Partial<Drive>
  rampaFrequenza?: { a: number; durataSec: number }
  asincronia?: ImpostazioniAsincronia | null
  vitali?: { spo2?: number | null; etco2?: number | null; heartRate?: number | null; map?: number | null; pesoKg?: number | null }
  /**
   * OVS 3.4: the patient coughs on the machine — one cough (`colpi` 1) or a coughing fit (several in a row, each a
   * little weaker). `n` seeds the spacing of the fit, so every screen sees the same coughs (`conTosse`).
   */
  tosse?: { n: number; colpi: number }
  /**
   * Gas exchange parameters (shunt, low V/Q, diffusion, Hb, metabolism, HCO₃⁻,
   * dyshaemoglobins, iNO…), merged over the current ones. `null` fields reset
   * to the defaults. SpO₂ and EtCO₂ in `vitali` stay the targets the model is
   * calibrated on when they change.
   */
  scambio?: Partial<ParametriScambio> | 'predefiniti'
}

/** Display options decided by the director (teaching traces). */
export interface ComandoOpzioni {
  type: 'opzioni'
  pressioniDidattiche?: boolean
  /** OVS 3.11: asynchronies highlighted and explained on the traces (teaching only, never in a simulation). */
  asincronieDidattiche?: boolean
}

export type DeviceRemoteCommand = ComandoAzione | ComandoPaziente | ComandoOpzioni

export interface DeviceRemoteActions {
  /** Called once by the device; returns an unsubscribe function. */
  /** `source`: 'mirror' when a tap on another screen showing this machine (OVS 3.3): it counts as the learner's. */
  subscribe(fn: (cmd: DeviceRemoteCommand, source?: 'director' | 'mirror') => void): () => void
}

/** Where a log line comes from. */
export type EventSource = 'learner' | 'director' | 'device'

/** Which screen the host is showing (for the director's overview). */
export type DeviceScreen = 'startup' | 'setup' | 'running'

export interface DeviceSnapshot {
  screen: DeviceScreen
  /** null until a machine is switched on. */
  ventilatore: VentIstantanea | null
  language: 'it' | 'en'
  /** OVS 3.3: teaching traces shown, so that mirror screens show them too. */
  didattica?: boolean
  /** OVS 3.11: asynchronies highlighted, so that mirror screens show them too. */
  asincronieDidattiche?: boolean
}
