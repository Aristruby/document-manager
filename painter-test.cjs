const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const p = await browser.newPage()
    await p.goto('file://' + process.cwd() + '/web/index.html')
    await p.locator('[data-a="open:0"]').first().click()

    const brush = p.locator('[data-a=painter]')
    await p.evaluate(() => {
      const t = document.querySelector('#text')
      t.innerHTML =
        '<p><b><i><u>样本文字</u></i></b></p><p>目标文字测试</p><h2>标题</h2><p>下一段</p><blockquote>引用</blockquote><p>正文</p><p>普通</p><p>一二三四五</p>'
      t.dispatchEvent(new Event('input'))
    })
    const nth = (i) => p.locator('#text > *').nth(i)
    const paint = async (i, j) => {
      await nth(i).click()
      await brush.click()
      await nth(j).click()
    }
    await nth(0).locator('u').click()
    await brush.dblclick()
    assert.equal(await brush.getAttribute('aria-pressed'), 'true')
    await nth(1).click()
    assert.equal(await nth(1).locator('b i u').count(), 1)
    await nth(3).click()
    await p.keyboard.press('Escape')
    assert.equal(await brush.getAttribute('aria-pressed'), 'false')
    await paint(2, 3)
    assert.equal(await nth(3).evaluate((e) => e.localName), 'h2')
    await paint(4, 5)
    assert.equal(await nth(5).evaluate((e) => e.localName), 'blockquote')
    await paint(6, 3)
    await paint(6, 1)
    assert.equal(await nth(3).innerHTML(), '下一段')
    assert.equal(await nth(1).innerHTML(), '目标文字测试')
    await nth(0).locator('u').click()
    await brush.click()
    const pos = await nth(7).evaluate((el) => {
      const r = document.createRange()
      r.selectNodeContents(el)
      const { x, y, height, width } = r.getBoundingClientRect()
      return [x + width / 5, y + height / 2, x + (width * 3) / 5]
    })
    await p.mouse.move(pos[0], pos[1])
    await p.mouse.down()
    await p.mouse.move(pos[2], pos[1], { steps: 5 })
    await p.mouse.up()

    assert.equal(await nth(7).locator('b i u').textContent(), '二三')
    assert.equal(await brush.getAttribute('aria-pressed'), 'false')
    await p.locator('#saveStatus').click()
    await p.waitForFunction(() => localStorage.db?.includes('二三</u>'))
    await p.reload()
    await p.locator('[data-a="open:0"]').first().click()
    assert.equal(await nth(7).locator('b i u').textContent(), '二三')
    assert.equal(await nth(5).evaluate((e) => e.localName), 'blockquote')
    console.log('Format painter passed')
  } finally {
    await browser.close()
  }
})()
