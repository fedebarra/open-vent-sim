# Piano: curve più vere, confrontate con Arnal (bozza 9/12/2026)

Riferimento: J-M. Arnal, *Monitoring Mechanical Ventilation Using Ventilator Waveforms*, Springer 2018 (schermate reali Hamilton, una figura per segno). Ogni punto si verifica allo stesso modo: si ricostruisce in OVS la situazione della figura (modalità, impostazioni, meccanica, sforzo), si misura il segno sulla curva esportata e lo si mette accanto alla figura; una prova automatica fissa il numero. Le prove esistenti devono restare verdi; dove una soglia contava sul comportamento vecchio, si cambia con un commento che dice perché.

Da fare in una sessione nuova, su un ramo, senza rilascio finché non c'è il via.

## 1. Sforzo inefficace (§4.1.6, §5.7, §7.2.7) — priorità alta
**Fatto il 10/12/2026 sul ramo `feat/realismo-arnal`** (misure in `confronto-arnal.md`, prova `tests/sforzo-inefficace-arnal.test.ts`, 405/405 prove verdi).
**Oggi.** Lo sforzo segnato come perso chiude il circuito (`R_CHIUSO`): la Paw scende di 3–5 cmH₂O e il flusso passa sopra lo zero, oltre la soglia di trigger, senza aprire l'atto.
**Arnal.** Il flusso espiratorio devia verso lo zero senza attraversarlo, la Paw scende di circa 1 cmH₂O; lo sforzo cade presto nell'espirazione, con iperinflazione dinamica, ed è debole.
**Cosa cambiare.** Lo sforzo perso è più debole (metà circa) e cade presto nell'espirazione, dopo la fine dello sforzo precedente; col trigger aperto prende dal flusso continuo meno della soglia (saturazione morbida, nessun gradino); il circuito chiuso resta solo col trigger spento in controllata.
**Verifica.** Calo della Paw e massimo del flusso durante lo sforzo sugli sforzi persi, contro quelli che nascono dall'iperinflazione: stessa distribuzione. Prova di regressione: la batteria tipo × modalità non cambia.
**Attenzione.** La prova sull'entropia della Paw (`sforzo-311`) contava sui cali da occlusione: la soglia per la lotta in PS va abbassata con un commento.

## 2. Valvola espiratoria e rumore di misura (§2.1.x, §3.11, §3.12, §3.16) — priorità media
**Fatti (a) e (b) il 10/12/2026** (regia: *Curve realistiche*, `artefattiMisura`; misure in `confronto-arnal.md`). (c) fatto: accesa di serie, curve pulite quando è accesa la modalità didattica delle asincronie (motivo in `confronto-arnal.md`).
**Oggi.** Le curve sono lisce; la vibrazione della valvola espiratoria (`valvolaEspiratoria`) esiste ma solo come scelta della regia, e vibra per tutta l'espirazione.
**Arnal.** Quasi tutte le schermate hanno un rumore fine su Paw e flusso e uno smorzamento a campana della Paw subito dopo il ciclaggio (due-tre oscillazioni in 0,2–0,3 s).
**Cosa cambiare.** (a) Rumore di misura del sensore, piccolo e colorato, solo sul segnale mostrato (non sulla fisica né sul trigger); (b) oscillazione smorzata della Paw al passaggio inspirazione → espirazione, proporzionale al salto di pressione, nella catena di misura come la vibrazione; (c) un'impostazione predefinita «realistica» e una «pulita» per la didattica.
**Verifica.** Ampiezza e frequenza dell'oscillazione contro le figure 2.2.1, 3.12, 4.1.19; nessuna differenza nei valori misurati (Vt, picco, PEEP totale) oltre lo 0,5%.

## 3. Punta di pressione a fine insufflazione (§4.1.19, §4.1.20, §5.13, §5.14) — priorità media
**Fatto il 10/12/2026** (regolatore asimmetrico negli atti di supporto; misure in `confronto-arnal.md`).
**Oggi.** In PS col ciclaggio ritardato la Paw resta piatta fino al ciclaggio; la punta c'è solo negli atti a tempo (`R_SFIATO`).
**Arnal.** La Paw sale sopra il bersaglio a fine insufflazione, sia quando il paziente rilascia di colpo un grande sforzo (flusso arrotondato), sia quando contrae gli espiratori (flusso che piega verso lo zero).
**Cosa cambiare.** In supporto, quando il flusso cala più in fretta di quanto il regolatore insegua (rilascio o spinta), la Paw sale per un momento prima del ciclaggio; stessa logica del ritardo del regolatore già usato in salita.
**Verifica.** Altezza della punta (2–5 cmH₂O nelle figure) contro velocità del rilascio; nessuna punta nell'atto passivo.

## 4. Forma del flusso con sforzo in supporto (§4.1.15, §5.9) — fatto: verificato, prova in `segni-arnal-verifiche`
Arnal legge il supporto insufficiente sul flusso arrotondato o costante. Il motore lo dà già (rapporto flusso a metà discesa / picco circa 0,8 con sforzo, 0,25 senza). Da confermare con una figura affiancata e una prova automatica, così non si perde.

## 5. Ciclaggio precoce (§4.1.18, §5.12) — fatto: verificato; la Paw sotto la PEEP viene dal punto 2, non dallo sforzo
Il motore riproduce il picco espiratorio ridotto e la deviazione del flusso verso lo zero. Arnal mostra anche la Paw che scende sotto la PEEP subito dopo il ciclaggio: un ritardo della valvola della PEEP proporzionale al rallentamento del flusso dava solo 0,1 cmH₂O. Da riprovare insieme al punto 2 (lo smorzamento della valvola), non da solo.

## 6. Autotrigger (§4.1.8, §5.5, §7.2.8) — fatto: calo e picco verificati; il Ti non è più corto col drive di serie (vedi confronto)
Picco di flusso più basso e Ti più corto degli atti innescati, niente deflessione prima del trigger. Già vero per il picco (circa 0,8 degli atti innescati); controllare il Ti in PS e fissarlo in una prova.

## 7. Confondenti che il motore già fa, da fissare con una prova — fatto: prove in `confondenti-arnal`; nuova la punta inspiratoria di §2.2.3; punta espiratoria della limitazione al flusso fatta dopo la ricerca (vedi confronto)
Concavità della Paw in VC passivo da reclutamento e sovradistensione (§2.1.6, indice di stress), picco di flusso iniziale in BPCO (§2.2.3), espirazione attiva (§3.4), limitazione al flusso espiratorio bicompartimentale (§3.8), secrezioni (§3.9), auto-PEEP (§3.12–3.13), oscillazioni cardiache (§4.1.7). Per ciascuno: una situazione, il segno misurato, una prova.

## 8. Che cosa non c'è e può valere la pena — chiuso: triangoli già presenti come tratto bianco; tracheomalacia e polmoni asimmetrici non fatti per mancanza di segni misurati (vedi confronto)
- Tracheomalacia (§3.11): flusso espiratorio instabile, con un calo e una ripresa a metà espirazione. Utile in didattica perché somiglia a uno sforzo inefficace.
- Triangoli del trigger sotto gli atti innescati (§1.8): sugli schermi veri ci sono; OVS potrebbe mostrarli come opzione del monitor.
- Espirazione bicompartimentale da polmoni asimmetrici (§3.10): rara, bassa priorità.

## Ordine proposto
1 → 2 → 3 (in un rilascio), poi 4–7 come prove, 8 se resta tempo. Ogni punto con la sua figura affiancata in `docs/confronto-arnal.md`, come per RTMaven.
