import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useTaskUI } from '../features/tasks/TaskUI.jsx';
import MyTasksPage from './MyTasksPage.jsx';

export default function TaskDeepLink() {
  const { taskId } = useParams();
  const { openTask } = useTaskUI();
  useEffect(() => { if (taskId) openTask(taskId); }, [taskId, openTask]);
  return <MyTasksPage />;
}
