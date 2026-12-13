import type {PluginClient, Task} from '../types'
import {requestIdForPlugin} from '../utils/request'

function input({courseId, assignmentId}: Task, requestId: string) {
    return {courseId, assignmentId, requestId}
}

export function attachmentService(client: PluginClient) {
    return {
        list: (task: Task, id: string) => client.elearning.attachments(input(task, id)),
        read: (task: Task, fileId: string, id: string) =>
            client.elearning.readAttachment({...input(task, id), fileId}),
        openOriginal: (task: Task) => client.elearning.openAssignment(input(task, requestIdForPlugin())),
        cancel(id: string) {
            if (id) void client.net.abort(id).catch(() => undefined)
        }
    }
}
