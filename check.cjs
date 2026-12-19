const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }),
    p = await b.newPage({ viewport: { width: 1300, height: 830 } })
  p.on('pageerror', console.error)
  await p.goto('file://' + process.cwd() + '/web/index.html')
  await p.screenshot({ path: '/tmp/wenshu.png' })
  p.setDefaultTimeout(2200)
  const click = (a) =>
    p
      .locator('[data-a="' + a + '"]')
      .first()
      .click()
  await click('open:0')
  await p.screenshot({ path: '/tmp/editor.png' })
  await click('project')
  await p.fill('#name', '试用')
  await click('add:project')
  await click('new')
  await p.fill('#title', '试验稿')
  await p.fill('#text', '这是试写。')
  await p.press('#text', 'End')
  await click('cite')
  await click('quote:3')
  console.log(await p.locator('#text').innerHTML())
  await click('ai')
  await click('scope')
  await p.locator('[value="3"][type=checkbox]').check()
  await click('picked')
  await click('ask:3')
  await click('send')
  console.log(await p.locator('.response').innerText())
  await p.reload()
  await click('go:p4')
  await p.locator('.row[data-a]').first().click()
  if (!(await p.locator('#text').innerText()).includes('城市公共空间'))
    throw Error('引用保存失败')
  await p.locator('#text a').click()
  console.log(await p.locator('#title').inputValue())
  await click('go:graph')
  console.log(await p.locator('g').count())
  const library = () => p.evaluate(() => JSON.parse(localStorage.db))
  await click('go:p3')
  await click('go:p1')
  await click('more:1')
  await click('trash:1')
  const before = await library()
  await click('deleteProject')
  await p.keyboard.press('Escape')
  assert.deepEqual(await library(), before)
  await click('deleteProject')
  await click('confirmDeleteProject:1')
  await click('back')
  assert.equal(await p.innerText('header strong'), '工作文档')
  await p.reload()
  const after = await library()
  assert.deepEqual(
    after.projects,
    before.projects.filter((_, i) => i !== 1),
  )
  assert.deepEqual(
    after.docs,
    before.docs.map((d) => ({
      ...d,
      ...(d.p === 1 ? { trash: true } : {}),
      p: d.p === 1 ? -1 : d.p > 1 ? d.p - 1 : d.p,
    })),
  )
  await click('go:trash')
  assert.equal(
    await p.locator('.row[data-a]').count(),
    before.docs.filter((d) => d.p === 1).length,
  )
  await click('restore:5')
  assert.equal((await library()).docs.find((d) => d.id === 5).trash, false)
  await click('restore:1')
  assert.equal((await library()).docs.find((d) => d.id === 1).p, -1)
  await click('project')
  await p.fill('#name', '空项目')
  await click('add:project')
  await click('deleteProject')
  await click('confirmDeleteProject:4')
  assert.deepEqual((await library()).projects, after.projects)
  console.log('project deletion passed')
  await b.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
