import {key, type Task} from '../types'
import {el, show} from '../utils/dom'
import {markDeadline} from '../utils/date'

export function showDetail(task: Task | undefined, draft: HTMLTextAreaElement, drafts: Map<string, string>) {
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
    if (text || file) hint = file ? '可选择多个非空文件，大小和数量以 eLearning 限制为准。' : '支持 1000 字符以内的纯文本。'
    if (file && task.extensions) hint += '支持格式：' + task.extensions + '。'
    if (file) hint += '选好文件后点击「上传并提交」，可能占用一次提交机会。'
    else if (text) hint += '提交前会弹窗确认。'
    show('hint', hint)
}
