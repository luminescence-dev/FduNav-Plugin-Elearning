import type {PluginClient, Task} from '../types'
import {requestIdForPlugin} from '../utils/request'

export async function syncTodos(client: PluginClient) {
    const result = await client.call('todos.syncElearning', true)
    if (!result.ok) throw new Error(result.error)
}

function plain(value: unknown) {
    if (typeof value !== 'string') return ''
    const template = document.createElement('template')
    template.innerHTML = value
    template.content.querySelectorAll('script, style, iframe, object').forEach(node => { node.remove() })
    template.content.querySelectorAll('br, p, div, li, tr, h1, h2, h3').forEach(node => { node.after('\n') })
    return template.content.textContent.trim().replace(/\n{3,}/g, '\n\n')
}

interface SubmissionState {
    state: string
    excused: boolean
}

interface Assignment extends SubmissionState, Omit<Task, 'due' | 'text' | 'file' | 'extensions'> {
    dueAt: string | null
    personalDue?: string | null
    types: string[]
    extensions: string[]
}

interface Receipt {
    submittedAt: string
    attempt: number
}

function pending({state, excused}: SubmissionState) {
    return !excused && state === 'unsubmitted'
}

function toTask(row: Assignment): Task {
    const {courseId, assignmentId, course, title, locked, types} = row
    const dueAt = row.personalDue === undefined ? row.dueAt : row.personalDue
    const time = dueAt ? Date.parse(dueAt) : NaN
    return {
        courseId, assignmentId, course, title, locked,
        due: Number.isFinite(time) ? time : Infinity, description: plain(row.description),
        text: types.includes('online_text_entry'), file: types.includes('online_upload'),
        extensions: row.extensions.join('、')
    }
}

function request(operation: string, params?: Record<string, string>) {
    return {service: 'elearning', operation, params, requestId: requestIdForPlugin()}
}

export function service(client: PluginClient, owner: string) {
    async function verify() {
        const state = await client.auth.getStatus('fudan-uis')
        if (!state.signedIn || state.account !== owner) throw new Error('账号已变更，请刷新')
    }

    async function check(courseId: string, assignmentId: string) {
        await verify()
        const status = await client.net.request<SubmissionState>(request('submission', {courseId, assignmentId}))
        await verify()
        return pending(status)
    }

    async function list(): Promise<Task[]> {
        await verify()
        const assignments = await client.net.request<Assignment[]>(request('assignments'))
        await verify()
        return assignments.filter(row => pending(row) && !row.types.includes('none'))
            .map(toTask).sort((a, b) => a.due - b.due)
    }

    async function submit({courseId, assignmentId}: Task, type: 'text' | 'file', text: string) {
        await verify()
        const ids = {courseId, assignmentId}
        if (type === 'file') return client.transfer.upload<Receipt>(request('submitFiles', ids))
        return client.net.request<Receipt | null>(request('submitText', {...ids, text}))
    }

    return {list, check, verify, submit}
}
