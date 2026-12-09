// SmartArt (dgm parts) graphic frames, embedded OLE workbooks, embedded fonts, ActiveX controls,
// equations (m:oMath inside a14), ink, and mc:AlternateContent with duplicated ids across branches.
import { strToU8, zipSync } from 'fflate';
import { caseMaker, sentence, title } from '../support/content.js';
import { png } from '../support/images.js';
import { blank, CT, emu, esc, REL, type Pkg } from '../support/pkg.js';
import { frame, p, r, solid, sp, txBody } from '../support/xml.js';
import type { Family } from '../types.js';

const make = caseMaker('smartart-ole-embedded');
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const A14 = 'http://schemas.microsoft.com/office/drawing/2010/main';
const P14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main';
const M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const DGM = 'http://schemas.openxmlformats.org/drawingml/2006/diagram';
const DSP = 'http://schemas.microsoft.com/office/drawing/2008/diagram';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const heading = (i: number): string =>
  sp(
    2,
    { x: emu(0.5), y: emu(0.25), cx: emu(9), cy: emu(0.7) },
    {
      name: 'Title',
      txBox: true,
      text: txBody(p(r(title(i), ' sz="2800" b="1"'))),
    },
  );

/** Root declarations needed by mc/a14/p14/m content. */
function declare(pkg: Pkg, slide: string, ignorable: string): void {
  pkg.replace(
    slide,
    '<p:sld ',
    `<p:sld xmlns:mc="${MC}" xmlns:a14="${A14}" xmlns:p14="${P14}" mc:Ignorable="${ignorable}" `,
  );
}

