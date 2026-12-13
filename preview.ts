import type {PluginClient} from '../FduNav-Desktop/src/plugin-sdk/index'
import type {AssignmentFile} from '../FduNav-Desktop/src/shared/plugin-access'
import type {PDFDocumentProxy, RenderTask} from 'pdfjs-dist'
import type {Task} from './data'

function element<T extends HTMLElement = HTMLElement>(selector: string) {
    const node = document.querySelector<T>(selector)
    if (!node) throw new Error('预览控件缺失')
    return node
}

function reason(error: unknown) {
    return error instanceof Error ? error.message : '读取失败，请打开作业原页'
}

export function attachmentPanel(client: PluginClient, makeId: () => string) {
    const list = element('#resources')
    const viewer = element<HTMLDialogElement>('#viewer')
    const area = element('#previewArea')
    const canvas = element<HTMLCanvasElement>('#viewer canvas')
    const image = element<HTMLImageElement>('#viewer img')
    const message = element('#viewerMessage')
    const input = element<HTMLInputElement>('#page')
    const original = element<HTMLButtonElement>('#original')
    let task: Task | undefined
    let listing = ''
    let reading = ''
    let pdf: PDFDocumentProxy | undefined
    let destroy: (() => void) | undefined
    let render: RenderTask | undefined
    let revision = 0
    let page = 1
    let zoom = 1

    function cancel(id: string) {
        if (id) void client.net.abort(id).catch(() => undefined)
    }

    function clear() {
        revision++
        cancel(reading)
        reading = ''
        render?.cancel()
        render = undefined
        destroy?.()
        destroy = undefined
        pdf = undefined
        if (image.src) URL.revokeObjectURL(image.src)
        image.removeAttribute('src')
        image.hidden = canvas.hidden = true
        canvas.width = canvas.height = 0
        page = zoom = 1
    }

    async function paint() {
        const version = ++revision
        render?.cancel()
        const width = Math.max(100, area.clientWidth - 32) * zoom
        element('#scale').textContent = Math.round(zoom * 100) + '%'
        if (!pdf) {
            image.style.width = width + 'px'
            canvas.style.width = width + 'px'
            return
        }
        input.value = String(page)
        input.max = String(pdf.numPages)
        element('#total').textContent = '/ ' + pdf.numPages
        element<HTMLButtonElement>('#prev').disabled = page <= 1
        element<HTMLButtonElement>('#next').disabled = page >= pdf.numPages
        try {
            const sheet = await pdf.getPage(page)
            if (version !== revision) return
            const base = sheet.getViewport({scale: 1})
            const ratio = Math.min(width * window.devicePixelRatio / base.width,
                Math.sqrt(12000000 / (base.width * base.height)), 8192 / Math.max(base.width, base.height))
            const viewport = sheet.getViewport({scale: ratio})
            canvas.width = Math.ceil(viewport.width)
            canvas.height = Math.ceil(viewport.height)
            canvas.style.width = width + 'px'
            canvas.hidden = false
            message.textContent = ''
            render = sheet.render({canvas, viewport})
            await render.promise
        } catch {
            if (version === revision) message.textContent = '此页无法渲染，请打开作业原页'
        }
    }

    function go(value: number) {
        if (!pdf) return
        page = Number.isInteger(value) ? Math.min(pdf.numPages, Math.max(1, value)) : page
        area.scrollTop = 0
        void paint()
    }
    function scale(value: number) {
        zoom = Math.min(3, Math.max(0.5, value))
        void paint()
    }
    element('#prev').onclick = () => { go(page - 1) }
    element('#next').onclick = () => { go(page + 1) }
    input.onchange = () => { go(input.valueAsNumber) }
    element('#larger').onclick = () => { scale(zoom + 0.25) }
    element('#smaller').onclick = () => { scale(zoom - 0.25) }
    element('#fit').onclick = () => { scale(1) }
    input.onkeydown = event => {
        if (event.key === 'Enter') input.blur()
    }
    element('#expand').onclick = () => {
        const full = viewer.classList.toggle('expanded')
        element('#expand').textContent = full ? '还原' : '铺满'
    }
    element('#closeViewer').onclick = () => { viewer.close() }
    viewer.onclose = () => { if (!viewer.open) clear() }
    viewer.onkeydown = event => {
        if (event.target === input) return
        if (event.key === 'ArrowLeft') go(page - 1)
        if (event.key === 'ArrowRight') go(page + 1)
    }
    new ResizeObserver(() => {
        if (viewer.open) void paint()
    }).observe(area)

    async function open(item: Task, file: AssignmentFile) {
        clear()
        const requestId = makeId()
        reading = requestId
        element('#filename').textContent = file.name
        element('#pages').hidden = true
        message.textContent = '正在读取附件…'
        viewer.showModal()
        area.scrollTo(0, 0)
        try {
            const {bytes, type} = await client.elearning.readAttachment({
                courseId: item.courseId, assignmentId: item.assignmentId, fileId: file.id, requestId
            })
            if (reading !== requestId) return
            element('#filename').textContent = file.name + ' · ' + (bytes.length / 1048576).toFixed(2) + ' MiB'
            if (type === 'application/pdf') {
                const lib = await import('pdfjs-dist')
                if (reading !== requestId) return
                lib.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.mjs', document.baseURI).href
                const loading = lib.getDocument({data: bytes, useSystemFonts: true, enableXfa: false,
                    useWorkerFetch: false, maxImageSize: 25000000})
                destroy = () => { void loading.destroy().catch(() => undefined) }
                const doc = await loading.promise
                if (reading !== requestId) return
                pdf = doc
                element('#pages').hidden = false
            } else {
                const blob = new Blob([new Uint8Array(bytes)], {type})
                image.src = URL.createObjectURL(blob)
                try {
                    await image.decode()
                    if (reading !== requestId) return
                    image.hidden = false
                } catch {
                    if (reading !== requestId) return
                    const bitmap = await createImageBitmap(blob)
                    try {
                        if (reading !== requestId) return
                        const factor = Math.min(1, 8192 / Math.max(bitmap.width, bitmap.height),
                            Math.sqrt(12000000 / (bitmap.width * bitmap.height)))
                        canvas.width = Math.ceil(bitmap.width * factor)
                        canvas.height = Math.ceil(bitmap.height * factor)
                        const context = canvas.getContext('2d')
                        if (!context) throw new Error('图片画布不可用')
                        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
                        canvas.hidden = false
                    } finally {
                        bitmap.close()
                    }
                }
            }
            message.textContent = ''
            await paint()
        } catch (error) {
            if (reading === requestId) message.textContent = reason(error)
        }
    }

    original.onclick = () => {
        if (!task) return
        const current = task
        void client.elearning.openAssignment({courseId: task.courseId, assignmentId: task.assignmentId,
            requestId: makeId()}).catch(error => {
            if (current === task) list.textContent = reason(error)
        })
    }

    function select(item?: Task) {
        cancel(listing)
        listing = ''
        if (viewer.open && (task?.courseId !== item?.courseId || task?.assignmentId !== item?.assignmentId)) {
            viewer.close()
            clear()
        }
        task = item
        list.replaceChildren()
        if (!item || item.locked) {
            list.textContent = '作业尚未开放'
            return
        }
        const requestId = makeId()
        listing = requestId
        list.textContent = '正在查找题目附件…'
        void client.elearning.attachments({requestId, courseId: item.courseId, assignmentId: item.assignmentId})
            .then(files => {
                if (listing !== requestId) return
                list.textContent = files.length ? '' : '未发现可识别的附件链接'
                for (const file of files) {
                    const button = document.createElement('button')
                    const badge = document.createElement('b')
                    badge.textContent = file.name.toLowerCase().endsWith('.pdf') ? 'PDF' : '附件'
                    const name = document.createElement('span')
                    name.textContent = file.name
                    button.append(badge, name, '预览 ›')
                    button.onclick = () => { void open(item, file) }
                    list.append(button)
                }
            }).catch(error => {
                if (listing === requestId) list.textContent = reason(error)
            })
    }
    return {select}
}
