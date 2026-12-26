const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage({ viewport: { width: 1308, height: 730 } })
  p.setDefaultTimeout(4000)
  p.on('pageerror', console.error)
  await p.addInitScript(() => {
    window.webkit = {
      messageHandlers: {
        host: {
          async postMessage({ op, data, png, prompt }) {
            if (op === 'load') return localStorage.db
            if (op === 'save') return (localStorage.db = data)
            if (op === 'savePNG') {
              window.png = png
              return 'test.png'
            }
            if (op === 'generateImage') {
              if (prompt !== '山川') throw Error('unexpected prompt')
              return window.png
            }
            if (op === 'ai')
              return JSON.stringify({
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        title: '写作',
                        steps: ['准备', '写作', '发布'],
                      }),
                    },
                  },
                ],
              })
            return false
          },
        },
      },
    }
  })
  await p.goto('file://' + process.cwd() + '/web/index.html')
  const click = (a) =>
    p
      .locator('[data-a="' + a + '"]')
      .last()
      .click()
  await click('open:0')
  await click('ai')
  await p.fill(
    '#prompt',
    '给我俄罗斯地图，在上面标出伊尔库茨克、布拉茨克、鄂霍次克这三个地方',
  )
  await click('send')
  await p.waitForSelector('#picture img')
  await p.screenshot({ path: '/tmp/ws-drawing-view.png' })
  const src = await p.getAttribute('#picture img', 'src')
  require('fs').writeFileSync(
    '/tmp/three-places.png',
    Buffer.from(src.split(',')[1], 'base64'),
  )
  await click('downloadImage')
  await click('addImage')
  await p.waitForSelector('#text img')
  await p.reload()
  await click('open:0')
  assert.ok((await p.getAttribute('#text img', 'src')) === src)
  const body = await p.locator('#text').textContent()
  await p.click('#text img')
  const photo = p.locator('#imageFrame img')
  const size = await photo.boundingBox()
  assert.ok(size.width > (await p.locator('#text img').boundingBox()).width)
  await click('larger')
  assert.ok((await photo.boundingBox()).width > size.width)
  await click('actual')
  assert.equal((await photo.boundingBox()).width, 1600)
  await p.mouse.move(620, 420)
  await p.mouse.down()
  await p.mouse.move(710, 480)
  await p.mouse.up()
  assert.ok((await photo.boundingBox()).x > (1308 - 1600) / 2)
  await click('fit')
  await p.keyboard.press('Escape')
  assert.equal(await photo.count(), 0)
  assert.equal(await p.locator('#text').textContent(), body)
  for (const key of ['Backspace', 'Delete', 'button']) {
    await p.click('#text img')
    await p.waitForSelector('#imageFrame button')
    if (key === 'button') await click('deletePicture')
    else await p.keyboard.press(key)
    await p.waitForSelector('#text img', { state: 'detached' })
    assert.equal(await p.locator('#text').textContent(), body)
    if (key !== 'button') {
      if (key === 'Delete') await p.click('#restoreImage')
      else await p.evaluate(() => document.execCommand('undo'))
      await p.waitForSelector('#text img')
    }
  }
  await p.reload()
  await click('open:0')
  assert.equal(await p.locator('#text img').count(), 0)
  await click('settings')
  await p.fill('#url', 'http://localhost:9000')
  await p.fill('#model', 'test')
  await click('config')
  await click('ai')
  await click('draw')
  await click('draw-flow')
  await p.fill('#drawPrompt', '写作步骤')
  await click('generate')
  await p.waitForSelector('#picture img')
  assert.match(await p.inputValue('#drawRows'), /准备/)
  await click('downloadImage')
  await click('draw-art')
  await p.fill('#drawPrompt', '山川')
  await click('generate')
  await p.waitForSelector('#picture img')
  console.log('drawing tests passed')
  await browser.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
