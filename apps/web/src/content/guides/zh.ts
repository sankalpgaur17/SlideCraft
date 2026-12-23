import type { Guide } from './types';

/** 简体中文指南，按中文用户的搜索习惯撰写（不是逐字翻译）。 */
export const ZH_GUIDES: readonly Guide[] = [
  {
    slug: 'compress-pptx-file',
    lang: 'zh',
    group: 'file',
    title: '如何压缩PPT文件而不明显损失画质',
    description:
      '在浏览器中压缩 PPT（PPTX）文件：图片缩小到幻灯片实际显示的尺寸，重复图片只保存一份。免费，无需注册。',
    tool: 'compress',
    cta: '压缩我的 PPT',
    answer:
      '压缩PPT的方法是：打开 Compress 工具，把 .pptx 文件拖进去，选择压缩级别，再下载更小的副本。图片会缩小到它在幻灯片上实际显示的尺寸，幻灯片本身不会改变。',
    why: [
      'PPT 文件的大小几乎都来自图片。手机拍的照片可能有几千像素宽，而幻灯片只显示很小一块，文件里就带着没人看得到的像素。',
      '这个工具在你的浏览器里运行，演示文稿不会上传到服务器。原文件不会被修改，你会得到一个新的副本。',
    ],
    steps: [
      '打开 Compress 工具，把 .pptx 文件拖到页面上。',
      '选择级别：Balanced（推荐）、适合发邮件的 Smallest file，或适合打印的 Best quality。',
      '点击 Compress，查看报告：缩小了多少图片、合并了多少重复图片、节省了多少空间。',
      '下载新文件，用 PowerPoint 打开检查几张幻灯片。',
      '确认效果满意之前，请保留原文件。',
    ],
    problems: [
      {
        problem: '文件几乎没有变小。',
        fix: '音频和视频会原样保留，并在报告中列出。可以缩短视频，或改为链接。',
      },
      {
        problem: '某张图片看起来不够清晰。',
        fix: '试试 Best quality 级别。带透明背景的图片仍保存为 PNG。',
      },
      {
        problem: '文件还是太大，发不了邮件。',
        fix: '用 Split 工具拆成两个文件，或者分享云端链接。',
      },
    ],
    faq: [
      {
        q: '我的文件会上传到服务器吗？',
        a: '不会。Compress 在你的浏览器中运行，文件留在你的设备上，不会被保存。',
      },
      {
        q: '我的幻灯片会变样吗？',
        a: '只有文件里的图片尺寸会被调整。文字、版式和设计保持不变。',
      },
      {
        q: '免费吗？',
        a: '免费。Compress 不需要注册，也没有水印。',
      },
    ],
    qa: [
      {
        q: '怎样减小 PPT 文件大小？',
        a: '把图片缩小到它实际显示的尺寸。Compress 工具在 Balanced 级别下按每英寸 150 像素处理，透明图片保持 PNG，相同的图片只存一份。幻灯片在屏幕和投影仪上看起来一样，但文件会明显变小。',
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
    lang: 'zh',
    group: 'file',
    title: '如何合并PPT文件（免费，在线）',
    description:
      '把多个 PPTX 文件合并成一个演示文稿，并保留每个文件各自的设计。可调整顺序，每个文件成为一个节。免费，在浏览器中完成。',
    tool: 'merge',
    cta: '合并我的 PPT',
    answer:
      '合并PPT文件的方法是：打开 Merge 工具，拖入 2 到 20 个 .pptx 文件，排好顺序，再下载合并后的演示文稿。每个文件都带着自己的版式、主题、图片和备注，所以每张幻灯片看起来和原来一样。',
    why: [
      '在演示文稿之间复制粘贴，常常会改变字体和颜色，因为幻灯片会套用目标文件的设计。合并则保留每个文件自己的设计，并为每个文件建立一个节。',
      'PowerPoint 自带“重用幻灯片”功能，适合一次引入一个文件。文件很多时，Merge 更快。',
    ],
    steps: [
      '打开 Merge 工具，把所有 .pptx 文件拖进去。',
      '拖动文件调整顺序，也可以用箭头。第一个文件决定幻灯片尺寸。',
      '点击 Merge，每个文件会成为一个以文件名命名的节。',
      '阅读报告，里面会说明被移除的宏等内容。',
      '下载合并后的文件，在 PowerPoint 中从头翻看。',
    ],
    problems: [
      {
        problem: '文件的幻灯片比例不同（4:3 和 16:9）。',
        fix: '第一个文件决定尺寸。可以先用 4:3 转 16:9 工具转换不同的那个文件。',
      },
      {
        problem: '合并后希望整体风格统一。',
        fix: '对合并后的文件运行 Make it professional，统一字体、字号和颜色。',
      },
      {
        problem: '文件超过 20 个。',
        fix: '先分组合并，再把结果合并起来。',
      },
    ],
    faq: [
      {
        q: '一次最多能合并多少个文件？',
        a: '一次 2 到 20 个文件。',
      },
      {
        q: '宏会怎么处理？',
        a: '宏会被移除，结果是普通的 .pptx 文件。报告会说明哪些文件带有宏。',
      },
      {
        q: '文件会被上传吗？',
        a: '不会。合并在你的浏览器中完成，文件留在你的设备上。',
      },
    ],
    qa: [
      {
        q: '合并两个 PPT 能保留原来的格式吗？',
        a: '可以。Merge 工具会保留每个文件的版式、主题、图片、图表和备注，所以每张幻灯片都和它在原文件里一样。用复制粘贴的话，幻灯片往往会套用目标演示文稿的格式。',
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
    lang: 'zh',
    group: 'file',
    title: '如何把PPT拆分成多个文件',
    description:
      '按页数范围、按节，或每页一个文件来拆分 PPT。设计和备注都会保留。免费，在浏览器中完成。',
    tool: 'split',
    cta: '拆分我的 PPT',
    answer:
      '拆分PPT的方法是：打开 Split 工具，拖入 .pptx 文件，选择拆分方式：每 N 页、按页码范围、按节，或每页一个文件。每个新文件都会保留所含幻灯片的设计、图片和备注。',
    why: [
      '手动拆分要保存多份副本，再在每份里删除幻灯片，既慢又容易出错。没有用到的版式和图片也会留在每份副本里。',
      'Split 会把每个文件里幻灯片没有用到的内容去掉，让每一部分保持小巧。',
    ],
    steps: [
      '打开 Split 工具，拖入 .pptx 文件。',
      '选择拆分方式：每 N 页、页码范围（如 1-5、6-12）、按节，或每页一个文件。',
      '点击 Split，查看文件列表。',
      '下载：单个文件为 .pptx，多个文件打包成一个 ZIP。',
      '用 PowerPoint 打开其中一个文件，检查设计是否完好。',
    ],
    problems: [
      {
        problem: '没有“按节”选项。',
        fix: '你的演示文稿没有分节。可以先在 PowerPoint 里添加节，或者按页码范围拆分。',
      },
      {
        problem: '幻灯片之间的链接失效了。',
        fix: '指向已经在另一个文件里的幻灯片的链接无法使用。请把相互链接的幻灯片放在同一部分。',
      },
      {
        problem: '拆出来的文件仍然很大。',
        fix: '把图片多的部分再用 Compress 工具处理一下。',
      },
    ],
    faq: [
      {
        q: '新文件会保留设计吗？',
        a: '会。每个文件都保留所含幻灯片的版式、主题、图片和备注。',
      },
      {
        q: '可以按节拆分吗？',
        a: '可以，前提是演示文稿有节。每个节会成为一个以节名命名的文件。',
      },
      {
        q: '怎么拿到这些文件？',
        a: '单个文件下载为 .pptx，多个文件会一起打包成 ZIP 下载。',
      },
    ],
    qa: [
      {
        q: '怎样把每一页 PPT 保存成单独的文件？',
        a: '在 Split 工具中选择“每页一个文件”。每张幻灯片都会成为独立的 .pptx，保留它的版式、主题、图片和备注，所有文件打包在一个 ZIP 里，并按幻灯片顺序命名。',
      },
    ],
    related: ['merge-ppt-files', 'compress-pptx-file', 'pdf-to-powerpoint'],
  },
  {
    slug: 'pdf-to-powerpoint',
    lang: 'zh',
    group: 'file',
    title: 'PDF转PPT：免费在线转换',
    description:
      '在浏览器中把 PDF 的每一页变成一张 PPT 幻灯片。页面和 PDF 完全一致，页面文字放进备注。免费，无需注册。',
    tool: 'pdf-to-ppt',
    cta: '转换我的 PDF',
    answer:
      'PDF转PPT的方法是：打开 PDF to PPT 工具，拖入 PDF，下载每页一张幻灯片的 .pptx。每一页都是清晰的图片，所以看起来和 PDF 一模一样，页面文字则放在演讲者备注里。',
    why: [
      '图片模式是把 PDF 放进演示文稿又不破坏版面的最稳妥方式。代价是幻灯片上的文字属于图片的一部分，不能直接在幻灯片上编辑。',
      '要得到可编辑的幻灯片需要文字识别（OCR），这项功能计划以后提供。目前文字放在备注里，可以直接复制。',
    ],
    steps: [
      '打开 PDF to PPT 工具，拖入 PDF。',
      '幻灯片尺寸和图片质量可在 More options 中调整。',
      '点击 Convert，等待页面绘制完成。',
      '检查结果：每页一张幻灯片，顺序一致。',
      '下载 .pptx。需要改文字时，从备注里复制。',
    ],
    problems: [
      {
        problem: 'PDF 超过 300 页。',
        fix: '请先拆分 PDF。上限是 300 页（手机等内存较小的设备为 100 页）。',
      },
      {
        problem: 'PDF 有密码保护。',
        fix: '请先另存一份没有密码的副本，再转换这个副本。',
      },
      {
        problem: '幻灯片上的文字不能编辑。',
        fix: '它是图片的一部分。请从备注中复制文字。',
      },
    ],
    faq: [
      {
        q: '幻灯片上的文字可以编辑吗？',
        a: '不可以。每一页成为幻灯片上的一张图片，页面文字放在备注里。',
      },
      {
        q: '我的 PDF 会被上传吗？',
        a: '不会。转换在你的浏览器中完成，文件留在你的设备上。',
      },
      {
        q: '最多能转换多少页？',
        a: '每个 PDF 最多 300 页，内存较小的设备为 100 页。',
      },
    ],
    qa: [
      {
        q: '怎样免费把 PDF 转成 PPT？',
        a: '打开免费的 PDF to PPT 工具，拖入 PDF，点击 Convert。你会得到一个每页一张幻灯片、顺序一致的 .pptx。不需要注册，不加水印，文件也不会上传到服务器。',
      },
    ],
    related: ['compress-pptx-file', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'fix-fonts-in-powerpoint',
    lang: 'zh',
    group: 'fix',
    title: '如何批量修改PPT字体，统一全部幻灯片',
    description:
      '让所有幻灯片只用一种标题字体和一种正文字体。一次性修复 PPT 里混乱的字体，在浏览器中运行。',
    tool: 'fix-fonts',
    cta: '统一我的字体',
    answer:
      '批量修改PPT字体的方法是：把演示文稿拖进 Fix fonts 工具，确认它根据你的文件选出的标题字体和正文字体，再下载修好的副本。字体通过主题设置，所以之后新添加的文字也会跟着变。',
    why: [
      '字体混乱多半是因为把别的演示文稿里的幻灯片粘贴进来，每张幻灯片都带着自己的字体名。粘贴几轮之后，一个文件里可能有六七种字体。',
      'PowerPoint 的“替换字体”一次只能处理一种字体。这个工具会查看整份演示文稿，并有意不改代码字体、符号字体和图标字体。',
    ],
    steps: [
      '打开 Fix fonts 工具，拖入 .pptx 文件。',
      '查看建议的标题字体和正文字体。想换一组，可以在 More options 里修改。',
      '点击 Fix fonts。',
      '阅读 Details：哪些已修改，哪些有意保留，哪些需要你再看一下。',
      '下载演示文稿，用 PowerPoint 检查几张幻灯片。',
    ],
    problems: [
      {
        problem: '有些文字仍然是别的字体。',
        fix: '代码字体、符号字体、图标字体、艺术字（WordArt）和域会被有意保留。',
      },
      {
        problem: '标题现在换成了两行。',
        fix: '工具会检查空间，对放不下的文字保留原字体，并在列表中说明。',
      },
      {
        problem: '印地语或阿拉伯语文字显示不对。',
        fix: '其他文字会使用适合该文字的字体。修复前请先检查所选字体。',
      },
    ],
    faq: [
      {
        q: '会修改哪些字体？',
        a: '标题使用一种标题字体，正文使用一种正文字体，通过主题设置。代码字体、符号字体和图标字体会保留。',
      },
      {
        q: '修改后还能编辑吗？',
        a: '可以。你得到的是普通的 .pptx 文件，原文件不会被修改。',
      },
      {
        q: '需要通行证吗？',
        a: 'Fix fonts 免费，无需注册。Premium 或 Max 通行证会在规则之外增加 AI 检查。',
      },
    ],
    qa: [
      {
        q: '为什么我的 PPT 里有这么多不同的字体？',
        a: '在演示文稿之间粘贴幻灯片时，每张幻灯片会带来自己的字体名，字体就会越积越多。从其他工具导出的文件有时还会在字体名里带上样式，比如 Bold。几轮之后，一个文件里可能就有六七种没人选过的字体。',
      },
    ],
    related: ['make-powerpoint-look-professional', 'translate-powerpoint', 'compress-pptx-file'],
  },
  {
    slug: 'make-powerpoint-look-professional',
    lang: 'zh',
    group: 'fix',
    title: 'PPT美化：一键让演示文稿更专业',
    description: '一次性修复字体、字号、颜色、对齐、被拉伸的图片和页码，并生成每项改动的报告。',
    tool: 'make-it-professional',
    cta: '让我的 PPT 更专业',
    answer:
      'PPT美化的方法是：把文件拖进 Make it professional，点击按钮。工具会依次执行经过验证的步骤，包括字体、字号、颜色、对齐、图片、空占位符和页码，最后给你一个仍可编辑的文件和一份报告。',
    why: [
      '一份 PPT 显得不专业，多半是因为一些小的不一致：字体不同、字号忽大忽小、颜色几乎一样却不相同、框几乎对齐却没对齐。这些问题单个看很容易漏掉，逐个修又很费时间。',
      '每一步都会和你的原文件对比验证。失败的步骤会被跳过并报告，会让文字溢出的改动绝不会被应用。',
    ],
    steps: [
      '打开 Make it professional，拖入 .pptx 文件。',
      '点击 Make it professional。',
      '阅读报告，分三组：Fixed、Kept on purpose、Left for review。',
      '打开 Details 了解具体某一步。',
      '下载演示文稿。你的原文件不会被修改。',
    ],
    problems: [
      {
        problem: '有些形状在幻灯片之外。',
        fix: '它们会被列出，但不会被移动，因为放在幻灯片外面可能是有意的。',
      },
      {
        problem: '两个文本框互相重叠。',
        fix: '重叠会被列出，由你来决定怎么处理。',
      },
      {
        problem: '我只想修复其中一项。',
        fix: '使用单独的工具：Fix fonts、Font sizes、Stretched images。',
      },
    ],
    faq: [
      {
        q: '它会修复什么？',
        a: '按顺序：字体、字号、归入主题的颜色、对齐和间距、被拉伸的图片、空占位符，以及在部分幻灯片已有页码时的页码。',
      },
      {
        q: 'Left for review 是什么意思？',
        a: '规则无法安全判断的内容，例如可能是刻意强调色的颜色。它们保持不变并被列出。',
      },
      {
        q: '需要通行证吗？',
        a: 'Make it professional 包含在 Premium 通行证中。文件工具和 Quality scan 免费。',
      },
    ],
    qa: [
      {
        q: '怎样让一份 PowerPoint 看起来更专业？',
        a: '先把小处统一：一种标题字体和一种正文字体、均匀的字号、主题颜色、对齐的形状、不变形的图片。Make it professional 一次执行这些修复，逐项与原文件核对，并列出留给你决定的内容。',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'merge-ppt-files', 'translate-powerpoint'],
  },
  {
    slug: 'translate-powerpoint',
    pair: 'translate',
    lang: 'zh',
    group: 'ai',
    title: 'PPT翻译：保留格式翻译整份演示文稿',
    description:
      '把 PPT 翻译成简体中文、英语、印地语、阿拉伯语、日语、法语、西班牙语、德语、葡萄牙语或意大利语，版式保持不变。下载前可逐条检查。',
    tool: 'translate',
    cta: '翻译我的 PPT',
    answer:
      '翻译PPT的方法是：打开 Translate 工具，拖入演示文稿，选择语言，再下载翻译后的副本。幻灯片文字、备注和替代文字都会被翻译，文本框保持原来的大小和位置。',
    why: [
      '把文字复制到翻译软件再贴回来，既慢又会丢失格式。直接在文件里翻译，可以保留加粗、项目符号、颜色和每个文本框的位置。',
      '不同语言的长度不同。变长的文字会缩小以适应文本框，但不会小于原来的 60%。需要更多空间的文本框会保持原语言并被列出。',
    ],
    steps: [
      '打开 Translate 工具，拖入 .pptx 文件。',
      '选择目标语言：English、Hindi、Arabic、Chinese (Simplified)、Japanese、French、Spanish、German、Portuguese 或 Italian。',
      '点击 Translate。较长的演示文稿会分小批发送，可能需要一点时间。',
      '在 Details 中可以看到每条翻译的前后对比，取消勾选你不想要的。',
      '下载演示文稿，最好请懂该语言的人通读一遍。',
    ],
    problems: [
      {
        problem: '有些文本框还是原来的语言。',
        fix: '翻译后放不下的文字会保持原样并被列出。可以放大文本框或缩短文字，然后重新运行。',
      },
      {
        problem: '数字或名称看起来不一样。',
        fix: '数字、日期、金额和网址会被自动检查。改动其中任何一项的译文会被拒绝。',
      },
      {
        problem: '阿拉伯语文字方向不对。',
        fix: '阿拉伯语按从右到左排版。请检查项目符号和表格。',
      },
    ],
    faq: [
      {
        q: '我的文件会被上传吗？',
        a: '不会。文件留在你的设备上，只有需要翻译的文字会发送给我们的 AI。我们不保存这些文字，但我们优先使用的免费 AI 模型可能会保留它们收到的内容。',
      },
      {
        q: '支持哪些语言？',
        a: 'English、Hindi、Arabic、Chinese (Simplified)、Japanese、French、Spanish、German、Portuguese 和 Italian。',
      },
      {
        q: '需要通行证吗？',
        a: 'Translate 包含在 Max 通行证中，可按一天、一个月或一年购买，无需注册。',
      },
    ],
    qa: [
      {
        q: '怎样翻译 PPTX 并保留格式？',
        a: '直接在文件里翻译，而不是把文字复制到别处。Translate 工具逐段替换文字，所以加粗、项目符号、颜色和文本框位置都保持不变。变长的文字会缩小，但不会小于原来的 60%。',
      },
    ],
    related: ['fix-fonts-in-powerpoint', 'make-powerpoint-look-professional', 'pdf-to-powerpoint'],
  },
  {
    slug: 'remove-metadata-from-powerpoint',
    lang: 'zh',
    group: 'file',
    title: '如何删除PPT中的作者信息、批注和隐藏幻灯片',
    description:
      '分享 PPT 之前，删除批注、作者姓名、备注、隐藏幻灯片和宏。免费，在浏览器中完成，并与原文件逐页核对。',
    tool: 'clean-file',
    cta: '清理我的 PPT',
    answer:
      '删除PPT元数据的方法是：打开 Clean file 工具，拖入 .pptx，勾选要删除的内容，再下载干净的副本。它可以删除备注、批注、作者和公司信息、隐藏幻灯片和宏。',
    why: [
      '一份演示文稿包含的内容比你看到的多：作者姓名、公司、审阅批注、演讲者备注、隐藏幻灯片和保存的预览图。发给客户之前，最好先决定哪些内容可以随文件一起走。',
      'PowerPoint 自带“检查文档”功能，位于“文件”和“信息”中。Clean file 在浏览器里完成同样的事，并把每张幻灯片与原文件对比。',
    ],
    steps: [
      '打开 Clean file 工具，拖入 .pptx 文件。',
      '勾选要删除的项目：备注、批注、作者和公司信息、自定义属性、隐藏幻灯片、超链接、宏。',
      '点击 Clean。没有用到的版式和图片总会被清除。',
      '阅读报告，下载干净的副本。',
      '用 PowerPoint 打开，在“文件”和“信息”里检查剩余信息。',
    ],
    problems: [
      {
        problem: '我误删了需要的超链接。',
        fix: '只有勾选了该项才会删除链接。取消勾选后重新运行。',
      },
      {
        problem: '文件是带宏的 .pptm。',
        fix: '勾选宏之后，宏会被删除，你会得到普通的 .pptx 文件。',
      },
      {
        problem: '文字里仍然有人名。',
        fix: '清理不会读取幻灯片上的文字。分享前请自己搜索一下姓名。',
      },
    ],
    faq: [
      {
        q: '我的幻灯片会变样吗？',
        a: '不会。每张幻灯片都保留文字、图片和设计，并且在下载前都会与原文件核对。',
      },
      {
        q: '原文件会被修改吗？',
        a: '不会。你得到的是一个新文件。',
      },
      {
        q: '我的文件会被上传吗？',
        a: '不会。Clean file 在你的浏览器中运行。',
      },
    ],
    qa: [
      {
        q: '怎样删除 PPTX 文件里的作者姓名？',
        a: '使用 Clean file 工具，勾选作者和公司信息。它会从文件中删除作者、公司和自定义属性，给你一份干净的副本，而幻灯片内容不变。PowerPoint 自带的“检查文档”（在“文件”和“信息”中）也能做到。',
      },
    ],
    related: ['compress-pptx-file', 'split-powerpoint-presentation', 'merge-ppt-files'],
  },
];
