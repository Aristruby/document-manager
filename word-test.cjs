const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const zip = require('jszip')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const p = await browser.newPage()
    p.setDefaultTimeout(4500)
    p.on('pageerror', console.error)
    await p.addInitScript(() => {
      window.webkit = {
        messageHandlers: {
          host: {
            async postMessage({ op, data, word }) {
              if (op === 'load') return localStorage.db
              if (op === 'save') return (localStorage.db = data)
              if (op === 'export') {
                window.word = word
                return 'test.docx'
              }
            },
          },
        },
      }
    })
    await p.goto('file://' + process.cwd() + '/web/index.html')
    const click = (a) =>
      p
        .locator('[data-a="' + a + '"]')
        .first()
        .click()
    await click('open:0')
    await p.fill('#title', '城市绿地观察记录')
    await p.evaluate(() => {
      const t = document.querySelector('#text')
      t.innerHTML =
        '<p>一、观察目的</p><p>比较步道两侧的树荫与座椅分布，记录行人从入口到河边的步行时间。每周安排两次观察，分别在工作日和周末进行。</p><p><b>观察地点</b>为滨水公园，<u>观察时间</u>为上午 9:00。<i>Park A</i> 为第一组样本。</p><blockquote>树下的长椅最先坐满，空旷的广场上很少有人停留。</blockquote><ol><li>标出观察点</li><li>核对记录</li></ol><table><tr><th>地点</th><th>停留时长</th></tr><tr><td>西侧入口</td><td>三分钟</td></tr></table>'
      t.dispatchEvent(new Event('input'))
    })
    for (const [i, font, sz, spacing, gap, indent] of [
      [1, 'Songti SC', 27, 540, 90, 540],
      [3, 'Kaiti SC', 29, 570, 210, 570],
      [0, 'PingFang SC', 26, 497, 210, 0],
    ]) {
      await click('layout')
      await p.selectOption('#layoutTemplate', String(i))
      await click('applyLayout')
      await click('export:0')
      await click('writeFile:0:docx')
      await p.waitForSelector('.exportChoices', { state: 'hidden' })
      const bytes = Buffer.from(await p.evaluate(() => window.word), 'base64')
      if (process.env.WORD_PREVIEW)
        require('node:fs').writeFileSync(
          process.env.WORD_PREVIEW + '/' + i + '.docx',
          bytes,
        )
      const xml = await (await zip.loadAsync(bytes))
        .file('word/document.xml')
        .async('string')
      for (const item of [
        'w:eastAsia="' + font + '"',
        'w:ascii="' + font + '"',
        'w:sz w:val="' + sz + '"',
        'w:line="' + spacing + '"',
        'w:after="' + gap + '"',
        'w:firstLine="' + indent + '"',
        'w:lineRule="exact"',
        'w:val="both"',
        'w:val="Heading2"',
        '<w:tbl>',
        '<w:gridCol w:w="4873"',
        '<w:numPr>',
        '<w:i/>',
        '<w:b/>',
        '<w:u ',
      ])
        assert.ok(xml.includes(item), item)
    }
    console.log('Word typography passed')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
