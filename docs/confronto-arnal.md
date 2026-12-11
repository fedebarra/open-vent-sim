# Open Vent Sim e le curve di Arnal

Riferimento: J-M. Arnal, *Monitoring Mechanical Ventilation Using Ventilator Waveforms*, Springer 2018 (schermate reali, una figura per segno). Le figure del libro non sono riprodotte qui per diritti d'autore: per ogni punto si riporta il segno descritto da Arnal, quello che il motore faceva prima e quello che fa ora, misurato da una prova automatica.

Il piano completo è in `PIANO-REALISMO-ARNAL.md`.

## 1. Sforzo inefficace (§4.1.6, §5.7, §7.2.7)

**Arnal.** Il flusso espiratorio devia verso lo zero senza attraversarlo, o lo supera di poco; la Paw scende di circa 1 cmH₂O. Lo sforzo perso cade presto nell'espirazione, con iperinflazione dinamica, ed è debole.

**Prima.** Lo sforzo segnato come perso chiudeva il circuito: la Paw scendeva di 3–5 cmH₂O e il flusso passava la soglia di trigger senza aprire l'atto.

**Ora.**
- Lo sforzo perso è debole (metà dello sforzo che innesca gli atti) e cade presto nell'espirazione, subito dopo la fine dello sforzo precedente.
- Col trigger aperto prende dal flusso continuo meno della soglia (al massimo il 40%, con saturazione morbida, senza gradino).
- Solo gli sforzi che cominciano in espirazione sono inefficaci: quello che comincia dentro l'insufflazione è un reverse trigger, e torna uno sforzo qualunque.
- Il circuito chiuso resta solo in controllata col trigger spento, dove al paziente arriva davvero solo il flusso di fondo.

