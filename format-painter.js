// Keep the brush local to this editor so changing documents discards it.
export function installPainter(editor, button, toast) {
  let source, locked, started
  const blocks = 'p,div,h1,h2,h3,h4,h5,h6,blockquote,li,td,pre'
  const protectedNodes = 'a,img,[contenteditable="false"]'
  const tip = button.title
  const element = (node) => (node.nodeType === 1 ? node : node.parentElement)
  function reset() {
    source = null
    started = locked = false
    button.title = tip
    button.setAttribute('aria-pressed', 'false')
    editor.classList.remove('painting')
    if (document.querySelector('#toast')?.textContent.includes('格式刷'))
      document.querySelector('#toast').className = ''
  }
  button.setAttribute('aria-label', '格式刷')
  reset()
  function selection() {
    const s = getSelection()
    if (
      s.rangeCount &&
      editor.contains(s.anchorNode) &&
      editor.contains(s.focusNode)
    )
      return s.getRangeAt(0)
  }
  button.onclick = (e) => {
    e.preventDefault()
    if (source && e.detail !== 2) return reset()
    if (!source) {
      const r = selection()
      if (!r) return toast('请先选中样本文字，或把光标放在样本段落中')
      const start = r.startContainer
      let el = element(start.childNodes[r.startOffset] || start)
      if (!r.collapsed && start.nodeType !== Node.TEXT_NODE) {
        const walker = document.createTreeWalker(start, NodeFilter.SHOW_TEXT)
        while (walker.nextNode()) {
          if (r.intersectsNode(walker.currentNode)) {
            el = walker.currentNode.parentElement
            break
          }
        }
      }
      if (el.closest(protectedNodes)) return toast('请从可编辑的文字中取样')
      const block = el.closest(blocks)
      const tag = block?.classList.contains('outlineTitle')
        ? 'h2'
        : block?.localName
      source = {
        tag: block === editor || tag === 'div' ? 'p' : tag,
        bold:
          !!el.closest('b,strong') ||
          (document.queryCommandState('bold') &&
            !el.closest('h1,h2,h3,h4,h5,h6,.outlineTitle')),
        italic: !!el.closest('i,em') || document.queryCommandState('italic'),
        underline: !!el.closest('u') || document.queryCommandState('underline'),
      }
    }
    locked = e.detail === 2
    button.title = locked ? '连续格式刷 · 点击退出' : '取消格式刷'
    button.setAttribute('aria-pressed', 'true')
    editor.classList.add('painting')
    toast(
      (locked ? '连续格式刷' : '格式刷') + ' · 拖选文字或点击整段，Esc 退出',
    )
  }
  editor.addEventListener('mousedown', (e) => {
    started = source && e.button === 0 && !e.target.closest(protectedNodes)
  })
  editor.addEventListener('mouseup', (e) => {
    if (!started || !source) return
    started = false
    const r = selection()
    if (!r || e.target.closest(protectedNodes)) return
    const block = element(r.startContainer).closest(blocks)
    if (r.collapsed) {
      if (!block || block === editor) return
      r.selectNodeContents(block)
    }
    if (
      !r.toString().length ||
      r.cloneContents().querySelector(protectedNodes) ||
      element(r.startContainer).closest(protectedNodes)
    )
      return toast('请选中普通文字，避开图片和引用链接')
    const whole =
      block &&
      block !== editor &&
      block.contains(r.endContainer) &&
      r.toString() === block.textContent
    getSelection().removeAllRanges()
    getSelection().addRange(r)
    // Use native editing commands for undo, and leave list/table structure intact.
    document.execCommand('removeFormat')
    for (const cmd of ['bold', 'italic', 'underline']) {
      if (
        cmd === 'bold' &&
        element(getSelection().anchorNode).closest(
          'h1,h2,h3,h4,h5,h6,.outlineTitle',
        )
      )
        continue
      if (document.queryCommandIndeterm(cmd)) document.execCommand(cmd)
      if (document.queryCommandState(cmd) !== source[cmd])
        document.execCommand(cmd)
    }
    if (
      whole &&
      !block.matches('li,td,pre') &&
      /^(p|h[1-6]|blockquote)$/.test(source.tag) &&
      block.localName !== source.tag
    ) {
      const pid = block.dataset.pid
      document.execCommand('formatBlock', false, source.tag)
      const next = selection()
      const target = next && element(next.startContainer).closest(source.tag)
      if (target && editor.contains(target)) {
        if (block.contains(target) && block.childNodes.length === 1)
          block.replaceWith(target)
        if (pid) target.dataset.pid = pid
      }
    }
    editor.dispatchEvent(new Event('input'))
    if (!locked) reset()
  })
  button.cancelPainter = reset
}
