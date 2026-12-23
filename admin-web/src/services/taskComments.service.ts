/**
 * API client for the remarks under a task: /tasks/:id/comments (backend operations/task-comments.controller.ts).
 * Every call answers with the task's remarks, oldest first. The demo workspace keeps them in this browser.
 */
import { del, get, isDemoMode, localId, post } from './api';

export interface TaskComment {
  id: string;
  taskId: string;
  authorId: string;
  text: string;
  createdAt: string;
}

const demoKey = 'productivity-demo-task-comments';

const readDemo = (): TaskComment[] => {
  try {
    return JSON.parse(localStorage.getItem(demoKey) || '[]') as TaskComment[];
  } catch {
    return [];
  }
};

const demo = (taskId: string, change?: (comments: TaskComment[]) => TaskComment[]) => {
  const comments = change ? change(readDemo()) : readDemo();
  try {
    if (change) localStorage.setItem(demoKey, JSON.stringify(comments));
  } catch {
    // A private window keeps nothing; the remark still shows for the visit.
  }
  return Promise.resolve(comments.filter((comment) => comment.taskId === taskId));
};

export const taskCommentsService = {
  list: (taskId: string): Promise<TaskComment[]> => (isDemoMode() ? demo(taskId) : get(`/tasks/${taskId}/comments`)),
  add: (taskId: string, text: string): Promise<TaskComment[]> =>
    isDemoMode()
      ? demo(taskId, (comments) => [
          ...comments,
          { id: localId('comment'), taskId, authorId: 'u1', text: text.trim(), createdAt: new Date().toISOString() },
        ])
      : post(`/tasks/${taskId}/comments`, { text: text.trim() }),
  remove: (taskId: string, commentId: string): Promise<TaskComment[]> =>
    isDemoMode() ? demo(taskId, (comments) => comments.filter((comment) => comment.id !== commentId)) : del(`/tasks/${taskId}/comments/${commentId}`),
};
