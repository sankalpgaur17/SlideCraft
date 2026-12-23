import type { Guide } from './types';

/** Guide in italiano, scritte per le ricerche italiane (non una traduzione parola per parola). */
export const IT_GUIDES: readonly Guide[] = [
  {
    slug: 'compress-pptx-file',
    lang: 'it',
    group: 'file',
    title: 'Come comprimere un PowerPoint senza perdere qualità',
    description:
      'Comprimi un file PowerPoint (PPTX) nel browser: le immagini vengono ridotte alla dimensione mostrata e i duplicati salvati una sola volta. Gratis, senza registrazione.',
    tool: 'compress',
    cta: 'Comprimi la mia presentazione',
    answer:
      'Per comprimere un PowerPoint, apri lo strumento Compress, trascina il file .pptx, scegli un livello e scarica la copia più leggera. Le immagini vengono ridotte alla dimensione con cui appaiono nella diapositiva, mentre le diapositive restano invariate.',
    why: [
      'Quasi tutto il peso di un file PowerPoint è fatto di immagini. Una foto scattata con lo smartphone può essere larga migliaia di pixel mentre la diapositiva la mostra molto più piccola.',
      'Lo strumento funziona nel browser, quindi la presentazione non viene caricata su un server. Il file originale non viene mai modificato: ottieni una copia nuova.',
    ],
    steps: [
      'Apri lo strumento Compress e trascina il file .pptx nella pagina.',
      'Scegli un livello: Balanced (consigliato), Smallest file per la posta o Best quality per la stampa.',
      'Premi Compress e leggi il report: immagini ridotte, duplicati uniti, spazio risparmiato.',
      'Scarica il nuovo file e controlla qualche diapositiva in PowerPoint.',
      'Conserva l’originale finché il risultato non ti convince.',
    ],
    problems: [
      {
        problem: 'Il file non si è ridotto di molto.',
        fix: 'Audio e video restano come sono e vengono indicati nel report. Accorcia il video o usa un collegamento.',
      },
      {
        problem: 'Un’immagine sembra meno nitida.',
        fix: 'Prova il livello Best quality. Le immagini con trasparenza restano PNG.',
      },
      {
        problem: 'Il file è ancora troppo grande per la posta elettronica.',
        fix: 'Dividilo in due con lo strumento Split oppure condividi un link a una copia online.',
      },
    ],
    faq: [
      {
        q: 'Il mio file viene caricato su un server?',
        a: 'No. Compress funziona nel browser. Il file resta sul tuo dispositivo e non viene salvato nulla.',
      },
      {
        q: 'Le mie diapositive cambieranno?',
        a: 'Cambia solo la dimensione delle immagini dentro il file. Testo, layout e design restano uguali.',
      },
      {
        q: 'È gratis?',
        a: 'Sì. Compress è gratis, senza registrazione e senza filigrana.',
      },
    ],
    qa: [
      {
        q: 'Come ridurre la dimensione di un file PowerPoint?',
        a: 'Riduci le immagini alla dimensione con cui vengono mostrate. Lo strumento Compress lo fa a 150 pixel per pollice nel livello Balanced, mantiene PNG le immagini trasparenti e salva una sola volta le immagini identiche. Le diapositive restano uguali sullo schermo e al proiettore, ma il file pesa molto meno.',
      },
    ],
    related: [
      'split-powerpoint-presentation',
      'remove-metadata-from-powerpoint',
      'merge-ppt-files',
    ],
  },
  {
    slug: 'merge-ppt-files',
    lang: 'it',
    group: 'file',
    title: 'Unire file PowerPoint in uno solo (gratis, online)',
    description:
      'Unisci più file PPTX in un’unica presentazione mantenendo il design di ciascuno. Scegli l’ordine, una sezione per file. Gratis, nel browser.',
    tool: 'merge',
    cta: 'Unisci i miei file',
    answer:
      'Per unire file PowerPoint, apri lo strumento Merge, trascina da 2 a 20 file .pptx, mettili nell’ordine che vuoi e scarica la presentazione combinata. Ogni file mantiene i propri layout, il tema, le immagini e le note.',
    why: [
      'Copiare e incollare tra presentazioni cambia spesso font e colori, perché la diapositiva assume il design della presentazione di destinazione. Unire i file mantiene invece il design di ciascuno e crea una sezione per file.',
      'PowerPoint ha anche il comando Riutilizza diapositive, comodo per un file alla volta. Merge è più veloce quando i file sono molti.',
    ],
    steps: [
      'Apri lo strumento Merge e trascina tutti i file .pptx.',
      'Trascina i file nell’ordine desiderato o usa le frecce. Il primo file stabilisce la dimensione delle diapositive.',
      'Premi Merge: ogni file diventa una sezione con il suo nome.',
      'Leggi il report, che segnala per esempio le macro rimosse.',
      'Scarica la presentazione unita e sfogliala in PowerPoint.',
    ],
    problems: [
      {
        problem: 'I file hanno formati diversi (4:3 e 16:9).',
        fix: 'Il primo file stabilisce la dimensione. Converti prima il file diverso con lo strumento da 4:3 a 16:9.',
      },
      {
        problem: 'Voglio un aspetto uniforme dopo l’unione.',
        fix: 'Esegui Make it professional sulla presentazione unita per allineare font, dimensioni e colori.',
      },
      {
        problem: 'Ho più di 20 file.',
        fix: 'Unisci prima a gruppi, poi unisci i risultati.',
      },
    ],
    faq: [
      {
        q: 'Quanti file posso unire?',
        a: 'Da 2 a 20 file alla volta.',
      },
      {
        q: 'Che cosa succede alle macro?',
        a: 'Vengono rimosse e il risultato è un normale .pptx. Il report indica quali file ne avevano.',
      },
      {
        q: 'I miei file vengono caricati?',
        a: 'No. L’unione avviene nel browser e i file restano sul tuo dispositivo.',
      },
    ],
    qa: [
      {
        q: 'Posso unire due PowerPoint mantenendo la formattazione?',
        a: 'Sì. Lo strumento Merge conserva per ogni file layout, tema, immagini, grafici e note, quindi ogni diapositiva resta com’era nel file di origine. Con copia e incolla, invece, la diapositiva spesso prende la formattazione della presentazione di destinazione.',
      },
    ],
    related: [
      'split-powerpoint-presentation',
      'make-powerpoint-look-professional',
      'compress-pptx-file',
    ],
  },
  {
    slug: 'split-powerpoint-presentation',
    lang: 'it',
    group: 'file',
    title: 'Come dividere una presentazione PowerPoint in più file',
    description:
      'Dividi una presentazione PowerPoint per intervalli di diapositive, per sezioni o in un file per diapositiva. Design e note restano. Gratis, nel browser.',
    tool: 'split',
    cta: 'Dividi la mia presentazione',
    answer:
      'Per dividere una presentazione PowerPoint, apri lo strumento Split, trascina il .pptx e scegli come tagliarla: ogni N diapositive, per intervalli, per sezioni o una diapositiva per file. Ogni nuovo file conserva design, immagini e note delle sue diapositive.',
    why: [
      'A mano dovresti salvare più copie e cancellare diapositive in ciascuna, cosa lenta e soggetta a errori. Inoltre layout e immagini inutilizzati restano in ogni copia.',
      'Split lascia fuori ciò che le diapositive di un file non usano, così ogni parte resta leggera.',
    ],
    steps: [
      'Apri lo strumento Split e trascina il file .pptx.',
      'Scegli la divisione: ogni N diapositive, intervalli come 1-5 e 6-12, sezioni o un file per diapositiva.',
      'Premi Split e controlla l’elenco dei file.',
      'Scarica: un file arriva come .pptx, più file arrivano insieme in uno ZIP.',
      'Apri uno dei file in PowerPoint e controlla il design.',
    ],
    problems: [
      {
        problem: 'L’opzione per sezioni non c’è.',
        fix: 'La presentazione non ha sezioni. Aggiungile in PowerPoint o dividi per intervalli.',
      },
      {
        problem: 'I collegamenti tra diapositive non funzionano più.',
        fix: 'I collegamenti a una diapositiva finita in un altro file non funzionano. Tieni insieme le diapositive collegate.',
      },
      {
        problem: 'I file sono ancora pesanti.',
        fix: 'Passa le parti con molte immagini nello strumento Compress.',
      },
    ],
    faq: [
      {
        q: 'I nuovi file mantengono il design?',
        a: 'Sì. Ogni file conserva layout, tema, immagini e note delle sue diapositive.',
      },
      {
        q: 'Si può dividere per sezioni?',
        a: 'Sì, se la presentazione ha sezioni. Ogni sezione diventa un file con il suo nome.',
      },
      {
        q: 'Come ricevo i file?',
        a: 'Un solo file si scarica come .pptx, più file si scaricano insieme in uno ZIP.',
      },
    ],
    qa: [
      {
        q: 'Come salvare ogni diapositiva come file separato?',
        a: 'Scegli l’opzione un file per diapositiva nello strumento Split. Ogni diapositiva diventa un .pptx a sé con layout, tema, immagini e note, e tutti i file arrivano in un unico ZIP, nominati secondo l’ordine delle diapositive.',
      },
    ],
    related: ['merge-ppt-files', 'compress-pptx-file', 'pdf-to-powerpoint'],
  },
  {
    slug: 'pdf-to-powerpoint',
    lang: 'it',
    group: 'file',
    title: 'Convertire PDF in PowerPoint online e gratis',
    description:
      'Trasforma ogni pagina di un PDF in una diapositiva PowerPoint, nel browser. Le pagine sono identiche al PDF e il loro testo va nelle note. Gratis, senza registrazione.',
    tool: 'pdf-to-ppt',
    cta: 'Converti il mio PDF',
    answer:
      'Per convertire un PDF in PowerPoint, apri lo strumento PDF to PPT, trascina il PDF e scarica un .pptx con una diapositiva per pagina. Ogni pagina è un’immagine nitida, quindi identica al PDF, e il testo della pagina viene messo nelle note del relatore.',
    why: [
      'La modalità immagine è il modo più sicuro per portare un PDF in una presentazione senza rovinare l’impaginazione. In cambio, il testo della diapositiva fa parte dell’immagine e lì non si può modificare.',
      'Per diapositive modificabili servirebbe il riconoscimento del testo (OCR), previsto più avanti. Per ora il testo è nelle note, pronto da copiare.',
    ],
    steps: [
      'Apri lo strumento PDF to PPT e trascina il PDF.',
      'Dimensione delle diapositive e qualità delle immagini si regolano in More options, se serve.',
      'Premi Convert e attendi che le pagine vengano disegnate.',
      'Controlla il risultato: una diapositiva per pagina, nello stesso ordine.',
      'Scarica il .pptx. Per cambiare un testo, copialo dalle note.',
    ],
    problems: [
      {
        problem: 'Il PDF ha più di 300 pagine.',
        fix: 'Dividi prima il PDF. Il limite è 300 pagine (100 su telefoni e dispositivi con poca memoria).',
      },
      {
        problem: 'Il PDF è protetto da password.',
        fix: 'Salva prima una copia senza password e converti quella.',
      },
      {
        problem: 'Non riesco a modificare il testo sulla diapositiva.',
        fix: 'È parte dell’immagine. Copia il testo dalle note.',
      },
    ],
    faq: [
      {
        q: 'Il testo delle diapositive è modificabile?',
        a: 'No. Ogni pagina diventa un’immagine sulla sua diapositiva. Il testo della pagina è nelle note.',
      },
      {
        q: 'Il mio PDF viene caricato?',
        a: 'No. La conversione avviene nel browser e il file resta sul tuo dispositivo.',
      },
      {
        q: 'Quante pagine si possono convertire?',
        a: 'Fino a 300 pagine per PDF, oppure 100 su dispositivi con poca memoria.',
      },
    ],
    qa: [
      {
        q: 'Come convertire un PDF in PPT gratis?',
        a: 'Apri lo strumento gratuito PDF to PPT, trascina il PDF e premi Convert. Ottieni un .pptx con una diapositiva per pagina, in ordine. Non serve registrarsi, non viene aggiunta filigrana e il file non viene caricato su alcun server.',
      },
    ],
    related: ['compress-pptx-file', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'fix-fonts-in-powerpoint',
    lang: 'it',
    group: 'fix',
    title: 'Come cambiare tutti i font in PowerPoint',
    description:
      'Un solo font per i titoli e uno per il testo su tutte le diapositive. Correggi i font misti di una presentazione PowerPoint in un solo passaggio. Funziona nel browser.',
    tool: 'fix-fonts',
    cta: 'Correggi i font',
    answer:
      'Per cambiare tutti i font di una presentazione PowerPoint, trascinala nello strumento Fix fonts, controlla il font per i titoli e quello per il testo scelti a partire dal tuo file e scarica la copia corretta. I font passano dal tema, quindi anche il testo nuovo li segue.',
    why: [
      'I font si mescolano soprattutto quando si incollano diapositive da altre presentazioni, perché ognuna porta i propri nomi di font. Dopo qualche giro una presentazione può contenerne sei o sette.',
      'La funzione Sostituisci tipi di carattere di PowerPoint lavora su un font alla volta. Lo strumento guarda tutta la presentazione e lascia intenzionalmente intatti i font di codice, simboli e icone.',
    ],
    steps: [
      'Apri lo strumento Fix fonts e trascina il file .pptx.',
      'Controlla il font dei titoli e del testo proposti. Cambiali in More options se preferisci un’altra coppia.',
      'Premi Fix fonts.',
      'Leggi Details: che cosa è cambiato, che cosa è stato lasciato di proposito e che cosa devi controllare.',
      'Scarica la presentazione e controlla qualche diapositiva in PowerPoint.',
    ],
    problems: [
      {
        problem: 'Un testo ha ancora un font diverso.',
        fix: 'I font di codice, simboli e icone, il WordArt e i campi vengono mantenuti di proposito.',
      },
      {
        problem: 'Un titolo ora va su due righe.',
        fix: 'Lo strumento controlla lo spazio e mantiene il vecchio font per il testo che non entrerebbe più, segnalandolo.',
      },
      {
        problem: 'Il testo in hindi o arabo sembra sbagliato.',
        fix: 'Gli altri alfabeti ricevono un font adatto. Controlla la scelta prima di correggere.',
      },
    ],
    faq: [
      {
        q: 'Quali font vengono cambiati?',
        a: 'I titoli ricevono un font per i titoli e il testo un font per il testo, tramite il tema. I font di codice, simboli e icone restano.',
      },
      {
        q: 'La presentazione resta modificabile?',
        a: 'Sì. Ottieni un normale .pptx e l’originale non viene mai modificato.',
      },
      {
        q: 'Serve un pass?',
        a: 'Fix fonts è gratuito, senza registrazione. Un pass Premium o Max aggiunge un controllo con IA oltre alle regole.',
      },
    ],
    qa: [
      {
        q: 'Perché la mia presentazione PowerPoint ha tanti font diversi?',
        a: 'I font si accumulano quando si incollano diapositive tra presentazioni, perché ognuna porta i propri nomi di font. Le esportazioni da altri programmi a volte aggiungono nomi con lo stile, come Bold. Dopo vari giri una presentazione può avere sei o sette font che nessuno ha scelto.',
      },
    ],
    related: ['make-powerpoint-look-professional', 'translate-powerpoint', 'compress-pptx-file'],
  },
  {
    slug: 'make-powerpoint-look-professional',
    lang: 'it',
    group: 'fix',
    title: 'Come rendere professionale una presentazione PowerPoint con un clic',
    description:
      'Font, dimensioni del testo, colori, allineamento, immagini deformate e numeri di diapositiva corretti in un solo passaggio, con un report di ogni modifica.',
    tool: 'make-it-professional',
    cta: 'Rendi professionale la presentazione',
    answer:
      'Per rendere professionale una presentazione PowerPoint, trascinala in Make it professional e premi il pulsante. Lo strumento esegue passaggi verificati (font, dimensioni, colori, allineamento, immagini, segnaposto vuoti, numeri) e ti restituisce un file modificabile con un report.',
    why: [
      'Una presentazione sembra poco curata soprattutto per piccole incoerenze: font diversi, dimensioni che saltano, colori quasi uguali, riquadri quasi allineati. Ognuna è facile da non notare e noiosa da correggere una per una.',
      'Ogni passaggio viene verificato rispetto all’originale. Un passaggio che fallisce viene saltato e segnalato, e una modifica che farebbe traboccare il testo non viene mai applicata.',
    ],
    steps: [
      'Apri Make it professional e trascina il file .pptx.',
      'Premi Make it professional.',
      'Leggi il report in tre gruppi: Fixed, Kept on purpose, Left for review.',
      'Apri Details per capire un passaggio specifico.',
      'Scarica la presentazione. Il file originale non viene mai modificato.',
    ],
    problems: [
      {
        problem: 'Alcune forme sono fuori dalla diapositiva.',
        fix: 'Vengono elencate ma mai spostate, perché una forma fuori diapositiva può essere voluta.',
      },
      {
        problem: 'Due caselle di testo si sovrappongono.',
        fix: 'Le sovrapposizioni vengono elencate perché sia tu a decidere.',
      },
      {
        problem: 'Voglio correggere una sola cosa.',
        fix: 'Usa gli strumenti singoli: Fix fonts, Font sizes, Stretched images.',
      },
    ],
    faq: [
      {
        q: 'Che cosa corregge?',
        a: 'In ordine: font, dimensioni dei font, colori riportati al tema, allineamento e spaziatura, immagini deformate, segnaposto vuoti e numeri di diapositiva se alcune ne hanno già.',
      },
      {
        q: 'Che cosa significa Left for review?',
        a: 'Ciò che le regole non possono decidere in sicurezza, per esempio un colore che potrebbe essere un accento voluto. Resta invariato e viene elencato.',
      },
      {
        q: 'Serve un pass?',
        a: 'Make it professional è incluso nel pass Premium. Gli strumenti per i file e il Quality scan sono gratuiti.',
      },
    ],
    qa: [
      {
        q: 'Come dare un aspetto professionale a una presentazione PowerPoint?',
        a: 'Rendi coerenti le piccole cose: un font per i titoli e uno per il testo, dimensioni regolari, colori del tema, forme allineate e immagini non deformate. Make it professional applica queste correzioni in un solo passaggio, verifica ciascuna rispetto all’originale ed elenca ciò che lascia alla tua decisione.',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'translate-powerpoint',
    pair: 'translate',
    lang: 'it',
    group: 'ai',
    title: 'Come tradurre un PowerPoint mantenendo la formattazione',
    description:
      'Traduci un PowerPoint in italiano, inglese, hindi, arabo, cinese, giapponese, francese, spagnolo, tedesco o portoghese senza perdere l’impaginazione. Controlla ogni riga prima di scaricare.',
    tool: 'translate',
    cta: 'Traduci la mia presentazione',
    answer:
      'Per tradurre un PowerPoint, apri lo strumento Translate, trascina la presentazione, scegli la lingua e scarica la copia tradotta. Vengono tradotti il testo delle diapositive, le note e i testi alternativi, e i riquadri mantengono dimensione e posizione.',
    why: [
      'Copiare il testo in un traduttore e reincollarlo è lento e fa perdere la formattazione. Tradurre dentro il file conserva grassetti, elenchi, colori e la posizione di ogni riquadro.',
      'Le lingue non hanno la stessa lunghezza. Il testo più lungo viene ridotto per starci, mai sotto il 60 % della sua dimensione. Un riquadro che ne richiederebbe di più resta nella lingua originale e viene segnalato.',
    ],
    steps: [
      'Apri lo strumento Translate e trascina il file .pptx.',
      'Scegli la lingua: English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese o Italian.',
      'Premi Translate. Le presentazioni lunghe vengono inviate a piccoli blocchi, quindi può volerci un po’.',
      'In Details ogni traduzione è elencata prima e dopo. Deseleziona quelle che non vuoi.',
      'Scarica la presentazione e falla leggere a qualcuno che parla la lingua.',
    ],
    problems: [
      {
        problem: 'Alcuni riquadri sono rimasti nella lingua originale.',
        fix: 'Il testo che dopo la traduzione non entrerebbe resta com’è e viene elencato. Ingrandisci il riquadro o accorcia il testo e riesegui.',
      },
      {
        problem: 'Numeri o nomi sembrano diversi.',
        fix: 'Numeri, date, importi e indirizzi web vengono controllati automaticamente. Una traduzione che ne cambia uno viene rifiutata.',
      },
      {
        problem: 'Il testo arabo va nella direzione sbagliata.',
        fix: 'L’arabo si scrive da destra a sinistra. Controlla elenchi e tabelle.',
      },
    ],
    faq: [
      {
        q: 'Il mio file viene caricato?',
        a: 'No. Il file resta sul tuo dispositivo. Solo il testo da tradurre viene inviato alla nostra IA. Non lo salviamo, ma i modelli di IA gratuiti che usiamo per primi possono conservare ciò che ricevono.',
      },
      {
        q: 'Quali lingue sono disponibili?',
        a: 'English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese e Italian.',
      },
      {
        q: 'Serve un pass?',
        a: 'Translate è incluso nel pass Max, valido un giorno, un mese o un anno, senza registrazione.',
      },
    ],
    qa: [
      {
        q: 'Come tradurre un PPTX mantenendo la formattazione?',
        a: 'Traduci dentro il file invece di copiare il testo altrove. Lo strumento Translate sostituisce il testo paragrafo per paragrafo, quindi grassetti, elenchi, colori e posizioni dei riquadri restano al loro posto. Il testo che si allunga viene ridotto, senza scendere sotto il 60 % della sua dimensione.',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'make-powerpoint-look-professional', 'pdf-to-powerpoint'],
  },
  {
    slug: 'remove-metadata-from-powerpoint',
    lang: 'it',
    group: 'file',
    title: 'Rimuovere metadati, commenti e diapositive nascoste da PowerPoint',
    description:
      'Rimuovi commenti, nome dell’autore, note, diapositive nascoste e macro da un PowerPoint prima di condividerlo. Gratis, nel browser, verificato rispetto all’originale.',
    tool: 'clean-file',
    cta: 'Pulisci la mia presentazione',
    answer:
      'Per rimuovere i metadati da un PowerPoint, apri lo strumento Clean file, trascina il .pptx, seleziona ciò che deve sparire e scarica la copia pulita. Può togliere note, commenti, dati di autore e azienda, diapositive nascoste e macro.',
    why: [
      'Una presentazione contiene più di ciò che si vede: nome dell’autore, azienda, commenti di revisione, note del relatore, diapositive nascoste, anteprima salvata. Prima di inviarla a un cliente conviene decidere che cosa deve viaggiare con il file.',
      'PowerPoint ha un comando proprio, Controlla documento, in File e Informazioni. Clean file lo fa nel browser e confronta ogni diapositiva con l’originale.',
    ],
    steps: [
      'Apri lo strumento Clean file e trascina il file .pptx.',
      'Seleziona ciò che vuoi rimuovere: note, commenti, dati di autore e azienda, proprietà personalizzate, diapositive nascoste, collegamenti, macro.',
      'Premi Clean. Layout e immagini inutilizzati vengono sempre rimossi.',
      'Leggi il report e scarica la copia pulita.',
      'Aprila in PowerPoint e controlla File e Informazioni.',
    ],
    problems: [
      {
        problem: 'Ho rimosso collegamenti che mi servivano.',
        fix: 'I collegamenti vengono tolti solo se la casella è selezionata. Riesegui con la casella deselezionata.',
      },
      {
        problem: 'Il file è un .pptm con macro.',
        fix: 'Con la casella delle macro selezionata vengono rimosse e ottieni un normale .pptx.',
      },
      {
        problem: 'Nel testo compare ancora un nome.',
        fix: 'La pulizia non legge il testo delle diapositive. Cerca i nomi nelle diapositive prima di condividere.',
      },
    ],
    faq: [
      {
        q: 'Le mie diapositive cambieranno?',
        a: 'No. Ogni diapositiva mantiene testo, immagini e design, e ciascuna viene confrontata con l’originale prima del download.',
      },
      {
        q: 'L’originale viene modificato?',
        a: 'No. Ottieni un file nuovo.',
      },
      {
        q: 'Il mio file viene caricato?',
        a: 'No. Clean file funziona nel browser.',
      },
    ],
    qa: [
      {
        q: 'Come rimuovere il nome dell’autore da un file PPTX?',
        a: 'Usa lo strumento Clean file e seleziona i dati di autore e azienda. Rimuove autore, azienda e proprietà personalizzate dal file e ti dà una copia pulita senza che le diapositive cambino. Anche il comando Controlla documento di PowerPoint, in File e Informazioni, lo fa.',
      },
    ],
    related: ['compress-pptx-file', 'split-powerpoint-presentation', 'merge-ppt-files'],
  },
];
