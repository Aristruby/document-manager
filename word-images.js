import JSZip from 'jszip'

// AppKit writes formatted text but drops attachments from Office Open XML.
// Preserve its text layout and replace temporary markers with inline drawings.
export async function illustratedWord(root, makeTemplate) {
  const images = []
  for (const el of root.querySelectorAll('img')) {
    if (!el.src.startsWith('data:image/png;base64,')) {
      el.remove()
      continue
    }
    const image = new Image()
    image.src = el.src
    await image.decode()
    const scale = Math.min(420 / image.width, 560 / image.height, 1) * 12700
    const marker = 'WSPIC' + crypto.randomUUID().replaceAll('-', '')
    images.push({
      marker,
      bytes: el.src.split(',')[1],
      cx: Math.round(image.width * scale),
      cy: Math.round(image.height * scale),
    })
    el.replaceWith(marker)
  }
  const zip = await JSZip.loadAsync(await makeTemplate(), { base64: true })
  const read = (name) => zip.file(name).async('string')
  const path = 'word/document.xml',
    relPath = 'word/_rels/document.xml.rels',
    typesPath = '[Content_Types].xml'
  let xml = await read(path),
    rels = await read(relPath),
    types = await read(typesPath)
  const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/'
  const office =
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  for (const [i, { marker, bytes, cx, cy }] of images.entries()) {
    const id = 'wsPic' + (i + 1),
      file = 'media/' + id + '.png'
    zip.file('word/' + file, bytes, { base64: true })
    rels = rels.replace(
      '</Relationships>',
      '<Relationship Id="' +
        id +
        '" Type="' +
        office +
        '/image" Target="' +
        file +
        '"/></Relationships>',
    )
    if (!xml.includes(marker) || !rels.includes(id))
      throw Error('Word 插图定位失败，请尝试导出 PDF')
    xml = xml.replace(
      marker,
      `</w:t><w:drawing xmlns:wp="${drawing}wordprocessingDrawing" xmlns:a="${drawing}main" xmlns:pic="${drawing}picture" xmlns:r="${office}">
   <wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${i + 1}" name="${id}"/>
   <a:graphic><a:graphicData uri="${drawing}picture"><pic:pic>
    <pic:nvPicPr><pic:cNvPr id="${i + 1}" name="${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>
    <pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
    <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
   </pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing><w:t xml:space="preserve">`,
    )
  }
  if (!types.includes('Extension="png"'))
    types = types.replace(
      '</Types>',
      '<Default Extension="png" ContentType="image/png"/></Types>',
    )
  zip.file(path, xml)
  zip.file(relPath, rels)
  zip.file(typesPath, types)
  return zip.generateAsync({ type: 'base64' })
}
