import type { Lang } from './langs';

/** Words of the translated facts pages. Numbers and prices are filled in from the same sources as the English page. */
export interface FactsText {
  title: string;
  description: string;
  eyebrow: string;
  h1: string;
  lead: string;
  /** Plain statement that the tool itself is English, followed by the link text to the English tool list. */
  englishNote: string;
  englishLink: string;
  summaryH: string;
  labels: {
    name: string;
    category: string;
    website: string;
    works: string;
    signup: string;
    output: string;
    ui: string;
    translate: string;
    limit: string;
    merge: string;
    pdf: string;
    currencies: string;
    support: string;
  };
  values: {
    category: string;
    works: string;
    signup: string;
    output: string;
    ui: string;
    limit: (mb: number) => string;
    merge: string;
    pdf: string;
    currencies: string;
  };
  languageNames: string;
  whoH: string;
  who: string[];
  doesH: string;
  does: string[];
  cannotH: string;
  cannot: string[];
  toolsH: string;
  groups: { free: string; premium: string; max: string };
  pricesH: string;
  priceIntro: (devices: number, hours: number) => string;
  periods: { day: string; month: string; year: string };
  spans: { day: string; month: string; year: string };
  heads: [string, string, string, string, string];
  tableCaption: string;
  pricingLink: string;
  privacyH: string;
  privacy: string[];
  faqH: string;
  faq: { q: string; a: string }[];
  alsoSee: string;
}

