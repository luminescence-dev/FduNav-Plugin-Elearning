import {connectPlugin, type PluginClient} from '../FduNav-Desktop/src/plugin-sdk/index'
import {attachmentPanel} from './preview'
import {service, type Task} from './data'

function el(id: string) {
    const node = document.getElementById(id)
    if (!node) throw new Error('页面元素缺失 ' + id)
    return node
}

function show(id: string, text: string) {
    el(id).textContent = text
}

function message(error: unknown) {
    return error instanceof Error ? error.message : '操作失败，请重试'
}

function requestIdForPlugin() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

function deadline(task: Task) {
    if (!Number.isFinite(task.due)) return '无截止日期'
    return (task.due < Date.now() ? '已逾期 · ' : '截止 · ') + new Date(task.due).toLocaleString('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    })
}

function markDeadline(node: HTMLElement, task: Task) {
    const remaining = task.due - Date.now()
    node.textContent = deadline(task)
    node.classList.toggle('late', remaining < 0)
    node.classList.toggle('soon', remaining >= 0 && remaining <= 86400000)
}

function key(task: Task) {
    return task.courseId + '/' + task.assignmentId
}

function inputs() {
    const search = document.querySelector<HTMLInputElement>('#search')
    const draft = document.querySelector<HTMLTextAreaElement>('#draft')
    if (!search || !draft) throw new Error('无法初始化编辑器')
    return {search, draft}
}

async function start(client: PluginClient) {
    const {search, draft} = inputs()
    const attachments = attachmentPanel(client, requestIdForPlugin)
    const drafts = new Map<string, string>()
    let owner = ''
    let items: Task[] = []
    let selected: Task | undefined
    let busy = false
    let deferredRefresh = false
    let refreshTimer: number | undefined

    function scheduleRefresh() {
        window.clearTimeout(refreshTimer)
        refreshTimer = window.setTimeout(() => {
            if (busy) deferredRefresh = true
            else void run(() => refresh(false), true)
        }, 350)
    }
    let uncertain = false
    let stage = ''

    function controls() {
        document.querySelectorAll<HTMLButtonElement>('header button, #list button, .submission button').forEach(button => {
            button.disabled = busy
        })
        search.disabled = busy
        draft.disabled = busy
        show('length', String(draft.value.length) + ' / 1000')
        el('text').toggleAttribute('disabled', busy || uncertain || !draft.value.trim())
        el('file').toggleAttribute('disabled', busy || uncertain)
    }

    function select(task?: Task) {
        selected = task
        attachments.select(task)
        el('detail').hidden = !task
        el('empty').hidden = !!task
        show('note', '')
        draft.value = task ? drafts.get(key(task)) ?? '' : ''
        if (!task) return
        show('course', task.course)
        show('title', task.title)
        markDeadline(el('due'), task)
        show('description', task.description || '暂无文字说明，请查看题目附件或作业原页。')
        const text = task.text && !task.locked
        const file = task.file && !task.locked
        for (const id of ['text', 'editor']) el(id).hidden = !text
        el('file').hidden = !file
        let hint = task.locked ? '作业已锁定，请在 eLearning 查看开放时间。' : '此类型需在 eLearning 原页面提交。'
        if (text || file) hint = file ? '单个非空文件，大小以 eLearning 限制为准。' : '支持 1000 字符以内的纯文本。'
        if (file && task.extensions) hint += '支持格式：' + task.extensions + '。'
        if (text || file) hint += '提交前会弹窗确认。'
        show('hint', hint)
    }

    function render(preferred = selected) {
        const query = search.value.trim().toLowerCase()
        const visible = items.filter(task => (task.course + ' ' + task.title).toLowerCase().includes(query))
        const current = preferred && visible.find(task => key(task) === key(preferred))
        if (!current || current !== selected) select(current ?? visible[0])
        show('count', String(visible.length))
        show('empty', query ? '没有匹配的作业' : '当前列表没有待交作业')
        const list = el('list')
        list.replaceChildren()
        for (const task of visible) {
            const button = document.createElement('button')
            button.setAttribute('aria-current', String(selected === task))
            const course = document.createElement('span')
            course.textContent = task.course
            const due = document.createElement('span')
            markDeadline(due, task)
            button.append(course, task.title, due)
            button.onclick = () => { render(task) }
            list.append(button)
        }
        controls()
    }

    function reset() {
        drafts.clear()
        items = []
        owner = ''
        search.value = ''
        show('receipt', '')
        show('warning', '')
        render()
    }

    async function refresh(sync: boolean) {
        show('status', sync ? '正在同步至宿主待办…' : '正在读取 eLearning…')
        stage = '检查登录状态'
        const state = await client.auth.getStatus('fudan-uis')
        if (!state.signedIn || !state.account) {
            reset()
            throw new Error('请先登录 FduNav')
        }
        if (owner !== state.account) reset()
        owner = state.account
        if (sync) {
            stage = '同步宿主待办'
            const result = await client.call('todos.syncElearning', true)
            if (!result.ok) throw new Error(result.error)
        }
        stage = '读取课程列表'
        items = await service(client, owner).list()
        uncertain = false
        show('warning', '')
        show('status', '更新于 ' + new Date().toLocaleTimeString() + ' · 按截止时间排序')
        render()
    }

    async function submit(task: Task, type: 'file' | 'text') {
        const api = service(client, owner)
        const {courseId, assignmentId} = task
        stage = '复查提交状态'
        show('note', '正在复查提交状态…')
        if (!await api.check(courseId, assignmentId)) {
            uncertain = true
            throw new Error('这项作业已不再待交，请刷新列表')
        }
        await api.verify()
        const ids = {courseId, assignmentId, requestId: requestIdForPlugin()}
        show('note', '请在宿主窗口确认。确认后正在提交，请留在本页等待回执。')
        uncertain = true
        stage = type === 'text' ? '提交文本' : '提交附件'
        const result = await client.elearning.submit(type === 'text' ? {...ids, type, text: draft.value} : {...ids, type})
        uncertain = false
        if (!result) {
            show('note', '已取消提交')
            return
        }
        show('receipt', task.course + ' · ' + task.title + ' 已提交，第 ' + String(result.attempt) + ' 次 · ' +
            new Date(result.submittedAt).toLocaleString())
        drafts.delete(key(task))
        items = items.filter(item => item !== task)
        render()
    }

    async function run(action: () => Promise<void>, loading = false) {
        if (busy) return
        busy = true
        controls()
        show('note', '')
        try {
            await action()
        } catch (error) {
            const detail = stage + '失败 · ' + message(error)
            if (loading) {
                uncertain = true
                show('status', detail + '。列表可能过期，请尝试「同步到待办」后刷新。')
                show('empty', '暂时无法读取作业')
            } else show('note', detail + (uncertain ? '。请核对记录并刷新后再操作。' : ''))
        } finally {
            busy = false
            controls()
            if (deferredRefresh) {
                deferredRefresh = false
                scheduleRefresh()
            }
        }
    }

    function bind(id: string, action: (task: Task) => Promise<void>) {
        el(id).onclick = () => {
            const task = selected
            if (task) void run(() => action(task))
        }
    }

    bind('text', task => submit(task, 'text'))
    bind('file', task => submit(task, 'file'))
    el('refresh').onclick = () => { void run(() => refresh(false), true) }
    el('sync').onclick = () => { void run(() => refresh(true), true) }
    search.oninput = () => { render() }
    draft.oninput = () => {
        if (selected) drafts.set(key(selected), draft.value)
        controls()
    }
    client.ready()
    const unsubscribe = await client.on('todos.onChanged', scheduleRefresh)
    window.addEventListener('pagehide', () => {
        attachments.select()
        unsubscribe()
        window.clearTimeout(refreshTimer)
    }, {once: true})
    await run(() => refresh(false), true)
}

void connectPlugin().then(start).catch(error => { show('status', message(error)) })
