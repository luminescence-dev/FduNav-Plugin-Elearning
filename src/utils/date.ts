import type {Task} from '../types'

function deadline(task: Task) {
    if (!Number.isFinite(task.due)) return '无截止日期'
    return (task.due < Date.now() ? '已逾期 · ' : '截止 · ') + new Date(task.due).toLocaleString('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    })
}

export function markDeadline(node: HTMLElement, task: Task) {
    const remaining = task.due - Date.now()
    node.textContent = deadline(task)
    node.classList.toggle('late', remaining < 0)
    node.classList.toggle('soon', remaining >= 0 && remaining <= 86400000)
}
