/* Shared foreground task UI. Percentages describe only measured stages. */
const taskProgress = (() => {
  const dialog = document.getElementById('taskProgressDialog');
  const title = document.getElementById('taskProgressTitle');
  const message = document.getElementById('taskProgressMessage');
  const bar = document.getElementById('taskProgressBar');
  const cancel = document.getElementById('taskProgressCancel');
  const tasks = [];
  const current = () => tasks[tasks.length - 1];
  function render() {
    const task = current();
    if (!task) { if (dialog.open) dialog.close(); return; }
    title.textContent = task.title;
    message.textContent = task.message;
    if (task.total > 0 && Number.isFinite(task.value)) {
      bar.max = task.total; bar.value = Math.min(task.total, Math.max(0, task.value));
    } else { bar.removeAttribute('value'); bar.max = 100; }
    cancel.hidden = !task.cancel;
    cancel.disabled = task.cancelling;
    cancel.textContent = task.cancelling ? 'Cancelling…' : task.cancelLabel;
    if (!dialog.open) dialog.showModal();
  }
  function begin(name, status = 'Preparing…', options = {}) {
    const task = {title: String(name), message: status, cancel: options.cancel, cancelLabel: options.cancelLabel || 'Cancel', cancelling: false, value: null, total: null};
    tasks.push(task); render();
    return {
      update(status, value = null, total = null) {
        if (!tasks.includes(task) || task.cancelling) return;
        Object.assign(task, {message: status, value, total}); if (current() === task) render();
      },
      cancellation(fn, label = 'Cancel') {
        task.cancel = fn; task.cancelLabel = label; task.cancelling = false;
        if (current() === task) render();
      },
      end() { const i = tasks.indexOf(task); if (i >= 0) { tasks.splice(i, 1); render(); } },
    };
  }
  function requestCancel() {
    const task = current(); if (!task?.cancel || task.cancelling) return;
    task.cancelling = true; task.message = 'Cancelling…'; task.value = task.total = null;
    render(); task.cancel();
  }
  cancel.addEventListener('click', requestCancel);
  dialog.addEventListener('cancel', e => { e.preventDefault(); requestCancel(); });
  async function run(name, status, action, options) {
    const task = begin(name, status, options);
    try { return await action(task); } finally { task.end(); }
  }
  async function blob(response, task, label = 'Downloading', limit = Infinity, signal) {
    const raw = Number(response.headers.get('content-length'));
    const encoding = response.headers.get('content-encoding');
    let total = raw > 0 && (!encoding || encoding === 'identity') ? raw : null;
    if (total > limit) throw Error('Media is too large. Try a shorter clip.');
    const sizeText = n => (n / 1048576).toFixed(1) + ' MB';
    if (!response.body?.getReader) {
      const result = await response.blob(); signal?.throwIfAborted();
      if (total && result.size !== total) throw Error('Incomplete media transfer. Retry.');
      if (result.size > limit) throw Error('Media is too large. Try a shorter clip.');
      return result;
    }
    const reader = response.body.getReader(), chunks = [];
    let bytes = 0, completed = false;
    const abort = () => { reader.cancel().catch(() => {}); };
    signal?.addEventListener('abort', abort, {once: true});
    try {
      signal?.throwIfAborted();
      while (true) {
        const {done, value} = await reader.read(); signal?.throwIfAborted();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > limit) throw Error('Media is too large. Try a shorter clip.');
        chunks.push(value);
        if (total && bytes > total) throw Error('Unexpected media transfer size. Retry.');
        task?.update(label + ' · ' + sizeText(bytes) + (total ? ' / ' + sizeText(total) : ''), total ? bytes : null, total);
      }
      if (total && bytes !== total) throw Error('Incomplete media transfer. Retry.');
      completed = true;
      return new Blob(chunks, {type: response.headers.get('content-type') || ''});
    } finally {
      signal?.removeEventListener('abort', abort);
      if (!completed) await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  return {begin, run, blob};
})();
