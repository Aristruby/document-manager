const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  try {
    const p = await b.newPage({ viewport: { width: 1308, height: 730 } })
    p.setDefaultTimeout(4500)
    p.on('pageerror', console.error)
    await p.addInitScript(() => {
      window.calls = []
      window.webkit = {
        messageHandlers: {
          host: {
            async postMessage({ op, data }) {
              if (op === 'load') return localStorage.db
              if (op === 'save') return (localStorage.db = data)
              if (op === 'cancelAI') {
                window.resume?.()
                return true
              }
              if (op === 'ai') {
                const [system, user] = JSON.parse(data).messages
                window.calls.push([system.content, user.content])
                let content = '分析 [1.1]'
                if (user.content.startsWith('{')) {
                  const spec = JSON.parse(user.content)
                  if (window.stopNext && spec.上文末尾)
                    await new Promise((resolve) => (window.resume = resolve))
                  content = spec.部分数
                    ? '内部提纲'
                    : ('第' + window.calls.length + '节').padEnd(
                        spec.本次目标字数,
                        '文',
                      )
                }
                return JSON.stringify({ choices: [{ message: { content } }] })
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
        .last()
        .click()
    await click('settings')
    await p.fill('#url', 'http://localhost:9000')
    await p.fill('#model', 'test')
    await click('config')
    await click('open:0')
    await p.evaluate(() => {
      const t = document.querySelector('#text')
      t.innerHTML = Array.from(
        { length: 23 },
        (_, i) => '<p>原文第' + (i + 1) + '段。</p>',
      ).join('')
      t.dispatchEvent(new Event('input'))
    })
    const before = await p.innerText('#text')
    await click('ai')
    await p.fill('#prompt', '按第一人称文学化扩写至2万字')
    await p.waitForSelector('#expandLength')
    assert.equal(await p.getAttribute('#expandLength', 'placeholder'), '20000')
    await click('send')
    await p.waitForSelector('[data-a="report"]')
    const calls = await p.evaluate(() => window.calls)
    assert.equal(calls.length, 13)
    assert.ok(calls.every(([s]) => !s.includes('严格基于材料')))
    assert.ok(calls[1][1].includes('原文第23段'))
    assert.ok(JSON.parse(calls[2][1]).上文末尾)
    assert.equal(
      (await p.innerText('.response')).replace(/\s/g, '').length,
      20000,
    )
    assert.doesNotMatch(await p.innerText('.response'), /提纲|出处未匹配/)
    assert.equal(await p.innerText('#text'), before)
    assert.equal(
      await p.evaluate(() => JSON.parse(localStorage.db).history.length),
      1,
    )
    await click('ask:3')
    await click('send')
    await p.waitForSelector('.response a')
    await click('ask:2')
    await p.fill('#prompt', '展开这一部分的心理描写')
    await p.fill('#expandLength', '4000')
    await p.evaluate(() => (window.stopNext = true))
    await click('send')
    await p.waitForFunction(() => !!window.resume)
    await click('cancelAI')
    await p.waitForFunction(() =>
      document.querySelector('#progress')?.textContent.includes('已保留'),
    )
    await click('history')
    await click('loadHistory:2')
    await click('report')
    await p.waitForFunction(() =>
      document.querySelector('#title')?.value.includes('扩写稿'),
    )
    assert.equal(await p.locator('#text p').count(), 12)
    console.log('expansion, history, cancellation and separate analysis passed')
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
