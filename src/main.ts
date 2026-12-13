import {connectPlugin} from '../../FduNav-Desktop/src/plugin-sdk/index'
import {key, type PluginClient, type Task} from './types'
import {el, show, element} from './utils/dom'
import {service, syncTodos} from './api/assignments'
import {attachmentPanel} from './components/AttachmentViewer'
import {renderList} from './components/AssignmentList'
import {showDetail} from './components/AssignmentDetail'

function message(error: unknown) {
    return error instanceof Error ? error.message : '操作失败，请重试'
}

async function start(client: PluginClient) {
    const search = element<HTMLInputElement>('#search')
    const draft = element<HTMLTextAreaElement>('#draft')
    const attachments = attachmentPanel(client)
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

    function render(preferred = selected) {
        const current = renderList(items, search.value, preferred, render)
        if (!current || current !== selected) {
            selected = current
            attachments.select(current)
            showDetail(current, draft, drafts)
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
            await syncTodos(client)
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
        show('note', type === 'file'
            ? '在文件选择框点击「上传并提交」后，请留在本页等待回执。'
            : '请确认正文并留在本页等待回执。')
        uncertain = true
        stage = type === 'text' ? '提交文本' : '提交附件'
        const result = await api.submit(task, type, draft.value)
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
