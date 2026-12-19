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
          async postMessage({ op, source, data, provider, url, value }) {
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
            if (op !== 'research') return true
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
  await browser.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
