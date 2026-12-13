import {key, type Task} from '../types'
import {el, show} from '../utils/dom'
import {markDeadline} from '../utils/date'

export function renderList(items: Task[], search: string, preferred: Task | undefined, onSelect: (task: Task) => void) {
    const query = search.trim().toLowerCase()
    const visible = items.filter(task => (task.course + ' ' + task.title).toLowerCase().includes(query))
    const current = preferred && visible.find(task => key(task) === key(preferred))
    const selected = current ?? visible[0]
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
        button.onclick = () => { onSelect(task) }
        list.append(button)
    }
    return selected
}
