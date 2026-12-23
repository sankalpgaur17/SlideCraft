import type { Guide } from './types';

/** Guías en español, escritas para las búsquedas en español (no es una traducción palabra por palabra). */
export const ES_GUIDES: readonly Guide[] = [
  {
    slug: 'compress-pptx-file',
    lang: 'es',
    group: 'file',
    title: 'Cómo comprimir un PowerPoint sin perder calidad',
    description:
      'Comprime un archivo PowerPoint (PPTX) en tu navegador: las imágenes se reducen al tamaño que se muestran y los duplicados se guardan una sola vez. Gratis, sin registro.',
    tool: 'compress',
    cta: 'Comprimir mi presentación',
    answer:
      'Para comprimir un PowerPoint, abre la herramienta Compress, suelta tu archivo .pptx, elige un nivel y descarga la copia más ligera. Las imágenes se reducen al tamaño con que aparecen en la diapositiva y las diapositivas en sí no cambian.',
    why: [
      'Casi todo el peso de un archivo de PowerPoint son imágenes. Una foto hecha con el móvil puede tener miles de píxeles de ancho mientras la diapositiva la muestra mucho más pequeña.',
      'La herramienta funciona en tu navegador, así que la presentación no se sube a ningún servidor. Tu archivo original nunca se modifica: obtienes una copia nueva.',
    ],
    steps: [
      'Abre la herramienta Compress y suelta tu archivo .pptx en la página.',
      'Elige un nivel: Balanced (recomendado), Smallest file para el correo o Best quality para imprimir.',
      'Pulsa Compress y lee el informe: imágenes reducidas, duplicados unidos, espacio ahorrado.',
      'Descarga el archivo nuevo y revisa algunas diapositivas en PowerPoint.',
      'Guarda el original hasta que el resultado te convenza.',
    ],
    problems: [
      {
        problem: 'El archivo apenas ha reducido su tamaño.',
        fix: 'El audio y el vídeo se conservan tal cual y se indican en el informe. Acorta el vídeo o enlázalo.',
      },
      {
        problem: 'Una imagen se ve menos nítida.',
        fix: 'Prueba el nivel Best quality. Las imágenes con transparencia siguen siendo PNG.',
      },
      {
        problem: 'El archivo sigue siendo demasiado grande para el correo.',
        fix: 'Divídelo en dos con la herramienta Split o comparte un enlace a una copia en la nube.',
      },
    ],
    faq: [
      {
        q: '¿Se sube mi archivo a un servidor?',
        a: 'No. Compress funciona en tu navegador. El archivo se queda en tu dispositivo y no se guarda nada.',
      },
      {
        q: '¿Cambiarán mis diapositivas?',
        a: 'Solo cambia el tamaño de las imágenes dentro del archivo. El texto, el diseño y la maquetación siguen igual.',
      },
      {
        q: '¿Es gratis?',
        a: 'Sí. Compress es gratis, sin registro y sin marca de agua.',
      },
    ],
    qa: [
      {
        q: '¿Cómo reducir el tamaño de un archivo de PowerPoint?',
        a: 'Reduce las imágenes al tamaño con que se muestran. La herramienta Compress lo hace a 150 píxeles por pulgada en el nivel Balanced, mantiene las imágenes transparentes como PNG y guarda una sola vez las imágenes idénticas. Las diapositivas se ven igual en pantalla y en el proyector, y el archivo pesa bastante menos.',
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
    lang: 'es',
    group: 'file',
    title: 'Unir presentaciones de PowerPoint en una sola (gratis, online)',
    description:
      'Une varios archivos PPTX en una presentación y conserva el diseño de cada uno. Elige el orden, una sección por archivo. Gratis, en tu navegador.',
    tool: 'merge',
    cta: 'Unir mis archivos',
    answer:
      'Para unir presentaciones de PowerPoint, abre la herramienta Merge, suelta de 2 a 20 archivos .pptx, ponlos en el orden que quieras y descarga la presentación combinada. Cada archivo conserva sus diseños, tema, imágenes y notas.',
    why: [
      'Copiar y pegar entre presentaciones suele cambiar fuentes y colores, porque la diapositiva adopta el diseño de la presentación de destino. Unir los archivos conserva en cambio el diseño de cada uno y crea una sección por archivo.',
      'PowerPoint también tiene el comando Reutilizar diapositivas, útil para un archivo cada vez. Merge es más rápido cuando hay muchos archivos.',
    ],
    steps: [
      'Abre la herramienta Merge y suelta todos tus archivos .pptx.',
      'Arrastra los archivos al orden deseado o usa las flechas. El primer archivo marca el tamaño de las diapositivas.',
      'Pulsa Merge: cada archivo se convierte en una sección con su nombre.',
      'Lee el informe, que avisa, por ejemplo, de las macros eliminadas.',
      'Descarga la presentación unida y revísala en PowerPoint.',
    ],
    problems: [
      {
        problem: 'Los archivos tienen formatos distintos (4:3 y 16:9).',
        fix: 'El primer archivo marca el tamaño. Convierte antes el archivo distinto con la herramienta 4:3 a 16:9.',
      },
      {
        problem: 'Quiero un aspecto uniforme después de unir.',
        fix: 'Ejecuta Make it professional sobre la presentación unida para igualar fuentes, tamaños y colores.',
      },
      {
        problem: 'Tengo más de 20 archivos.',
        fix: 'Une primero por grupos y después une los resultados.',
      },
    ],
    faq: [
      {
        q: '¿Cuántos archivos puedo unir?',
        a: 'De 2 a 20 archivos a la vez.',
      },
      {
        q: '¿Qué pasa con las macros?',
        a: 'Se eliminan y el resultado es un .pptx normal. El informe indica qué archivos las tenían.',
      },
      {
        q: '¿Se suben mis archivos?',
        a: 'No. La unión se hace en tu navegador y los archivos se quedan en tu dispositivo.',
      },
    ],
    qa: [
      {
        q: '¿Puedo unir dos PowerPoint y mantener el formato?',
        a: 'Sí. La herramienta Merge conserva en cada archivo sus diseños, tema, imágenes, gráficos y notas, así que cada diapositiva queda como estaba en su archivo de origen. Con copiar y pegar, en cambio, la diapositiva suele tomar el formato de la presentación de destino.',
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
    lang: 'es',
    group: 'file',
    title: 'Cómo dividir una presentación de PowerPoint en varios archivos',
    description:
      'Divide una presentación de PowerPoint por rangos de diapositivas, por secciones o en un archivo por diapositiva. Se conservan el diseño y las notas. Gratis, en el navegador.',
    tool: 'split',
    cta: 'Dividir mi presentación',
    answer:
      'Para dividir una presentación de PowerPoint, abre la herramienta Split, suelta tu .pptx y elige cómo cortarla: cada N diapositivas, por rangos, por secciones o una diapositiva por archivo. Cada archivo nuevo conserva el diseño, las imágenes y las notas de sus diapositivas.',
    why: [
      'A mano tendrías que guardar varias copias y borrar diapositivas en cada una, lo que es lento y propenso a errores. Además, los diseños e imágenes que no se usan se quedan en todas las copias.',
      'Split deja fuera lo que las diapositivas de cada archivo no usan, para que cada parte pese poco.',
    ],
    steps: [
      'Abre la herramienta Split y suelta tu archivo .pptx.',
      'Elige la división: cada N diapositivas, rangos como 1-5 y 6-12, secciones o un archivo por diapositiva.',
      'Pulsa Split y revisa la lista de archivos.',
      'Descarga: un archivo llega como .pptx y varios archivos llegan juntos en un ZIP.',
      'Abre uno de los archivos en PowerPoint y comprueba el diseño.',
    ],
    problems: [
      {
        problem: 'No aparece la opción por secciones.',
        fix: 'Tu presentación no tiene secciones. Añádelas en PowerPoint o divide por rangos.',
      },
      {
        problem: 'Los vínculos entre diapositivas ya no funcionan.',
        fix: 'Los vínculos a una diapositiva que acaba en otro archivo no funcionan. Mantén juntas las diapositivas enlazadas.',
      },
      {
        problem: 'Los archivos siguen pesando mucho.',
        fix: 'Pasa las partes con muchas imágenes por la herramienta Compress.',
      },
    ],
    faq: [
      {
        q: '¿Conservan el diseño los archivos nuevos?',
        a: 'Sí. Cada archivo conserva los diseños, el tema, las imágenes y las notas de sus diapositivas.',
      },
      {
        q: '¿Se puede dividir por secciones?',
        a: 'Sí, si la presentación tiene secciones. Cada sección se convierte en un archivo con su nombre.',
      },
      {
        q: '¿Cómo recibo los archivos?',
        a: 'Un archivo se descarga como .pptx y varios archivos se descargan juntos en un ZIP.',
      },
    ],
    qa: [
      {
        q: '¿Cómo guardo cada diapositiva como un archivo independiente?',
        a: 'Elige la opción un archivo por diapositiva en la herramienta Split. Cada diapositiva se convierte en su propio .pptx con su diseño, tema, imágenes y notas, y todos los archivos llegan en un solo ZIP, con nombres según el orden de las diapositivas.',
      },
    ],
    related: ['merge-ppt-files', 'compress-pptx-file', 'pdf-to-powerpoint'],
  },
  {
    slug: 'pdf-to-powerpoint',
    lang: 'es',
    group: 'file',
    title: 'Convertir PDF a PowerPoint online y gratis',
    description:
      'Convierte cada página de un PDF en una diapositiva de PowerPoint, en tu navegador. Las páginas se ven como el PDF y su texto va a las notas. Gratis, sin registro.',
    tool: 'pdf-to-ppt',
    cta: 'Convertir mi PDF',
    answer:
      'Para convertir un PDF a PowerPoint, abre la herramienta PDF to PPT, suelta tu PDF y descarga un .pptx con una diapositiva por página. Cada página es una imagen nítida, por eso se ve igual que el PDF, y el texto de la página se guarda en las notas del orador.',
    why: [
      'El modo imagen es la forma más segura de pasar un PDF a una presentación sin que se rompa la maquetación. A cambio, el texto de la diapositiva forma parte de la imagen y no se puede editar en ella.',
      'Para tener diapositivas editables haría falta reconocimiento de texto (OCR), previsto para más adelante. Por ahora el texto está en las notas, listo para copiar.',
    ],
    steps: [
      'Abre la herramienta PDF to PPT y suelta tu PDF.',
      'El tamaño de diapositiva y la calidad de imagen se ajustan en More options si hace falta.',
      'Pulsa Convert y espera a que se dibujen las páginas.',
      'Comprueba el resultado: una diapositiva por página, en el mismo orden.',
      'Descarga el .pptx. Para cambiar un texto, cópialo desde las notas.',
    ],
    problems: [
      {
        problem: 'El PDF tiene más de 300 páginas.',
        fix: 'Divide antes el PDF. El límite es de 300 páginas (100 en móviles y dispositivos con poca memoria).',
      },
      {
        problem: 'El PDF tiene contraseña.',
        fix: 'Guarda primero una copia sin contraseña y convierte esa copia.',
      },
      {
        problem: 'No puedo editar el texto de la diapositiva.',
        fix: 'Es parte de la imagen. Copia el texto desde las notas.',
      },
    ],
    faq: [
      {
        q: '¿Es editable el texto de las diapositivas?',
        a: 'No. Cada página se convierte en una imagen en su diapositiva. El texto de la página está en las notas.',
      },
      {
        q: '¿Se sube mi PDF?',
        a: 'No. La conversión se hace en tu navegador y el archivo se queda en tu dispositivo.',
      },
      {
        q: '¿Cuántas páginas se pueden convertir?',
        a: 'Hasta 300 páginas por PDF, o 100 en dispositivos con poca memoria.',
      },
    ],
    qa: [
      {
        q: '¿Cómo convertir un PDF a PPT gratis?',
        a: 'Abre la herramienta gratuita PDF to PPT, suelta el PDF y pulsa Convert. Obtienes un .pptx con una diapositiva por página, en orden. No necesitas registrarte, no se añade marca de agua y el archivo no se sube a ningún servidor.',
      },
    ],
    related: ['compress-pptx-file', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'fix-fonts-in-powerpoint',
    lang: 'es',
    group: 'fix',
    title: 'Cómo cambiar todas las fuentes en PowerPoint',
    description:
      'Una sola fuente para títulos y otra para el texto en todas las diapositivas. Corrige las fuentes mezcladas de un PowerPoint de una vez. Funciona en el navegador.',
    tool: 'fix-fonts',
    cta: 'Corregir las fuentes',
    answer:
      'Para cambiar todas las fuentes de un PowerPoint, suelta la presentación en la herramienta Fix fonts, revisa la fuente de títulos y la de texto que elige a partir de tu archivo y descarga la copia corregida. Las fuentes se aplican por el tema, así que el texto nuevo también las sigue.',
    why: [
      'Las fuentes se mezclan sobre todo al pegar diapositivas de otras presentaciones, porque cada una trae sus propios nombres de fuente. Tras unas cuantas rondas, una presentación puede acabar con seis o siete.',
      'La función Reemplazar fuentes de PowerPoint cambia una fuente cada vez. La herramienta mira toda la presentación y deja a propósito sin tocar las fuentes de código, de símbolos y de iconos.',
    ],
    steps: [
      'Abre la herramienta Fix fonts y suelta tu archivo .pptx.',
      'Revisa la fuente de títulos y de texto propuestas. Cámbialas en More options si prefieres otra pareja.',
      'Pulsa Fix fonts.',
      'Lee Details: qué cambió, qué se dejó a propósito y qué debes revisar.',
      'Descarga la presentación y comprueba algunas diapositivas en PowerPoint.',
    ],
    problems: [
      {
        problem: 'Un texto conserva otra fuente.',
        fix: 'Las fuentes de código, símbolos e iconos, el WordArt y los campos se conservan a propósito.',
      },
      {
        problem: 'Un título ahora ocupa dos líneas.',
        fix: 'La herramienta comprueba el espacio y mantiene la fuente anterior en el texto que ya no cabría, y lo indica.',
      },
      {
        problem: 'El texto en hindi o árabe se ve mal.',
        fix: 'Los demás alfabetos reciben una fuente adecuada. Revisa la elección antes de corregir.',
      },
    ],
    faq: [
      {
        q: '¿Qué fuentes cambia?',
        a: 'Los títulos reciben una fuente de títulos y el texto una fuente de texto, mediante el tema. Las fuentes de código, símbolos e iconos se conservan.',
      },
      {
        q: '¿Seguirá siendo editable la presentación?',
        a: 'Sí. Obtienes un .pptx normal y el original nunca se modifica.',
      },
      {
        q: '¿Necesito un pase?',
        a: 'Fix fonts es gratis, sin registro. Un pase Premium o Max añade una revisión con IA sobre las reglas.',
      },
    ],
    qa: [
      {
        q: '¿Por qué mi PowerPoint tiene tantas fuentes distintas?',
        a: 'Las fuentes se acumulan al pegar diapositivas entre presentaciones, porque cada una trae sus propios nombres de fuente. Las exportaciones de otras herramientas a veces añaden nombres con estilo, como Bold. Tras varias rondas, una presentación puede tener seis o siete fuentes que nadie eligió.',
      },
    ],
    related: ['make-powerpoint-look-professional', 'translate-powerpoint', 'compress-pptx-file'],
  },
  {
    slug: 'make-powerpoint-look-professional',
    lang: 'es',
    group: 'fix',
    title: 'Cómo hacer que un PowerPoint se vea profesional con un clic',
    description:
      'Fuentes, tamaños de texto, colores, alineación, imágenes deformadas y números de diapositiva corregidos de una vez, con un informe de cada cambio.',
    tool: 'make-it-professional',
    cta: 'Hacer profesional mi presentación',
    answer:
      'Para que un PowerPoint se vea profesional, suéltalo en Make it professional y pulsa el botón. La herramienta aplica pasos verificados (fuentes, tamaños, colores, alineación, imágenes, marcadores vacíos, números) y te devuelve un archivo editable con un informe.',
    why: [
      'Una presentación parece descuidada sobre todo por pequeñas incoherencias: fuentes distintas, tamaños que saltan, colores casi iguales, cuadros casi alineados. Cada una es fácil de pasar por alto y tediosa de arreglar una a una.',
      'Cada paso se verifica contra tu original. Un paso que falla se omite y se indica, y un cambio que haría desbordar un texto nunca se aplica.',
    ],
    steps: [
      'Abre Make it professional y suelta tu archivo .pptx.',
      'Pulsa Make it professional.',
      'Lee el informe en tres grupos: Fixed, Kept on purpose, Left for review.',
      'Abre Details para entender un paso concreto.',
      'Descarga la presentación. Tu archivo original nunca se modifica.',
    ],
    problems: [
      {
        problem: 'Hay formas fuera de la diapositiva.',
        fix: 'Se enumeran pero nunca se mueven, porque una forma fuera de la diapositiva puede ser intencionada.',
      },
      {
        problem: 'Dos cuadros de texto se superponen.',
        fix: 'Las superposiciones se enumeran para que tú decidas.',
      },
      {
        problem: 'Solo quiero corregir una cosa.',
        fix: 'Usa las herramientas por separado: Fix fonts, Font sizes, Stretched images.',
      },
    ],
    faq: [
      {
        q: '¿Qué corrige?',
        a: 'En este orden: fuentes, tamaños de fuente, colores pasados al tema, alineación y espaciado, imágenes deformadas, marcadores vacíos y números de diapositiva si algunas ya los tienen.',
      },
      {
        q: '¿Qué significa Left for review?',
        a: 'Lo que las reglas no pueden decidir con seguridad, como un color que quizá sea un acento intencionado. Se deja sin cambios y se enumera.',
      },
      {
        q: '¿Necesito un pase?',
        a: 'Make it professional se incluye con un pase Premium. Las herramientas de archivos y el Quality scan son gratis.',
      },
    ],
    qa: [
      {
        q: '¿Cómo dar un aspecto profesional a una presentación de PowerPoint?',
        a: 'Haz coherentes las pequeñas cosas: una fuente de títulos y una de texto, tamaños regulares, colores del tema, formas alineadas e imágenes sin deformar. Make it professional aplica esas correcciones de una vez, verifica cada una contra el original y enumera lo que deja para que lo decidas tú.',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'translate-powerpoint',
    pair: 'translate',
    lang: 'es',
    group: 'ai',
    title: 'Cómo traducir un PowerPoint y mantener el formato',
    description:
      'Traduce un PowerPoint al español, inglés, hindi, árabe, chino, japonés, francés, alemán, portugués o italiano sin perder la maquetación. Revisa cada línea antes de descargar.',
    tool: 'translate',
    cta: 'Traducir mi presentación',
    answer:
      'Para traducir un PowerPoint, abre la herramienta Translate, suelta la presentación, elige el idioma y descarga la copia traducida. Se traducen el texto de las diapositivas, las notas y los textos alternativos, y los cuadros mantienen su tamaño y su sitio.',
    why: [
      'Copiar el texto a un traductor y volver a pegarlo es lento y pierde el formato. Traducir dentro del archivo conserva negritas, viñetas, colores y la posición de cada cuadro.',
      'Los idiomas no miden lo mismo. El texto más largo se reduce para que quepa, nunca por debajo del 60 % de su tamaño. Un cuadro que necesitara más se queda en el idioma original y se indica.',
    ],
    steps: [
      'Abre la herramienta Translate y suelta tu archivo .pptx.',
      'Elige el idioma: English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese o Italian.',
      'Pulsa Translate. Las presentaciones largas se envían en lotes pequeños, así que puede tardar un poco.',
      'En Details aparece cada traducción antes y después. Desmarca las que no quieras.',
      'Descarga la presentación y pide a alguien que hable el idioma que la lea.',
    ],
    problems: [
      {
        problem: 'Algunos cuadros siguen en el idioma original.',
        fix: 'El texto que no cabría tras traducirlo se queda como estaba y se indica. Agranda el cuadro o acorta el texto y vuelve a ejecutar.',
      },
      {
        problem: 'Algunas cifras o nombres parecen distintos.',
        fix: 'Los números, fechas, importes y direcciones web se comprueban automáticamente. Una traducción que cambie alguno se rechaza.',
      },
      {
        problem: 'El texto en árabe va en la dirección equivocada.',
        fix: 'El árabe se escribe de derecha a izquierda. Revisa viñetas y tablas.',
      },
    ],
    faq: [
      {
        q: '¿Se sube mi archivo?',
        a: 'No. El archivo se queda en tu dispositivo. Solo el texto que se traduce se envía a nuestra IA. No lo guardamos, pero los modelos de IA gratuitos que usamos primero pueden conservar lo que reciben.',
      },
      {
        q: '¿Qué idiomas hay?',
        a: 'English, Hindi, Arabic, Chinese (Simplified), Japanese, French, Spanish, German, Portuguese e Italian.',
      },
      {
        q: '¿Necesito un pase?',
        a: 'Translate se incluye con un pase Max, de un día, un mes o un año, sin registro.',
      },
    ],
    qa: [
      {
        q: '¿Cómo traducir un PPTX y mantener el formato?',
        a: 'Traduce dentro del archivo en lugar de copiar el texto a otro sitio. La herramienta Translate sustituye el texto párrafo a párrafo, así que negritas, viñetas, colores y posiciones de los cuadros se mantienen. El texto que se alarga se reduce, sin bajar del 60 % de su tamaño.',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'make-powerpoint-look-professional', 'pdf-to-powerpoint'],
  },
  {
    slug: 'remove-metadata-from-powerpoint',
    lang: 'es',
    group: 'file',
    title: 'Eliminar metadatos, comentarios y diapositivas ocultas de PowerPoint',
    description:
      'Elimina comentarios, nombre del autor, notas, diapositivas ocultas y macros de un PowerPoint antes de compartirlo. Gratis, en el navegador y verificado contra el original.',
    tool: 'clean-file',
    cta: 'Limpiar mi presentación',
    answer:
      'Para eliminar los metadatos de un PowerPoint, abre la herramienta Clean file, suelta el .pptx, marca lo que quieres quitar y descarga la copia limpia. Puede retirar notas, comentarios, datos del autor y de la empresa, diapositivas ocultas y macros.',
    why: [
      'Una presentación lleva más que lo que se ve: nombre del autor, empresa, comentarios de revisión, notas del orador, diapositivas ocultas y una miniatura guardada. Antes de enviarla a un cliente conviene decidir qué debe acompañar al archivo.',
      'PowerPoint tiene su propio comando Inspeccionar documento, en Archivo e Información. Clean file lo hace en el navegador y compara cada diapositiva con el original.',
    ],
    steps: [
      'Abre la herramienta Clean file y suelta tu archivo .pptx.',
      'Marca lo que quieres quitar: notas, comentarios, datos del autor y de la empresa, propiedades personalizadas, diapositivas ocultas, hipervínculos, macros.',
      'Pulsa Clean. Los diseños e imágenes sin uso siempre se eliminan.',
      'Lee el informe y descarga la copia limpia.',
      'Ábrela en PowerPoint y comprueba Archivo e Información.',
    ],
    problems: [
      {
        problem: 'Quité hipervínculos que necesitaba.',
        fix: 'Los vínculos solo se quitan si la casilla está marcada. Ejecuta de nuevo con la casilla sin marcar.',
      },
      {
        problem: 'El archivo es un .pptm con macros.',
        fix: 'Con la casilla de macros marcada se eliminan y obtienes un .pptx normal.',
      },
      {
        problem: 'Todavía aparece un nombre en el texto.',
        fix: 'La limpieza no lee el texto de las diapositivas. Busca los nombres en las diapositivas antes de compartir.',
      },
    ],
    faq: [
      {
        q: '¿Cambiarán mis diapositivas?',
        a: 'No. Cada diapositiva conserva su texto, imágenes y diseño, y cada una se compara con el original antes de poder descargar.',
      },
      {
        q: '¿Se modifica el original?',
        a: 'No. Obtienes un archivo nuevo.',
      },
      {
        q: '¿Se sube mi archivo?',
        a: 'No. Clean file funciona en tu navegador.',
      },
    ],
    qa: [
      {
        q: '¿Cómo quitar el nombre del autor de un archivo PPTX?',
        a: 'Usa la herramienta Clean file y marca los datos del autor y de la empresa. Elimina el autor, la empresa y las propiedades personalizadas del archivo y te da una copia limpia sin que cambien las diapositivas. El comando Inspeccionar documento de PowerPoint, en Archivo e Información, también lo hace.',
      },
    ],
    related: ['compress-pptx-file', 'split-powerpoint-presentation', 'merge-ppt-files'],
  },
];
