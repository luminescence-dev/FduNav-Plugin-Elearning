export function element<T extends HTMLElement = HTMLElement>(selector: string) {
    const node = document.querySelector<T>(selector)
    if (!node) throw new Error('预览控件缺失')
    return node
}

export function el(id: string) {
    const node = document.getElementById(id)
    if (!node) throw new Error('页面元素缺失 ' + id)
    return node
}

export function show(id: string, text: string) {
    el(id).textContent = text
}
