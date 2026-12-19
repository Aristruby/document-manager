const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage({ viewport: { width: 1300, height: 810 } })
  p.setDefaultTimeout(2600)
  p.on('pageerror', console.error)
  await p.addInitScript(() => {
    window.webkit = {
      messageHandlers: {
        host: {
          async postMessage({
            op,
            source,
            data,
            provider,
            url,
            value,
            query,
            link,
          }) {
            if (op === 'testDeepSeek') return ['deepseek-v4-pro']
            if (op === 'load') return localStorage.db
            if (op === 'save') return (localStorage.db = data)
            const account = provider || url
            if (op === 'hasKey')
              return sessionStorage.getItem(account) === 'saved'
            if (op === 'storeKey') {
              sessionStorage.setItem(account, value ? 'saved' : '')
              return true
            }
            if (op === 'visit') {
              window.visited = link
              return true
            }
            if (op === 'ai') {
              window.lastRequest = JSON.parse(data)
              return JSON.stringify({
                choices: [
                  {
                    message: {
                      content: data.includes('网页摘要')
                        ? data.includes('错误编号')
                          ? '编造的答复 [99]'
                          : '根据摘要回答 [1]'
                        : '测试答复 [1.2]',
                    },
                  },
                ],
              })
            }
            if (op !== 'research') return true
            if (query === '搜索失败') throw Error('offline')
            if (source === 'web')
              return '<rss><channel><item><title>城市规划研究</title><link>https://example.com/city</link><description>城市绿地与交通规划</description></item></channel></rss>'
            const api = JSON.parse(data)
            if (api.skill_version !== '1.0.7') throw Error('wrong version')
            return JSON.stringify(
              {
                '/user/notebooks': {
                  books: [
                    {
                      bookId: '42',
                      book: { title: '试验书', author: '测试' },
                      noteCount: 1,
                      reviewCount: 2,
                    },
                  ],
                },
                '/book/bookmarklist': {
                  updated: [{ chapterUid: 1, markText: '划线例子' }],
                  chapters: [{ chapterUid: 1, title: '序章' }],
                },
                '/review/list/mine': {
                  reviews: [
                    {
                      review: {
                        content: api.synckey ? '第二页内容' : '我的想法',
                      },
                    },
                  ],
                  hasMore: api.synckey ? 0 : 1,
                  synckey: 33,
                },
                '/store/search': {
                  results: [
                    {
                      books: [
                        {
                          bookInfo: {
                            title: '书名',
                            author: '测试',
                            bookId: '42',
                          },
                        },
                      ],
                    },
                  ],
                },
              }[api.api_name],
            )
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
  await click('layout')
  await p.selectOption('#layoutTemplate', '1')
  await p.check('#useDefault')
  await p.screenshot({ path: '自动排版.png' })
  await click('applyLayout')
  await p.reload()
  await click('open:0')
  assert.equal(await p.getAttribute('#text', 'data-layout'), '1')
  await p.emulateMedia({ media: 'print' })
  assert.equal(await p.locator('#printTitle').isVisible(), true)
  assert.equal(await p.locator('aside').isVisible(), false)
  await p.emulateMedia({ media: 'screen' })
  await click('ai')
  await click('research')
  await p.waitForSelector('article #research')
  assert.equal(await p.locator('#shade.open').count(), 0)
  const bounds = await p.locator('article').boundingBox()
  assert.equal(bounds.x + bounds.width, 1300)
  await p.fill('#keywords', '城市')
  await click('lookup')
  await p.check('#hit0')
  await click('analyzeHits')
  assert.equal(await p.locator('.scopeList .line').count(), 2)
  await click('send')
  await p.locator('.response a').last().click()
  assert.equal(
    await p.getAttribute('.dialog [data-link]', 'data-link'),
    'https://example.com/city',
  )
  await click('close')
  await click('reader')
  await p.waitForSelector('article #readingKey')
  assert.equal(await p.locator('#shade.open').count(), 0)
  assert.equal(await p.locator('#text').isEditable(), true)
  await p.fill('#readingKey', 'wrk-test-only')
  await click('connectReader')
  await click('notes-0')
  await p.waitForSelector('#hit2')
  await click('selectHits')
  await click('keepHits')
  await p.waitForSelector('#sourceBody')
  assert.match(await p.innerText('#sourceBody'), /第二页内容/)
  assert.ok(
    !(await p.evaluate(() => localStorage.db)).includes('wrk-test-only'),
  )
  await click('research')
  await click('tab-books')
  await p.fill('#keywords', '书')
  await click('lookup')
  await p.waitForSelector('#hit0')
  console.log('layout, web, AI sources, WeRead passed')
  await p.reload()
  await click('reader')
  await p.waitForSelector('[data-a="unlink"]')
  await click('unlink')
  await p.waitForSelector('#readingKey')
  await click('hide')
  await click('settings')
  await p.fill('#url', 'https://api.deepseek.com/chat/completions')
  await p.fill('#model', 'deepseek-v4-pro')
  await click('testDeepSeek')
  assert.match(await p.innerText('#connectionResult'), /认证通过/)
  await p.fill('#url', 'https://example.com/test')
  assert.equal(await p.locator('#connectionCheck').isVisible(), false)
  await p.fill('#model', 'test')
  await p.fill('#key', 'synthetic-api-key')
  await click('config')
  await p.reload()
  await click('settings')
  await p.waitForSelector('#forgetKey')
  assert.ok(
    !(await p.evaluate(() => localStorage.db)).includes('synthetic-api-key'),
  )
  await click('config')
  await click('settings')
  await p.waitForSelector('#forgetKey')
  await p.check('#clearKey')
  await click('config')
  await p.reload()
  await click('settings')
  assert.equal(await p.locator('#forgetKey').isVisible(), false)
  console.log('credential settings passed')
  await click('config')
  await click('open:0')
  await click('ai')
  await p.fill('#prompt', '测试问题')
  await click('directAsk')
  assert.equal(await p.inputValue('#prompt'), '测试问题')
  assert.ok(await p.isChecked('#onlineQA'))
  await click('send')
  await p.waitForSelector('.pageSources button')
  await p.click('.response a')
  assert.equal(
    await p.evaluate(() => window.visited),
    'https://example.com/city',
  )
  assert.match(await p.innerText('.pageSources'), /城市规划研究/)
  const webRequest = await p.evaluate(() => window.lastRequest)
  assert.ok(!JSON.stringify(webRequest).includes('城市与自然'))
  assert.match(webRequest.messages[1].content, /城市绿地与交通规划/)
  await click('append')
  assert.match(await p.innerText('#text'), /https:\/\/example.com\/city/)
  await p.fill('#prompt', '错误编号')
  await click('send')
  await p.waitForSelector('.pageSources button')
  assert.doesNotMatch(await p.innerText('.response'), /编造的答复/)
  await p.fill('#prompt', '搜索失败')
  await click('send')
  await p.waitForFunction(() =>
    document.querySelector('#progress').textContent.includes('没有取得'),
  )
  assert.equal(await p.locator('.pageSources').count(), 0)
  await click('history')
  await click('loadHistory:1')
  assert.match(await p.innerText('.pageSources'), /城市规划研究/)
  await p.uncheck('#onlineQA')
  await click('send')
  await p.waitForSelector('.response')
  assert.equal(await p.innerText('.response'), '测试答复 [1.2]')
  const request = await p.evaluate(() => window.lastRequest)
  assert.equal(request.messages.length, 2)
  assert.deepEqual(request.messages[1], { role: 'user', content: '测试问题' })
  assert.ok(!JSON.stringify(request).includes('城市与自然'))
  assert.equal(await p.locator('.scopeList .line').count(), 0)
  await click('research')
  assert.equal(await p.inputValue('#keywords'), '测试问题')
  await click('lookup')
  await p.check('#hit0')
  await click('analyzeHits')
  assert.equal(await p.locator('.scopeList .line').count(), 1)
  await click('scope')
  await click('pickNone')
  await click('picked')
  await p.fill('#prompt', '第二个问题')
  await click('send')
  await p.waitForSelector('.response')
  assert.equal(
    await p.evaluate(() => window.lastRequest.messages[1].content),
    '第二个问题',
  )
  await p.reload()
  await click('ai')
  await p.waitForSelector('[data-a="directAsk"].chosen')
  await click('history')
  await click('loadHistory:0')
  assert.equal(await p.inputValue('#prompt'), '第二个问题')
  console.log('direct questions and isolated web sources passed')
  await browser.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
