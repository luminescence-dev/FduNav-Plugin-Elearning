import type {AssignmentFile, PluginClient, Task} from '../types'
import {requestIdForPlugin} from '../utils/request'

function input(operation: string, {courseId, assignmentId}: Task, requestId: string, fileId?: string) {
    const params: Record<string, string> = fileId === undefined ? {courseId, assignmentId} : {courseId, assignmentId, fileId}
    return {service: 'elearning', operation, requestId, params}
}

export function attachmentService(client: PluginClient) {
    return {
        list: (task: Task, id: string) => client.net.request<AssignmentFile[]>(input('attachments', task, id)),
        read: (task: Task, fileId: string, id: string) =>
            client.transfer.download(input('attachment', task, id, fileId)),
        openOriginal: (task: Task) =>
            client.browser.openResource(input('assignment', task, requestIdForPlugin())),
        cancel(id: string) {
            if (id) void client.net.abort(id).catch(() => undefined)
        }
    }
}