let dgmSeq = 0;
/** A process SmartArt: data model with the given items, a layout, style, colours and drawing. */
function smartArt(pkg: Pkg, slide: string, id: number, items: string[]): string {
  const n = ++dgmSeq;
  const pts = items
    .map(
      (t, k) =>
        `<dgm:pt modelId="{${guidOf(n, k + 1)}}"><dgm:prSet phldrT="[Text]"/><dgm:spPr/><dgm:t><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${esc(t)}</a:t></a:r></a:p></dgm:t></dgm:pt>`,
    )
    .join('');
  const cxns = items
    .map(
      (_t, k) =>
        `<dgm:cxn modelId="{${guidOf(n, 100 + k)}}" srcId="{${guidOf(n, 0)}}" destId="{${guidOf(n, k + 1)}}" srcOrd="${k}" destOrd="0"/>`,
    )
    .join('');
  const data =
    `${XML}<dgm:dataModel xmlns:dgm="${DGM}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dgm:ptLst>` +
    `<dgm:pt modelId="{${guidOf(n, 0)}}" type="doc"><dgm:prSet loTypeId="urn:microsoft.com/office/officeart/2005/8/layout/process1" loCatId="process" qsTypeId="urn:microsoft.com/office/officeart/2005/8/quickstyle/simple1" qsCatId="simple" csTypeId="urn:microsoft.com/office/officeart/2005/8/colors/accent1_2" csCatId="accent1"/><dgm:spPr/><dgm:t><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></dgm:t></dgm:pt>` +
    `${pts}</dgm:ptLst><dgm:cxnLst>${cxns}</dgm:cxnLst><dgm:bg/><dgm:whole/>` +
    `<dgm:extLst><a:ext uri="http://schemas.microsoft.com/office/drawing/2008/diagram"><dsp:dataModelExt xmlns:dsp="${DSP}" relId="rIdDsp${n}" minVer="http://schemas.openxmlformats.org/drawingml/2006/diagram"/></a:ext></dgm:extLst></dgm:dataModel>`;
  const layout = `${XML}<dgm:layoutDef xmlns:dgm="${DGM}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" uniqueId="urn:microsoft.com/office/officeart/2005/8/layout/process1"><dgm:title val=""/><dgm:desc val=""/><dgm:catLst><dgm:cat type="process" pri="1000"/></dgm:catLst><dgm:layoutNode name="Name0"><dgm:alg type="lin"/><dgm:shape xmlns:r="${REL}" r:blip=""><dgm:adjLst/></dgm:shape><dgm:presOf/><dgm:forEach name="Name1" axis="ch" ptType="node"><dgm:layoutNode name="node"><dgm:alg type="tx"/><dgm:shape xmlns:r="${REL}" type="roundRect" r:blip=""><dgm:adjLst/></dgm:shape><dgm:presOf axis="desOrSelf" ptType="node"/></dgm:layoutNode></dgm:forEach></dgm:layoutNode></dgm:layoutDef>`;
  const style = `${XML}<dgm:styleDef xmlns:dgm="${DGM}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" uniqueId="urn:microsoft.com/office/officeart/2005/8/quickstyle/simple1"><dgm:title val=""/><dgm:desc val=""/><dgm:catLst><dgm:cat type="simple" pri="10100"/></dgm:catLst><dgm:scene3d><a:camera prst="orthographicFront"/><a:lightRig rig="threePt" dir="t"/></dgm:scene3d><dgm:styleLbl name="node1"><dgm:scene3d><a:camera prst="orthographicFront"/><a:lightRig rig="threePt" dir="t"/></dgm:scene3d><dgm:sp3d/><dgm:txPr/><dgm:style><a:lnRef idx="2"><a:scrgbClr r="0" g="0" b="0"/></a:lnRef><a:fillRef idx="1"><a:scrgbClr r="0" g="0" b="0"/></a:fillRef><a:effectRef idx="0"><a:scrgbClr r="0" g="0" b="0"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></dgm:style></dgm:styleLbl></dgm:styleDef>`;
  const colors = `${XML}<dgm:colorsDef xmlns:dgm="${DGM}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" uniqueId="urn:microsoft.com/office/officeart/2005/8/colors/accent1_2"><dgm:title val=""/><dgm:desc val=""/><dgm:catLst><dgm:cat type="accent1" pri="11200"/></dgm:catLst><dgm:styleLbl name="node1"><dgm:fillClrLst meth="repeat"><a:schemeClr val="accent1"/></dgm:fillClrLst><dgm:linClrLst meth="repeat"><a:schemeClr val="lt1"/></dgm:linClrLst><dgm:effectClrLst/><dgm:txLinClrLst/><dgm:txFillClrLst meth="repeat"><a:schemeClr val="lt1"/></dgm:txFillClrLst><dgm:txEffectClrLst/></dgm:styleLbl></dgm:colorsDef>`;
  const w = Math.floor(emu(8) / items.length);
  const dsp = items
    .map(
      (t, k) =>
        `<dsp:sp modelId="{${guidOf(n, 200 + k)}}"><dsp:nvSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvSpPr/></dsp:nvSpPr><dsp:spPr><a:xfrm><a:off x="${k * w + 50000}" y="300000"/><a:ext cx="${w - 200000}" cy="1200000"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></dsp:spPr><dsp:style><a:lnRef idx="2"><a:scrgbClr r="0" g="0" b="0"/></a:lnRef><a:fillRef idx="1"><a:scrgbClr r="0" g="0" b="0"/></a:fillRef><a:effectRef idx="0"><a:scrgbClr r="0" g="0" b="0"/></a:effectRef><a:fontRef idx="minor"><a:schemeClr val="lt1"/></a:fontRef></dsp:style><dsp:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="en-US" sz="1600"/><a:t>${esc(t)}</a:t></a:r></a:p></dsp:txBody><dsp:txXfrm><a:off x="${k * w + 50000}" y="300000"/><a:ext cx="${w - 200000}" cy="1200000"/></dsp:txXfrm></dsp:sp>`,
    )
    .join('');
  const drawing = `${XML}<dsp:drawing xmlns:dgm="${DGM}" xmlns:dsp="${DSP}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dsp:spTree><dsp:nvGrpSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr/>${dsp}</dsp:spTree></dsp:drawing>`;
  const base = `ppt/diagrams`;
  pkg.add(`${base}/data${n}.xml`, data, `${CT}.drawingml.diagramData+xml`);
  pkg.add(`${base}/layout${n}.xml`, layout, `${CT}.drawingml.diagramLayout+xml`);
  pkg.add(`${base}/quickStyle${n}.xml`, style, `${CT}.drawingml.diagramStyle+xml`);
  pkg.add(`${base}/colors${n}.xml`, colors, `${CT}.drawingml.diagramColors+xml`);
  pkg.add(
    `${base}/drawing${n}.xml`,
    drawing,
    'application/vnd.ms-office.drawingml.diagramDrawing+xml',
  );
  const dm = pkg.rel(slide, `${REL}/diagramData`, `../diagrams/data${n}.xml`);
  const lo = pkg.rel(slide, `${REL}/diagramLayout`, `../diagrams/layout${n}.xml`);
  const qs = pkg.rel(slide, `${REL}/diagramQuickStyle`, `../diagrams/quickStyle${n}.xml`);
  const cs = pkg.rel(slide, `${REL}/diagramColors`, `../diagrams/colors${n}.xml`);
  pkg.rel(
    slide,
    'http://schemas.microsoft.com/office/2007/relationships/diagramDrawing',
    `../diagrams/drawing${n}.xml`,
    false,
    `rIdDsp${n}`,
  );
  return frame(
    id,
    { x: emu(1), y: emu(1.5), cx: emu(8), cy: emu(1.8) },
    DGM,
    `<dgm:relIds xmlns:dgm="${DGM}" r:dm="${dm}" r:lo="${lo}" r:qs="${qs}" r:cs="${cs}"/>`,
    `Diagram ${n}`,
  );
}

