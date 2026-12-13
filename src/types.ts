export type {PluginClient} from '../../FduNav-Desktop/src/plugin-sdk/index'
export type {AssignmentFile} from '../../FduNav-Desktop/src/shared/plugin-access'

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

export function key(task: Task) {
    return task.courseId + '/' + task.assignmentId
}
