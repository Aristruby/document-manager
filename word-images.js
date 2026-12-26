import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  AlignmentType,
  LineRuleType,
  HeadingLevel,
  WidthType,
  TableLayoutType,
  BorderStyle,
  LevelFormat,
} from 'docx'

// CSS uses 96 px per inch. Word uses twentieths of a point for geometry
// and half points for text. Specify the CJK slot even on mixed-script runs.
const twips = (px) => Math.round(px * 15)
const margin = 1080
const page = { width: 11906, height: 16838 }
const bodyWidth = (page.width - 2 * margin) / 15
const block = 'p,div,h1,h2,h3,h4,h5,h6,pre,blockquote,ol,ul,li,table'
function face(name, px) {
  return {
    font: { ascii: name, hAnsi: name, eastAsia: name, cs: name },
    size: Math.round(px * 1.5),
    snapToGrid: false,
    language: { value: 'en-US', eastAsia: 'zh-CN' },
  }
}
export async function wordDocument(root, title, style) {
  const body = face(style.font, style.size)
  let listId = 0
  const numbering = []
  function paragraph(children, ctx, img = false) {
    const { heading, quote, cell, list } = ctx
    const px = heading ? style.size * 1.23 : style.size
    const indent =
      img || heading || quote || cell || list ? 0 : twips(style.indent * px)
    return new Paragraph({
      children,
      heading: heading ? HeadingLevel.HEADING_2 : undefined,
      keepNext: !!heading,
      alignment: img
        ? AlignmentType.CENTER
        : heading
          ? AlignmentType.LEFT
          : AlignmentType.JUSTIFIED,
      indent: list
        ? undefined
        : { firstLine: indent, left: quote ? twips(21) : 0 },
      numbering: list,
      border: quote
        ? {
            left: {
              style: BorderStyle.SINGLE,
              color: '157566',
              size: 18,
              space: 10,
            },
          }
        : undefined,
      spacing: {
        before: heading ? twips(px * 1.2) : img ? 180 : 0,
        after: twips(heading ? px * 0.55 : img ? 12 : style.gap),
        // Exact text line heights prevent Word's default line metrics from
        // changing the layout. Inline pictures need unconstrained height.
        line: img ? 240 : twips(px * (heading ? 1.5 : style.line)),
        lineRule: img ? LineRuleType.AUTO : LineRuleType.EXACT,
      },
    })
  }

  async function blocks(parent, ctx = {}) {
    const result = []
    let runs = []
    function flush(force = false) {
      if (!runs.length && !force) return
      result.push(paragraph(runs, ctx))
      runs = []
    }
    async function walk(node, marks = {}) {
      const tag = node.nodeName
      const run = {
        ...(ctx.heading ? face('PingFang SC', style.size * 1.23) : body),
        color: ctx.quote ? '59716B' : '252D30',
        bold: !!ctx.heading || ctx.header,
        ...marks,
      }
      if (node.nodeType === 3) {
        if (!runs.length && !node.data.trim() && parent.querySelector(block))
          return
        node.data
          .split(/\r?\n/)
          .forEach((text, i) =>
            runs.push(new TextRun({ ...run, text, break: i ? 1 : undefined })),
          )
        return
      }
      if (node.nodeType !== 1) return
      if (tag === 'BR') {
        if (parent.childNodes.length > 1)
          runs.push(new TextRun({ ...run, break: 1 }))
        return
      }
      if (tag === 'IMG') {
        if (!node.src.startsWith('data:image/png;base64,')) return
        flush()
        await node.decode()
        const w = node.naturalWidth,
          h = node.naturalHeight
        const scale = Math.min(1, (ctx.width || bodyWidth) / w, 900 / h)
        const data = Uint8Array.from(atob(node.src.split(',')[1]), (c) =>
          c.charCodeAt(0),
        )
        result.push(
          paragraph(
            [
              new ImageRun({
                type: 'png',
                data,
                transformation: {
                  width: Math.round(w * scale),
                  height: Math.round(h * scale),
                },
              }),
            ],
            ctx,
            true,
          ),
        )
        return
      }
      if (tag === 'TABLE' && node.rows.length) {
        flush()
        const rows = []
        const columns = Math.max(
          1,
          ...Array.from(node.rows, (row) =>
            Array.from(row.cells).reduce((sum, cell) => sum + cell.colSpan, 0),
          ),
        )
        const colWidth = Math.floor(twips(ctx.width || bodyWidth) / columns)
        for (const row of node.rows) {
          const cells = []
          for (const cell of row.cells) {
            const content = await blocks(cell, {
              cell: true,
              header: cell.tagName === 'TH',
              width: Math.max(1, (colWidth * cell.colSpan) / 15 - 12),
            })
            cells.push(
              new TableCell({
                children: content,
                columnSpan: cell.colSpan,
                width: { size: colWidth * cell.colSpan, type: WidthType.DXA },
              }),
            )
          }
          if (cells.length) rows.push(new TableRow({ children: cells }))
        }
        if (rows.length)
          result.push(
            new Table({
              rows,
              width: { size: columns * colWidth, type: WidthType.DXA },
              columnWidths: Array(columns).fill(colWidth),
              layout: TableLayoutType.FIXED,
              margins: { top: 90, bottom: 90, left: 90, right: 90 },
            }),
          )
        return
      }
      if (tag === 'UL' || tag === 'OL') {
        flush()
        const reference = 'list' + ++listId
        const ordered = tag === 'OL'
        numbering.push({
          reference,
          levels: [
            {
              level: 0,
              format: ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
              text: ordered ? '%1.' : '•',
              start: node.start || 1,
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 600, hanging: 360 } } },
            },
          ],
        })
        for (const li of node.children)
          result.push(
            ...(await blocks(li, { ...ctx, list: { reference, level: 0 } })),
          )
        return
      }
      if (node.matches(block)) {
        flush()
        const heading = node.matches('h1,h2,h3,h4,h5,h6,.outlineTitle')
        result.push(
          ...(await blocks(node, {
            ...ctx,
            heading,
            quote: ctx.quote || tag === 'BLOCKQUOTE',
          })),
        )
        return
      }
      const next = { ...marks }
      if (tag === 'B' || tag === 'STRONG') next.bold = true
      if (tag === 'EM' || tag === 'I') next.italics = true
      if (tag === 'U') next.underline = {}
      if (tag === 'A') next.color = '157566'
      for (const child of node.childNodes) await walk(child, next)
    }
    for (const child of parent.childNodes) await walk(child)
    flush(!result.length || result.at(-1) instanceof Table)
    return result
  }
  const content = await blocks(root)
  const heading = new Paragraph({
    heading: HeadingLevel.TITLE,
    keepNext: true,
    spacing: { before: 0, after: 300 },
    children: [
      new TextRun({
        ...face('PingFang SC', 25),
        bold: true,
        color: '252D30',
        text: title,
      }),
    ],
  })
  return Packer.toBase64String(
    new Document({
      creator: '文枢',
      title,
      styles: { default: { document: { run: body } } },
      numbering: { config: numbering },
      sections: [
        {
          properties: {
            page: {
              size: page,
              margin: {
                top: margin,
                bottom: margin,
                left: margin,
                right: margin,
              },
            },
          },
          children: [heading, ...content],
        },
      ],
    }),
  )
}