Misure di `tests/sforzo-inefficace-arnal.test.ts` (C 50 ml/cmH₂O, R 12 cmH₂O/l/s, sforzo al 60%, trigger 2 l/min; calo della Paw e flusso massimo nei 0,8 s dopo l'inizio di ogni sforzo perso in espirazione):

| Modalità | Calo della Paw prima | Calo della Paw ora | Flusso massimo prima | Flusso massimo ora |
|---|---|---|---|---|
| PS 10/5 | 3,3–4,2 cmH₂O | 0,1–0,2 (fino a 1,5) | 3,9–5,1 l/min | sotto 0,8 l/min |
| VC 450 ml, trigger acceso | — | 0,5–2,3 (mediana 1,3) | — | 0,8 l/min |
| PC 15, trigger acceso | — | 0,1–2,0 (mediana 0,8) | — | 0,8 l/min |

La prova fissa: mediana del calo sotto 2 cmH₂O e flusso sempre sotto la soglia di trigger, in PS, VC e PC.

Una soglia di una prova esistente è cambiata, con il motivo nel commento: in `sforzo-311` l'entropia della Paw in PS di un paziente che lotta superava 1,5 volte quella del passivo grazie ai cali da occlusione; ora la supera di circa 1,46 volte, e la soglia è 1,25.

## 2. Valvola espiratoria e rumore di misura (§2.1, §3.11, §3.12, §3.16)

**Arnal.** Quasi tutte le schermate hanno un rumore fine su Paw e flusso. Subito dopo il ciclaggio la Paw scende sotto la PEEP e risale: due-tre oscillazioni smorzate in 0,2–0,3 s.

**Prima.** Curve lisce; la vibrazione della valvola espiratoria c'era solo come scelta della regia, e per tutta l'espirazione.

**Ora.** Una nuova impostazione della regia, *Curve realistiche* (`fisiologia.artefattiMisura`, 0–1), **accesa di serie**:
- quando la valvola ha portato la Paw alla PEEP, la Paw la oltrepassa e oscilla a 9 Hz, smorzandosi con una costante di 0,1 s; l'ampiezza è il 15% del salto di pressione;
- un rumore fine e colorato: 0,15 cmH₂O sulla Paw, 0,5 l/min sul flusso.

Sono artefatti della valvola e del sensore: si sommano solo a ciò che si vede, come la vibrazione. Il polmone, il trigger e i valori misurati non cambiano. L'assestamento non supera 2 cmH₂O e non c'è dopo un colpo di tosse.

**Perché accese di serie e pulite in modalità didattica.** Chi usa il simulatore deve imparare a leggere le curve come le troverà al letto, e al letto le curve non sono lisce: il rumore e l'assestamento della valvola sono il fondo su cui si cerca un'asincronia. Per questo sono il comportamento normale. La modalità didattica delle asincronie serve a un'altra cosa: mostrare il segno preciso di un'asincronia (la tacca dello sforzo perso, il flusso che devia, la punta a fine insufflazione), e lì il rumore lo confonderebbe. Quando la regia la accende le curve tornano pulite, qualunque sia il cursore (`curveDaMostrare` in `didattica.ts`); quando la spegne torna il realismo. La regia può comunque abbassare il cursore a 0 in qualunque momento.

Misure di `tests/catena-misura-arnal.test.ts` (VC 500 ml, PEEP 5, picco 15, C 50, R 10):

| | Curve pulite | Curve realistiche |
|---|---|---|
| Paw minima dopo il ciclaggio | alla PEEP | circa 1 cmH₂O sotto la PEEP, 2–3 oscillazioni |
| Dopo 0,8 s | — | solo il rumore (Paw entro 0,2 cmH₂O, flusso entro 0,6 l/min) |
| Atti, trigger, VTi, VTe, Pplat (VC passivo e PS con sforzo) | — | identici entro lo 0,5% |

## 3. Punta di pressione a fine insufflazione (§4.1.19, §4.1.20, §5.13, §5.14)

**Arnal.** In supporto la Paw sale di 2–5 cmH₂O sopra il bersaglio a fine insufflazione, quando il paziente molla di colpo un grande sforzo (flusso arrotondato) o contrae gli espiratori (flusso che piega verso lo zero).

**Prima.** Il regolatore era simmetrico: la Paw saliva di 0,4–0,8 cmH₂O con gli sforzi, di 1,2 col ciclaggio ritardato.

**Ora.** Il regolatore è asimmetrico negli atti di supporto. Per seguire uno sforzo che cresce apre la valvola inspiratoria, in fretta. Quando lo sforzo cala di colpo dovrebbe togliere gas, ma a valvola espiratoria chiusa non può: la Paw sale finché il ciclaggio non apre. I rilasci lenti restano sotto una soglia e non lasciano punta. Negli atti a tempo (PC, PRVC) la spinta aveva già il suo modello, la valvola che si apre, e non cambia.

Misure di `tests/punta-fine-insufflazione-arnal.test.ts` (PS 10/5, C 50, R 10):

| | Prima | Ora |
|---|---|---|
| Sforzo moderato (0,5) | 0,4–0,5 cmH₂O | sotto 0,5 (0,0–0,1) |
| Sforzo forte (0,9), rilasciato di colpo | 0,7–0,8 | 2,4–2,7 |
| Ciclaggio ritardato con spinta espiratoria | 1,2 | 3,2 |
| Atto passivo | nessuna punta | nessuna punta |

## 4–6. Segni che c'erano già, ora fissati da una prova

Misure di `tests/segni-arnal-verifiche.test.ts` (C 50, R 10, curve pulite, mediane su 4 minuti).

**4. Forma del flusso con lo sforzo in supporto (§4.1.15, §5.9).** Arnal riconosce lo sforzo sotto un supporto insufficiente dal flusso arrotondato invece che a discesa esponenziale. Misura: flusso a metà della discesa diviso il picco.

| PS 10/5 | Flusso a metà discesa / picco |
|---|---|
| Atto passivo (autotrigger) | 0,50 |
| Sforzo debole (0,3) | 0,67 |
| Sforzo forte (0,8) | 0,76 |

**5. Ciclaggio precoce (§4.1.18, §5.12).** Il paziente tira ancora quando la macchina stacca: il flusso espiratorio dei primi istanti è più basso. Flusso a 0,15 s dal ciclaggio, rispetto alle altre espirazioni dello stesso paziente: PS 0,75, PC 0,90, VC 0,46. La Paw sotto la PEEP subito dopo il ciclaggio, che Arnal mostra, ora c'è con le curve realistiche (punto 2), ma è la stessa per tutti gli atti: lo sforzo che continua non la rende più profonda.

**6. Autotrigger (§4.1.8, §5.5).** Nessun calo della Paw prima dell'atto (0,0 cmH₂O, contro 0,4–0,75 degli atti innescati dal paziente) e picco di flusso più basso (0,68–0,83 degli atti innescati, secondo lo sforzo del paziente). Il Ti invece non è più corto: in PS l'atto passivo dura quanto vuole la costante di tempo (0,84 s con C 50 e R 10), mentre gli atti del paziente ciclano a 0,66–0,71 s perché lo sforzo che si rilascia fa scendere il flusso più in fretta. Arnal lo mostra più corto in pazienti con sforzi lunghi; con un drive breve come quello di serie non è un segno affidabile, e la prova non lo chiede.

## 7. I confondenti: segni che non sono asincronie

Misure di `tests/confondenti-arnal.test.ts`. Indice di stress (§2.1.6) e auto-PEEP (§3.12–3.13) avevano già le loro prove (`motore-32`, `riferimento-rtmaven`).

| Segno (Arnal) | Situazione | Misura |
|---|---|---|
| Punta di flusso a inizio insufflazione con impedenza alta (§2.2.3) | PC 43 su PEEP 1, C 60, R 60 | **Nuovo.** Punta 76 l/min, poi 37 quasi costanti (Arnal: 95, poi 30). Nel polmone normale la punta non si stacca dal picco; in VC non c'è |
| Espirazione attiva (§3.4) | PS 10/5 con espirio attivo | Flusso a 1 s dal ciclaggio −19 l/min contro −11 della passiva |
| Limitazione al flusso espiratorio (§3.8) | PC, pressione di fine insufflazione 20, PEEP 8 o 0 | Togliendo la PEEP il flusso cresce di 1,7 volte nel polmone normale e non cresce nel limitato (0,97). Svuotamento in due tempi: il picco cade più presto che nel polmone normale |
| Secrezioni (§3.9) | VC con secrezioni 0,5 e 1 | Oscillazioni veloci sul flusso espiratorio e sulla Paw, proporzionali alle secrezioni |
| Oscillazioni cardiache (§4.1.7) | VC passivo, cuore a 70 e 110 | Distorsioni del flusso espiratorio che si ripetono col periodo del battito (entro 0,06 s) |

**La punta a inizio insufflazione.** Arnal la spiega con due compartimenti: circuito e vie aeree centrali si riempiono in un attimo mentre il regolatore porta su la pressione, il polmone dietro una resistenza alta prende poi un flusso quasi costante. Il motore ora fa riempire un compartimento rapido con la compliance del circuito che già usava (2 ml/cmH₂O) e una costante di tempo di 0,02 s, solo negli atti a pressione: negli atti a volume la macchina dà il suo flusso. Con la pressione della figura di Arnal la punta viene 76 l/min contro i 95 della schermata, senza tarature apposta. Lo confermano le registrazioni vere di un Servo che OVS usa come riscontro (`tracciati.ts`, PC 15 su PEEP 5, sensore interno, polmone di prova): il flusso è massimo a 50 ms, 58 l/min, quando la Paw è ancora a 10,5 su 20, e scende a 52 quando la pressione è arrivata; il gas in più è il circuito che si riempie. All'inizio dell'espirazione la stessa registrazione non ha punte (−38, −30, −24 l/min ogni 0,1 s), come la figura 1.8. Sta nella catena di misura: c'è con le curve realistiche, non in modalità didattica, e non cambia polmone, trigger e volumi.

**La punta espiratoria della limitazione al flusso (§3.8).** Arnal: con la limitazione, all'inizio dell'espirazione esce di colpo il gas delle vie centrali compresse a valle del punto di strozzatura, poi il flusso cade su una coda lenta (figura 3.8: −46 l/min, poi −15 in un decimo di secondo). La ricerca (`reports/Picco espiratorio nella limitazione al flusso.md`, fuori dal repository) dà le misure: area della punta 21–27 ml nei BPCO ventilati, 2–5 ml senza limitazione (Lourens, *Intensive Care Med* 2001), svuotata in circa 0,1 s; togliendo la PEEP la punta cresce e la coda no (è la definizione del test a PEEP zero, Junhasavasdikul 2024); nell'ARDS e nell'obeso la limitazione è tardiva e senza punta. Il motore ora ha un compartimento centrale, 2,5 ml/cmH₂O con costante di tempo 0,035 s (nell'intervallo dei modelli di Athanasiades e van Diepen, 2–6 ml/cmH₂O), che si svuota solo quando c'è la limitazione e cresce col dislivello sotto la pressione critica. È gas del paziente, non del sensore: c'è anche nelle curve pulite, e il VTe lo conta.

| | Arnal / letteratura | Motore |
|---|---|---|
| VC 500, BPCO limitato: punta, poi a 0,1 s | −46, poi −15 (fig. 3.8) | −49, poi −17 |
| PC 43 su PEEP 1, impedenza altissima | −80, poi −20 (fig. 2.2.3) | −67, poi −21 |
| Area della punta | 21–27 ml (Lourens 2001) | 17–30 ml (PEEP 5 → 0) |
| Polmone normale, ARDS, BPCO senza limitazione | nessuna punta | nessuna punta (a 0,1 s ancora oltre il 70% del picco) |
| PEEP sopra la pressione critica | limitazione tolta | nessuna punta |

Un limite: col compartimento lineare la punta a PEEP zero è più alta ma non più stretta, come invece la descrive Lourens; servirebbe la curva volume-pressione non lineare delle vie centrali, che nei pazienti ventilati nessuno ha misurato.

## 8. Quello che non c'era

- **Triangoli del trigger (§1.8).** C'erano già in un'altra forma: il tratto del trigger chiesto dal paziente si colora di bianco, come sul Servo.
- **Tracheomalacia (§3.11).** Non fatta. La ricerca trova segni rari e non specifici (dentelli e oscillazioni nell'1,4% delle curve flusso-volume, Murgu e Colt 2006), un solo caso di adulto ventilato senza descrizione della curva, e il tubo con la pressione positiva che tengono aperta la trachea e nascondono il collasso. Non c'è un segno da tarare.
- **Espirazione bicompartimentale da polmoni asimmetrici (§3.10).** Non fatta: rara (il trapianto monopolmonare nel BPCO), e la figura di Arnal non ha numeri su cui tarare due costanti di tempo.
