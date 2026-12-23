import type { Guide } from './types';

/** Guides en français, écrits pour les recherches françaises (pas une traduction mot à mot). */
export const FR_GUIDES: readonly Guide[] = [
  {
    slug: 'compress-pptx-file',
    lang: 'fr',
    group: 'file',
    title: 'Comment compresser un PowerPoint sans perdre en qualité',
    description:
      'Compressez un fichier PowerPoint (PPTX) dans votre navigateur : les images sont réduites à la taille affichée, les doublons stockés une seule fois. Gratuit, sans inscription.',
    tool: 'compress',
    cta: 'Compresser ma présentation',
    answer:
      'Pour compresser un PowerPoint, ouvrez l’outil Compress, déposez votre fichier .pptx, choisissez un niveau et téléchargez la copie plus légère. Les images sont réduites à la taille où elles s’affichent sur la diapositive, et vos diapositives ne sont pas modifiées.',
    why: [
      'Presque tout le poids d’un fichier PowerPoint vient des images. Une photo prise avec un téléphone peut faire plusieurs milliers de pixels de large alors que la diapositive l’affiche bien plus petite.',
      'L’outil fonctionne dans votre navigateur : la présentation n’est pas envoyée sur un serveur. Votre fichier d’origine n’est jamais modifié, vous obtenez une nouvelle copie.',
    ],
    steps: [
      'Ouvrez l’outil Compress et déposez votre fichier .pptx sur la page.',
      'Choisissez un niveau : Balanced (recommandé), Smallest file pour l’e-mail ou Best quality pour l’impression.',
      'Cliquez sur Compress et lisez le rapport : images réduites, doublons fusionnés, espace gagné.',
      'Téléchargez le nouveau fichier et ouvrez-le dans PowerPoint pour vérifier quelques diapositives.',
      'Gardez l’original jusqu’à ce que le résultat vous convienne.',
    ],
    problems: [
      {
        problem: 'Le fichier n’a presque pas rétréci.',
        fix: 'L’audio et la vidéo sont conservés tels quels et signalés dans le rapport. Raccourcissez la vidéo ou utilisez un lien.',
      },
      {
        problem: 'Une image paraît moins nette.',
        fix: 'Essayez le niveau Best quality. Les images avec transparence restent en PNG.',
      },
      {
        problem: 'Le fichier reste trop lourd pour un e-mail.',
        fix: 'Divisez-le en deux avec l’outil Split, ou partagez un lien vers une copie en ligne.',
      },
    ],
    faq: [
      {
        q: 'Mon fichier est-il envoyé sur un serveur ?',
        a: 'Non. Compress fonctionne dans votre navigateur. Le fichier reste sur votre appareil et rien n’est stocké.',
      },
      {
        q: 'Mes diapositives vont-elles changer ?',
        a: 'Seules les images contenues dans le fichier sont redimensionnées. Texte, mise en page et design restent identiques.',
      },
      {
        q: 'Est-ce gratuit ?',
        a: 'Oui. Compress est gratuit, sans inscription et sans filigrane.',
      },
    ],
    qa: [
      {
        q: 'Comment réduire la taille d’un fichier PowerPoint ?',
        a: 'Réduisez les images à la taille où elles s’affichent. L’outil Compress le fait à 150 pixels par pouce en mode Balanced, garde les images transparentes en PNG et ne stocke qu’une fois les images identiques. Les diapositives restent les mêmes à l’écran et au vidéoprojecteur, mais le fichier est nettement plus léger.',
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
    lang: 'fr',
    group: 'file',
    title: 'Fusionner des fichiers PowerPoint en un seul (gratuit, en ligne)',
    description:
      'Fusionnez plusieurs fichiers PPTX en une seule présentation en gardant le design de chacun. Choisissez l’ordre, une section par fichier. Gratuit, dans votre navigateur.',
    tool: 'merge',
    cta: 'Fusionner mes fichiers',
    answer:
      'Pour fusionner des fichiers PowerPoint, ouvrez l’outil Merge, déposez de 2 à 20 fichiers .pptx, placez-les dans l’ordre voulu et téléchargez la présentation combinée. Chaque fichier garde ses mises en page, son thème, ses images et ses notes.',
    why: [
      'Le copier-coller entre présentations change souvent polices et couleurs, car la diapositive adopte le design de la présentation d’arrivée. La fusion conserve au contraire le design de chaque fichier et crée une section par fichier.',
      'PowerPoint propose aussi la commande Réutiliser les diapositives, pratique pour un fichier à la fois. Merge est plus rapide quand il y a beaucoup de fichiers.',
    ],
    steps: [
      'Ouvrez l’outil Merge et déposez tous vos fichiers .pptx.',
      'Glissez les fichiers dans l’ordre voulu, ou utilisez les flèches. Le premier fichier fixe la taille des diapositives.',
      'Cliquez sur Merge : chaque fichier devient une section portant son nom.',
      'Lisez le rapport, qui signale par exemple les macros retirées.',
      'Téléchargez la présentation fusionnée et parcourez-la dans PowerPoint.',
    ],
    problems: [
      {
        problem: 'Les fichiers n’ont pas le même format (4:3 et 16:9).',
        fix: 'Le premier fichier fixe la taille. Convertissez d’abord le fichier différent avec l’outil 4:3 vers 16:9.',
      },
      {
        problem: 'Je veux une seule apparence après la fusion.',
        fix: 'Lancez Make it professional sur la présentation fusionnée pour uniformiser polices, tailles et couleurs.',
      },
      {
        problem: 'J’ai plus de 20 fichiers.',
        fix: 'Fusionnez par groupes, puis fusionnez les résultats.',
      },
    ],
    faq: [
      {
        q: 'Combien de fichiers puis-je fusionner ?',
        a: 'De 2 à 20 fichiers à la fois.',
      },
      {
        q: 'Que deviennent les macros ?',
        a: 'Elles sont retirées et le résultat est un .pptx normal. Le rapport indique quels fichiers en avaient.',
      },
      {
        q: 'Mes fichiers sont-ils envoyés sur un serveur ?',
        a: 'Non. La fusion se fait dans votre navigateur, les fichiers restent sur votre appareil.',
      },
    ],
    qa: [
      {
        q: 'Peut-on fusionner deux PowerPoint en gardant la mise en forme ?',
        a: 'Oui. L’outil Merge conserve pour chaque fichier ses mises en page, son thème, ses images, ses graphiques et ses notes, donc chaque diapositive reste telle qu’elle était. C’est la différence avec le copier-coller, où la diapositive prend souvent la mise en forme de la présentation de destination.',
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
    lang: 'fr',
    group: 'file',
    title: 'Comment diviser un PowerPoint en plusieurs fichiers',
    description:
      'Divisez une présentation PowerPoint par plages de diapositives, par sections ou en un fichier par diapositive. Design et notes conservés. Gratuit, dans le navigateur.',
    tool: 'split',
    cta: 'Diviser ma présentation',
    answer:
      'Pour diviser un PowerPoint, ouvrez l’outil Split, déposez votre .pptx et choisissez comment découper : toutes les N diapositives, par plages, par sections ou une diapositive par fichier. Chaque nouveau fichier garde le design, les images et les notes de ses diapositives.',
    why: [
      'À la main, il faut enregistrer plusieurs copies et supprimer des diapositives dans chacune, ce qui est long et source d’erreurs. Les mises en page et images inutilisées restent aussi dans chaque copie.',
      'L’outil Split laisse de côté ce que les diapositives d’un fichier n’utilisent pas, pour que chaque partie reste légère.',
    ],
    steps: [
      'Ouvrez l’outil Split et déposez votre fichier .pptx.',
      'Choisissez le découpage : toutes les N diapositives, plages comme 1-5 et 6-12, sections ou un fichier par diapositive.',
      'Cliquez sur Split et vérifiez la liste des fichiers.',
      'Téléchargez : un fichier arrive en .pptx, plusieurs fichiers arrivent dans un ZIP.',
      'Ouvrez un des fichiers dans PowerPoint pour vérifier le design.',
    ],
    problems: [
      {
        problem: 'L’option par sections n’apparaît pas.',
        fix: 'Votre présentation n’a pas de sections. Ajoutez-en dans PowerPoint ou découpez par plages.',
      },
      {
        problem: 'Des liens entre diapositives ne fonctionnent plus.',
        fix: 'Les liens vers une diapositive qui se retrouve dans un autre fichier ne marchent pas. Gardez ces diapositives ensemble.',
      },
      {
        problem: 'Les fichiers restent lourds.',
        fix: 'Passez les parties riches en images dans l’outil Compress.',
      },
    ],
    faq: [
      {
        q: 'Les nouveaux fichiers gardent-ils le design ?',
        a: 'Oui. Chaque fichier garde les mises en page, le thème, les images et les notes de ses diapositives.',
      },
      {
        q: 'Peut-on diviser par sections ?',
        a: 'Oui, si la présentation a des sections. Chaque section devient un fichier portant son nom.',
      },
      {
        q: 'Comment récupérer les fichiers ?',
        a: 'Un seul fichier se télécharge en .pptx, plusieurs fichiers se téléchargent ensemble dans un ZIP.',
      },
    ],
    qa: [
      {
        q: 'Comment enregistrer chaque diapositive dans un fichier séparé ?',
        a: 'Choisissez l’option un fichier par diapositive dans l’outil Split. Chaque diapositive devient son propre .pptx avec sa mise en page, son thème, ses images et ses notes, et tous les fichiers arrivent dans un seul ZIP, nommés dans l’ordre des diapositives.',
      },
    ],
    related: ['merge-ppt-files', 'compress-pptx-file', 'pdf-to-powerpoint'],
  },
  {
    slug: 'pdf-to-powerpoint',
    lang: 'fr',
    group: 'file',
    title: 'Convertir un PDF en PowerPoint en ligne gratuitement',
    description:
      'Transformez chaque page d’un PDF en diapositive PowerPoint, dans votre navigateur. Les pages ressemblent au PDF et leur texte va dans les notes. Gratuit, sans inscription.',
    tool: 'pdf-to-ppt',
    cta: 'Convertir mon PDF',
    answer:
      'Pour convertir un PDF en PowerPoint, ouvrez l’outil PDF to PPT, déposez votre PDF et téléchargez un .pptx avec une diapositive par page. Chaque page est une image nette, donc fidèle au PDF, et le texte de la page est placé dans les notes du présentateur.',
    why: [
      'Le mode image est la façon la plus sûre de faire entrer un PDF dans une présentation sans casser la mise en page. En contrepartie, le texte de la diapositive fait partie de l’image et ne peut pas y être modifié.',
      'Des diapositives modifiables demanderaient de la reconnaissance de texte (OCR), prévue plus tard. Pour l’instant, le texte est dans les notes, prêt à copier.',
    ],
    steps: [
      'Ouvrez l’outil PDF to PPT et déposez votre PDF.',
      'La taille des diapositives et la qualité d’image se règlent sous More options si besoin.',
      'Cliquez sur Convert et attendez le rendu des pages.',
      'Vérifiez : une diapositive par page, dans le même ordre.',
      'Téléchargez le .pptx. Pour changer un texte, copiez-le depuis les notes.',
    ],
    problems: [
      {
        problem: 'Le PDF dépasse 300 pages.',
        fix: 'Divisez d’abord le PDF. La limite est de 300 pages (100 sur téléphone ou appareil peu puissant).',
      },
      {
        problem: 'Le PDF est protégé par un mot de passe.',
        fix: 'Enregistrez d’abord une copie sans mot de passe, puis convertissez-la.',
      },
      {
        problem: 'Je ne peux pas modifier le texte sur la diapositive.',
        fix: 'C’est une image. Copiez le texte depuis les notes du présentateur.',
      },
    ],
    faq: [
      {
        q: 'Le texte des diapositives est-il modifiable ?',
        a: 'Non. Chaque page devient une image sur sa diapositive. Le texte de la page est dans les notes.',
      },
      {
        q: 'Mon PDF est-il envoyé sur un serveur ?',
        a: 'Non. La conversion se fait dans votre navigateur et le fichier reste sur votre appareil.',
      },
      {
        q: 'Combien de pages peut-on convertir ?',
        a: 'Jusqu’à 300 pages par PDF, ou 100 sur les appareils peu puissants.',
      },
    ],
    qa: [
      {
        q: 'Comment convertir un PDF en PPT gratuitement ?',
        a: 'Ouvrez l’outil gratuit PDF to PPT, déposez le PDF et cliquez sur Convert. Vous obtenez un .pptx avec une diapositive par page, dans l’ordre. Aucune inscription n’est nécessaire, aucun filigrane n’est ajouté et le fichier n’est pas envoyé sur un serveur.',
      },
    ],
    related: ['compress-pptx-file', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'fix-fonts-in-powerpoint',
    lang: 'fr',
    group: 'fix',
    title: 'Comment changer toutes les polices dans PowerPoint',
    description:
      'Une seule police de titre et une seule police de texte sur toutes les diapositives. Corrigez les polices mélangées d’un PowerPoint en une passe. Fonctionne dans le navigateur.',
    tool: 'fix-fonts',
    cta: 'Corriger les polices',
    answer:
      'Pour changer toutes les polices d’un PowerPoint, déposez la présentation dans l’outil Fix fonts, vérifiez la police de titre et la police de texte choisies à partir de votre fichier, puis téléchargez la copie corrigée. Les polices passent par le thème, donc le nouveau texte suit aussi.',
    why: [
      'Les polices se mélangent surtout quand on colle des diapositives d’autres présentations : chacune apporte ses propres noms de police. Après quelques copier-coller, une présentation peut en contenir six ou sept.',
      'La fonction Remplacer les polices de PowerPoint traite une police à la fois. L’outil regarde toute la présentation et laisse volontairement intactes les polices de code, de symboles et d’icônes.',
    ],
    steps: [
      'Ouvrez l’outil Fix fonts et déposez votre fichier .pptx.',
      'Regardez la police de titre et de texte proposées. Modifiez-les sous More options si vous préférez un autre duo.',
      'Cliquez sur Fix fonts.',
      'Lisez Details : ce qui a changé, ce qui a été gardé volontairement, ce qui reste à vérifier.',
      'Téléchargez la présentation et contrôlez quelques diapositives dans PowerPoint.',
    ],
    problems: [
      {
        problem: 'Un texte garde une police différente.',
        fix: 'Les polices de code, de symboles et d’icônes, le WordArt et les champs sont conservés volontairement.',
      },
      {
        problem: 'Un titre passe sur deux lignes.',
        fix: 'L’outil vérifie la place disponible et garde l’ancienne police pour le texte qui ne tiendrait plus, puis le signale.',
      },
      {
        problem: 'Le texte hindi ou arabe s’affiche mal.',
        fix: 'Les autres écritures reçoivent une police adaptée. Vérifiez le choix avant de corriger.',
      },
    ],
    faq: [
      {
        q: 'Quelles polices sont modifiées ?',
        a: 'Les titres reçoivent une police de titre, le texte une police de texte, via le thème. Les polices de code, de symboles et d’icônes sont conservées.',
      },
      {
        q: 'La présentation reste-t-elle modifiable ?',
        a: 'Oui. Vous obtenez un .pptx normal et l’original n’est jamais modifié.',
      },
      {
        q: 'Faut-il un pass ?',
        a: 'Fix fonts est gratuit, sans inscription. Un pass Premium ou Max ajoute une vérification par IA en plus des règles.',
      },
    ],
    qa: [
      {
        q: 'Pourquoi mon PowerPoint contient-il autant de polices différentes ?',
        a: 'Les polices s’accumulent quand on colle des diapositives entre présentations, car chacune apporte ses propres noms de police. Les exports d’autres outils ajoutent parfois des noms qui incluent un style, comme Bold. Après quelques tours, une présentation peut contenir six ou sept polices que personne n’a choisies.',
      },
    ],
    related: ['make-powerpoint-look-professional', 'translate-powerpoint', 'compress-pptx-file'],
  },
  {
    slug: 'make-powerpoint-look-professional',
    lang: 'fr',
    group: 'fix',
    title: 'Comment rendre un PowerPoint professionnel en un clic',
    description:
      'Polices, tailles de texte, couleurs, alignement, images déformées et numéros de diapositive corrigés en une passe, avec un rapport de chaque changement.',
    tool: 'make-it-professional',
    cta: 'Rendre ma présentation professionnelle',
    answer:
      'Pour rendre un PowerPoint professionnel, déposez-le dans Make it professional et cliquez sur le bouton. L’outil enchaîne des étapes vérifiées (polices, tailles, couleurs, alignement, images, espaces réservés vides, numéros) et vous rend un fichier modifiable avec un rapport.',
    why: [
      'Une présentation paraît peu soignée surtout à cause de petites incohérences : polices différentes, tailles qui sautent, couleurs presque identiques, cadres presque alignés. Chacune est facile à rater et pénible à corriger une par une.',
      'Chaque étape est vérifiée par rapport à votre original. Une étape qui échoue est ignorée et signalée, et un changement qui ferait déborder un texte n’est jamais appliqué.',
    ],
    steps: [
      'Ouvrez Make it professional et déposez votre fichier .pptx.',
      'Cliquez sur Make it professional.',
      'Lisez le rapport en trois groupes : Fixed, Kept on purpose, Left for review.',
      'Ouvrez Details pour comprendre une étape précise.',
      'Téléchargez la présentation. Votre fichier d’origine n’est jamais modifié.',
    ],
    problems: [
      {
        problem: 'Des formes sortent de la diapositive.',
        fix: 'Elles sont listées mais jamais déplacées, car une forme hors diapositive peut être voulue.',
      },
      {
        problem: 'Deux zones de texte se chevauchent.',
        fix: 'Les chevauchements sont listés pour que vous décidiez.',
      },
      {
        problem: 'Je ne veux corriger qu’une seule chose.',
        fix: 'Utilisez les outils séparés : Fix fonts, Font sizes, Stretched images.',
      },
    ],
    faq: [
      {
        q: 'Que corrige l’outil ?',
        a: 'Dans l’ordre : polices, tailles, couleurs ramenées au thème, alignement et espacement, images déformées, espaces réservés vides et numéros de diapositive si certaines en ont déjà.',
      },
      {
        q: 'Que signifie Left for review ?',
        a: 'Ce que les règles ne peuvent pas décider sans risque, par exemple une couleur qui est peut-être un accent voulu. Ces éléments restent inchangés et sont listés.',
      },
      {
        q: 'Faut-il un pass ?',
        a: 'Make it professional est inclus avec un pass Premium. Les outils de fichiers et le Quality scan sont gratuits.',
      },
    ],
    qa: [
      {
        q: 'Comment donner un aspect professionnel à une présentation PowerPoint ?',
        a: 'Rendez les petites choses cohérentes : une police de titre et une police de texte, des tailles régulières, les couleurs du thème, des formes alignées, des images non déformées. Make it professional applique ces corrections en une passe, vérifie chacune par rapport à l’original et liste ce qu’il a laissé à votre décision.',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'translate-powerpoint',
    pair: 'translate',
    lang: 'fr',
    group: 'ai',
    title: 'Comment traduire un PowerPoint en gardant la mise en forme',
    description:
      'Traduisez un PowerPoint en français, anglais, hindi, arabe, chinois, japonais, espagnol, allemand, portugais ou italien, mise en page conservée. Relisez chaque ligne avant de télécharger.',
    tool: 'translate',
    cta: 'Traduire ma présentation',
    answer:
      'Pour traduire un PowerPoint, ouvrez l’outil Translate, déposez la présentation, choisissez la langue et téléchargez la copie traduite. Le texte des diapositives, les notes et les textes alternatifs sont traduits, et les cadres gardent leur taille et leur place.',
    why: [
      'Copier le texte dans un traducteur puis le recoller est long et fait perdre la mise en forme. Traduire dans le fichier conserve les gras, les puces, les couleurs et la position de chaque cadre.',
      'Les langues n’ont pas la même longueur. Un texte plus long est réduit pour tenir, jamais sous 60 % de sa taille. Un cadre qui en demanderait plus reste dans la langue d’origine et est signalé.',
    ],
    steps: [
      'Ouvrez l’outil Translate et déposez votre fichier .pptx.',
      'Choisissez la langue : English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese ou Italian.',
      'Cliquez sur Translate. Les longues présentations sont envoyées par petits lots, cela peut prendre un moment.',
      'Dans Details, chaque traduction est listée avant et après. Décochez celles dont vous ne voulez pas.',
      'Téléchargez la présentation et faites-la relire par une personne qui parle la langue.',
    ],
    problems: [
      {
        problem: 'Certains cadres sont restés dans la langue d’origine.',
        fix: 'Le texte qui ne tiendrait plus après traduction reste tel quel et est listé. Agrandissez le cadre ou raccourcissez le texte, puis relancez.',
      },
      {
        problem: 'Des chiffres ou des noms semblent différents.',
        fix: 'Nombres, dates, montants et adresses web sont vérifiés automatiquement. Une traduction qui en change un est refusée.',
      },
      {
        problem: 'Le texte arabe va dans le mauvais sens.',
        fix: 'L’arabe est écrit de droite à gauche. Vérifiez les puces et les tableaux.',
      },
    ],
    faq: [
      {
        q: 'Mon fichier est-il envoyé sur un serveur ?',
        a: 'Non. Le fichier reste sur votre appareil. Seul le texte à traduire est envoyé à notre IA. Nous ne le stockons pas, mais les modèles d’IA gratuits que nous utilisons d’abord peuvent conserver ce qu’ils reçoivent.',
      },
      {
        q: 'Quelles langues sont disponibles ?',
        a: 'English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese et Italian.',
      },
      {
        q: 'Faut-il un pass ?',
        a: 'Translate est inclus avec un pass Max, valable un jour, un mois ou un an, sans inscription.',
      },
    ],
    qa: [
      {
        q: 'Comment traduire un PPTX en conservant la mise en forme ?',
        a: 'Traduisez dans le fichier plutôt que de copier le texte ailleurs. L’outil Translate remplace le texte paragraphe par paragraphe, donc gras, puces, couleurs et positions des cadres restent en place. Un texte devenu plus long est réduit sans descendre sous 60 % de sa taille.',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'make-powerpoint-look-professional', 'pdf-to-powerpoint'],
  },
  {
    slug: 'remove-metadata-from-powerpoint',
    lang: 'fr',
    group: 'file',
    title: 'Supprimer les métadonnées, commentaires et diapositives masquées',
    description:
      'Supprimez commentaires, nom de l’auteur, notes, diapositives masquées et macros d’un PowerPoint avant de le partager. Gratuit, dans le navigateur, vérifié par rapport à l’original.',
    tool: 'clean-file',
    cta: 'Nettoyer ma présentation',
    answer:
      'Pour supprimer les métadonnées d’un PowerPoint, ouvrez l’outil Clean file, déposez le .pptx, cochez ce qui doit disparaître et téléchargez la copie propre. Il peut retirer les notes, commentaires, nom de l’auteur et de l’entreprise, diapositives masquées et macros.',
    why: [
      'Une présentation contient plus que ce qu’on voit : nom de l’auteur, entreprise, commentaires de relecture, notes du présentateur, diapositives masquées, miniature enregistrée. Avant l’envoi à un client, il vaut mieux décider ce qui doit voyager avec le fichier.',
      'PowerPoint a sa propre commande Inspecter le document, sous Fichier puis Informations. Clean file le fait dans le navigateur et compare chaque diapositive à l’original.',
    ],
    steps: [
      'Ouvrez l’outil Clean file et déposez votre fichier .pptx.',
      'Cochez les éléments à retirer : notes, commentaires, détails de l’auteur et de l’entreprise, propriétés personnalisées, diapositives masquées, liens, macros.',
      'Cliquez sur Clean. Les mises en page et images inutilisées sont toujours retirées.',
      'Lisez le rapport puis téléchargez la copie propre.',
      'Ouvrez-la dans PowerPoint et vérifiez Fichier puis Informations.',
    ],
    problems: [
      {
        problem: 'J’ai retiré des liens dont j’avais besoin.',
        fix: 'Les liens ne sont retirés que si la case est cochée. Relancez avec la case décochée.',
      },
      {
        problem: 'Le fichier est un .pptm avec macros.',
        fix: 'Avec la case Macros cochée, elles sont retirées et vous obtenez un .pptx normal.',
      },
      {
        problem: 'Un nom apparaît encore dans le texte.',
        fix: 'Le nettoyage ne lit pas le texte des diapositives. Cherchez les noms dans les diapositives avant de partager.',
      },
    ],
    faq: [
      {
        q: 'Mes diapositives vont-elles changer ?',
        a: 'Non. Chaque diapositive garde son texte, ses images et son design, et chacune est comparée à l’original avant le téléchargement.',
      },
      {
        q: 'L’original est-il modifié ?',
        a: 'Non. Vous obtenez un nouveau fichier.',
      },
      {
        q: 'Mon fichier est-il envoyé sur un serveur ?',
        a: 'Non. Clean file fonctionne dans votre navigateur.',
      },
    ],
    qa: [
      {
        q: 'Comment supprimer le nom de l’auteur d’un fichier PPTX ?',
        a: 'Utilisez l’outil Clean file et cochez les détails de l’auteur et de l’entreprise. Il retire l’auteur, l’entreprise et les propriétés personnalisées du fichier et vous donne une copie propre, sans que les diapositives changent. La commande Inspecter le document de PowerPoint, sous Fichier puis Informations, fait aussi cela.',
      },
    ],
    related: ['compress-pptx-file', 'split-powerpoint-presentation', 'merge-ppt-files'],
  },
];
