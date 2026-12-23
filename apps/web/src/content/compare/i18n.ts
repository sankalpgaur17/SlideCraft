import type { Comparison } from './index';

const FIX = 'slidedeck-vs-fixing-by-hand';
const CANVA = 'canva-vs-slidedeck-fix-existing-deck';
const G = ['make-powerpoint-look-professional', 'fix-fonts-in-powerpoint'];
const GC = ['fix-fonts-in-powerpoint', 'translate-powerpoint'];

/** Comparisons in six languages: fixing by hand and Canva. Written natively, hedged, no claims about other products beyond general purpose. */
export const OTHER_COMPARISONS: readonly Comparison[] = [
  {
    slug: FIX,
    lang: 'fr',
    title: 'SlideDeck ou correction à la main dans PowerPoint',
    description:
      'Quand vaut-il mieux corriger un PowerPoint à la main, et quand un outil aide-t-il ? Comparaison simple entre la correction manuelle et SlideDeck, avec résultats vérifiés.',
    otherName: 'À la main dans PowerPoint',
    answer:
      'Corriger à la main donne un contrôle total et ne coûte rien de plus, c’est le bon choix pour quelques diapositives. SlideDeck aide quand le même problème se répète sur beaucoup de diapositives, car il le trouve et le corrige partout en une passe et vérifie le résultat par rapport à votre original.',
    intro: [
      'PowerPoint offre déjà de bons outils pour des présentations cohérentes : masques de diapositives, Remplacer les polices, repères d’alignement. Si votre présentation vient d’un seul modèle, ils suffisent souvent.',
      'Les ennuis commencent avec les fichiers copiés, fusionnés et exportés depuis d’autres outils : les problèmes se trouvent alors sur chaque diapositive et le masque n’y change rien.',
    ],
    rows: [
      {
        aspect: 'Idéal pour',
        other: 'Quelques diapositives, ou un fichier construit proprement sur un seul modèle.',
        us: 'Les fichiers longs ou désordonnés où le même problème revient souvent.',
      },
      {
        aspect: 'Effort',
        other: 'Vous trouvez et corrigez chaque problème vous-même.',
        us: 'Une passe trouve et corrige le problème partout, vous relisez le rapport.',
      },
      {
        aspect: 'Vérification',
        other: 'Vous regardez les diapositives.',
        us: 'Chaque changement est vérifié par rapport à l’original, chiffres, dates, noms et liens restent identiques.',
      },
      {
        aspect: 'Votre fichier d’origine',
        other: 'Vous choisissez de l’écraser ou non.',
        us: 'Jamais modifié : vous téléchargez une nouvelle copie.',
      },
    ],
    chooseOther: [
      'La présentation est courte ou issue d’un seul modèle propre.',
      'Vous voulez décider vous-même de chaque détail.',
    ],
    chooseUs: [
      'La présentation mélange polices, tailles et couleurs de plusieurs sources.',
      'Vous voulez la même correction sur des dizaines de diapositives, avec un rapport.',
    ],
    faq: [
      {
        q: 'Peut-on utiliser les deux ?',
        a: 'Oui. Beaucoup de gens lancent le Quality scan, laissent l’outil corriger les problèmes répétés, puis finissent les cas particuliers à la main dans PowerPoint.',
      },
      {
        q: 'Le résultat s’ouvre-t-il dans PowerPoint ?',
        a: 'Oui. Vous obtenez un fichier .pptx normal et modifiable.',
      },
    ],
    guides: G,
    tools: ['make-it-professional', 'quality-scan'],
  },
  {
    slug: CANVA,
    lang: 'fr',
    title: 'Canva ou SlideDeck pour corriger une présentation existante',
    description:
      'Canva est une plateforme de création, SlideDeck répare les fichiers PowerPoint existants. Comparaison honnête pour qui a déjà un .pptx à nettoyer.',
    otherName: 'Canva',
    answer:
      'Canva est une plateforme de création de présentations et d’autres supports, qui peut importer et exporter des fichiers PowerPoint. SlideDeck ne crée pas de design : il répare le fichier PowerPoint que vous avez déjà et rend un .pptx normal et modifiable.',
    intro: [
      'Pour créer une nouvelle présentation, Canva propose des modèles et un éditeur visuel. Pour une présentation qui existe déjà, la question est de savoir comment elle se comporte en passant d’un outil à l’autre.',
      'Les exports vers PowerPoint peuvent contenir une zone de texte par ligne, des noms de police inconnus de PowerPoint ou des titres manquants. SlideDeck a un outil pour ces problèmes.',
    ],
    rows: [
      {
        aspect: 'Idéal pour',
        other: 'Créer de nouveaux designs avec des modèles et un éditeur visuel.',
        us: 'Corriger et nettoyer une présentation qui existe déjà.',
      },
      {
        aspect: 'Point de départ',
        other: 'Un modèle ou un design vierge.',
        us: 'Votre fichier .pptx.',
      },
      {
        aspect: 'Résultat',
        other: 'Son propre format, avec export PowerPoint.',
        us: 'Un fichier PowerPoint natif et modifiable.',
      },
      {
        aspect: 'Inscription',
        other: 'Généralement un compte.',
        us: 'Aucune. Les pass s’achètent avec une adresse e-mail.',
      },
    ],
    chooseOther: [
      'Vous créez un nouveau design et voulez des modèles.',
      'Votre équipe l’utilise déjà.',
    ],
    chooseUs: [
      'Vous avez exporté depuis Canva ou Google Slides et le .pptx est pénible à modifier.',
      'Vous devez nettoyer, compresser, fusionner ou traduire en gardant du PowerPoint.',
    ],
    faq: [
      {
        q: 'Faut-il arrêter d’utiliser Canva ?',
        a: 'Non. Créez dans Canva, exportez un .pptx et réparez l’export avec SlideDeck si besoin.',
      },
      {
        q: 'Mon fichier d’origine change-t-il ?',
        a: 'Non. SlideDeck ne modifie jamais l’original, vous téléchargez un nouveau fichier.',
      },
    ],
    guides: GC,
    tools: ['fix-canva-google-exports', 'fix-fonts'],
  },
  {
    slug: FIX,
    lang: 'de',
    title: 'SlideDeck oder von Hand in PowerPoint korrigieren',
    description:
      'Wann lohnt sich das Korrigieren einer PowerPoint von Hand, und wann hilft ein Werkzeug? Ein sachlicher Vergleich zwischen manuellem Korrigieren und SlideDeck.',
    otherName: 'Von Hand in PowerPoint',
    answer:
      'Von Hand zu korrigieren gibt Ihnen volle Kontrolle und kostet nichts extra, für ein paar Folien ist es die richtige Wahl. SlideDeck hilft, wenn sich dasselbe Problem auf vielen Folien wiederholt, denn es findet und behebt es überall in einem Durchgang und prüft das Ergebnis gegen Ihr Original.',
    intro: [
      'PowerPoint hat bereits gute Werkzeuge für einheitliche Präsentationen: Folienmaster, Schriftarten ersetzen, Ausrichtungshilfen. Stammt Ihre Präsentation aus einer einzigen Vorlage, reichen sie meist aus.',
      'Schwierig wird es bei Dateien, die kopiert, zusammengeführt und aus anderen Programmen exportiert wurden: Die Probleme sitzen dann auf einzelnen Folien, die der Master nicht erreicht.',
    ],
    rows: [
      {
        aspect: 'Am besten für',
        other: 'Wenige Folien oder eine sauber aus einer Vorlage gebaute Datei.',
        us: 'Lange oder unordentliche Präsentationen, in denen sich dasselbe Problem wiederholt.',
      },
      {
        aspect: 'Aufwand',
        other: 'Sie finden und beheben jedes Problem selbst.',
        us: 'Ein Durchgang findet und behebt das Problem überall, Sie lesen den Bericht.',
      },
      {
        aspect: 'Prüfung',
        other: 'Sie sehen sich die Folien an.',
        us: 'Jede Änderung wird gegen das Original geprüft, Zahlen, Daten, Namen und Links bleiben gleich.',
      },
      {
        aspect: 'Ihre Originaldatei',
        other: 'Sie entscheiden, ob Sie sie überschreiben.',
        us: 'Wird nie verändert: Sie laden eine neue Kopie herunter.',
      },
    ],
    chooseOther: [
      'Die Präsentation ist kurz oder stammt aus einer sauberen Vorlage.',
      'Sie wollen jede Gestaltungsentscheidung selbst treffen.',
    ],
    chooseUs: [
      'Die Präsentation mischt Schriften, Größen und Farben aus mehreren Quellen.',
      'Sie brauchen dieselbe Korrektur auf Dutzenden Folien und einen Bericht.',
    ],
    faq: [
      {
        q: 'Kann ich beides nutzen?',
        a: 'Ja. Viele lassen zuerst den Quality scan laufen, überlassen wiederkehrende Probleme dem Werkzeug und erledigen Sonderfälle von Hand in PowerPoint.',
      },
      {
        q: 'Lässt sich das Ergebnis in PowerPoint öffnen?',
        a: 'Ja. Sie erhalten eine normale, bearbeitbare .pptx-Datei.',
      },
    ],
    guides: G,
    tools: ['make-it-professional', 'quality-scan'],
  },
  {
    slug: CANVA,
    lang: 'de',
    title: 'Canva oder SlideDeck: eine bestehende Präsentation reparieren',
    description:
      'Canva ist eine Gestaltungsplattform, SlideDeck repariert vorhandene PowerPoint-Dateien. Ein fairer Vergleich für alle, die schon eine .pptx haben und sie aufräumen wollen.',
    otherName: 'Canva',
    answer:
      'Canva ist eine Plattform zum Gestalten von Präsentationen und anderen Designs und kann PowerPoint-Dateien importieren und exportieren. SlideDeck gestaltet nichts neu: Es repariert die PowerPoint-Datei, die Sie bereits haben, und liefert eine normale, bearbeitbare .pptx zurück.',
    intro: [
      'Wer eine neue Präsentation gestalten will, findet in Canva Vorlagen und einen visuellen Editor. Bei einer bereits vorhandenen Präsentation ist die Frage, wie sie sich beim Wechsel zwischen Programmen verhält.',
      'Exporte nach PowerPoint können pro Zeile ein eigenes Textfeld, Schriftnamen ohne Entsprechung oder fehlende Folientitel enthalten. SlideDeck hat ein Werkzeug genau für diese Probleme.',
    ],
    rows: [
      {
        aspect: 'Am besten für',
        other: 'Neue Designs mit Vorlagen und visuellem Editor.',
        us: 'Reparieren und Aufräumen einer vorhandenen Präsentation.',
      },
      {
        aspect: 'Ausgangspunkt',
        other: 'Eine Vorlage oder ein leeres Design.',
        us: 'Ihre .pptx-Datei.',
      },
      {
        aspect: 'Ergebnis',
        other: 'Ein eigenes Format, mit PowerPoint-Export.',
        us: 'Eine native, bearbeitbare PowerPoint-Datei.',
      },
      {
        aspect: 'Anmeldung',
        other: 'In der Regel ein Konto.',
        us: 'Keine. Pässe kauft man mit einer E-Mail-Adresse.',
      },
    ],
    chooseOther: [
      'Sie starten ein neues Design und möchten Vorlagen.',
      'Ihr Team arbeitet bereits damit.',
    ],
    chooseUs: [
      'Sie haben aus Canva oder Google Slides exportiert und die .pptx lässt sich schlecht bearbeiten.',
      'Sie wollen bereinigen, komprimieren, zusammenführen oder übersetzen und PowerPoint behalten.',
    ],
    faq: [
      {
        q: 'Muss ich Canva aufgeben?',
        a: 'Nein. Gestalten Sie in Canva, exportieren Sie eine .pptx und reparieren Sie den Export bei Bedarf mit SlideDeck.',
      },
      {
        q: 'Ändert sich meine Originaldatei?',
        a: 'Nein. SlideDeck verändert das Original nie, Sie laden eine neue Datei herunter.',
      },
    ],
    guides: GC,
    tools: ['fix-canva-google-exports', 'fix-fonts'],
  },
  {
    slug: FIX,
    lang: 'es',
    title: 'SlideDeck o corregir a mano en PowerPoint',
    description:
      '¿Cuándo conviene corregir un PowerPoint a mano y cuándo ayuda una herramienta? Comparativa sencilla entre la corrección manual y SlideDeck, con resultados verificados.',
    otherName: 'A mano en PowerPoint',
    answer:
      'Corregir a mano te da control total y no cuesta nada extra, y es la opción adecuada para unas pocas diapositivas. SlideDeck ayuda cuando el mismo problema se repite en muchas diapositivas, porque lo encuentra y lo corrige en todas en una sola pasada y verifica el resultado contra tu original.',
    intro: [
      'PowerPoint ya ofrece buenas herramientas para presentaciones coherentes: patrones de diapositiva, Reemplazar fuentes, guías de alineación. Si tu presentación sale de una sola plantilla, suelen bastar.',
      'Los problemas empiezan con archivos copiados, unidos y exportados desde otras herramientas: entonces los fallos están en diapositivas sueltas y el patrón no los alcanza.',
    ],
    rows: [
      {
        aspect: 'Ideal para',
        other: 'Pocas diapositivas, o un archivo hecho con limpieza desde una sola plantilla.',
        us: 'Presentaciones largas o desordenadas donde el mismo problema se repite.',
      },
      {
        aspect: 'Esfuerzo',
        other: 'Tú encuentras y corriges cada problema.',
        us: 'Una pasada encuentra y corrige el problema en todas partes y tú revisas el informe.',
      },
      {
        aspect: 'Verificación',
        other: 'Miras las diapositivas.',
        us: 'Cada cambio se verifica contra el original y las cifras, fechas, nombres y enlaces se mantienen.',
      },
      {
        aspect: 'Tu archivo original',
        other: 'Tú decides si lo sobrescribes.',
        us: 'Nunca se modifica: descargas una copia nueva.',
      },
    ],
    chooseOther: [
      'La presentación es corta o sale de una plantilla limpia.',
      'Quieres tomar tú cada decisión de diseño.',
    ],
    chooseUs: [
      'La presentación mezcla fuentes, tamaños y colores de varias fuentes.',
      'Necesitas la misma corrección en decenas de diapositivas y un informe.',
    ],
    faq: [
      {
        q: '¿Puedo usar las dos?',
        a: 'Sí. Mucha gente ejecuta primero el Quality scan, deja que la herramienta corrija los problemas repetidos y termina los casos especiales a mano en PowerPoint.',
      },
      {
        q: '¿El resultado se abre en PowerPoint?',
        a: 'Sí. Obtienes un archivo .pptx normal y editable.',
      },
    ],
    guides: G,
    tools: ['make-it-professional', 'quality-scan'],
  },
  {
    slug: CANVA,
    lang: 'es',
    title: 'Canva o SlideDeck para arreglar una presentación existente',
    description:
      'Canva es una plataforma de diseño y SlideDeck repara archivos de PowerPoint existentes. Comparativa honesta para quien ya tiene un .pptx y quiere dejarlo limpio.',
    otherName: 'Canva',
    answer:
      'Canva es una plataforma para crear presentaciones y otros diseños, y puede importar y exportar archivos de PowerPoint. SlideDeck no diseña desde cero: repara el archivo de PowerPoint que ya tienes y te devuelve un .pptx normal y editable.',
    intro: [
      'Si quieres diseñar una presentación nueva, Canva ofrece plantillas y un editor visual. Si ya tienes una presentación, la cuestión es cómo se comporta al pasar de una herramienta a otra.',
      'Las exportaciones a PowerPoint pueden traer un cuadro de texto por línea, nombres de fuente que PowerPoint no conoce o títulos que faltan. SlideDeck tiene una herramienta para esos problemas.',
    ],
    rows: [
      {
        aspect: 'Ideal para',
        other: 'Diseñar presentaciones nuevas con plantillas y editor visual.',
        us: 'Corregir y limpiar una presentación que ya existe.',
      },
      {
        aspect: 'Punto de partida',
        other: 'Una plantilla o un diseño en blanco.',
        us: 'Tu archivo .pptx.',
      },
      {
        aspect: 'Resultado',
        other: 'Su propio formato, con exportación a PowerPoint.',
        us: 'Un archivo de PowerPoint nativo y editable.',
      },
      {
        aspect: 'Registro',
        other: 'Normalmente una cuenta.',
        us: 'Ninguno. Los pases se compran con un correo.',
      },
    ],
    chooseOther: ['Estás creando un diseño nuevo y quieres plantillas.', 'Tu equipo ya lo usa.'],
    chooseUs: [
      'Exportaste desde Canva o Google Slides y el .pptx es incómodo de editar.',
      'Necesitas limpiar, comprimir, unir o traducir y seguir con PowerPoint.',
    ],
    faq: [
      {
        q: '¿Tengo que dejar de usar Canva?',
        a: 'No. Diseña en Canva, exporta un .pptx y repara la exportación con SlideDeck si hace falta.',
      },
      {
        q: '¿Cambia mi archivo original?',
        a: 'No. SlideDeck nunca modifica el original; descargas un archivo nuevo.',
      },
    ],
    guides: GC,
    tools: ['fix-canva-google-exports', 'fix-fonts'],
  },
  {
    slug: FIX,
    lang: 'it',
    title: 'SlideDeck o correzione a mano in PowerPoint',
    description:
      'Quando conviene correggere un PowerPoint a mano e quando aiuta uno strumento? Confronto semplice tra correzione manuale e SlideDeck, con risultati verificati.',
    otherName: 'A mano in PowerPoint',
    answer:
      'Correggere a mano dà controllo totale e non costa nulla in più, ed è la scelta giusta per poche diapositive. SlideDeck aiuta quando lo stesso problema si ripete su molte diapositive, perché lo trova e lo corregge ovunque in un solo passaggio e verifica il risultato rispetto all’originale.',
    intro: [
      'PowerPoint ha già ottimi strumenti per presentazioni coerenti: schemi diapositiva, Sostituisci tipi di carattere, guide di allineamento. Se la presentazione nasce da un solo modello, di solito bastano.',
      'I guai iniziano con file copiati, uniti ed esportati da altri programmi: i problemi stanno sulle singole diapositive e lo schema non li raggiunge.',
    ],
    rows: [
      {
        aspect: 'Ideale per',
        other: 'Poche diapositive, o un file costruito in modo pulito da un solo modello.',
        us: 'Presentazioni lunghe o disordinate dove lo stesso problema si ripete.',
      },
      {
        aspect: 'Impegno',
        other: 'Trovi e correggi ogni problema da solo.',
        us: 'Un passaggio trova e corregge il problema ovunque e tu leggi il report.',
      },
      {
        aspect: 'Verifica',
        other: 'Guardi le diapositive.',
        us: 'Ogni modifica è verificata rispetto all’originale e numeri, date, nomi e link restano uguali.',
      },
      {
        aspect: 'Il tuo file originale',
        other: 'Scegli tu se sovrascriverlo.',
        us: 'Non viene mai modificato: scarichi una copia nuova.',
      },
    ],
    chooseOther: [
      'La presentazione è breve o parte da un modello pulito.',
      'Vuoi prendere tu ogni decisione di design.',
    ],
    chooseUs: [
      'La presentazione mescola font, dimensioni e colori di più fonti.',
      'Ti serve la stessa correzione su decine di diapositive e un report.',
    ],
    faq: [
      {
        q: 'Posso usarli insieme?',
        a: 'Sì. Molti avviano prima il Quality scan, lasciano allo strumento i problemi ripetuti e rifiniscono i casi particolari a mano in PowerPoint.',
      },
      {
        q: 'Il risultato si apre in PowerPoint?',
        a: 'Sì. Ottieni un normale file .pptx modificabile.',
      },
    ],
    guides: G,
    tools: ['make-it-professional', 'quality-scan'],
  },
  {
    slug: CANVA,
    lang: 'it',
    title: 'Canva o SlideDeck per sistemare una presentazione esistente',
    description:
      'Canva è una piattaforma di design, SlideDeck ripara i file PowerPoint esistenti. Confronto onesto per chi ha già un .pptx e vuole ripulirlo.',
    otherName: 'Canva',
    answer:
      'Canva è una piattaforma per creare presentazioni e altri design e può importare ed esportare file PowerPoint. SlideDeck non crea da zero: ripara il file PowerPoint che hai già e ti restituisce un normale .pptx modificabile.',
    intro: [
      'Per progettare una presentazione nuova, Canva offre modelli e un editor visuale. Per una presentazione già esistente, la domanda è come si comporta passando da uno strumento all’altro.',
      'Le esportazioni verso PowerPoint possono avere una casella di testo per riga, nomi di font che PowerPoint non conosce o titoli mancanti. SlideDeck ha uno strumento proprio per questi problemi.',
    ],
    rows: [
      {
        aspect: 'Ideale per',
        other: 'Creare nuovi design con modelli ed editor visuale.',
        us: 'Correggere e ripulire una presentazione che esiste già.',
      },
      {
        aspect: 'Punto di partenza',
        other: 'Un modello o un design vuoto.',
        us: 'Il tuo file .pptx.',
      },
      {
        aspect: 'Risultato',
        other: 'Un formato proprio, con esportazione in PowerPoint.',
        us: 'Un file PowerPoint nativo e modificabile.',
      },
      {
        aspect: 'Registrazione',
        other: 'Di solito un account.',
        us: 'Nessuna. I pass si acquistano con un’e-mail.',
      },
    ],
    chooseOther: ['Stai creando un design nuovo e vuoi dei modelli.', 'Il tuo team lo usa già.'],
    chooseUs: [
      'Hai esportato da Canva o Google Slides e il .pptx è scomodo da modificare.',
      'Devi pulire, comprimere, unire o tradurre restando su PowerPoint.',
    ],
    faq: [
      {
        q: 'Devo smettere di usare Canva?',
        a: 'No. Progetta in Canva, esporta un .pptx e ripara l’esportazione con SlideDeck se serve.',
      },
      {
        q: 'Il mio file originale cambia?',
        a: 'No. SlideDeck non modifica mai l’originale: scarichi un file nuovo.',
      },
    ],
    guides: GC,
    tools: ['fix-canva-google-exports', 'fix-fonts'],
  },
  {
    slug: FIX,
    lang: 'zh',
    title: 'SlideDeck 与在 PowerPoint 里手动修复的对比',
    description:
      '什么时候适合手动修复 PPT，什么时候工具更有用？对手动修复和 SlideDeck 的简单对比，并说明结果如何被验证。',
    otherName: '在 PowerPoint 里手动修复',
    answer:
      '手动修复让你完全掌控，也不需要额外费用，适合只有几张幻灯片的情况。当同一个问题在很多幻灯片上重复出现时，SlideDeck 更有帮助，因为它一次就能找到并修复所有位置，并把结果与你的原文件核对。',
    intro: [
      'PowerPoint 本身已经有不错的统一工具，比如幻灯片母版、替换字体和对齐参考线。如果演示文稿来自同一个模板，这些通常就够了。',
      '麻烦出在被复制、合并、从其他工具导出的文件上：问题分散在各张幻灯片里，母版管不到。',
    ],
    rows: [
      {
        aspect: '适合',
        other: '只有几张幻灯片，或由同一个模板规范制作的文件。',
        us: '篇幅长或比较杂乱、同一问题反复出现的文件。',
      },
      {
        aspect: '工作量',
        other: '每个问题都要自己找、自己改。',
        us: '一次处理就能找到并修复所有位置，你只需查看报告。',
      },
      {
        aspect: '检查方式',
        other: '你自己看幻灯片。',
        us: '每项改动都与原文件核对，数字、日期、姓名和链接保持不变。',
      },
      {
        aspect: '你的原文件',
        other: '由你决定是否覆盖。',
        us: '不会被修改，你下载的是新副本。',
      },
    ],
    chooseOther: ['演示文稿很短，或来自一个干净的模板。', '你想亲自决定每一个设计细节。'],
    chooseUs: [
      '演示文稿混杂了多个来源的字体、字号和颜色。',
      '你需要在几十张幻灯片上做同样的修复，并想要一份报告。',
    ],
    faq: [
      {
        q: '可以两者一起用吗？',
        a: '可以。很多人先运行 Quality scan，把重复的问题交给工具修复，再用 PowerPoint 手动处理特殊情况。',
      },
      {
        q: '结果能在 PowerPoint 里打开吗？',
        a: '可以。你得到的是普通的、可编辑的 .pptx 文件。',
      },
    ],
    guides: G,
    tools: ['make-it-professional', 'quality-scan'],
  },
  {
    slug: CANVA,
    lang: 'zh',
    title: 'Canva 与 SlideDeck：修复已有演示文稿该选哪个',
    description:
      'Canva 是设计平台，SlideDeck 修复已有的 PowerPoint 文件。写给手里已经有 .pptx、想把它整理干净的人的客观对比。',
    otherName: 'Canva',
    answer:
      'Canva 是用来制作演示文稿和其他设计的平台，可以导入和导出 PowerPoint 文件。SlideDeck 不从零设计，而是修复你已有的 PowerPoint 文件，并返回一个普通的、可编辑的 .pptx。',
    intro: [
      '想设计一份新的演示文稿，Canva 提供模板和可视化编辑器。如果演示文稿已经存在，关键就是它在不同工具之间转换时表现如何。',
      '导出到 PowerPoint 的文件可能出现每行一个文本框、PowerPoint 不认识的字体名，或者缺少幻灯片标题。SlideDeck 有专门处理这些问题的工具。',
    ],
    rows: [
      {
        aspect: '适合',
        other: '用模板和可视化编辑器设计新的演示文稿。',
        us: '修复和整理已经存在的演示文稿。',
      },
      {
        aspect: '起点',
        other: '一个模板或空白设计。',
        us: '你的 .pptx 文件。',
      },
      {
        aspect: '输出',
        other: '自己的设计格式，可导出 PowerPoint。',
        us: '原生的、可编辑的 PowerPoint 文件。',
      },
      {
        aspect: '注册',
        other: '通常需要账号。',
        us: '无需注册，通行证用邮箱购买。',
      },
    ],
    chooseOther: ['你要开始一份新设计，并且想用模板。', '你的团队已经在用它。'],
    chooseUs: [
      '你从 Canva 或 Google Slides 导出了 .pptx，但编辑起来很别扭。',
      '你需要清理、压缩、合并或翻译，并继续使用 PowerPoint。',
    ],
    faq: [
      {
        q: '我需要放弃 Canva 吗？',
        a: '不需要。在 Canva 里设计，导出 .pptx，需要时再用 SlideDeck 修复导出的文件。',
      },
      {
        q: '我的原文件会改变吗？',
        a: '不会。SlideDeck 从不修改原文件，你下载的是一个新文件。',
      },
    ],
    guides: GC,
    tools: ['fix-canva-google-exports', 'fix-fonts'],
  },
  {
    slug: FIX,
    lang: 'ja',
    title: 'SlideDeck と PowerPoint での手作業修正の比較',
    description:
      'PowerPoint は手作業で直すべきときと、ツールが役立つときはいつか。手作業の修正と SlideDeck を分かりやすく比較します。結果の検証方法も説明します。',
    otherName: 'PowerPoint での手作業',
    answer:
      '手作業の修正は、完全に自分でコントロールでき、追加の費用もかからないので、数枚のスライドならこちらが適しています。同じ問題が多くのスライドで繰り返される場合は SlideDeck が役立ちます。1回の処理ですべての箇所を見つけて直し、元のファイルと照合して結果を検証するからです。',
    intro: [
      'PowerPoint には、スライドマスター、フォントの置換、整列ガイドなど、資料を統一するための機能がすでにあります。1つのテンプレートから作った資料なら、多くの場合これで足ります。',
      '問題が出やすいのは、コピーや結合を重ねたり、他のツールから書き出した資料です。問題が個々のスライドにあり、マスターでは直せません。',
    ],
    rows: [
      {
        aspect: '向いている場面',
        other: 'スライドが数枚、または1つのテンプレートからきれいに作った資料。',
        us: '長い資料や乱れた資料で、同じ問題が何度も出る場合。',
      },
      {
        aspect: '手間',
        other: '問題を自分で見つけて自分で直す。',
        us: '1回の処理で全箇所を見つけて修正し、レポートを確認するだけ。',
      },
      {
        aspect: '検証',
        other: '自分の目でスライドを確認する。',
        us: 'すべての変更を元のファイルと照合し、数字、日付、名前、リンクは変わりません。',
      },
      {
        aspect: '元のファイル',
        other: '上書きするかどうかは自分で決める。',
        us: '変更されません。新しいコピーをダウンロードします。',
      },
    ],
    chooseOther: [
      '資料が短い、または整ったテンプレートから作られている。',
      'デザインの判断をすべて自分で行いたい。',
    ],
    chooseUs: [
      '資料に複数の出所のフォント、サイズ、色が混在している。',
      '数十枚のスライドに同じ修正を行い、レポートも欲しい。',
    ],
    faq: [
      {
        q: '両方を併用できますか。',
        a: 'はい。まず Quality scan を実行し、繰り返される問題はツールに任せて、特殊なケースは PowerPoint で手作業で仕上げる人が多いです。',
      },
      {
        q: '結果は PowerPoint で開けますか。',
        a: 'はい。通常の、編集できる .pptx ファイルが手に入ります。',
      },
    ],
    guides: G,
    tools: ['make-it-professional', 'quality-scan'],
  },
  {
    slug: CANVA,
    lang: 'ja',
    title: 'Canva と SlideDeck の比較：既存の資料を直すならどちらか',
    description:
      'Canva はデザインのプラットフォーム、SlideDeck は既存の PowerPoint ファイルを修復するツールです。すでに .pptx があり、整理したい人向けの公平な比較です。',
    otherName: 'Canva',
    answer:
      'Canva はプレゼン資料などを作るためのデザインプラットフォームで、PowerPoint ファイルの読み込みと書き出しもできます。SlideDeck はゼロからデザインするのではなく、すでにお持ちの PowerPoint ファイルを修復し、通常の編集できる .pptx を返します。',
    intro: [
      '新しい資料を作りたいなら、Canva にはテンプレートとビジュアルエディタがあります。すでに資料がある場合は、ツール間を移動したときにどう動くかが問題になります。',
      'PowerPoint への書き出しでは、1行ごとに別のテキストボックスになる、PowerPoint が知らないフォント名になる、スライドのタイトルが無い、といったことが起こります。SlideDeck にはこうした問題のためのツールがあります。',
    ],
    rows: [
      {
        aspect: '向いている場面',
        other: 'テンプレートとビジュアルエディタで新しい資料をデザインする。',
        us: 'すでにある資料を修正して整理する。',
      },
      {
        aspect: '出発点',
        other: 'テンプレートまたは白紙のデザイン。',
        us: 'お持ちの .pptx ファイル。',
      },
      {
        aspect: '出力',
        other: '独自のデザイン形式（PowerPoint への書き出しあり）。',
        us: 'ネイティブで編集できる PowerPoint ファイル。',
      },
      {
        aspect: '登録',
        other: '通常はアカウントが必要。',
        us: '不要。パスはメールアドレスで購入します。',
      },
    ],
    chooseOther: [
      '新しいデザインを作り始めていて、テンプレートが欲しい。',
      'チームがすでに使っている。',
    ],
    chooseUs: [
      'Canva や Google スライドから書き出した .pptx が編集しにくい。',
      '整理、圧縮、結合、翻訳をしつつ、PowerPoint のまま使いたい。',
    ],
    faq: [
      {
        q: 'Canva をやめる必要がありますか。',
        a: 'いいえ。Canva でデザインして .pptx を書き出し、必要なら SlideDeck で書き出し結果を修復してください。',
      },
      {
        q: '元のファイルは変わりますか。',
        a: 'いいえ。SlideDeck は元のファイルを変更せず、新しいファイルをダウンロードします。',
      },
    ],
    guides: GC,
    tools: ['fix-canva-google-exports', 'fix-fonts'],
  },
];
