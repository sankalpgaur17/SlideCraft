import type { Lang } from '@/content/langs';
import type { GuideGroup } from '@/content/guides';

/** Interface words of the guide, comparison and facts templates, per language. */
export interface Ui {
  home: string;
  guides: string;
  compare: string;
  facts: string;
  steps: string;
  why: string;
  problems: string;
  check: string;
  faq: string;
  related: string;
  tool: string;
  free: string;
  step: string;
  /** "Other languages" heading of the language links. */
  languages: string;
  /** Shown on translated pages: the tool itself is English for now. */
  toolEnglish: string;
  groups: Record<GuideGroup, string>;
  indexTitle: string;
  indexLead: string;
  indexDescription: string;
  indexEyebrow: string;
  glance: string;
  whenOther: string;
  whenUs: string;
  relatedHeading: string;
  compareIndexTitle: string;
  compareIndexLead: string;
  compareIndexDescription: string;
  compareNote: string;
  factsLink: string;
}

export const UI: Record<Lang, Ui> = {
  en: {
    home: 'Home',
    guides: 'Guides',
    compare: 'Compare',
    facts: 'Facts',
    steps: 'Steps',
    why: 'Before you start',
    problems: 'Common problems',
    check: 'Check the result',
    faq: 'Questions',
    related: 'Related guides',
    tool: 'The tool for this',
    free: 'Free, no sign-up',
    step: 'Step',
    languages: 'Other languages',
    toolEnglish: 'The tool itself is in English.',
    groups: { file: 'File tools', fix: 'Fix and check', ai: 'AI tools' },
    indexTitle: 'PowerPoint guides: fix, clean and rewrite decks',
    indexLead:
      'Short how-to guides for the PowerPoint problems people search for most, with free PPT tools for India and everywhere else. Each gives the answer first, then the steps, common problems and the tool that does it.',
    indexDescription:
      'Plain how-to guides for PowerPoint: compress, merge and split decks, fix fonts and stretched images, convert 4:3 to 16:9, translate, shorten text and more.',
    indexEyebrow: 'Guides',
    glance: 'At a glance',
    whenOther: 'When {x} fits',
    whenUs: 'When SlideDeck fits',
    relatedHeading: 'Related',
    compareIndexTitle: 'SlideDeck compared with other options',
    compareIndexLead:
      'What each option is for, where it is the better choice and where SlideDeck is.',
    compareIndexDescription:
      'Fair comparisons: fixing by hand, PowerPoint Designer, Canva, online file utilities, AI generators and chatbots, and when each is the right choice.',
    compareNote:
      'Other products change their features and prices. This page describes them in general terms and is not a review; check their own sites for the current details.',
    factsLink: 'SlideDeck facts: what it is, what it does, prices',
  },
  hi: {
    home: 'होम',
    guides: 'गाइड',
    compare: 'तुलना',
    facts: 'तथ्य',
    steps: 'चरण',
    why: 'शुरू करने से पहले',
    problems: 'आम समस्याएँ',
    check: 'नतीजा जाँचें',
    faq: 'सवाल और जवाब',
    related: 'और गाइड',
    tool: 'इसके लिए टूल',
    free: 'मुफ़्त, बिना साइन-अप',
    step: 'चरण',
    languages: 'दूसरी भाषाएँ',
    toolEnglish: 'टूल अभी अंग्रेज़ी में है।',
    groups: { file: 'फ़ाइल टूल', fix: 'ठीक करें और जाँचें', ai: 'AI टूल' },
    indexTitle: 'PowerPoint के लिए आसान गाइड',
    indexLead: 'PowerPoint फ़ाइलें छोटी करना, जोड़ना, ठीक करना और अनुवाद करना: सीधे जवाब और चरण।',
    indexDescription:
      'PowerPoint के लिए हिंदी गाइड: फ़ाइल छोटी करना, फ़ॉन्ट ठीक करना, PDF को PowerPoint में बदलना और डेक का अनुवाद करना।',
    indexEyebrow: 'गाइड',
    glance: '',
    whenOther: '',
    whenUs: '',
    relatedHeading: '',
    compareIndexTitle: '',
    compareIndexLead: '',
    compareIndexDescription: '',
    compareNote: '',
    factsLink: '',
  },
  fr: {
    home: 'Accueil',
    guides: 'Guides',
    compare: 'Comparatifs',
    facts: 'Faits',
    steps: 'Étapes',
    why: 'Avant de commencer',
    problems: 'Problèmes courants',
    check: 'Vérifier le résultat',
    faq: 'Questions fréquentes',
    related: 'Guides associés',
    tool: 'L’outil pour cela',
    free: 'Gratuit, sans inscription',
    step: 'Étape',
    languages: 'Autres langues',
    toolEnglish: 'L’outil lui-même est en anglais.',
    groups: { file: 'Outils de fichiers', fix: 'Corriger et vérifier', ai: 'Outils IA' },
    indexTitle: 'Guides PowerPoint : corriger, nettoyer et réécrire vos présentations',
    indexLead:
      'De courts guides pratiques pour les problèmes PowerPoint les plus recherchés. Chaque guide donne d’abord la réponse, puis les étapes, les problèmes courants et l’outil qui fait le travail.',
    indexDescription:
      'Guides PowerPoint en français : compresser, fusionner et diviser un fichier, corriger les polices, convertir un PDF, traduire un PowerPoint.',
    indexEyebrow: 'Guides',
    glance: 'En un coup d’œil',
    whenOther: 'Quand choisir {x}',
    whenUs: 'Quand choisir SlideDeck',
    relatedHeading: 'À lire aussi',
    compareIndexTitle: 'SlideDeck comparé aux autres solutions',
    compareIndexLead:
      'À quoi sert chaque option, quand elle est le meilleur choix et quand SlideDeck l’est.',
    compareIndexDescription:
      'Comparatifs honnêtes : corriger à la main, Canva et SlideDeck, et quand chaque solution convient le mieux.',
    compareNote:
      'Les autres produits évoluent. Cette page les décrit de façon générale et n’est pas un test : consultez leurs sites pour les détails actuels.',
    factsLink: 'Les faits sur SlideDeck : ce que c’est, ce qu’il fait, les prix',
  },
  de: {
    home: 'Startseite',
    guides: 'Ratgeber',
    compare: 'Vergleiche',
    facts: 'Fakten',
    steps: 'Schritte',
    why: 'Bevor Sie anfangen',
    problems: 'Häufige Probleme',
    check: 'Ergebnis prüfen',
    faq: 'Häufige Fragen',
    related: 'Weitere Ratgeber',
    tool: 'Das passende Werkzeug',
    free: 'Kostenlos, ohne Anmeldung',
    step: 'Schritt',
    languages: 'Andere Sprachen',
    toolEnglish: 'Das Werkzeug selbst ist auf Englisch.',
    groups: { file: 'Dateiwerkzeuge', fix: 'Korrigieren und prüfen', ai: 'KI-Werkzeuge' },
    indexTitle: 'PowerPoint-Ratgeber: Präsentationen korrigieren, bereinigen und umschreiben',
    indexLead:
      'Kurze Anleitungen zu den PowerPoint-Problemen, nach denen Menschen am häufigsten suchen. Jede Anleitung nennt zuerst die Antwort, dann die Schritte, häufige Probleme und das passende Werkzeug.',
    indexDescription:
      'PowerPoint-Ratgeber auf Deutsch: PowerPoint komprimieren, zusammenführen, teilen, Schriften korrigieren, PDF umwandeln und PowerPoint übersetzen.',
    indexEyebrow: 'Ratgeber',
    glance: 'Auf einen Blick',
    whenOther: 'Wann {x} passt',
    whenUs: 'Wann SlideDeck passt',
    relatedHeading: 'Verwandte Seiten',
    compareIndexTitle: 'SlideDeck im Vergleich mit anderen Möglichkeiten',
    compareIndexLead:
      'Wofür jede Möglichkeit gedacht ist, wann sie die bessere Wahl ist und wann SlideDeck es ist.',
    compareIndexDescription:
      'Faire Vergleiche: von Hand korrigieren, Canva und SlideDeck, und wann welche Lösung am besten passt.',
    compareNote:
      'Andere Produkte ändern ihre Funktionen und Preise. Diese Seite beschreibt sie allgemein und ist kein Test; aktuelle Angaben finden Sie auf deren Webseiten.',
    factsLink: 'Fakten zu SlideDeck: was es ist, was es kann, Preise',
  },
  es: {
    home: 'Inicio',
    guides: 'Guías',
    compare: 'Comparativas',
    facts: 'Datos',
    steps: 'Pasos',
    why: 'Antes de empezar',
    problems: 'Problemas frecuentes',
    check: 'Revisar el resultado',
    faq: 'Preguntas frecuentes',
    related: 'Guías relacionadas',
    tool: 'La herramienta para esto',
    free: 'Gratis, sin registro',
    step: 'Paso',
    languages: 'Otros idiomas',
    toolEnglish: 'La herramienta en sí está en inglés.',
    groups: {
      file: 'Herramientas de archivos',
      fix: 'Corregir y revisar',
      ai: 'Herramientas de IA',
    },
    indexTitle: 'Guías de PowerPoint: corregir, limpiar y reescribir presentaciones',
    indexLead:
      'Guías breves para los problemas de PowerPoint que más se buscan. Cada una da primero la respuesta, luego los pasos, los problemas frecuentes y la herramienta que lo hace.',
    indexDescription:
      'Guías de PowerPoint en español: comprimir, unir y dividir presentaciones, corregir fuentes, convertir PDF y traducir PowerPoint.',
    indexEyebrow: 'Guías',
    glance: 'De un vistazo',
    whenOther: 'Cuándo conviene {x}',
    whenUs: 'Cuándo conviene SlideDeck',
    relatedHeading: 'Relacionado',
    compareIndexTitle: 'SlideDeck comparado con otras opciones',
    compareIndexLead:
      'Para qué sirve cada opción, cuándo es mejor elegirla y cuándo conviene SlideDeck.',
    compareIndexDescription:
      'Comparativas honestas: corregir a mano, Canva y SlideDeck, y cuándo es mejor cada opción.',
    compareNote:
      'Otros productos cambian sus funciones y precios. Esta página los describe en general y no es una reseña; consulta sus sitios para ver los datos actuales.',
    factsLink: 'Datos de SlideDeck: qué es, qué hace, precios',
  },
  zh: {
    home: '首页',
    guides: '指南',
    compare: '对比',
    facts: '事实',
    steps: '步骤',
    why: '开始之前',
    problems: '常见问题',
    check: '检查结果',
    faq: '常见问答',
    related: '相关指南',
    tool: '对应的工具',
    free: '免费，无需注册',
    step: '步骤',
    languages: '其他语言',
    toolEnglish: '工具界面目前为英文。',
    groups: { file: '文件工具', fix: '修复与检查', ai: 'AI 工具' },
    indexTitle: 'PPT 指南：修复、清理和改写演示文稿',
    indexLead:
      '针对最常被搜索的 PowerPoint 问题的简短指南。每篇先给出答案，再给出步骤、常见问题和对应的工具。',
    indexDescription:
      'PowerPoint 中文指南：压缩 PPT、合并 PPT 文件、拆分 PPT、PDF 转 PPT、修复字体、PPT 翻译。',
    indexEyebrow: '指南',
    glance: '一览',
    whenOther: '适合选择{x}的情况',
    whenUs: '适合选择 SlideDeck 的情况',
    relatedHeading: '相关内容',
    compareIndexTitle: 'SlideDeck 与其他方式的对比',
    compareIndexLead: '每种方式适合做什么，什么时候它更合适，什么时候 SlideDeck 更合适。',
    compareIndexDescription: '客观对比：手动修复、Canva 与 SlideDeck，以及各自适合的场景。',
    compareNote: '其他产品的功能和价格会变化。本页只做一般性描述，不是评测；最新信息请查看其官网。',
    factsLink: 'SlideDeck 事实：它是什么、能做什么、价格',
  },
  ja: {
    home: 'ホーム',
    guides: 'ガイド',
    compare: '比較',
    facts: '基本情報',
    steps: '手順',
    why: '始める前に',
    problems: 'よくある問題',
    check: '結果の確認',
    faq: 'よくある質問',
    related: '関連ガイド',
    tool: '使うツール',
    free: '無料、登録不要',
    step: '手順',
    languages: '他の言語',
    toolEnglish: 'ツール自体は現在英語です。',
    groups: { file: 'ファイルツール', fix: '修正とチェック', ai: 'AIツール' },
    indexTitle: 'PowerPointガイド：資料の修正、整理、書き換え',
    indexLead:
      'よく検索されるPowerPointの悩みを短くまとめたガイドです。各ガイドは先に答えを示し、手順、よくある問題、使うツールの順に説明します。',
    indexDescription:
      'PowerPointの日本語ガイド：パワーポイントの圧縮、結合、分割、PDF変換、フォント修正、翻訳の方法。',
    indexEyebrow: 'ガイド',
    glance: '比較表',
    whenOther: '{x}が向いている場合',
    whenUs: 'SlideDeckが向いている場合',
    relatedHeading: '関連ページ',
    compareIndexTitle: 'SlideDeckと他の方法の比較',
    compareIndexLead: '各方法の用途、向いている場面、SlideDeckが向いている場面をまとめました。',
    compareIndexDescription:
      '公平な比較：手作業での修正、CanvaとSlideDeck、それぞれが向いている場面。',
    compareNote:
      '他社製品の機能や価格は変わります。このページは一般的な説明で、レビューではありません。最新情報は各公式サイトでご確認ください。',
    factsLink: 'SlideDeckの基本情報：概要、できること、料金',
  },
  it: {
    home: 'Home',
    guides: 'Guide',
    compare: 'Confronti',
    facts: 'Dati',
    steps: 'Passaggi',
    why: 'Prima di iniziare',
    problems: 'Problemi comuni',
    check: 'Controllare il risultato',
    faq: 'Domande frequenti',
    related: 'Guide correlate',
    tool: 'Lo strumento per questo',
    free: 'Gratis, senza registrazione',
    step: 'Passaggio',
    languages: 'Altre lingue',
    toolEnglish: 'Lo strumento in sé è in inglese.',
    groups: { file: 'Strumenti per i file', fix: 'Correggere e controllare', ai: 'Strumenti IA' },
    indexTitle: 'Guide PowerPoint: correggere, pulire e riscrivere le presentazioni',
    indexLead:
      'Guide brevi sui problemi di PowerPoint più cercati. Ogni guida dà prima la risposta, poi i passaggi, i problemi comuni e lo strumento che fa il lavoro.',
    indexDescription:
      'Guide PowerPoint in italiano: comprimere, unire e dividere file, correggere i font, convertire PDF e tradurre PowerPoint.',
    indexEyebrow: 'Guide',
    glance: 'In breve',
    whenOther: 'Quando conviene {x}',
    whenUs: 'Quando conviene SlideDeck',
    relatedHeading: 'Correlati',
    compareIndexTitle: 'SlideDeck a confronto con altre soluzioni',
    compareIndexLead:
      'A cosa serve ogni opzione, quando è la scelta migliore e quando lo è SlideDeck.',
    compareIndexDescription:
      'Confronti onesti: correggere a mano, Canva e SlideDeck, e quando conviene ciascuna soluzione.',
    compareNote:
      'Gli altri prodotti cambiano funzioni e prezzi. Questa pagina li descrive in modo generale e non è una recensione: controlla i loro siti per i dati attuali.',
    factsLink: 'I fatti su SlideDeck: cos’è, cosa fa, prezzi',
  },
};
