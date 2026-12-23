import type { Guide } from './types';

/** Ratgeber auf Deutsch, für deutsche Suchbegriffe geschrieben (keine Wort-für-Wort-Übersetzung). */
export const DE_GUIDES: readonly Guide[] = [
  {
    slug: 'compress-pptx-file',
    lang: 'de',
    group: 'file',
    title: 'PowerPoint komprimieren ohne Qualitätsverlust',
    description:
      'PowerPoint-Datei (PPTX) im Browser komprimieren: Bilder werden auf die angezeigte Größe verkleinert, Duplikate nur einmal gespeichert. Kostenlos, ohne Anmeldung.',
    tool: 'compress',
    cta: 'Präsentation komprimieren',
    answer:
      'Um eine PowerPoint zu komprimieren, öffnen Sie das Werkzeug Compress, ziehen Ihre .pptx-Datei hinein, wählen eine Stufe und laden die kleinere Kopie herunter. Die Bilder werden auf die Größe verkleinert, in der sie auf der Folie erscheinen, die Folien selbst bleiben unverändert.',
    why: [
      'Fast das gesamte Gewicht einer PowerPoint-Datei stammt von Bildern. Ein Handyfoto ist oft mehrere tausend Pixel breit, die Folie zeigt es aber viel kleiner, die Datei trägt also Pixel, die niemand sieht.',
      'Das Werkzeug läuft in Ihrem Browser, die Präsentation wird nicht hochgeladen. Ihre Originaldatei wird nie verändert, Sie erhalten eine neue Kopie.',
    ],
    steps: [
      'Öffnen Sie das Werkzeug Compress und ziehen Sie Ihre .pptx-Datei auf die Seite.',
      'Wählen Sie eine Stufe: Balanced (empfohlen), Smallest file für E-Mail oder Best quality für den Druck.',
      'Klicken Sie auf Compress und lesen Sie den Bericht: verkleinerte Bilder, zusammengelegte Duplikate, gesparter Platz.',
      'Laden Sie die neue Datei herunter und prüfen Sie einige Folien in PowerPoint.',
      'Behalten Sie das Original, bis Sie mit dem Ergebnis zufrieden sind.',
    ],
    problems: [
      {
        problem: 'Die Datei ist kaum kleiner geworden.',
        fix: 'Audio und Video bleiben unverändert und werden im Bericht genannt. Kürzen Sie das Video oder verlinken Sie es.',
      },
      {
        problem: 'Ein Bild wirkt weicher als vorher.',
        fix: 'Probieren Sie die Stufe Best quality. Bilder mit Transparenz bleiben PNG.',
      },
      {
        problem: 'Die Datei ist für E-Mail noch zu groß.',
        fix: 'Teilen Sie sie mit dem Werkzeug Split in zwei Dateien oder geben Sie einen Link zu einer Cloud-Kopie weiter.',
      },
    ],
    faq: [
      {
        q: 'Wird meine Datei auf einen Server hochgeladen?',
        a: 'Nein. Compress läuft in Ihrem Browser. Die Datei bleibt auf Ihrem Gerät und nichts wird gespeichert.',
      },
      {
        q: 'Verändern sich meine Folien?',
        a: 'Nur die Bilddateien in der Präsentation werden verkleinert. Text, Layout und Design bleiben, wie sie waren.',
      },
      {
        q: 'Ist es kostenlos?',
        a: 'Ja. Compress ist kostenlos, ohne Anmeldung und ohne Wasserzeichen.',
      },
    ],
    qa: [
      {
        q: 'Wie kann ich die Dateigröße einer PowerPoint verringern?',
        a: 'Verkleinern Sie die Bilder auf die Größe, in der sie angezeigt werden. Das Werkzeug Compress macht das mit 150 Pixel pro Zoll in der Stufe Balanced, behält transparente Bilder als PNG und speichert gleiche Bilder nur einmal. Die Folien sehen am Bildschirm und am Beamer gleich aus, die Datei wird deutlich kleiner.',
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
    lang: 'de',
    group: 'file',
    title: 'PowerPoint-Dateien zusammenführen (kostenlos, online)',
    description:
      'Mehrere PPTX-Dateien zu einer Präsentation zusammenführen und das Design jeder Datei behalten. Reihenfolge wählen, ein Abschnitt pro Datei. Kostenlos im Browser.',
    tool: 'merge',
    cta: 'Dateien zusammenführen',
    answer:
      'Um PowerPoint-Dateien zusammenzuführen, öffnen Sie das Werkzeug Merge, ziehen 2 bis 20 .pptx-Dateien hinein, ordnen sie und laden die kombinierte Präsentation herunter. Jede Datei bringt ihre eigenen Layouts, ihr Design, ihre Bilder und Notizen mit.',
    why: [
      'Kopieren und Einfügen zwischen Präsentationen verändert oft Schriften und Farben, weil die Folie das Design der Zielpräsentation annimmt. Das Zusammenführen behält dagegen das Design jeder Datei und legt pro Datei einen Abschnitt an.',
      'PowerPoint hat außerdem den Befehl Folien wiederverwenden, praktisch für eine Datei nach der anderen. Merge ist schneller, wenn viele Dateien zusammenkommen.',
    ],
    steps: [
      'Öffnen Sie das Werkzeug Merge und ziehen Sie alle .pptx-Dateien hinein.',
      'Ordnen Sie die Dateien per Ziehen oder mit den Pfeilen. Die erste Datei bestimmt die Foliengröße.',
      'Klicken Sie auf Merge: Jede Datei wird ein Abschnitt mit ihrem Dateinamen.',
      'Lesen Sie den Bericht, er nennt zum Beispiel entfernte Makros.',
      'Laden Sie die Präsentation herunter und blättern Sie sie in PowerPoint durch.',
    ],
    problems: [
      {
        problem: 'Die Dateien haben unterschiedliche Formate (4:3 und 16:9).',
        fix: 'Die erste Datei bestimmt die Größe. Wandeln Sie die abweichende Datei vorher mit dem Werkzeug 4:3 zu 16:9 um.',
      },
      {
        problem: 'Ich möchte nach dem Zusammenführen ein einheitliches Aussehen.',
        fix: 'Starten Sie Make it professional auf der zusammengeführten Präsentation, um Schriften, Größen und Farben anzugleichen.',
      },
      {
        problem: 'Ich habe mehr als 20 Dateien.',
        fix: 'Führen Sie zuerst Gruppen zusammen und danach die Ergebnisse.',
      },
    ],
    faq: [
      {
        q: 'Wie viele Dateien kann ich zusammenführen?',
        a: 'Von 2 bis 20 Dateien auf einmal.',
      },
      {
        q: 'Was passiert mit Makros?',
        a: 'Makros werden entfernt, das Ergebnis ist eine normale .pptx-Datei. Der Bericht nennt, welche Dateien Makros hatten.',
      },
      {
        q: 'Werden meine Dateien hochgeladen?',
        a: 'Nein. Das Zusammenführen läuft in Ihrem Browser, die Dateien bleiben auf Ihrem Gerät.',
      },
    ],
    qa: [
      {
        q: 'Kann ich zwei PowerPoints zusammenführen und die Formatierung behalten?',
        a: 'Ja. Das Werkzeug Merge behält pro Datei Layouts, Design, Bilder, Diagramme und Notizen, sodass jede Folie so aussieht wie in ihrer Quelldatei. Beim Kopieren und Einfügen übernimmt die Folie dagegen oft die Formatierung der Zielpräsentation.',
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
    lang: 'de',
    group: 'file',
    title: 'PowerPoint aufteilen: in mehrere Dateien trennen',
    description:
      'PowerPoint-Präsentation nach Folienbereichen, Abschnitten oder in eine Datei pro Folie aufteilen. Design und Notizen bleiben erhalten. Kostenlos im Browser.',
    tool: 'split',
    cta: 'Präsentation aufteilen',
    answer:
      'Um eine PowerPoint aufzuteilen, öffnen Sie das Werkzeug Split, ziehen die .pptx-Datei hinein und wählen die Teilung: alle N Folien, Bereiche, Abschnitte oder eine Datei pro Folie. Jede neue Datei behält Design, Bilder und Notizen ihrer Folien.',
    why: [
      'Von Hand müssen Sie mehrere Kopien speichern und in jeder Folien löschen, das ist langsam und fehleranfällig. Ungenutzte Layouts und Bilder bleiben außerdem in jeder Kopie.',
      'Split lässt weg, was die Folien einer Datei nicht verwenden, damit jeder Teil klein bleibt.',
    ],
    steps: [
      'Öffnen Sie das Werkzeug Split und ziehen Sie Ihre .pptx-Datei hinein.',
      'Wählen Sie die Teilung: alle N Folien, Bereiche wie 1-5 und 6-12, Abschnitte oder eine Datei pro Folie.',
      'Klicken Sie auf Split und prüfen Sie die Liste der Dateien.',
      'Laden Sie herunter: eine Datei als .pptx, mehrere Dateien zusammen als ZIP.',
      'Öffnen Sie eine der Dateien in PowerPoint und prüfen Sie das Design.',
    ],
    problems: [
      {
        problem: 'Die Option nach Abschnitten fehlt.',
        fix: 'Ihre Präsentation hat keine Abschnitte. Legen Sie in PowerPoint welche an oder teilen Sie nach Bereichen.',
      },
      {
        problem: 'Links zwischen Folien funktionieren nicht mehr.',
        fix: 'Verweise auf Folien in einer anderen Datei funktionieren nicht. Behalten Sie verlinkte Folien zusammen.',
      },
      {
        problem: 'Die Dateien sind noch groß.',
        fix: 'Lassen Sie die bildreichen Teile durch das Werkzeug Compress laufen.',
      },
    ],
    faq: [
      {
        q: 'Behalten die neuen Dateien das Design?',
        a: 'Ja. Jede Datei behält Layouts, Design, Bilder und Notizen ihrer Folien.',
      },
      {
        q: 'Kann ich nach Abschnitten teilen?',
        a: 'Ja, wenn die Präsentation Abschnitte hat. Jeder Abschnitt wird eine eigene Datei mit dem Abschnittsnamen.',
      },
      {
        q: 'Wie erhalte ich die Dateien?',
        a: 'Eine Datei wird als .pptx geladen, mehrere Dateien zusammen als ZIP.',
      },
    ],
    qa: [
      {
        q: 'Wie speichere ich jede Folie als einzelne Datei?',
        a: 'Wählen Sie im Werkzeug Split die Option eine Datei pro Folie. Jede Folie wird eine eigene .pptx mit Layout, Design, Bildern und Notizen, und alle Dateien kommen in einem ZIP, nach der Folienreihenfolge benannt. Layouts und Bilder, die eine Folie nicht braucht, bleiben draußen.',
      },
    ],
    related: ['merge-ppt-files', 'compress-pptx-file', 'pdf-to-powerpoint'],
  },
  {
    slug: 'pdf-to-powerpoint',
    lang: 'de',
    group: 'file',
    title: 'PDF in PowerPoint umwandeln, kostenlos und online',
    description:
      'Jede PDF-Seite wird eine PowerPoint-Folie, direkt im Browser. Die Seiten sehen aus wie das PDF, der Seitentext steht in den Notizen. Kostenlos, ohne Anmeldung.',
    tool: 'pdf-to-ppt',
    cta: 'PDF umwandeln',
    answer:
      'Um ein PDF in PowerPoint umzuwandeln, öffnen Sie das Werkzeug PDF to PPT, ziehen das PDF hinein und laden eine .pptx mit einer Folie pro Seite herunter. Jede Seite ist ein scharfes Bild und sieht daher genau aus wie das PDF, der Seitentext steht in den Notizen.',
    why: [
      'Der Bildmodus ist der sicherste Weg, ein PDF in eine Präsentation zu bringen, ohne dass das Layout zerfällt. Dafür gehört der Text der Folie zum Bild und lässt sich dort nicht bearbeiten.',
      'Bearbeitbare Folien bräuchten Texterkennung (OCR), die für später geplant ist. Bis dahin steht der Text in den Notizen und lässt sich kopieren.',
    ],
    steps: [
      'Öffnen Sie das Werkzeug PDF to PPT und ziehen Sie Ihr PDF hinein.',
      'Foliengröße und Bildqualität stellen Sie bei Bedarf unter More options ein.',
      'Klicken Sie auf Convert und warten Sie, bis die Seiten gezeichnet sind.',
      'Prüfen Sie das Ergebnis: eine Folie pro Seite, in derselben Reihenfolge.',
      'Laden Sie die .pptx herunter. Um Text zu ändern, kopieren Sie ihn aus den Notizen.',
    ],
    problems: [
      {
        problem: 'Das PDF hat mehr als 300 Seiten.',
        fix: 'Teilen Sie das PDF zuerst. Das Limit liegt bei 300 Seiten (100 auf Smartphones und schwächeren Geräten).',
      },
      {
        problem: 'Das PDF ist passwortgeschützt.',
        fix: 'Speichern Sie zuerst eine Kopie ohne Passwort und wandeln Sie diese um.',
      },
      {
        problem: 'Ich kann den Text auf der Folie nicht bearbeiten.',
        fix: 'Er ist Teil des Bildes. Kopieren Sie den Text aus den Notizen.',
      },
    ],
    faq: [
      {
        q: 'Ist der Text auf den Folien bearbeitbar?',
        a: 'Nein. Jede Seite wird ein Bild auf ihrer Folie. Der Seitentext steht in den Notizen.',
      },
      {
        q: 'Wird mein PDF hochgeladen?',
        a: 'Nein. Die Umwandlung läuft in Ihrem Browser, die Datei bleibt auf Ihrem Gerät.',
      },
      {
        q: 'Wie viele Seiten sind möglich?',
        a: 'Bis zu 300 Seiten pro PDF, auf schwächeren Geräten 100.',
      },
    ],
    qa: [
      {
        q: 'Wie wandle ich ein PDF kostenlos in PPT um?',
        a: 'Öffnen Sie das kostenlose Werkzeug PDF to PPT, ziehen Sie das PDF hinein und klicken Sie auf Convert. Sie erhalten eine .pptx mit einer Folie pro Seite in der richtigen Reihenfolge. Eine Anmeldung ist nicht nötig, es gibt kein Wasserzeichen und die Datei wird nicht auf einen Server geladen.',
      },
    ],
    related: ['compress-pptx-file', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'fix-fonts-in-powerpoint',
    lang: 'de',
    group: 'fix',
    title: 'Schriftart in PowerPoint ändern: alle Schriften vereinheitlichen',
    description:
      'Eine Überschriftenschrift und eine Textschrift auf allen Folien. Gemischte Schriftarten in einer PowerPoint in einem Durchgang korrigieren. Läuft im Browser.',
    tool: 'fix-fonts',
    cta: 'Schriften korrigieren',
    answer:
      'Um alle Schriftarten in einer PowerPoint zu ändern, ziehen Sie die Präsentation in das Werkzeug Fix fonts, prüfen die aus Ihrer Datei gewählte Überschriften- und Textschrift und laden die korrigierte Kopie herunter. Die Schriften laufen über das Design, neuer Text folgt also automatisch.',
    why: [
      'Schriften vermischen sich vor allem beim Einfügen von Folien aus anderen Präsentationen, denn jede Folie bringt ihre eigenen Schriftnamen mit. Nach einigen Runden stecken in einer Präsentation leicht sechs oder sieben Schriften.',
      'Die Funktion Schriftarten ersetzen in PowerPoint arbeitet immer nur eine Schrift ab. Das Werkzeug betrachtet die ganze Präsentation und lässt Code-, Symbol- und Icon-Schriften bewusst unverändert.',
    ],
    steps: [
      'Öffnen Sie das Werkzeug Fix fonts und ziehen Sie Ihre .pptx-Datei hinein.',
      'Prüfen Sie die vorgeschlagene Überschriften- und Textschrift. Unter More options ändern Sie das Paar bei Bedarf.',
      'Klicken Sie auf Fix fonts.',
      'Lesen Sie Details: was sich geändert hat, was bewusst bleibt und was Sie prüfen sollten.',
      'Laden Sie die Präsentation herunter und prüfen Sie einige Folien in PowerPoint.',
    ],
    problems: [
      {
        problem: 'Ein Text hat noch eine andere Schrift.',
        fix: 'Code-, Symbol- und Icon-Schriften, WordArt und Felder bleiben bewusst erhalten.',
      },
      {
        problem: 'Eine Überschrift bricht jetzt in die zweite Zeile um.',
        fix: 'Das Werkzeug prüft den Platz und behält die alte Schrift für Text, der nicht mehr passen würde, und listet ihn auf.',
      },
      {
        problem: 'Hindi- oder arabischer Text sieht falsch aus.',
        fix: 'Andere Schriftsysteme erhalten eine passende Schrift. Prüfen Sie die Wahl vor dem Korrigieren.',
      },
    ],
    faq: [
      {
        q: 'Welche Schriften werden geändert?',
        a: 'Überschriften erhalten eine Überschriftenschrift, Text eine Textschrift, über das Design. Code-, Symbol- und Icon-Schriften bleiben.',
      },
      {
        q: 'Bleibt die Präsentation bearbeitbar?',
        a: 'Ja. Sie erhalten eine normale .pptx-Datei, das Original wird nie verändert.',
      },
      {
        q: 'Brauche ich einen Pass?',
        a: 'Fix fonts ist kostenlos, ohne Anmeldung. Ein Premium- oder Max-Pass ergänzt eine KI-Prüfung zu den Regeln.',
      },
    ],
    qa: [
      {
        q: 'Warum hat meine PowerPoint so viele verschiedene Schriftarten?',
        a: 'Schriften sammeln sich an, wenn Folien zwischen Präsentationen eingefügt werden, denn jede bringt ihre eigenen Schriftnamen mit. Exporte aus anderen Programmen fügen manchmal Namen mit Stil wie Bold hinzu. Nach einigen Runden enthält eine Präsentation sechs oder sieben Schriften, die niemand gewählt hat.',
      },
    ],
    related: ['make-powerpoint-look-professional', 'translate-powerpoint', 'compress-pptx-file'],
  },
  {
    slug: 'make-powerpoint-look-professional',
    lang: 'de',
    group: 'fix',
    title: 'PowerPoint professionell gestalten mit einem Klick',
    description:
      'Schriften, Textgrößen, Farben, Ausrichtung, verzerrte Bilder und Foliennummern in einem Durchgang korrigieren, mit Bericht über jede Änderung.',
    tool: 'make-it-professional',
    cta: 'Präsentation professionell machen',
    answer:
      'Um eine PowerPoint professionell zu gestalten, ziehen Sie sie in Make it professional und klicken auf den Knopf. Das Werkzeug führt geprüfte Schritte aus (Schriften, Größen, Farben, Ausrichtung, Bilder, leere Platzhalter, Foliennummern) und liefert eine bearbeitbare Datei mit Bericht.',
    why: [
      'Eine Präsentation wirkt vor allem wegen kleiner Unstimmigkeiten unprofessionell: verschiedene Schriften, springende Größen, fast gleiche Farben, fast ausgerichtete Kästen. Einzeln sind sie leicht zu übersehen und mühsam zu beheben.',
      'Jeder Schritt wird mit Ihrem Original verglichen. Ein fehlgeschlagener Schritt wird übersprungen und gemeldet, und eine Änderung, die Text überlaufen ließe, wird nie angewendet.',
    ],
    steps: [
      'Öffnen Sie Make it professional und ziehen Sie Ihre .pptx-Datei hinein.',
      'Klicken Sie auf Make it professional.',
      'Lesen Sie den Bericht in drei Gruppen: Fixed, Kept on purpose, Left for review.',
      'Öffnen Sie Details, um einen Schritt genauer zu verstehen.',
      'Laden Sie die Präsentation herunter. Ihre Originaldatei wird nie verändert.',
    ],
    problems: [
      {
        problem: 'Formen liegen außerhalb der Folie.',
        fix: 'Sie werden aufgelistet, aber nie verschoben, weil eine Form außerhalb Absicht sein kann.',
      },
      {
        problem: 'Zwei Textfelder überlappen sich.',
        fix: 'Überlappungen werden aufgelistet, damit Sie entscheiden.',
      },
      {
        problem: 'Ich will nur eine Sache korrigieren.',
        fix: 'Nutzen Sie die einzelnen Werkzeuge: Fix fonts, Font sizes, Stretched images.',
      },
    ],
    faq: [
      {
        q: 'Was korrigiert das Werkzeug?',
        a: 'In dieser Reihenfolge: Schriften, Schriftgrößen, Farben ins Design übernommen, Ausrichtung und Abstände, verzerrte Bilder, leere Platzhalter und Foliennummern, wenn manche Folien schon welche haben.',
      },
      {
        q: 'Was bedeutet Left for review?',
        a: 'Das, was Regeln nicht sicher entscheiden können, etwa eine Farbe, die ein gewollter Akzent sein kann. Es bleibt unverändert und wird aufgelistet.',
      },
      {
        q: 'Brauche ich einen Pass?',
        a: 'Make it professional ist im Premium-Pass enthalten. Die Dateiwerkzeuge und der Quality scan sind kostenlos.',
      },
    ],
    qa: [
      {
        q: 'Wie lasse ich eine PowerPoint-Präsentation professioneller aussehen?',
        a: 'Machen Sie die kleinen Dinge einheitlich: eine Überschriftenschrift und eine Textschrift, gleichmäßige Größen, Designfarben, ausgerichtete Formen, unverzerrte Bilder. Make it professional wendet diese Korrekturen in einem Durchgang an, prüft jede gegen das Original und listet auf, was es Ihrer Entscheidung überlässt.',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'translate-powerpoint',
    pair: 'translate',
    lang: 'de',
    group: 'ai',
    title: 'PowerPoint übersetzen und die Formatierung behalten',
    description:
      'PowerPoint ins Deutsche, Englische, Hindi, Arabische, Chinesische, Japanische, Französische, Spanische, Portugiesische oder Italienische übersetzen, Layout bleibt erhalten.',
    tool: 'translate',
    cta: 'Präsentation übersetzen',
    answer:
      'Um eine PowerPoint zu übersetzen, öffnen Sie das Werkzeug Translate, ziehen die Präsentation hinein, wählen die Sprache und laden die übersetzte Kopie herunter. Folientext, Notizen und Alternativtexte werden übersetzt, und die Felder behalten Größe und Position.',
    why: [
      'Text in einen Übersetzer zu kopieren und zurückzukleben dauert lange und zerstört die Formatierung. Das Übersetzen in der Datei erhält Fettdruck, Aufzählungen, Farben und die Position jedes Feldes.',
      'Sprachen sind unterschiedlich lang. Längerer Text wird verkleinert, nie unter 60 Prozent seiner Größe. Ein Feld, das mehr bräuchte, bleibt in der Ausgangssprache und wird aufgelistet.',
    ],
    steps: [
      'Öffnen Sie das Werkzeug Translate und ziehen Sie Ihre .pptx-Datei hinein.',
      'Wählen Sie die Sprache: English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese oder Italian.',
      'Klicken Sie auf Translate. Lange Präsentationen werden in kleinen Paketen gesendet, das kann etwas dauern.',
      'Unter Details steht jede Übersetzung vorher und nachher. Entfernen Sie das Häkchen bei unerwünschten.',
      'Laden Sie die Präsentation herunter und lassen Sie sie von jemandem lesen, der die Sprache spricht.',
    ],
    problems: [
      {
        problem: 'Manche Felder sind in der Ausgangssprache geblieben.',
        fix: 'Text, der nach der Übersetzung nicht mehr passt, bleibt unverändert und wird aufgelistet. Vergrößern Sie das Feld oder kürzen Sie den Text und starten Sie erneut.',
      },
      {
        problem: 'Zahlen oder Namen wirken anders.',
        fix: 'Zahlen, Daten, Beträge und Webadressen werden automatisch geprüft. Eine Übersetzung, die eines davon ändert, wird abgelehnt.',
      },
      {
        problem: 'Arabischer Text läuft in die falsche Richtung.',
        fix: 'Arabisch wird von rechts nach links gesetzt. Prüfen Sie Aufzählungen und Tabellen.',
      },
    ],
    faq: [
      {
        q: 'Wird meine Datei hochgeladen?',
        a: 'Nein. Die Datei bleibt auf Ihrem Gerät. Nur der zu übersetzende Text wird an unsere KI gesendet. Wir speichern ihn nicht, aber die kostenlosen KI-Modelle, die wir zuerst nutzen, können behalten, was sie erhalten.',
      },
      {
        q: 'Welche Sprachen gibt es?',
        a: 'English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese und Italian.',
      },
      {
        q: 'Brauche ich einen Pass?',
        a: 'Translate ist im Max-Pass enthalten, gültig für einen Tag, einen Monat oder ein Jahr, ohne Anmeldung.',
      },
    ],
    qa: [
      {
        q: 'Wie kann ich eine PPTX übersetzen und die Formatierung behalten?',
        a: 'Übersetzen Sie in der Datei, statt den Text woanders zu bearbeiten. Das Werkzeug Translate ersetzt den Text Absatz für Absatz, sodass Fettdruck, Aufzählungen, Farben und Feldpositionen erhalten bleiben. Länger gewordener Text wird verkleinert, aber nicht unter 60 Prozent seiner Größe.',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'make-powerpoint-look-professional', 'pdf-to-powerpoint'],
  },
  {
    slug: 'remove-metadata-from-powerpoint',
    lang: 'de',
    group: 'file',
    title: 'Metadaten, Kommentare und ausgeblendete Folien aus PowerPoint entfernen',
    description:
      'Kommentare, Autorennamen, Notizen, ausgeblendete Folien und Makros vor dem Teilen aus einer PowerPoint entfernen. Kostenlos im Browser, gegen das Original geprüft.',
    tool: 'clean-file',
    cta: 'Präsentation bereinigen',
    answer:
      'Um Metadaten aus einer PowerPoint zu entfernen, öffnen Sie das Werkzeug Clean file, ziehen die .pptx hinein, haken an, was verschwinden soll, und laden die saubere Kopie herunter. Es kann Notizen, Kommentare, Autor- und Firmenangaben, ausgeblendete Folien und Makros entfernen.',
    why: [
      'Eine Präsentation enthält mehr als die sichtbaren Folien: Autorenname, Firma, Prüfkommentare, Sprechernotizen, ausgeblendete Folien, ein gespeichertes Vorschaubild. Vor dem Versand an Kunden sollten Sie entscheiden, was mitreisen soll.',
      'PowerPoint hat dafür den Befehl Dokument prüfen unter Datei und Informationen. Clean file erledigt das im Browser und vergleicht jede Folie mit dem Original.',
    ],
    steps: [
      'Öffnen Sie das Werkzeug Clean file und ziehen Sie Ihre .pptx-Datei hinein.',
      'Haken Sie an, was entfernt werden soll: Notizen, Kommentare, Autor- und Firmenangaben, benutzerdefinierte Eigenschaften, ausgeblendete Folien, Hyperlinks, Makros.',
      'Klicken Sie auf Clean. Ungenutzte Layouts und Bilder werden immer entfernt.',
      'Lesen Sie den Bericht und laden Sie die saubere Kopie herunter.',
      'Öffnen Sie sie in PowerPoint und prüfen Sie Datei und Informationen.',
    ],
    problems: [
      {
        problem: 'Ich habe Hyperlinks entfernt, die ich brauchte.',
        fix: 'Links werden nur entfernt, wenn das Feld angehakt ist. Starten Sie erneut ohne Haken.',
      },
      {
        problem: 'Die Datei ist eine .pptm mit Makros.',
        fix: 'Mit angehaktem Feld für Makros werden sie entfernt und Sie erhalten eine normale .pptx.',
      },
      {
        problem: 'Im Text steht noch ein Name.',
        fix: 'Die Bereinigung liest den Text der Folien nicht. Suchen Sie vor dem Teilen selbst nach Namen.',
      },
    ],
    faq: [
      {
        q: 'Sehen meine Folien danach anders aus?',
        a: 'Nein. Jede Folie behält Text, Bilder und Design, und jede wird vor dem Download mit dem Original verglichen.',
      },
      {
        q: 'Wird das Original verändert?',
        a: 'Nein. Sie erhalten eine neue Datei.',
      },
      {
        q: 'Wird meine Datei hochgeladen?',
        a: 'Nein. Clean file läuft in Ihrem Browser.',
      },
    ],
    qa: [
      {
        q: 'Wie entferne ich den Autorennamen aus einer PPTX-Datei?',
        a: 'Nutzen Sie das Werkzeug Clean file und haken Sie die Autor- und Firmenangaben an. Es entfernt Autor, Firma und benutzerdefinierte Eigenschaften aus der Datei und liefert eine saubere Kopie, ohne dass sich die Folien ändern. Auch der PowerPoint-Befehl Dokument prüfen unter Datei und Informationen leistet das.',
      },
    ],
    related: ['compress-pptx-file', 'split-powerpoint-presentation', 'merge-ppt-files'],
  },
];