function guidOf(n: number, k: number): string {
  return `D1A6${String(n).padStart(4, '0')}-0000-4000-8000-${String(k).padStart(12, '0')}`;
}

/** A minimal real .xlsx with the given rows (inline strings and numbers). */
export function xlsx(rows: Array<Array<string | number>>): Uint8Array {
  const col = (c: number): string => String.fromCharCode(65 + c);
  const sheet =
    `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>` +
    rows
      .map(
        (row, ri) =>
          `<row r="${ri + 1}">` +
          row
            .map((v, ci) =>
              typeof v === 'number'
                ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>`
                : `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`,
            )
            .join('') +
          '</row>',
      )
      .join('') +
    '</sheetData></worksheet>';
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    ),
    '_rels/.rels': strToU8(
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    ),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  };
  return zipSync(files, { mtime: new Date('2026-01-01T00:00:00Z') });
}

let oleSeq = 0;
function ole(pkg: Pkg, slide: string, id: number, withAlternate: boolean): string {
  const n = ++oleSeq;
  pkg.defaultType('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  pkg.set(
    `ppt/embeddings/Microsoft_Excel_Worksheet${n}.xlsx`,
    xlsx([
      ['Region', 'Q1', 'Q2'],
      ['North', 1200, 1350],
      ['South', 980, 1010.5],
    ]),
  );
  const emb = pkg.rel(slide, `${REL}/package`, `../embeddings/Microsoft_Excel_Worksheet${n}.xlsx`);
  const img = pkg.addImage(slide, png(120, 60, { seed: 40 + n, noise: 0, base: [240, 240, 240] }));
  const b = { x: emu(1.5), y: emu(1.4), cx: emu(6), cy: emu(3) };
  const fallbackPic = `<p:pic><p:nvPicPr><p:cNvPr id="0" name=""/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${img}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
  const oleFrame = (inner: string): string =>
    frame(
      id,
      b,
      'http://schemas.openxmlformats.org/presentationml/2006/ole',
      inner,
      `Object ${id}`,
    );
  const modern = oleFrame(
    `<p:oleObj name="Worksheet" r:id="${emb}" imgW="5486400" imgH="2743200" progId="Excel.Sheet.12"><p:embed/>${fallbackPic}</p:oleObj>`,
  );
  if (!withAlternate) return modern;
  const legacy = oleFrame(
    `<p:oleObj spid="_x0000_s${1024 + n}" name="Worksheet" r:id="${emb}" imgW="5486400" imgH="2743200" progId="Excel.Sheet.12"><p:embed/></p:oleObj>`,
  );
  return `<mc:AlternateContent xmlns:mc="${MC}"><mc:Choice xmlns:v="urn:schemas-microsoft-com:vml" Requires="v">${legacy}</mc:Choice><mc:Fallback>${modern}</mc:Fallback></mc:AlternateContent>`;
}

function equation(id: number, tex: string): string {
  const mathRuns = tex
    .split(' ')
    .map(
      (t) =>
        `<m:r><a:rPr lang="en-US" i="1"><a:latin typeface="Cambria Math"/></a:rPr><m:t>${esc(t)}</m:t></m:r>`,
    )
    .join('');
  const b = { x: emu(1), y: emu(3.6), cx: emu(8), cy: emu(0.8) };
  const choice = sp(id, b, {
    name: `Equation ${id}`,
    txBox: true,
    text: txBody(
      `<a:p><a14:m><m:oMathPara xmlns:m="${M}"><m:oMathParaPr><m:jc m:val="centerGroup"/></m:oMathParaPr><m:oMath xmlns:m="${M}">${mathRuns}<m:sSup><m:e><m:r><a:rPr lang="en-US" i="1"><a:latin typeface="Cambria Math"/></a:rPr><m:t>x</m:t></m:r></m:e><m:sup><m:r><a:rPr lang="en-US" i="1"><a:latin typeface="Cambria Math"/></a:rPr><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath></m:oMathPara></a14:m><a:endParaRPr lang="en-US"/></a:p>`,
    ),
  });
  // Same id in both branches, as PowerPoint writes it.
  const fallback = sp(id, b, {
    name: `Equation ${id}`,
    txBox: true,
    text: txBody(p(r(`${tex} x^2`, ' sz="1800"'))),
  });
  return `<mc:AlternateContent xmlns:mc="${MC}"><mc:Choice Requires="a14">${choice}</mc:Choice><mc:Fallback>${fallback}</mc:Fallback></mc:AlternateContent>`;
}

async function smartArtDeck(n: number, items: number): Promise<Uint8Array> {
  dgmSeq = 0;
  const pkg = await blank(n);
  pkg.slides().forEach((s, i) => {
    const labels = Array.from(
      { length: items },
      (_, k) => `${['Plan', 'Build', 'Test', 'Ship', 'Learn', 'Grow'][k % 6]} ${i + 1}.${k + 1}`,
    );
    pkg.appendShapes(
      s,
      heading(i) +
        smartArt(pkg, s, 3, labels) +
        sp(
          4,
          { x: emu(1), y: emu(3.6), cx: emu(8), cy: emu(1) },
          { txBox: true, text: txBody(p(r(sentence(i), ' sz="1400"'))) },
        ),
    );
  });
  return pkg.bytes();
}

async function oleDeck(withAlternate: boolean): Promise<Uint8Array> {
  oleSeq = 0;
  const pkg = await blank(2);
  pkg.slides().forEach((s, i) => {
    pkg.appendShapes(s, heading(i) + ole(pkg, s, 3, withAlternate));
    if (withAlternate) declare(pkg, s, '');
  });
  return pkg.bytes();
}

async function embeddedFonts(): Promise<Uint8Array> {
  const pkg = await blank(2);
  const fonts = ['Corpus Sans', 'Corpus Serif'];
  const lst: string[] = [];
  fonts.forEach((f, k) => {
    // Obfuscated font data is opaque bytes to every tool: deterministic filler is enough.
    const data = new Uint8Array(4096).map((_v, j) => (j * 7 + k) & 0xff);
    const name = `ppt/fonts/font${k + 1}.fntdata`;
    pkg.defaultType('fntdata', 'application/x-fontdata');
    pkg.set(name, data);
    const rid = pkg.rel('ppt/presentation.xml', `${REL}/font`, `fonts/font${k + 1}.fntdata`);
    lst.push(
      `<p:embeddedFont><p:font typeface="${f}" pitchFamily="2" charset="0"/><p:regular r:id="${rid}"/></p:embeddedFont>`,
    );
  });
  pkg.replace(
    'ppt/presentation.xml',
    /(<p:notesSz [^>]*\/>)/,
    `$1<p:embeddedFontLst>${lst.join('')}</p:embeddedFontLst>`,
  );
  pkg.replace(
    'ppt/presentation.xml',
    /<p:presentation /,
    '<p:presentation embedTrueTypeFonts="1" ',
  );
  pkg
    .slides()
    .forEach((s, i) =>
      pkg.appendShapes(
        s,
        sp(
          2,
          { x: emu(0.5), y: emu(0.4), cx: emu(9), cy: emu(0.9) },
          {
            txBox: true,
            text: txBody(p(r(title(i), ' sz="3200"', `<a:latin typeface="${fonts[0]}"/>`))),
          },
        ) +
          sp(
            3,
            { x: emu(0.5), y: emu(1.5), cx: emu(9), cy: emu(2) },
            {
              txBox: true,
              text: txBody(p(r(sentence(i), ' sz="1800"', `<a:latin typeface="${fonts[1]}"/>`))),
            },
          ),
      ),
    );
  return pkg.bytes();
}

async function activeX(): Promise<Uint8Array> {
  const pkg = await blank(1);
  const s = pkg.slides()[0]!;
  pkg.add(
    'ppt/activeX/activeX1.xml',
    `${XML}<ax:ocx ax:classid="{8BD21D10-EC42-11CE-9E0D-00AA006002F3}" ax:persistence="persistPropertyBag" xmlns:ax="http://schemas.microsoft.com/office/2006/activeX" xmlns:r="${REL}"><ax:ocxPr ax:name="Value" ax:value="Type here"/><ax:ocxPr ax:name="FontName" ax:value="Calibri"/></ax:ocx>`,
    'application/vnd.ms-office.activeX+xml',
  );
  const rid = pkg.rel(s, `${REL}/control`, '../activeX/activeX1.xml');
  const img = pkg.addImage(s, png(80, 20, { seed: 9, noise: 0, base: [250, 250, 250] }));
  pkg.appendShapes(s, heading(0));
  pkg.replace(
    s,
    '</p:spTree>',
    `</p:spTree><p:controls><mc:AlternateContent xmlns:mc="${MC}"><mc:Choice xmlns:v="urn:schemas-microsoft-com:vml" Requires="v"><p:control spid="_x0000_s1025" name="TextBox1" r:id="${rid}" imgW="2286000" imgH="457200"/></mc:Choice><mc:Fallback><p:control name="TextBox1" r:id="${rid}" imgW="2286000" imgH="457200"><p:pic><p:nvPicPr><p:cNvPr id="3" name="TextBox1"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${img}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${emu(2)}" y="${emu(2)}"/><a:ext cx="2286000" cy="457200"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:control></mc:Fallback></mc:AlternateContent></p:controls>`,
  );
  return pkg.bytes();
}

async function equations(): Promise<Uint8Array> {
  const pkg = await blank(2);
  pkg.slides().forEach((s, i) => {
    pkg.appendShapes(
      s,
      heading(i) +
        sp(
          3,
          { x: emu(1), y: emu(1.3), cx: emu(8), cy: emu(2) },
          {
            txBox: true,
            text: txBody(p(r(`Growth of ${12 + i}% compounds as follows:`, ' sz="1800"'))),
          },
        ) +
        equation(4, i ? 'a + b = c' : 'E = m c'),
    );
    declare(pkg, s, '');
  });
  return pkg.bytes();
}

async function ink(): Promise<Uint8Array> {
  const pkg = await blank(1);
  const s = pkg.slides()[0]!;
  pkg.add(
    'ppt/ink/ink1.xml',
    `<inkml:ink xmlns:inkml="http://www.w3.org/2003/InkML"><inkml:definitions><inkml:context xml:id="ctx0"><inkml:inkSource xml:id="inkSrc0"><inkml:traceFormat><inkml:channel name="X" type="integer"/><inkml:channel name="Y" type="integer"/></inkml:traceFormat></inkml:inkSource></inkml:context><inkml:brush xml:id="br0"><inkml:brushProperty name="width" value="0.05" units="cm"/><inkml:brushProperty name="color" value="#E71224"/></inkml:brush></inkml:definitions><inkml:trace contextRef="#ctx0" brushRef="#br0">0 0, 100 50, 200 120, 300 80, 400 160</inkml:trace></inkml:ink>`,
    'application/inkml+xml',
  );
  const rid = pkg.rel(
    s,
    'http://schemas.microsoft.com/office/2011/relationships/ink',
    '../ink/ink1.xml',
  );
  const img = pkg.addImage(s, png(100, 40, { seed: 11, noise: 0 }));
  const b = { x: emu(2), y: emu(2), cx: emu(3), cy: emu(1.2) };
  pkg.appendShapes(
    s,
    heading(0) +
      `<mc:AlternateContent xmlns:mc="${MC}"><mc:Choice Requires="p14"><p14:contentPart bwMode="auto" r:id="${rid}"><p14:nvContentPartPr><p14:cNvPr id="3" name="Ink 3"/><p14:cNvContentPartPr/><p14:nvPr/></p14:nvContentPartPr><p14:xfrm><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></p14:xfrm></p14:contentPart></mc:Choice>` +
      `<mc:Fallback><p:pic><p:nvPicPr><p:cNvPr id="3" name="Ink 3"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${img}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${b.x}" y="${b.y}"/><a:ext cx="${b.cx}" cy="${b.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></mc:Fallback></mc:AlternateContent>`,
  );
  declare(pkg, s, 'p14');
  return pkg.bytes();
}

/** Shapes whose Choice and Fallback carry different geometry but the same id (sp in both). */
async function alternateShapes(): Promise<Uint8Array> {
  const pkg = await blank(1);
  const s = pkg.slides()[0]!;
  const b = { x: emu(1), y: emu(1.5), cx: emu(4), cy: emu(2) };
  pkg.appendShapes(
    s,
    heading(0) +
      `<mc:AlternateContent xmlns:mc="${MC}"><mc:Choice Requires="a14">${sp(3, b, { geom: 'roundRect', fill: solid('4472C4'), text: txBody(p(r('Modern branch text', ' sz="2000"'))), spPrExtra: '' })}</mc:Choice><mc:Fallback>${sp(3, b, { fill: solid('4472C4'), text: txBody(p(r('Fallback branch text', ' sz="2000"'))) })}</mc:Fallback></mc:AlternateContent>` +
      // Unknown, non-ignorable extension inside an ignorable namespace.
      sp(
        4,
        { x: emu(5.5), y: emu(1.5), cx: emu(3.5), cy: emu(2) },
        {
          fill: solid('ED7D31'),
          text: txBody(p(r(sentence(3), ' sz="1400"'))),
          spPrExtra:
            '<a:extLst><a:ext uri="{FFFFFFFF-0000-4000-8000-000000000001}"><x99:future xmlns:x99="urn:example:future" val="1"/></a:ext></a:extLst>',
        },
      ),
  );
  declare(pkg, s, 'a14 p14');
  return pkg.bytes();
}

export const family: Family = {
  name: 'smartart-ole-embedded',
  cases: [
    make(
      'smartart-process',
      'SmartArt process (data, layout, style, colours, drawing parts) with 4 items on 2 slides',
      ['smartart', 'dgm'],
      () => smartArtDeck(2, 4),
    ),
    make(
      'smartart-many',
      'SmartArt with 6 items on 3 slides (one diagram per slide)',
      ['smartart', 'dgm'],
      () => smartArtDeck(3, 6),
    ),
    make(
      'ole-xlsx',
      'Embedded Excel worksheet (real xlsx) as an OLE object with a preview picture',
      ['ole', 'embedded-xlsx'],
      () => oleDeck(false),
    ),
    make(
      'ole-xlsx-alternate',
      'OLE object wrapped in mc:AlternateContent (VML choice, modern fallback)',
      ['ole', 'alternate-content'],
      () => oleDeck(true),
    ),
    make(
      'embedded-fonts',
      'Two embedded fonts (fntdata parts) used by the slide text',
      ['embedded-fonts'],
      embeddedFonts,
    ),
    make(
      'activex',
      'ActiveX TextBox control (activeX part, p:controls with mc fallback picture)',
      ['activex', 'alternate-content'],
      activeX,
    ),
    make(
      'equations',
      'Equations as a14:m / m:oMath with text fallback, same id in both branches',
      ['equations', 'alternate-content'],
      equations,
    ),
    make(
      'ink',
      'Ink annotation (p14:contentPart + InkML part) with a picture fallback',
      ['ink', 'alternate-content'],
      ink,
    ),
    make(
      'alternate-shapes',
      'Shape in mc:AlternateContent (same id in Choice and Fallback) plus an unknown extLst extension',
      ['alternate-content', 'ext'],
      alternateShapes,
    ),
  ],
};
