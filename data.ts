import type {PluginClient} from '../FduNav-Desktop/src/plugin-sdk/index'

export interface Task {
    courseId: string
    assignmentId: string
    course: string
    title: string
    description: string
    due: number
    text: boolean
    file: boolean
    extensions: string
    locked: boolean
}

function plain(value: unknown) {
    if (typeof value !== 'string') return ''
    const template = document.createElement('template')
    template.innerHTML = value
    template.content.querySelectorAll('script, style, iframe, object').forEach(node => { node.remove() })
    template.content.querySelectorAll('br, p, div, li, tr, h1, h2, h3').forEach(node => { node.after('\n') })
    return template.content.textContent.trim().replace(/\n{3,}/g, '\n\n')
}

export function service(client: PluginClient, owner: string) {
    async function verify() {
        const state = await client.auth.getStatus('fudan-uis')
        if (!state.signedIn || state.account !== owner) throw new Error('账号已变更，请刷新')
    }

    async function check(courseId: string, assignmentId: string) {
        await verify()
        return client.elearning.isPending(courseId, assignmentId)
    }

    async function list(): Promise<Task[]> {
        await verify()
        const assignments = await client.elearning.pending()
        await verify()
        return assignments.map(({dueAt, description, ...task}) => {
            const time = dueAt ? Date.parse(dueAt) : NaN
            return {...task, description: plain(description), due: Number.isFinite(time) ? time : Infinity}
        }).sort((a, b) => a.due - b.due)
    }

    return {list, check, verify}
}
