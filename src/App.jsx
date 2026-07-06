import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CloudUpload,
  FileDown,
  FileUp,
  Link as LinkIcon,
  Plus,
  Save,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import {
  chooseTaskFile,
  createTask,
  loadLastHandle,
  openTaskFile,
  readTaskFile,
  requestReadWritePermission,
  supportsFileSystemAccess,
  writeTaskFile,
} from './taskFile.js';

const initialForm = {
  title: '',
  description: '',
  link: '',
  priority: 1,
  impact: 1,
};

export function App() {
  const [tasks, setTasks] = useState([]);
  const [fileHandle, setFileHandle] = useState(null);
  const [fileName, setFileName] = useState('Unsaved sky map');
  const [status, setStatus] = useState('Choose a task file or create a new one.');
  const [isDirty, setIsDirty] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [hoveredTaskId, setHoveredTaskId] = useState(null);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const latestTasks = useRef(tasks);
  const latestHandle = useRef(fileHandle);

  useEffect(() => {
    latestTasks.current = tasks;
  }, [tasks]);

  useEffect(() => {
    latestHandle.current = fileHandle;
  }, [fileHandle]);

  useEffect(() => {
    async function restoreLastFile() {
      if (!supportsFileSystemAccess()) {
        setStatus('File picker persistence needs Chromium or Edge. You can still use the app, but file saving is disabled.');
        return;
      }

      const handle = await loadLastHandle();
      if (!handle) return;

      try {
        if (!(await requestReadWritePermission(handle))) {
          setStatus('Last task file found. Grant access when you are ready to reopen it.');
          setFileHandle(handle);
          setFileName(handle.name);
          return;
        }

        const loadedTasks = await readTaskFile(handle);
        setTasks(loadedTasks);
        setFileHandle(handle);
        setFileName(handle.name);
        setIsDirty(false);
        setStatus(`Opened ${handle.name}`);
      } catch (error) {
        setStatus(`Could not reopen the last task file: ${error.message}`);
      }
    }

    restoreLastFile();
  }, []);

  useEffect(() => {
    if (!isDirty || !fileHandle) return undefined;
    const timeout = window.setTimeout(() => {
      saveCurrentFile('Autosaved');
    }, 1200);
    return () => window.clearTimeout(timeout);
  }, [isDirty, fileHandle, tasks]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (latestHandle.current && isDirty) {
        saveCurrentFile('Periodic save');
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [isDirty]);

  const plottedTasks = useMemo(() => computeMeteorLayout(tasks), [tasks]);
  const hoveredTask = tasks.find((task) => task.id === hoveredTaskId);
  const selectedTask = tasks.find((task) => task.id === selectedTaskId);

  async function saveCurrentFile(prefix = 'Saved') {
    if (!latestHandle.current) return;
    try {
      await writeTaskFile(latestHandle.current, latestTasks.current);
      setIsDirty(false);
      setStatus(`${prefix} ${latestHandle.current.name} at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`);
    } catch (error) {
      setStatus(`Save failed: ${error.message}`);
    }
  }

  async function saveAsNewFile() {
    if (!supportsFileSystemAccess()) return;
    try {
      const handle = await chooseTaskFile();
      setFileHandle(handle);
      setFileName(handle.name);
      await writeTaskFile(handle, tasks);
      setIsDirty(false);
      setStatus(`Saved ${handle.name}`);
    } catch (error) {
      if (error.name !== 'AbortError') setStatus(`Save cancelled: ${error.message}`);
    }
  }

  async function loadFile() {
    if (!supportsFileSystemAccess()) return;
    try {
      const handle = await openTaskFile();
      if (!(await requestReadWritePermission(handle))) {
        setStatus('Permission is needed to read and autosave that file.');
        return;
      }
      const loadedTasks = await readTaskFile(handle);
      setTasks(loadedTasks);
      setFileHandle(handle);
      setFileName(handle.name);
      setIsDirty(false);
      setStatus(`Loaded ${handle.name}`);
    } catch (error) {
      if (error.name !== 'AbortError') setStatus(`Load failed: ${error.message}`);
    }
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function addTask(event) {
    event.preventDefault();
    if (!form.title.trim()) {
      setStatus('Task title is required.');
      return;
    }

    const task = createTask(form);
    setTasks((current) => [...current, task]);
    setSelectedTaskId(task.id);
    setHoveredTaskId(null);
    setIsDirty(true);
    setForm(initialForm);
    setIsModalOpen(false);
    setStatus(fileHandle ? 'Task added. Autosave is queued.' : 'Task added. Choose Save As to pick a task file.');
  }

  function markComplete(taskId) {
    setTasks((current) => current.filter((task) => task.id !== taskId));
    setSelectedTaskId(null);
    setIsDirty(true);
    setStatus('Task removed from the sky. Autosave is queued.');
  }

  return (
    <main className="app-shell">
      <SkyBackdrop />

      <header className="top-bar" aria-label="Sky map controls">
        <div className="brand">
          <Target aria-hidden="true" />
          <div>
            <h1>Sky Map Tasks</h1>
            <p>{fileName}</p>
          </div>
        </div>

        <div className="toolbar">
          <button className="icon-button secondary" onClick={loadFile} title="Load task file" disabled={!supportsFileSystemAccess()}>
            <FileUp aria-hidden="true" />
          </button>
          <button className="icon-button secondary" onClick={saveAsNewFile} title="Save task file as" disabled={!supportsFileSystemAccess()}>
            <FileDown aria-hidden="true" />
          </button>
          <button className="icon-button secondary" onClick={() => saveCurrentFile('Saved')} title="Save now" disabled={!fileHandle || !isDirty}>
            <Save aria-hidden="true" />
          </button>
          <button className="icon-button primary" onClick={() => setIsModalOpen(true)} title="Add task">
            <Plus aria-hidden="true" />
          </button>
        </div>
      </header>

      <section className="sky-stage" aria-label="Task sky map">
        <div className="stars" aria-hidden="true" />
        <MeteorLayer
          tasks={plottedTasks}
          onHover={setHoveredTaskId}
          onSelect={setSelectedTaskId}
          selectedTaskId={selectedTaskId}
        />
        {hoveredTask && <TaskTooltip task={hoveredTask} plottedTask={plottedTasks.find((task) => task.id === hoveredTask.id)} />}
        <HouseTarget count={tasks.length} />
      </section>

      <footer className="status-bar">
        <span className={isDirty ? 'dirty-dot active' : 'dirty-dot'} />
        <span>{status}</span>
        <span className="task-count">{tasks.length} {tasks.length === 1 ? 'meteor' : 'meteors'}</span>
      </footer>

      {selectedTask && (
        <aside className="task-dock" aria-label="Selected task">
          <button className="close-dock" onClick={() => setSelectedTaskId(null)} title="Close task details">
            <X aria-hidden="true" />
          </button>
          <h2>{selectedTask.title}</h2>
          <p>{selectedTask.description || 'No description.'}</p>
          <dl>
            <div>
              <dt>Priority</dt>
              <dd>{selectedTask.priority}</dd>
            </div>
            <div>
              <dt>Impact</dt>
              <dd>{selectedTask.impact}</dd>
            </div>
          </dl>
          {selectedTask.link && (
            <a href={selectedTask.link} target="_blank" rel="noreferrer">
              <LinkIcon aria-hidden="true" />
              Open link
            </a>
          )}
          <button className="complete-button" onClick={() => markComplete(selectedTask.id)}>
            <Check aria-hidden="true" />
            Done
          </button>
        </aside>
      )}

      {isModalOpen && (
        <TaskModal
          form={form}
          onChange={updateForm}
          onSubmit={addTask}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </main>
  );
}

function SkyBackdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <div className="aurora aurora-one" />
      <div className="aurora aurora-two" />
      <div className="horizon-glow" />
      <div className="tree-line tree-line-left" />
      <div className="tree-line tree-line-right" />
      <div className="field field-back" />
      <div className="field field-front" />
    </div>
  );
}

function MeteorLayer({ tasks, onHover, onSelect, selectedTaskId }) {
  if (!tasks.length) {
    return (
      <div className="empty-state">
        <Sparkles aria-hidden="true" />
        <h2>Plot the first meteor</h2>
        <p>Add a task. Priority pulls it toward the house; impact changes its mass.</p>
      </div>
    );
  }

  return (
    <div className="meteor-layer">
      {tasks.map((task) => (
        <button
          key={task.id}
          className={`meteor ${selectedTaskId === task.id ? 'selected' : ''}`}
          style={{
            '--x': `${task.x}%`,
            '--y': `${task.y}%`,
            '--size': `${task.size}px`,
            '--trail': `${task.trail}px`,
            '--hue': task.hue,
            '--delay': `${task.delay}s`,
          }}
          onMouseEnter={() => onHover(task.id)}
          onMouseLeave={() => onHover(null)}
          onFocus={() => onHover(task.id)}
          onBlur={() => onHover(null)}
          onClick={() => onSelect(task.id)}
          aria-label={`${task.title}, priority ${task.priority}, impact ${task.impact}`}
        >
          <span className="meteor-trail" />
          <span className="meteor-core" />
        </button>
      ))}
    </div>
  );
}

function TaskTooltip({ task, plottedTask }) {
  if (!plottedTask) return null;
  return (
    <div
      className="task-tooltip"
      style={{
        '--x': `${Math.min(78, Math.max(18, plottedTask.x + 3))}%`,
        '--y': `${Math.min(68, Math.max(14, plottedTask.y - 10))}%`,
      }}
    >
      <h2>{task.title}</h2>
      <p>{task.description || 'No description.'}</p>
      <div className="tooltip-meta">
        <span>Priority {task.priority}</span>
        <span>Impact {task.impact}</span>
      </div>
      {task.link && <span className="tooltip-link">{task.link}</span>}
    </div>
  );
}

function HouseTarget({ count }) {
  return (
    <div className="house-target" aria-label="Target house">
      <div className="roof" />
      <div className="chimney" />
      <div className="house-body">
        <span className="window left" />
        <span className="window right" />
        <span className="door" />
      </div>
      <div className="porch-glow" />
      <div className="target-label">{count ? 'target' : 'waiting'}</div>
    </div>
  );
}

function TaskModal({ form, onChange, onSubmit, onClose }) {
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="task-modal" onSubmit={onSubmit}>
        <div className="modal-header">
          <h2>Add meteor task</h2>
          <button type="button" className="icon-button ghost" onClick={onClose} title="Cancel">
            <X aria-hidden="true" />
          </button>
        </div>

        <label>
          <span>Title</span>
          <input value={form.title} onChange={(event) => onChange('title', event.target.value)} autoFocus required maxLength={120} />
        </label>

        <label>
          <span>Description</span>
          <textarea value={form.description} onChange={(event) => onChange('description', event.target.value)} rows={4} />
        </label>

        <label>
          <span>Web link / URI</span>
          <input value={form.link} onChange={(event) => onChange('link', event.target.value)} placeholder="https://..." />
        </label>

        <div className="number-grid">
          <label>
            <span>Priority</span>
            <input
              type="number"
              min="1"
              max="999"
              value={form.priority}
              onChange={(event) => onChange('priority', event.target.value)}
              required
            />
          </label>
          <label>
            <span>Impact</span>
            <input
              type="number"
              min="1"
              max="999"
              value={form.impact}
              onChange={(event) => onChange('impact', event.target.value)}
              required
            />
          </label>
        </div>

        <div className="modal-actions">
          <button type="button" className="text-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="save-button">
            <CloudUpload aria-hidden="true" />
            Save task
          </button>
        </div>
      </form>
    </div>
  );
}

function computeMeteorLayout(tasks) {
  if (!tasks.length) return [];

  const ordered = [...tasks].sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt));
  const indexById = new Map(ordered.map((task, index) => [task.id, index]));

  return tasks.map((task) => {
    const priorityNorm = (task.priority - 1) / 998;
    const impactNorm = Math.sqrt((task.impact - 1) / 998);
    const indexNorm = tasks.length > 1 ? indexById.get(task.id) / (tasks.length - 1) : 0.5;
    const hash = hashToUnit(task.id);
    const convergence = 1 - priorityNorm;
    const lateralSpread = 9 + convergence * 35;
    const wave = Math.sin((indexNorm + hash) * Math.PI * 2) * 10 * convergence;
    const x = clamp(50 + (hash - 0.5) * lateralSpread + wave, 10, 90);
    const y = clamp(46 + priorityNorm * 24, 40, 72);

    return {
      ...task,
      x,
      y,
      size: 11 + impactNorm * 36,
      trail: 58 + impactNorm * 120,
      hue: `${175 + hash * 95}deg`,
      delay: hash * -3,
    };
  });
}

function hashToUnit(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
