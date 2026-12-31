// Shared, session-only facsimile. Rendering uses a private buffer so an interrupted
// page turn cannot leave half a page behind.
;(() => {
  'use strict'
  function createPDFPage(canvas, scroll, change, zh) {
    const MAX_PIXELS = 5_000_000
    const MIN_ZOOM = 0.5
    const MAX_ZOOM = 4
    const ownerDoc = canvas.ownerDocument
    const view = ownerDoc && ownerDoc.defaultView

    let currentDoc = null
    let activePage = null
    let renderTask = null
    let currentPage = 0
    let total = 0
    let zoomFactor = 1
    let seq = 0
    let destroyed = false
    let lastW = scroll.clientWidth
    let lastH = scroll.clientHeight
    let resizeTimer = 0
    let swipe = null
    const pointers = new Set()

    const text = (en, cn) => (zh ? cn : en)
    const isZoomed = () => zoomFactor > 1.001

    function emit(error, busy) {
      if (typeof change === 'function') {
        change({
          page: currentPage,
          total,
          zoom: zoomFactor,
          error: error || null,
          busy: Boolean(busy),
        })
      }
    }

    function syncScroll() {
      const zoomed = isZoomed()
      scroll.style.overflow = zoomed ? 'auto' : 'hidden'
      scroll.style.webkitOverflowScrolling = 'touch'
      scroll.style.touchAction = zoomed ? 'pan-x pan-y' : 'pan-y'
      scroll.style.overscrollBehavior = 'contain'
    }

    function boxSize() {
      const cs = view && view.getComputedStyle ? view.getComputedStyle(scroll) : null
      const px = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 0
      const py = cs ? (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) : 0
      return {
        w: Math.max(1, (scroll.clientWidth || 300) - px),
        h: Math.max(1, (scroll.clientHeight || 400) - py),
      }
    }

    function cancelActive() {
      if (renderTask) {
        try {
          renderTask.cancel()
        } catch {}
        renderTask = null
      }
    }

    async function render(pageNum) {
      const id = ++seq
      cancelActive()
      currentPage = pageNum
      syncScroll()
      emit(null, true)

      let tmp = null
      try {
        const page = await currentDoc.getPage(pageNum)
        if (destroyed || id !== seq) return

        const base = page.getViewport({ scale: 1 })
        const { w: availW, h: availH } = boxSize()
        const fitScale = Math.min(availW / base.width, availH / base.height)
        if (!Number.isFinite(fitScale) || fitScale <= 0)
          throw new Error(text('Invalid page size', '页面尺寸无效'))
        const cssScale = fitScale * zoomFactor
        const dpr = Math.max(1, (view && view.devicePixelRatio) || 1)
        const maxScale = Math.sqrt(MAX_PIXELS / Math.max(1, base.width * base.height))
        const vp = page.getViewport({
          scale: Math.min(cssScale * dpr, maxScale, 8192 / Math.max(base.width, base.height)),
        })
        const bw = Math.max(1, Math.floor(vp.width))
        const bh = Math.max(1, Math.floor(vp.height))

        tmp = ownerDoc.createElement('canvas')
        tmp.width = bw
        tmp.height = bh
        const tctx = tmp.getContext('2d', { alpha: false }) || tmp.getContext('2d')
        tctx.fillStyle = '#fff'
        tctx.fillRect(0, 0, bw, bh)

        // Hidden WKWebViews suspend requestAnimationFrame. Use PDF.js' synchronous
        // drawing intent for offscreen pages so a suspended tab can finish loading.
        const task = page.render({
          canvasContext: tctx,
          viewport: vp,
          intent: ownerDoc.hidden ? 'print' : 'display',
        })
        renderTask = task
        await task.promise

        if (destroyed || id !== seq) return
        renderTask = null

        canvas.width = bw
        canvas.height = bh
        canvas.style.width = Math.max(1, Math.round(base.width * cssScale)) + 'px'
        canvas.style.height = Math.max(1, Math.round(base.height * cssScale)) + 'px'
        const ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d')
        ctx.drawImage(tmp, 0, 0)

        if (activePage && activePage !== page) {
          try {
            activePage.cleanup && activePage.cleanup()
          } catch {}
        }
        activePage = page

        canvas.setAttribute(
          'aria-label',
          text(`Page ${currentPage} of ${total}`, `第 ${currentPage} 页，共 ${total} 页`),
        )
        emit(null, false)
      } catch (err) {
        if (destroyed || id !== seq || (err && err.name === 'RenderingCancelledException')) {
          return
        }
        const msg =
          text('Failed to render page: ', '页面渲染失败：') + (err && err.message ? err.message : String(err))
        currentPage = activePage?.pageNumber || currentPage
        emit(msg, false)
        throw err
      } finally {
        if (tmp) {
          tmp.width = 0
          tmp.height = 0
        }
      }
    }

    function renderSafe(pageNum) {
      render(pageNum).catch(() => {})
    }

    function show(doc, page = 1) {
      if (destroyed) {
        return Promise.reject(new Error(text('Viewer destroyed', '视图已销毁')))
      }
      if (!doc || typeof doc.getPage !== 'function' || !(doc.numPages > 0)) {
        const msg = text('Invalid PDF document', '无效的 PDF 文档')
        emit(msg, false)
        return Promise.reject(new Error(msg))
      }
      const p = Number(page)
      if (!Number.isInteger(p) || p < 1 || p > doc.numPages) {
        const msg = text('Page out of range', '页码超出范围')
        emit(msg, false)
        return Promise.reject(new Error(msg))
      }
      if (doc !== currentDoc) {
        if (activePage) {
          try {
            activePage.cleanup && activePage.cleanup()
          } catch {}
          activePage = null
        }
        currentDoc = doc
        total = doc.numPages
        zoomFactor = 1
        scroll.scrollLeft = 0
        scroll.scrollTop = 0
      } else if (p !== currentPage) {
        scroll.scrollLeft = 0
        scroll.scrollTop = 0
      }
      return render(p)
    }

    function go(delta) {
      if (destroyed || !currentDoc) return
      const step = Math.trunc(Number(delta))
      if (!step) return
      const next = Math.min(total, Math.max(1, currentPage + step))
      if (next === currentPage) return
      scroll.scrollLeft = 0
      scroll.scrollTop = 0
      renderSafe(next)
    }

    function zoom(delta) {
      if (destroyed || !currentDoc) return
      const d = Number(delta)
      if (!Number.isFinite(d) || !d) return
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((zoomFactor + d) * 100) / 100))
      if (next === zoomFactor) return
      zoomFactor = next
      if (!isZoomed()) {
        scroll.scrollLeft = 0
        scroll.scrollTop = 0
      }
      renderSafe(currentPage)
    }

    function fit() {
      if (destroyed) return
      zoomFactor = 1
      scroll.scrollLeft = 0
      scroll.scrollTop = 0
      syncScroll()
      if (currentDoc && currentPage) renderSafe(currentPage)
    }

    function onPointerDown(e) {
      if (e.pointerType === 'mouse') return
      pointers.add(e.pointerId)
      if (pointers.size > 1) {
        swipe = null
        return
      }
      if (isZoomed() || !currentDoc || e.button > 0) return
      swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() }
    }

    function onPointerUp(e) {
      pointers.delete(e.pointerId)
      if (!swipe || e.pointerId !== swipe.id) return
      const dx = e.clientX - swipe.x
      const dy = e.clientY - swipe.y
      const dt = Date.now() - swipe.t
      swipe = null
      if (isZoomed() || !currentDoc) return
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 800) {
        go(dx < 0 ? 1 : -1)
      }
    }

    function onPointerCancel(e) {
      pointers.delete(e.pointerId)
      if (swipe && e.pointerId === swipe.id) swipe = null
    }

    function onKeyDown(e) {
      if (destroyed || !currentDoc || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'PageDown' || (e.key === 'ArrowRight' && !isZoomed())) {
        e.preventDefault()
        go(1)
      } else if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && !isZoomed())) {
        e.preventDefault()
        go(-1)
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        zoom(0.25)
      } else if (e.key === '-') {
        e.preventDefault()
        zoom(-0.25)
      } else if (e.key === '0') {
        e.preventDefault()
        fit()
      }
    }

    if (!scroll.hasAttribute('tabindex')) scroll.tabIndex = 0
    scroll.setAttribute('role', 'region')
    scroll.setAttribute('aria-label', text('PDF page viewer', 'PDF 页面视图'))
    canvas.setAttribute('role', 'img')
    canvas.style.display = 'block'
    canvas.style.margin = 'auto'
    syncScroll()

    scroll.addEventListener('pointerdown', onPointerDown, { passive: true })
    scroll.addEventListener('pointerup', onPointerUp, { passive: true })
    scroll.addEventListener('pointercancel', onPointerCancel, { passive: true })
    scroll.addEventListener('keydown', onKeyDown)

    const RO = view && view.ResizeObserver
    const ro = RO
      ? new RO(() => {
          if (destroyed) return
          const w = scroll.clientWidth
          const h = scroll.clientHeight
          if (!w || !h || (w === lastW && h === lastH)) return
          lastW = w
          lastH = h
          clearTimeout(resizeTimer)
          resizeTimer = setTimeout(() => {
            if (!destroyed && currentDoc && currentPage) renderSafe(currentPage)
          }, 80)
        })
      : null
    if (ro) ro.observe(scroll)

    function destroy() {
      if (destroyed) return
      destroyed = true
      seq++
      clearTimeout(resizeTimer)
      cancelActive()
      if (activePage) {
        try {
          activePage.cleanup && activePage.cleanup()
        } catch {}
        activePage = null
      }
      if (ro) ro.disconnect()
      scroll.removeEventListener('pointerdown', onPointerDown)
      scroll.removeEventListener('pointerup', onPointerUp)
      scroll.removeEventListener('pointercancel', onPointerCancel)
      scroll.removeEventListener('keydown', onKeyDown)
      pointers.clear()
      swipe = null
      currentDoc = null
    }

    return { show, go, zoom, fit, destroy }
  }

  function create({ panel, stage, zh, tr, notify, normalized, beforePair, onOpen, onPair, onView, invalidate }) {
    let session,
      pending,
      operation = 0,
      recognizing = false
    const bridge = globalThis.BunlaScoreOMR
    const work = document.createElement('section')
    work.id = 'pdf-work'
    const $ = (selector) => work.querySelector(selector)
    const button = (id, label, body = label) =>
      '<button type="button" id="pdf-' +
      id +
      '" aria-label="' +
      label +
      '" title="' +
      label +
      '">' +
      body +
      '</button>'
    const original = tr('原谱', 'PDF'),
      compare = tr('对照', 'Compare'),
      score = tr('灵动谱', 'Live')
    const guide = tr(
      '在电脑上用 Audiveris 打开这份 PDF，导出 MusicXML，再点「关联乐谱」选择 .mxl、.musicxml 或 .xml 文件。',
      'Open this PDF in Audiveris on a computer, export MusicXML, then choose Link score and select the .mxl, .musicxml or .xml file.',
    )
    work.innerHTML =
      '<div id="pdf-tools">' +
      '<div id="pdf-pager" class="glass">' +
      button('prev', tr('上一页', 'Previous page'), '‹') +
      '<span id="pdf-page" aria-live="polite"></span>' +
      button('next', tr('下一页', 'Next page'), '›') +
      '<i></i>' +
      button('minus', tr('缩小', 'Zoom out'), '−') +
      button('fit', tr('适合页面', 'Fit page')) +
      button('plus', tr('放大', 'Zoom in'), '+') +
      '</div>' +
      '<div id="pdf-views" role="group" class="glass" aria-label="' +
      tr('显示方式', 'View') +
      '">' +
      button('original', original) +
      button('compare', compare) +
      button('score', score) +
      '</div>' +
      '<div id="pdf-actions">' +
      button(
        'recognize',
        tr('使用本机 Audiveris 识别', 'Recognize with local Audiveris'),
        tr('本机识谱', 'Recognize'),
      ) +
      button('cancel', tr('取消识别', 'Cancel recognition')) +
      button('link', tr('关联乐谱', 'Link score')) +
      button('help', tr('如何识谱', 'How to recognize a score'), '?') +
      '</div></div>' +
      '<div id="pdf-help-text" hidden></div>' +
      '<div id="pdf-body"></div>' +
      '<input id="pdf-pair-file" type="file" hidden accept=".musicxml,.xml,.mxl">'
    $('#pdf-help-text').textContent = guide
    $('#pdf-help').setAttribute('aria-expanded', 'false')
    $('#pdf-help').onclick = () => {
      const help = $('#pdf-help-text')
      help.hidden = !help.hidden
      $('#pdf-help').setAttribute('aria-expanded', String(!help.hidden))
    }
    function actions() {
      $('#pdf-recognize').hidden = !bridge?.recognize || recognizing
      $('#pdf-cancel').hidden = !recognizing
      $('#pdf-link').disabled = recognizing
      $('#pdf-link').textContent = session?.paired ? tr('更换乐谱', 'Relink') : tr('关联乐谱', 'Link score')
      $('#pdf-link').setAttribute('aria-label', $('#pdf-link').textContent)
      $('#pdf-link').title = $('#pdf-link').textContent + ' · MusicXML / MXL'
      $('#pdf-actions').setAttribute('aria-busy', String(recognizing))
    }
    function pageStatus({ page, total, zoom, error, busy }) {
      $('#pdf-page').textContent = page + ' / ' + total
      $('#pdf-prev').disabled = page <= 1
      $('#pdf-next').disabled = page >= total
      $('#pdf-minus').disabled = zoom <= 0.5
      $('#pdf-plus').disabled = zoom >= 4
      $('#pdf-fit').textContent = Math.round(zoom * 100) + '%'
      $('#pdf-pager').setAttribute('aria-busy', String(busy))
      if (error) notify(error)
    }
    function view(name) {
      panel.dataset.pdfView = name
      session.scroll.hidden = $('#pdf-pager').hidden = name === 'score'
      stage.hidden = name === 'original'
      $('#pdf-views').hidden = !session.paired
      for (const id of ['original', 'compare', 'score'])
        $('#pdf-' + id).setAttribute('aria-pressed', String(id === name))
    }
    for (const name of ['original', 'compare', 'score'])
      $('#pdf-' + name).onclick = () => {
        view(name)
        onView(name)
      }
    for (const [id, action] of Object.entries({
      prev: (p) => p.go(-1),
      next: (p) => p.go(1),
      minus: (p) => p.zoom(-0.25),
      plus: (p) => p.zoom(0.25),
      fit: (p) => p.fit(),
    }))
      $('#pdf-' + id).onclick = () => action(session.page)

    function dispose(item) {
      if (!item) return
      item.page?.destroy()
      if (item.canvas) item.canvas.width = item.canvas.height = 0
      item.job?.destroy().catch(() => {})
      item.scroll?.remove()
    }
    function cancel() {
      operation++
      if (recognizing) {
        recognizing = false
        bridge.cancel?.()
        actions()
      }
      dispose(pending)
      pending = null
    }
    function close() {
      cancel()
      if (!session) return
      dispose(session)
      session = null
      work.replaceWith(stage)
      stage.hidden = false
      delete panel.dataset.pdfView
    }
    async function open(file) {
      cancel()
      const id = operation
      const candidate = (pending = { file, paired: false })
      const invalid = tr(
        '打不开这份 PDF，请检查文件是否完整。',
        'Cannot open this PDF. Check that the file is complete.',
      )
      try {
        if (file.size > 32 * 1048576)
          throw Error(tr('请选择不超过 32 MiB 的 PDF。', 'Choose a PDF up to 32 MiB.'))
        const data = new Uint8Array(await file.arrayBuffer())
        if (id !== operation) return
        if (data.length > 32 * 1048576 || String.fromCharCode(...data.subarray(0, 5)) !== '%PDF-')
          throw Error(invalid)
        const job = (candidate.job = globalThis.BunlaPDFEngine().getDocument({
          data,
          isEvalSupported: false,
          useWasm: false,
          useWorkerFetch: false,
          isOffscreenCanvasSupported: false,
          isImageDecoderSupported: false,
          disableAutoFetch: true,
          disableFontFace: true,
          useSystemFonts: false,
          enableXfa: false,
          maxImageSize: 32 * 1024 * 1024,
          canvasMaxAreaInBytes: 24 * 1024 * 1024,
          verbosity: 0,
        }))
        const doc = await job.promise
        if (id !== operation) return
        const scroll = (candidate.scroll = document.createElement('div'))
        scroll.id = 'pdf-viewer'
        const canvas = (candidate.canvas = document.createElement('canvas'))
        canvas.id = 'pdf-sheet'
        scroll.append(canvas)
        // Validate the first page offscreen before replacing a working score.
        candidate.page = createPDFPage(
          canvas,
          scroll,
          (info) => {
            candidate.info = info
            if (session === candidate) pageStatus(info)
          },
          zh,
        )
        await candidate.page.show(doc)
        if (id !== operation) return
        pending = null
        dispose(session)
        session = candidate
        if (!work.parentNode) {
          stage.replaceWith(work)
          $('#pdf-body').append(stage)
        }
        $('#pdf-body').prepend(scroll)
        $('#pdf-help-text').hidden = true
        $('#pdf-help').setAttribute('aria-expanded', 'false')
        actions()
        pageStatus(session.info)
        view('original')
        onOpen()
        scroll.focus({ preventScroll: true })
      } catch (error) {
        if (id !== operation) return
        dispose(pending)
        pending = null
        notify(
          error?.name === 'PasswordException'
            ? tr('请先打开并另存一份无密码的 PDF。', 'Save an unlocked copy of this PDF first.')
            : file.size > 32 * 1048576
              ? error.message
              : invalid,
        )
      }
    }

    async function pair(file, confirmed = false) {
      if (!session || (!confirmed && beforePair && !(await beforePair()))) return
      if (!session) return
      invalidate()
      cancel()
      const id = operation
      recognizing = !file
      actions()
      try {
        const result = file || (await bridge.recognize(session.file))
        if (id !== operation) return
        if (!/\.(musicxml|mxl|xml)$/i.test(result?.name))
          throw Error(tr('请选择 .mxl、.musicxml 或 .xml 乐谱。', 'Choose a .mxl, .musicxml or .xml score.'))
        const raw = await globalThis.BunlaScoreFiles.read(result, zh)
        if (id !== operation) return
        const value = normalized(raw)
        session.paired = true
        if (!file) value.title = session.file.name.replace(/\.pdf$/i, '').slice(0, 160)
        view('compare')
        $('#pdf-help-text').hidden = true
        $('#pdf-help').setAttribute('aria-expanded', 'false')
        notify(tr('请对照原谱核对音高、节奏和声部。', 'Check notes, rhythms and parts against the original.'))
        onPair(value)
      } catch (error) {
        if (id === operation && error?.name !== 'AbortError')
          notify(error?.message || tr('无法关联，请检查 MusicXML。', 'Cannot link this MusicXML file.'))
      } finally {
        if (id === operation) {
          recognizing = false
          actions()
        }
      }
    }
    $('#pdf-recognize').onclick = () => pair()
    $('#pdf-cancel').onclick = () => {
      cancel()
      notify(tr('已取消识别。', 'Recognition cancelled.'))
    }
    $('#pdf-link').onclick = () => $('#pdf-pair-file').click()
    $('#pdf-pair-file').onchange = (e) => {
      const file = e.target.files[0]
      e.target.value = ''
      if (file) pair(file)
    }
    return {
      open,
      pair,
      cancel,
      close,
      // The reader can temporarily borrow the stage without tearing down a
      // paired document, its page, zoom or the native viewer's session.
      suspend() {
        if (!session) return
        const prior = panel.dataset.pdfView
        view('score')
        return () => view(prior)
      },
      get file() {
        return session?.file
      },
    }
  }
  globalThis.BunlaScorePDF = { create }
})()