type T = Exclude<Lang, 'en' | 'hi'>;
export const FACTS_TEXT: Record<T, FactsText> = {
  fr: {
    title: 'Faits : ce qu’est SlideDeck, ce qu’il fait et ce qu’il coûte',
    description:
      'Les faits sur SlideDeck, un éditeur PowerPoint avec IA : ce qu’il fait et ne fait pas, les outils et leur formule, les prix en INR et en USD, la confidentialité et les limites.',
    eyebrow: 'Faits',
    h1: 'SlideDeck en bref',
    lead: 'SlideDeck est un éditeur PowerPoint avec IA qui fonctionne dans le navigateur. Il corrige, nettoie, réécrit et traduit des présentations .pptx existantes et rend un fichier PowerPoint normal, toujours modifiable.',
    englishNote:
      'Les pages de cette section sont en français, mais l’outil lui-même est en anglais.',
    englishLink: 'Ouvrir les outils (en anglais)',
    summaryH: 'Résumé',
    labels: {
      name: 'Nom',
      category: 'Catégorie',
      website: 'Site',
      works: 'Fonctionne avec',
      signup: 'Inscription',
      output: 'Résultat',
      ui: 'Langue de l’outil',
      translate: 'Langues de traduction',
      limit: 'Taille maximale',
      merge: 'Fusion',
      pdf: 'PDF vers PPT',
      currencies: 'Devises',
      support: 'Assistance',
    },
    values: {
      category: 'Éditeur PowerPoint avec IA (application web)',
      works: 'Fichiers PowerPoint .pptx (et PDF en entrée pour PDF to PPT)',
      signup: 'Aucune. Pas de compte, pas de connexion.',
      output: 'Un fichier PowerPoint natif et modifiable. L’original n’est jamais modifié.',
      ui: 'Anglais',
      limit: (mb) => `${mb} Mo par fichier`,
      merge: '2 à 20 fichiers à la fois',
      pdf: 'jusqu’à 300 pages par PDF (100 sur les appareils avec peu de mémoire)',
      currencies: 'INR et USD',
    },
    languageNames:
      'anglais, hindi, arabe, chinois (simplifié), japonais, français, espagnol, allemand, portugais, italien',
    whoH: 'Pour qui',
    who: [
      'Les personnes qui ont déjà une présentation PowerPoint incohérente, trop lourde ou à passer dans une autre langue ou un autre ton.',
      'Les équipes qui réunissent des diapositives de plusieurs auteurs ou reçoivent des fichiers exportés de Canva ou de Google Slides.',
      'Les étudiants, consultants et équipes commerciales qui veulent nettoyer une présentation vite, sans apprendre un nouvel outil de design.',
    ],
    doesH: 'Ce que fait SlideDeck',
    does: [
      'Il corrige les présentations existantes : polices, tailles de texte, couleurs, alignement, images étirées, numéros de diapositive, format 4:3 et 16:9, exports Canva ou Google Slides.',
      'Il nettoie et convertit les fichiers : compresser, fusionner, diviser, supprimer les données cachées, extraire images, texte et notes, transformer un PDF en diapositives.',
      'Il utilise l’IA pour le jugement et l’écriture : raccourcir un texte, changer de ton, traduire, rédiger des notes d’orateur, créer des graphiques et des infographies.',
      'Il vérifie son travail : chaque modification est contrôlée par rapport au fichier d’origine, et les chiffres, dates, noms, montants, pourcentages et liens restent identiques.',
      'Il ne modifie jamais votre fichier d’origine : vous téléchargez une nouvelle copie.',
    ],
    cannotH: 'Ce que SlideDeck ne peut pas faire',
    cannot: [
      'Il ne crée pas une présentation à partir de rien et n’en génère pas à partir d’une consigne.',
      'Il ne transforme pas encore un PDF en diapositives modifiables : chaque page devient une image, avec le texte de la page dans les notes.',
      'Il ne compresse pas l’audio ni la vidéo d’une présentation.',
      'Il ne lit pas le texte qui fait partie d’une image.',
      'Il ne demande aucun compte : pas d’inscription ni de connexion.',
    ],
    toolsH: 'Outils et formules',
    groups: { free: 'Outils gratuits', premium: 'Outils Premium', max: 'Outils Max' },
    pricesH: 'Prix',
    priceIntro: (devices, hours) =>
      `Prix de lancement affichés à côté des prix catalogue qui s’appliquent ensuite. Les prix en INR incluent les taxes. Un pass dure 24 heures, 30 jours ou 365 jours, ne se renouvelle pas tout seul et fonctionne sur ${devices} navigateurs au plus. L’usage de l’IA se renouvelle toutes les ${hours} heures.`,
    periods: { day: 'Jour', month: 'Mois', year: 'Année' },
    spans: { day: '24 heures', month: '30 jours', year: '365 jours' },
    heads: [
      'Formule et durée',
      'Prix de lancement (INR)',
      'Prix catalogue (INR)',
      'Prix de lancement (USD)',
      'Prix catalogue (USD)',
    ],
    tableCaption: 'Prix des pass en INR et en USD',
    pricingLink: 'Les offres du moment et le paiement sont sur la page des tarifs',
    privacyH: 'Confidentialité',
    privacy: [
      'Les outils de fichiers et de correction fonctionnent dans votre navigateur. Votre présentation n’est pas envoyée.',
      'Les outils d’IA n’envoient que le texte des diapositives, ou les libellés et les chiffres, sur lesquels ils travaillent. Le fichier n’est pas envoyé.',
      'Nous ne conservons pas ce qui est envoyé à l’IA, mais les modèles d’IA gratuits que nous utilisons en premier peuvent conserver ce qu’ils reçoivent.',
      'L’achat d’un pass ne partage que votre e-mail, utilisé pour le reçu et les liens du pass.',
    ],
    faqH: 'Questions',
    faq: [
      {
        q: 'Qu’est-ce que SlideDeck ?',
        a: 'SlideDeck est un éditeur PowerPoint avec IA qui fonctionne dans le navigateur. Il corrige, nettoie, réécrit et traduit des présentations .pptx existantes.',
      },
      {
        q: 'SlideDeck est-il gratuit ?',
        a: 'Les outils de fichiers (Compress, Merge, Split, Clean file, PDF to PPT, Extract), le Quality scan et cinq outils de correction (Fix fonts, Font sizes, Alignment & spacing, Slide numbers & footer, 4:3 to 16:9) sont gratuits et sans inscription. Les autres outils de correction et l’IA légère demandent un pass Premium. Translate, Speaker notes, Make charts, Infographics et Brand compliance demandent un pass Max.',
      },
      {
        q: 'SlideDeck envoie-t-il mon fichier PowerPoint ?',
        a: 'Non. Les outils de fichiers et de correction fonctionnent dans votre navigateur. Les outils d’IA n’envoient que le texte des diapositives, pas le fichier.',
      },
      {
        q: 'Faut-il un compte ?',
        a: 'Non. Il n’y a ni inscription ni connexion. Un pass s’achète avec une adresse e-mail et s’ouvre avec un lien.',
      },
      {
        q: 'Dans quelles langues SlideDeck peut-il traduire un PowerPoint ?',
        a: 'Anglais, hindi, arabe, chinois (simplifié), japonais, français, espagnol, allemand, portugais et italien.',
      },
      { q: 'Quelle taille de fichier est acceptée ?', a: 'Jusqu’à 150 Mo par fichier.' },
    ],
    alsoSee: 'Voir aussi les guides et les comparatifs.',
  },
  de: {
    title: 'Fakten: Was SlideDeck ist, was es kann und was es kostet',
    description:
      'Die Fakten zu SlideDeck, einem KI-Editor für PowerPoint: was er kann und nicht kann, alle Werkzeuge und ihre Tarife, Preise in INR und USD, Datenschutz und Grenzen.',
    eyebrow: 'Fakten',
    h1: 'SlideDeck im Überblick',
    lead: 'SlideDeck ist ein KI-Editor für PowerPoint, der im Browser läuft. Er korrigiert, bereinigt, überarbeitet und übersetzt vorhandene .pptx-Präsentationen und gibt eine normale, weiter bearbeitbare PowerPoint-Datei zurück.',
    englishNote:
      'Die Seiten dieses Bereichs sind auf Deutsch, das Werkzeug selbst ist aber auf Englisch.',
    englishLink: 'Werkzeuge öffnen (auf Englisch)',
    summaryH: 'Zusammenfassung',
    labels: {
      name: 'Name',
      category: 'Kategorie',
      website: 'Website',
      works: 'Arbeitet mit',
      signup: 'Anmeldung',
      output: 'Ergebnis',
      ui: 'Sprache des Werkzeugs',
      translate: 'Zielsprachen der Übersetzung',
      limit: 'Dateigrenze',
      merge: 'Zusammenführen',
      pdf: 'PDF zu PPT',
      currencies: 'Währungen',
      support: 'Support',
    },
    values: {
      category: 'KI-Editor für PowerPoint (Webanwendung)',
      works: 'PowerPoint-Dateien (.pptx) und PDF als Eingabe für PDF to PPT',
      signup: 'Keine. Kein Konto, keine Anmeldung.',
      output: 'Eine native, bearbeitbare PowerPoint-Datei. Das Original wird nie verändert.',
      ui: 'Englisch',
      limit: (mb) => `${mb} MB pro Datei`,
      merge: '2 bis 20 Dateien auf einmal',
      pdf: 'bis zu 300 Seiten pro PDF (100 auf Geräten mit wenig Speicher)',
      currencies: 'INR und USD',
    },
    languageNames:
      'Englisch, Hindi, Arabisch, Chinesisch (vereinfacht), Japanisch, Französisch, Spanisch, Deutsch, Portugiesisch, Italienisch',
    whoH: 'Für wen',
    who: [
      'Menschen, die schon eine PowerPoint-Präsentation haben, die uneinheitlich oder zu groß ist oder in eine andere Sprache oder einen anderen Ton soll.',
      'Teams, die Folien mehrerer Autoren zusammenführen oder aus Canva oder Google Slides exportierte Dateien erhalten.',
      'Studierende, Beratende und Vertriebsteams, die eine Präsentation schnell aufräumen wollen, ohne ein neues Designwerkzeug zu lernen.',
    ],
    doesH: 'Was SlideDeck kann',
    does: [
      'Es korrigiert vorhandene Präsentationen: Schriften, Textgrößen, Farben, Ausrichtung, verzerrte Bilder, Foliennummern, Format 4:3 und 16:9, Exporte aus Canva oder Google Slides.',
      'Es bereinigt und konvertiert Dateien: komprimieren, zusammenführen, teilen, versteckte Daten entfernen, Bilder, Text und Notizen extrahieren, ein PDF in Folien umwandeln.',
      'Es nutzt KI für Urteil und Text: Text kürzen, Ton ändern, übersetzen, Sprechernotizen schreiben, Diagramme und Infografiken erstellen.',
      'Es prüft seine Arbeit: Jede Änderung wird gegen die Originaldatei geprüft, Zahlen, Daten, Namen, Beträge, Prozentwerte und Links bleiben gleich.',
      'Es verändert Ihre Originaldatei nie: Sie laden eine neue Kopie herunter.',
    ],
    cannotH: 'Was SlideDeck nicht kann',
    cannot: [
      'Es gestaltet keine Präsentation von Grund auf und erzeugt auch keine aus einer Eingabe.',
      'Es wandelt ein PDF noch nicht in bearbeitbare Folien um: Jede Seite wird zu einem Bild, der Seitentext steht in den Notizen.',
      'Es komprimiert kein Audio und kein Video in einer Präsentation.',
      'Es liest keinen Text, der Teil eines Bildes ist.',
      'Es braucht kein Konto: keine Registrierung, keine Anmeldung.',
    ],
    toolsH: 'Werkzeuge und Tarife',
    groups: { free: 'Kostenlose Werkzeuge', premium: 'Premium-Werkzeuge', max: 'Max-Werkzeuge' },
    pricesH: 'Preise',
    priceIntro: (devices, hours) =>
      `Einführungspreise, neben den Listenpreisen, die danach gelten. Preise in INR enthalten Steuern. Ein Pass gilt 24 Stunden, 30 Tage oder 365 Tage, verlängert sich nicht von selbst und funktioniert in bis zu ${devices} Browsern. Die KI-Nutzung erneuert sich alle ${hours} Stunden.`,
    periods: { day: 'Tag', month: 'Monat', year: 'Jahr' },
    spans: { day: '24 Stunden', month: '30 Tage', year: '365 Tage' },
    heads: [
      'Tarif und Dauer',
      'Einführungspreis (INR)',
      'Listenpreis (INR)',
      'Einführungspreis (USD)',
      'Listenpreis (USD)',
    ],
    tableCaption: 'Pass-Preise in INR und USD',
    pricingLink: 'Aktuelle Angebote und Kauf finden Sie auf der Preisseite',
    privacyH: 'Datenschutz',
    privacy: [
      'Dateiwerkzeuge und Korrekturen laufen in Ihrem Browser. Ihre Präsentation wird nicht hochgeladen.',
      'KI-Werkzeuge senden nur den Folientext oder die Beschriftungen und Zahlen, mit denen sie arbeiten. Die Datei wird nicht gesendet.',
      'Wir speichern nicht, was an die KI gesendet wird, aber die kostenlosen KI-Modelle, die wir zuerst nutzen, können das Empfangene behalten.',
      'Beim Kauf eines Passes wird nur Ihre E-Mail-Adresse geteilt, für die Quittung und die Pass-Links.',
    ],
    faqH: 'Fragen',
    faq: [
      {
        q: 'Was ist SlideDeck?',
        a: 'SlideDeck ist ein KI-Editor für PowerPoint, der im Browser läuft. Er korrigiert, bereinigt, überarbeitet und übersetzt vorhandene .pptx-Präsentationen.',
      },
      {
        q: 'Ist SlideDeck kostenlos?',
        a: 'Die Dateiwerkzeuge (Compress, Merge, Split, Clean file, PDF to PPT, Extract), der Quality scan und fünf Korrekturwerkzeuge (Fix fonts, Font sizes, Alignment & spacing, Slide numbers & footer, 4:3 to 16:9) sind kostenlos und ohne Anmeldung. Die übrigen Korrekturwerkzeuge und leichte KI brauchen einen Premium-Pass. Translate, Speaker notes, Make charts, Infographics und Brand compliance brauchen einen Max-Pass.',
      },
      {
        q: 'Lädt SlideDeck meine PowerPoint-Datei hoch?',
        a: 'Nein. Dateiwerkzeuge und Korrekturen laufen in Ihrem Browser. KI-Werkzeuge senden nur den Folientext, nicht die Datei.',
      },
      {
        q: 'Brauche ich ein Konto?',
        a: 'Nein. Es gibt keine Registrierung und keine Anmeldung. Ein Pass wird mit einer E-Mail-Adresse gekauft und über einen Link geöffnet.',
      },
      {
        q: 'In welche Sprachen kann SlideDeck eine PowerPoint übersetzen?',
        a: 'Englisch, Hindi, Arabisch, Chinesisch (vereinfacht), Japanisch, Französisch, Spanisch, Deutsch, Portugiesisch und Italienisch.',
      },
      { q: 'Wie groß darf eine Datei sein?', a: 'Bis zu 150 MB pro Datei.' },
    ],
    alsoSee: 'Siehe auch die Anleitungen und die Vergleiche.',
  },
  es: {
    title: 'Datos: qué es SlideDeck, qué hace y cuánto cuesta',
    description:
      'Los datos sobre SlideDeck, un editor de PowerPoint con IA: qué hace y qué no, las herramientas y su plan, precios en INR y USD, privacidad y límites.',
    eyebrow: 'Datos',
    h1: 'SlideDeck en resumen',
    lead: 'SlideDeck es un editor de PowerPoint con IA que funciona en el navegador. Corrige, limpia, reescribe y traduce presentaciones .pptx existentes y devuelve un archivo de PowerPoint normal, que sigues pudiendo editar.',
    englishNote:
      'Las páginas de esta sección están en español, pero la herramienta en sí está en inglés.',
    englishLink: 'Abrir las herramientas (en inglés)',
    summaryH: 'Resumen',
    labels: {
      name: 'Nombre',
      category: 'Categoría',
      website: 'Sitio web',
      works: 'Funciona con',
      signup: 'Registro',
      output: 'Resultado',
      ui: 'Idioma de la herramienta',
      translate: 'Idiomas de traducción',
      limit: 'Tamaño máximo',
      merge: 'Unir',
      pdf: 'PDF a PPT',
      currencies: 'Monedas',
      support: 'Soporte',
    },
    values: {
      category: 'Editor de PowerPoint con IA (aplicación web)',
      works: 'Archivos de PowerPoint .pptx (y PDF como entrada de PDF to PPT)',
      signup: 'Ninguno. Sin cuenta ni inicio de sesión.',
      output: 'Un archivo de PowerPoint nativo y editable. El original nunca se modifica.',
      ui: 'Inglés',
      limit: (mb) => `${mb} MB por archivo`,
      merge: 'De 2 a 20 archivos a la vez',
      pdf: 'hasta 300 páginas por PDF (100 en dispositivos con poca memoria)',
      currencies: 'INR y USD',
    },
    languageNames:
      'inglés, hindi, árabe, chino (simplificado), japonés, francés, español, alemán, portugués, italiano',
    whoH: 'Para quién es',
    who: [
      'Personas que ya tienen una presentación de PowerPoint incoherente, demasiado pesada o que necesita otro idioma o tono.',
      'Equipos que unen diapositivas de varios autores o reciben archivos exportados de Canva o Google Slides.',
      'Estudiantes, consultores y equipos comerciales que quieren limpiar una presentación rápido sin aprender una herramienta de diseño nueva.',
    ],
    doesH: 'Qué hace SlideDeck',
    does: [
      'Corrige presentaciones existentes: fuentes, tamaños de texto, colores, alineación, imágenes estiradas, números de diapositiva, formato 4:3 y 16:9 y exportaciones de Canva o Google Slides.',
      'Limpia y convierte archivos: comprimir, unir, dividir, quitar datos ocultos, extraer imágenes, texto y notas, y convertir un PDF en diapositivas.',
      'Usa IA para el criterio y la redacción: acortar texto, cambiar el tono, traducir, escribir notas del orador, crear gráficos e infografías.',
      'Comprueba su trabajo: cada cambio se verifica contra el archivo original y las cifras, fechas, nombres, importes, porcentajes y enlaces se mantienen.',
      'Nunca modifica tu archivo original: descargas una copia nueva.',
    ],
    cannotH: 'Qué no puede hacer SlideDeck',
    cannot: [
      'No diseña una presentación desde cero ni la genera a partir de una instrucción.',
      'Todavía no convierte un PDF en diapositivas editables: cada página se convierte en una imagen, con el texto de la página en las notas.',
      'No comprime el audio ni el vídeo de una presentación.',
      'No lee el texto que forma parte de una imagen.',
      'No necesita cuenta: no hay registro ni inicio de sesión.',
    ],
    toolsH: 'Herramientas y planes',
    groups: {
      free: 'Herramientas gratuitas',
      premium: 'Herramientas Premium',
      max: 'Herramientas Max',
    },
    pricesH: 'Precios',
    priceIntro: (devices, hours) =>
      `Precios de lanzamiento junto a los precios de lista que se aplican después. Los precios en INR incluyen impuestos. Un pase dura 24 horas, 30 días o 365 días, no se renueva solo y funciona en hasta ${devices} navegadores. El uso de la IA se renueva cada ${hours} horas.`,
    periods: { day: 'Día', month: 'Mes', year: 'Año' },
    spans: { day: '24 horas', month: '30 días', year: '365 días' },
    heads: [
      'Plan y duración',
      'Precio de lanzamiento (INR)',
      'Precio de lista (INR)',
      'Precio de lanzamiento (USD)',
      'Precio de lista (USD)',
    ],
    tableCaption: 'Precios de los pases en INR y USD',
    pricingLink: 'Las ofertas actuales y la compra están en la página de precios',
    privacyH: 'Privacidad',
    privacy: [
      'Las herramientas de archivos y de corrección funcionan en tu navegador. Tu presentación no se sube.',
      'Las herramientas de IA solo envían el texto de las diapositivas, o las etiquetas y los números, con los que trabajan. No envían el archivo.',
      'No guardamos lo que se envía a la IA, pero los modelos de IA gratuitos que usamos primero pueden conservar lo que reciben.',
      'Al comprar un pase solo se comparte tu correo, que se usa para el recibo y los enlaces del pase.',
    ],
    faqH: 'Preguntas',
    faq: [
      {
        q: '¿Qué es SlideDeck?',
        a: 'SlideDeck es un editor de PowerPoint con IA que funciona en el navegador. Corrige, limpia, reescribe y traduce presentaciones .pptx existentes.',
      },
      {
        q: '¿SlideDeck es gratis?',
        a: 'Las herramientas de archivos (Compress, Merge, Split, Clean file, PDF to PPT, Extract), el Quality scan y cinco herramientas de corrección (Fix fonts, Font sizes, Alignment & spacing, Slide numbers & footer, 4:3 to 16:9) son gratuitos y sin registro. Las demás herramientas de corrección y la IA ligera necesitan un pase Premium. Translate, Speaker notes, Make charts, Infographics y Brand compliance necesitan un pase Max.',
      },
      {
        q: '¿SlideDeck sube mi archivo de PowerPoint?',
        a: 'No. Las herramientas de archivos y de corrección funcionan en tu navegador. Las herramientas de IA solo envían el texto de las diapositivas, no el archivo.',
      },
      {
        q: '¿Necesito una cuenta?',
        a: 'No. No hay registro ni inicio de sesión. Un pase se compra con un correo y se abre con un enlace.',
      },
      {
        q: '¿A qué idiomas puede traducir SlideDeck un PowerPoint?',
        a: 'Inglés, hindi, árabe, chino (simplificado), japonés, francés, español, alemán, portugués e italiano.',
      },
      { q: '¿Qué tamaño de archivo se admite?', a: 'Hasta 150 MB por archivo.' },
    ],
    alsoSee: 'Consulta también las guías y las comparativas.',
  },
  it: {
    title: 'Fatti: cos’è SlideDeck, cosa fa e quanto costa',
    description:
      'I fatti su SlideDeck, un editor PowerPoint con IA: cosa fa e cosa no, gli strumenti e il loro piano, prezzi in INR e USD, privacy e limiti.',
    eyebrow: 'Fatti',
    h1: 'SlideDeck in breve',
    lead: 'SlideDeck è un editor PowerPoint con IA che funziona nel browser. Corregge, pulisce, riscrive e traduce presentazioni .pptx esistenti e restituisce un normale file PowerPoint, ancora modificabile.',
    englishNote:
      'Le pagine di questa sezione sono in italiano, ma lo strumento stesso è in inglese.',
    englishLink: 'Apri gli strumenti (in inglese)',
    summaryH: 'Riepilogo',
    labels: {
      name: 'Nome',
      category: 'Categoria',
      website: 'Sito',
      works: 'Funziona con',
      signup: 'Registrazione',
      output: 'Risultato',
      ui: 'Lingua dello strumento',
      translate: 'Lingue di traduzione',
      limit: 'Dimensione massima',
      merge: 'Unione',
      pdf: 'PDF in PPT',
      currencies: 'Valute',
      support: 'Assistenza',
    },
    values: {
      category: 'Editor PowerPoint con IA (applicazione web)',
      works: 'File PowerPoint .pptx (e PDF in ingresso per PDF to PPT)',
      signup: 'Nessuna. Niente account né login.',
      output: 'Un file PowerPoint nativo e modificabile. L’originale non viene mai modificato.',
      ui: 'Inglese',
      limit: (mb) => `${mb} MB per file`,
      merge: 'Da 2 a 20 file alla volta',
      pdf: 'fino a 300 pagine per PDF (100 sui dispositivi con poca memoria)',
      currencies: 'INR e USD',
    },
    languageNames:
      'inglese, hindi, arabo, cinese (semplificato), giapponese, francese, spagnolo, tedesco, portoghese, italiano',
    whoH: 'Per chi è',
    who: [
      'Chi ha già una presentazione PowerPoint incoerente, troppo pesante o da portare in un’altra lingua o in un altro tono.',
      'I team che uniscono diapositive di più autori o ricevono file esportati da Canva o Google Slides.',
      'Studenti, consulenti e team commerciali che vogliono ripulire una presentazione in fretta, senza imparare un nuovo strumento di design.',
    ],
    doesH: 'Cosa fa SlideDeck',
    does: [
      'Corregge le presentazioni esistenti: font, dimensioni del testo, colori, allineamento, immagini deformate, numeri di diapositiva, formato 4:3 e 16:9, esportazioni da Canva o Google Slides.',
      'Pulisce e converte i file: comprimere, unire, dividere, rimuovere i dati nascosti, estrarre immagini, testo e note, trasformare un PDF in diapositive.',
      'Usa l’IA per il giudizio e la scrittura: accorciare il testo, cambiare tono, tradurre, scrivere note del relatore, creare grafici e infografiche.',
      'Controlla il proprio lavoro: ogni modifica è verificata rispetto al file originale e numeri, date, nomi, importi, percentuali e link restano uguali.',
      'Non modifica mai il file originale: scarichi una copia nuova.',
    ],
    cannotH: 'Cosa SlideDeck non può fare',
    cannot: [
      'Non progetta una presentazione da zero e non la genera da una richiesta.',
      'Non trasforma ancora un PDF in diapositive modificabili: ogni pagina diventa un’immagine, con il testo della pagina nelle note.',
      'Non comprime l’audio né il video di una presentazione.',
      'Non legge il testo che fa parte di un’immagine.',
      'Non richiede un account: niente registrazione né login.',
    ],
    toolsH: 'Strumenti e piani',
    groups: { free: 'Strumenti gratuiti', premium: 'Strumenti Premium', max: 'Strumenti Max' },
    pricesH: 'Prezzi',
    priceIntro: (devices, hours) =>
      `Prezzi di lancio accanto ai prezzi di listino che valgono dopo. I prezzi in INR includono le tasse. Un pass dura 24 ore, 30 giorni o 365 giorni, non si rinnova da solo e funziona in un massimo di ${devices} browser. L’uso dell’IA si rinnova ogni ${hours} ore.`,
    periods: { day: 'Giorno', month: 'Mese', year: 'Anno' },
    spans: { day: '24 ore', month: '30 giorni', year: '365 giorni' },
    heads: [
      'Piano e durata',
      'Prezzo di lancio (INR)',
      'Prezzo di listino (INR)',
      'Prezzo di lancio (USD)',
      'Prezzo di listino (USD)',
    ],
    tableCaption: 'Prezzi dei pass in INR e USD',
    pricingLink: 'Le offerte attuali e l’acquisto sono nella pagina dei prezzi',
    privacyH: 'Privacy',
    privacy: [
      'Gli strumenti per i file e le correzioni funzionano nel tuo browser. La presentazione non viene caricata.',
      'Gli strumenti di IA inviano solo il testo delle diapositive, o le etichette e i numeri, su cui lavorano. Il file non viene inviato.',
      'Non conserviamo ciò che viene inviato all’IA, ma i modelli di IA gratuiti che usiamo per primi possono conservare ciò che ricevono.',
      'Acquistando un pass si condivide solo la tua e-mail, usata per la ricevuta e per i link del pass.',
    ],
    faqH: 'Domande',
    faq: [
      {
        q: 'Che cos’è SlideDeck?',
        a: 'SlideDeck è un editor PowerPoint con IA che funziona nel browser. Corregge, pulisce, riscrive e traduce presentazioni .pptx esistenti.',
      },
      {
        q: 'SlideDeck è gratis?',
        a: 'Gli strumenti per i file (Compress, Merge, Split, Clean file, PDF to PPT, Extract), il Quality scan e cinque strumenti di correzione (Fix fonts, Font sizes, Alignment & spacing, Slide numbers & footer, 4:3 to 16:9) sono gratuiti e senza registrazione. Gli altri strumenti di correzione e l’IA leggera richiedono un pass Premium. Translate, Speaker notes, Make charts, Infographics e Brand compliance richiedono un pass Max.',
      },
      {
        q: 'SlideDeck carica il mio file PowerPoint?',
        a: 'No. Gli strumenti per i file e le correzioni funzionano nel tuo browser. Gli strumenti di IA inviano solo il testo delle diapositive, non il file.',
      },
      {
        q: 'Serve un account?',
        a: 'No. Non ci sono registrazione né login. Un pass si acquista con un’e-mail e si apre con un link.',
      },
      {
        q: 'In quali lingue può tradurre SlideDeck un PowerPoint?',
        a: 'Inglese, hindi, arabo, cinese (semplificato), giapponese, francese, spagnolo, tedesco, portoghese e italiano.',
      },
      { q: 'Che dimensione di file è consentita?', a: 'Fino a 150 MB per file.' },
    ],
    alsoSee: 'Vedi anche le guide e i confronti.',
  },
  zh: {
    title: '事实说明：SlideDeck 是什么、能做什么、多少钱',
    description:
      '关于 SlideDeck（AI PowerPoint 编辑器）的事实：能做什么和不能做什么、各工具所属套餐、印度卢比和美元价格、隐私和限制。',
    eyebrow: '事实',
    h1: 'SlideDeck 简介',
    lead: 'SlideDeck 是一款在浏览器中运行的 AI PowerPoint 编辑器。它修复、清理、改写和翻译已有的 .pptx 演示文稿，并返回一个普通的、仍可编辑的 PowerPoint 文件。',
    englishNote: '本栏目的页面是中文的，但工具本身是英文界面。',
    englishLink: '打开工具（英文）',
    summaryH: '概要',
    labels: {
      name: '名称',
      category: '类别',
      website: '网站',
      works: '支持的文件',
      signup: '注册',
      output: '输出',
      ui: '工具界面语言',
      translate: '翻译目标语言',
      limit: '文件大小上限',
      merge: '合并',
      pdf: 'PDF 转 PPT',
      currencies: '货币',
      support: '支持',
    },
    values: {
      category: 'AI PowerPoint 编辑器（网页应用）',
      works: 'PowerPoint .pptx 文件（PDF to PPT 工具以 PDF 为输入）',
      signup: '无需注册，没有账号和登录。',
      output: '原生的、可编辑的 PowerPoint 文件，原文件不会被修改。',
      ui: '英语',
      limit: (mb) => `每个文件 ${mb} MB`,
      merge: '一次 2 到 20 个文件',
      pdf: '每个 PDF 最多 300 页（内存较小的设备为 100 页）',
      currencies: '印度卢比（INR）和美元（USD）',
    },
    languageNames:
      '英语、印地语、阿拉伯语、简体中文、日语、法语、西班牙语、德语、葡萄牙语、意大利语',
    whoH: '适合谁',
    who: [
      '已经有一份 PPT，但它风格不统一、文件太大，或者需要换一种语言或语气的人。',
      '需要合并多位作者的幻灯片，或收到从 Canva、Google Slides 导出文件的团队。',
      '想快速整理演示文稿，又不想学新设计工具的学生、顾问和销售团队。',
    ],
    doesH: 'SlideDeck 能做什么',
    does: [
      '修复已有的演示文稿：字体、字号、颜色、对齐、被拉伸的图片、页码、4:3 和 16:9 尺寸，以及 Canva 或 Google Slides 的导出问题。',
      '清理和转换文件：压缩、合并、拆分、删除隐藏信息、提取图片、文字和备注，把 PDF 转成幻灯片。',
      '用 AI 做判断和写作：缩短文字、调整语气、翻译、撰写演讲备注、制作图表和信息图。',
      '检查自己的工作：每项改动都会与原文件核对，数字、日期、姓名、金额、百分比和链接保持不变。',
      '从不修改你的原文件：你下载的是一个新副本。',
    ],
    cannotH: 'SlideDeck 不能做什么',
    cannot: [
      '它不会从零设计演示文稿，也不会根据一句提示生成整份演示文稿。',
      '它目前还不能把 PDF 变成可编辑的幻灯片：每一页变成一张图片，页面文字放在备注里。',
      '它不会压缩演示文稿里的音频和视频。',
      '它不会识别图片中的文字。',
      '它不需要账号：没有注册，也没有登录。',
    ],
    toolsH: '工具与套餐',
    groups: { free: '免费工具', premium: 'Premium 工具', max: 'Max 工具' },
    pricesH: '价格',
    priceIntro: (devices, hours) =>
      `这里把发布价和之后适用的标价并列显示。印度卢比价格已含税。通行证有效期为 24 小时、30 天或 365 天，不会自动续费，最多可在 ${devices} 个浏览器中使用。AI 用量每 ${hours} 小时更新一次。`,
    periods: { day: '一天', month: '一个月', year: '一年' },
    spans: { day: '24 小时', month: '30 天', year: '365 天' },
    heads: ['套餐与时长', '发布价（INR）', '标价（INR）', '发布价（USD）', '标价（USD）'],
    tableCaption: '通行证价格（INR 与 USD）',
    pricingLink: '当前优惠和购买请见价格页面',
    privacyH: '隐私',
    privacy: [
      '文件工具和修复工具在你的浏览器中运行，你的演示文稿不会被上传。',
      'AI 工具只发送它们要处理的幻灯片文字，或标签和数字，不发送文件。',
      '我们不保存发送给 AI 的内容，但我们优先使用的免费 AI 模型可能会保留它们收到的内容。',
      '购买通行证只会共享你的邮箱，用于收据和通行证链接。',
    ],
    faqH: '常见问题',
    faq: [
      {
        q: 'SlideDeck 是什么？',
        a: 'SlideDeck 是一款在浏览器中运行的 AI PowerPoint 编辑器，可以修复、清理、改写和翻译已有的 .pptx 演示文稿。',
      },
      {
        q: 'SlideDeck 免费吗？',
        a: '文件工具（Compress、Merge、Split、Clean file、PDF to PPT、Extract）、Quality scan 以及五个修复工具（Fix fonts、Font sizes、Alignment & spacing、Slide numbers & footer、4:3 to 16:9）免费，无需注册。其他修复工具和轻量 AI 需要 Premium 通行证。Translate、Speaker notes、Make charts、Infographics 和 Brand compliance 需要 Max 通行证。',
      },
      {
        q: 'SlideDeck 会上传我的 PowerPoint 文件吗？',
        a: '不会。文件工具和修复工具在你的浏览器中运行。AI 工具只发送幻灯片文字，不发送文件。',
      },
      { q: '需要账号吗？', a: '不需要。没有注册，也没有登录。通行证用邮箱购买，用链接打开。' },
      {
        q: 'SlideDeck 可以把 PPT 翻译成哪些语言？',
        a: '英语、印地语、阿拉伯语、简体中文、日语、法语、西班牙语、德语、葡萄牙语和意大利语。',
      },
      { q: '文件最大可以多大？', a: '每个文件最大 150 MB。' },
    ],
    alsoSee: '另见使用指南和对比。',
  },
  ja: {
    title: 'ファクト：SlideDeck とは何か、できること、料金',
    description:
      'AI PowerPoint エディタ SlideDeck のファクト：できることとできないこと、各ツールのプラン、INR と USD の料金、プライバシー、制限。',
    eyebrow: 'ファクト',
    h1: 'SlideDeck の概要',
    lead: 'SlideDeck はブラウザで動く AI PowerPoint エディタです。既存の .pptx 資料を修正、整理、書き換え、翻訳し、通常の編集できる PowerPoint ファイルを返します。',
    englishNote: 'このセクションのページは日本語ですが、ツール自体は英語表示です。',
    englishLink: 'ツールを開く（英語）',
    summaryH: '概要',
    labels: {
      name: '名前',
      category: 'カテゴリ',
      website: 'ウェブサイト',
      works: '対応ファイル',
      signup: '登録',
      output: '出力',
      ui: 'ツールの表示言語',
      translate: '翻訳先の言語',
      limit: 'ファイルサイズの上限',
      merge: '結合',
      pdf: 'PDF から PPT',
      currencies: '通貨',
      support: 'サポート',
    },
    values: {
      category: 'AI PowerPoint エディタ（ウェブアプリ）',
      works: 'PowerPoint の .pptx ファイル（PDF to PPT では PDF を入力にできます）',
      signup: '不要。アカウントもログインもありません。',
      output: 'ネイティブで編集できる PowerPoint ファイル。元のファイルは変更されません。',
      ui: '英語',
      limit: (mb) => `1ファイルあたり ${mb} MB`,
      merge: '一度に2〜20ファイル',
      pdf: '1つの PDF あたり300ページまで（メモリの少ない端末では100ページ）',
      currencies: 'INR と USD',
    },
    languageNames:
      '英語、ヒンディー語、アラビア語、中国語（簡体字）、日本語、フランス語、スペイン語、ドイツ語、ポルトガル語、イタリア語',
    whoH: '対象となる人',
    who: [
      'すでに PowerPoint の資料があり、見た目がそろっていない、容量が大きい、別の言語や口調にしたい人。',
      '複数の作成者のスライドをまとめるチームや、Canva や Google スライドから書き出されたファイルを受け取るチーム。',
      '新しいデザインツールを覚えずに、資料を手早く整えたい学生、コンサルタント、営業チーム。',
    ],
    doesH: 'SlideDeck でできること',
    does: [
      '既存の資料を修正します。フォント、文字サイズ、色、位置揃え、引き伸ばされた画像、スライド番号、4:3 と 16:9 のサイズ、Canva や Google スライドの書き出しの問題が対象です。',
      'ファイルを整理して変換します。圧縮、結合、分割、隠れた情報の削除、画像・文字・ノートの抽出、PDF のスライド化ができます。',
      'AI を判断と文章に使います。文章を短くする、口調を変える、翻訳する、スピーカーノートを書く、グラフやインフォグラフィックを作る、といったことです。',
      '自分の作業を検証します。すべての変更は元のファイルと照合され、数字、日付、名前、金額、パーセント、リンクは変わりません。',
      '元のファイルは決して変更しません。新しいコピーをダウンロードします。',
    ],
    cannotH: 'SlideDeck にできないこと',
    cannot: [
      '資料をゼロからデザインしたり、指示文から資料を生成したりはしません。',
      'PDF をまだ編集できるスライドには変換できません。各ページは画像になり、ページの文字はノートに入ります。',
      '資料内の音声や動画は圧縮しません。',
      '画像の一部になっている文字は読み取りません。',
      'アカウントは不要です。登録もログインもありません。',
    ],
    toolsH: 'ツールとプラン',
    groups: { free: '無料ツール', premium: 'Premium ツール', max: 'Max ツール' },
    pricesH: '料金',
    priceIntro: (devices, hours) =>
      `ローンチ価格と、その後に適用される定価を並べて表示しています。INR の料金は税込みです。パスの有効期間は24時間、30日、365日で、自動では更新されず、最大 ${devices} 台のブラウザで使えます。AI の利用枠は ${hours} 時間ごとに更新されます。`,
    periods: { day: '1日', month: '1か月', year: '1年' },
    spans: { day: '24時間', month: '30日', year: '365日' },
    heads: [
      'プランと期間',
      'ローンチ価格（INR）',
      '定価（INR）',
      'ローンチ価格（USD）',
      '定価（USD）',
    ],
    tableCaption: 'パスの料金（INR と USD）',
    pricingLink: '現在の特典と購入は料金ページにあります',
    privacyH: 'プライバシー',
    privacy: [
      'ファイルツールと修正ツールはブラウザ内で動作します。資料はアップロードされません。',
      'AI ツールが送るのは、処理に必要なスライドの文字、またはラベルと数字だけです。ファイルは送りません。',
      'AI に送った内容は保存しませんが、最初に使う無料の AI モデルは受け取った内容を保持することがあります。',
      'パスの購入で共有されるのはメールアドレスだけで、領収書とパスのリンクに使われます。',
    ],
    faqH: 'よくある質問',
    faq: [
      {
        q: 'SlideDeck とは何ですか。',
        a: 'SlideDeck はブラウザで動く AI PowerPoint エディタで、既存の .pptx 資料を修正、整理、書き換え、翻訳します。',
      },
      {
        q: 'SlideDeck は無料ですか。',
        a: 'ファイルツール（Compress、Merge、Split、Clean file、PDF to PPT、Extract）、Quality scan、および 5 つの修正ツール（Fix fonts、Font sizes、Alignment & spacing、Slide numbers & footer、4:3 to 16:9）は無料で、登録も不要です。その他の修正ツールと軽い AI には Premium パスが必要です。Translate、Speaker notes、Make charts、Infographics、Brand compliance には Max パスが必要です。',
      },
      {
        q: 'SlideDeck は PowerPoint ファイルをアップロードしますか。',
        a: 'いいえ。ファイルツールと修正ツールはブラウザ内で動作します。AI ツールが送るのはスライドの文字だけで、ファイルは送りません。',
      },
      {
        q: 'アカウントは必要ですか。',
        a: 'いいえ。登録もログインもありません。パスはメールアドレスで購入し、リンクから開きます。',
      },
      {
        q: 'SlideDeck は PowerPoint をどの言語に翻訳できますか。',
        a: '英語、ヒンディー語、アラビア語、中国語（簡体字）、日本語、フランス語、スペイン語、ドイツ語、ポルトガル語、イタリア語です。',
      },
      { q: 'ファイルは何 MB まで使えますか。', a: '1ファイルあたり150 MBまでです。' },
    ],
    alsoSee: 'ガイドと比較もご覧ください。',
  },
};
