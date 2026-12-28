const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  const p = await b.newPage({ viewport: { width: 1308, height: 730 } })
  await p.addInitScript(() => {
    window.webkit = {
      messageHandlers: {
        host: {
          async postMessage({ op, data }) {
            if (op === 'load') return localStorage.db
            if (op === 'save') {
              if (window.failOnce) {
                window.failOnce = false
                throw Error('write test')
              }
              localStorage.db = data
              return true
            }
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
      .first()
      .click()
  await click('open:0')
  await click('ai')
  await p.screenshot({
    path: '/tmp/ws-count.png',
    clip: { x: 230, y: 68, width: 670, height: 75 },
  })
  await p.fill('#title', '测试标题')
  await p.fill('#text', '中文， A B 😀')
  assert.equal(await p.innerText('#count'), '6 字')
  await click('statistics')
  assert.match(await p.innerText('.dialog'), /英文单词/)
  await click('close')
  await p.evaluate(() => {
    const editor = document.querySelector('#text')
    editor.focus()
    editor.innerHTML = '<p>中文，</p><p><b>A B</b> 😀</p>'
    editor.dispatchEvent(new Event('input'))
    getSelection().setBaseAndExtent(editor.lastChild, 2, editor.firstChild.firstChild, 1)
  })
  await p.waitForFunction(() => document.querySelector('#count').textContent === '选中 5 字\n全文 6 字')
  assert.match(await p.innerText('#count'), /选中 5 字\s+全文 6 字/)
  await click('statistics')
  const stats = await p.innerText('.dialog')
  assert.match(stats, /选区字数统计/)
  assert.match(stats, /汉字\s*1/)
  assert.match(stats, /英文单词\s*2/)
  assert.match(stats, /段落\s*2/)
  assert.match(stats, /全文字数（含标点）\s*6 字/)
  await click('close')
  for (let width of [1308, 1150, 980]) {
    await p.setViewportSize({ width, height: 730 })
    assert.equal(await p.locator('#count').isVisible(), true)
    assert.ok(
      await p.evaluate(
        () =>
          document.querySelector('#saveStatus').getBoundingClientRect().right <=
          document.querySelector('section').getBoundingClientRect().right,
      ),
    )
  }
  await p.locator('#text').click()
  await p.waitForFunction(() => document.querySelector('#count').textContent === '6 字')
  await p.press('#text', 'End')
  await p.keyboard.type('1234567890')
  await click('go:all')
  await p.reload()
  await click('open:0')
  assert.equal(await p.inputValue('#title'), '测试标题')
  assert.match(await p.innerText('#text'), /1234567890/)
  await p.evaluate(() => (window.failOnce = true))
  await p.fill('#text', '重试保存')
  await p.waitForSelector('#saveStatus.danger', { timeout: 1500 })
  await p.waitForFunction(
    () => document.querySelector('#saveStatus').textContent === '已保存',
    null,
    { timeout: 4000 },
  )
  await p.reload()
  await click('open:0')
  assert.equal(await p.innerText('#text'), '重试保存')
  await b.close()
  console.log('live count and save retry passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
