# Piano 3.11: motore in catena, asincronie dal vero, didattica

La 3.11 è una versione sola e corposa. Contiene:

- i lavori sui loop e sul motore della PR #37;
- quello che si può prendere dal dataset RAMIC-I;
- quello che si può prendere dalla rassegna di Castells-Tortosa et al.

## Fonti

- **RAMIC-I**: Santos-Pulpón V, Suñol F, López-Aguilar J, de Haro C, Fernández-Gonzalo S, Gomà G, Diaz Santos E, Huhle R, Wittenstein J, Blanch L, Sarlabous L. *Real-time Agnostic Monitoring for Intensive Care (RAMIC-I)*, versione 3.0. CORA Repositori de Dades de Recerca, 2025. DOI [10.34810/data2509](https://doi.org/10.34810/data2509). Licenza CC BY 4.0.
  - 155 pazienti in ventilazione invasiva, 8 giorni ciascuno, Parc Taulí 2015–2019.
  - Meccanica e asincronie aggregate ogni 10 minuti.
  - Non contiene le curve.
- **Rassegna**: Castells-Tortosa G, Notó M, de Haro C, Sarlabous L, Blanch L. *From physiological signals to decisions: Artificial intelligence in mechanical ventilation*. Med Clin 2026;166:107620. DOI [10.1016/j.medcle.2026.107620](https://doi.org/10.1016/j.medcle.2026.107620).
- **Modello a stati nascosti (HMM)**: Marchuk Y et al. *Predicting patient-ventilator asynchronies with hidden Markov models*. Sci Rep 2018;8:17614.
- **PTPmus**: Telias I et al. *Magnitude of synchronous and dyssynchronous inspiratory efforts during mechanical ventilation: a novel method*. Am J Respir Crit Care Med 2023;207:1239–1243.
- **Entropia campionaria**: Sarlabous L et al. *Development and validation of a sample entropy-based method to identify complex patient-ventilator interactions during mechanical ventilation*. Sci Rep 2020;10:13911.

- **Indice di asincronia**: Thille AW et al. Intensive Care Med 2006;32:1515–1522.
- **Asincronie ed esito; grappoli**: Blanch L et al. Intensive Care Med 2015;41:633–641. Vaporidi K et al. Intensive Care Med 2017;43:184–191.
- **Definizione dell'entropia campionaria**: Richman JS, Moorman JR. Am J Physiol Heart Circ Physiol 2000;278:H2039–H2049.
- **Asincronie, forme d'onda e cosa fare**: de Haro C et al. Intensive Care Med Exp 2019;7:43.

I numeri presi da RAMIC-I sono citati nel codice dove si usano. Le stesse fonti sono nel README («Dati e fonti») e nel `CITATION.cff`.

## 1. Asincronie a grappoli

Oggi un'asincronia colpisce una quota fissa degli atti, sparsi in modo uniforme. Al letto non succede: le asincronie vengono e vanno a grappoli.

**Il modello.** Una catena di Markov a 4 livelli di indice di asincronia (AI): sotto l'1%, 1–5%, 5–10%, sopra il 10%.

- **Probabilità di passaggio**: si misurano su intervalli consecutivi di 10 minuti dello stesso paziente in RAMIC-I. Sono 99.000 passaggi.
- **Quota effettiva**: quota della regia × peso del livello.
- **Pesi**: si calcolano dall'AI medio di ogni livello diviso per quello del grappolo (27,7%), cioè 0,004, 0,091, 0,261 e 1. La quota della regia è quindi quella del grappolo.
- **Determinismo**: la catena dipende dal seme, quindi è la stessa su ogni schermo.
- **Ritmo**: un intervallo dura 10 minuti come in RAMIC-I, oppure 1 minuto se compresso per una lezione.
- **Tipi di asincronia per modalità**: preimpostazioni presenti in RAMIC-I.
  - VCV: reverse trigger (anche con impilamento di atti) e sforzi inefficaci.
  - PSV: ciclaggio precoce, sforzi inefficaci e doppi trigger.

## 2. Indice di asincronia per il docente

Il motore sa quale atto è asincrono e di che tipo, quindi l'indice è esatto, non stimato.

- **Dove si vede**: AI per tipo negli ultimi minuti, in regia, e come trend nel registro.
- **Avviso a carico** (lo «smart alarm» della rassegna): scatta quando il carico resta sopra il 10%, non per un atto solo.

## 3. PTPmus e irregolarità

- **PTPmus** degli sforzi sincroni e asincroni (Telias 2023): il motore ha la Pmus.
- **Entropia campionaria** del flusso (Sarlabous 2020).
- Entrambe sono letture per il docente, e diventano anche test che validano il motore.

## 4. Artefatti che mancano (figura 2 della rassegna)

- **Perdita in invasiva**: dalla cuffia o dal circuito.
- **Valvola espiratoria che oscilla**: le oscillazioni compaiono in espirazione su flusso e Paw.

Tosse, secrezioni, oscillazioni cardiache e distacco del circuito ci sono già.

## 5. Modalità didattica delle asincronie

È un'eccezione dichiarata alla regola del «niente diagnosi sul device».

- **Chi la accende**: solo la regia, ed è spenta di default. Chi incorpora il device senza la regia non la vede, quindi in uno scenario di simulazione non c'è.
- **Sulle tracce**: gli atti asincroni sono evidenziati.
- **A curve congelate**: una zona toccabile sopra ogni asincronia ne spiega il nome, cosa succede, come si riconosce e cosa si fa. Le spiegazioni sono in italiano e in inglese.
- **Specchi**: la vedono anche gli schermi specchio.

## 6. Preset contro RAMIC-I

Si confrontano compliance, resistenza, Pplat, stress index e Ti per modalità con il 10°–90° percentile di RAMIC-I. Un test li tiene dentro questi intervalli.

## Fuori da questa versione

- Il confronto della forma delle curve: in RAMIC-I le onde a 200 Hz non ci sono.
- L'aggancio esplicito del reverse trigger (entrainment).
