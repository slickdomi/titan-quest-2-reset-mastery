'use strict';
// UI logic for the TQ2 mastery-reset tool. Relies on the bundled parser
// library (parseSave, serializeSave, getChosenMasteries, removeMasteries)
// being loaded beforehand as a plain <script> (see bundle.js).

(function () {
  const fileInput = document.getElementById('fileInput');
  const dropZone = document.getElementById('dropZone');
  const statusEl = document.getElementById('status');
  const masteriesEl = document.getElementById('masteries');
  const resetBtn = document.getElementById('resetBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const detailsEl = document.getElementById('details');
  const fileNameEl = document.getElementById('fileName');

  let state = null; // { fileName, save, resultBytes }

  function setStatus(msg, kind) {
    statusEl.textContent = msg;
    statusEl.className = 'status' + (kind ? ' status-' + kind : '');
  }

  function reset() {
    state = null;
    masteriesEl.innerHTML = '';
    resetBtn.disabled = true;
    downloadBtn.disabled = true;
    detailsEl.textContent = '';
    fileNameEl.textContent = '';
  }

  function getSelectedIndices() {
    return Array.from(masteriesEl.querySelectorAll('input[type=checkbox]:checked'))
      .map(cb => Number(cb.dataset.index));
  }

  function updateResetButtonEnabled() {
    resetBtn.disabled = !state || getSelectedIndices().length === 0;
  }

  // Renders the current mastery list as checkboxes (checked by default)
  // so the user can uncheck any they want to keep before removing the rest.
  function renderMasteries(chosen) {
    masteriesEl.innerHTML = '';
    if (chosen.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No masteries currently chosen.';
      masteriesEl.appendChild(li);
      updateResetButtonEnabled();
      return;
    }
    chosen.forEach((m, i) => {
      const li = document.createElement('li');
      const label = document.createElement('label');

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.dataset.index = String(i);
      cb.addEventListener('change', updateResetButtonEnabled);

      const span = document.createElement('span');
      span.textContent = `${m.name || '(unknown)'} — invested points: ${m.investedMasteryPoints}`;

      label.appendChild(cb);
      label.appendChild(span);
      li.appendChild(label);
      masteriesEl.appendChild(li);
    });
    updateResetButtonEnabled();
  }

  async function handleFile(file) {
    reset();
    fileNameEl.textContent = file.name;
    setStatus('Reading and parsing file…', 'info');
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const save = parseSave(bytes);
      const chosen = getChosenMasteries(save);
      state = { fileName: file.name, save };
      renderMasteries(chosen);
      if (chosen.length === 0) {
        setStatus('Parsed OK, but no masteries are currently chosen — nothing to remove.', 'warn');
      } else {
        setStatus('Parsed OK. Uncheck any mastery you want to keep, then remove the rest.', 'ok');
      }
    } catch (e) {
      setStatus('Could not parse this file — it may not be a Data_PlayerLocal.sav file, or its format differs from what this tool expects.', 'error');
      detailsEl.textContent = String((e && e.stack) || e);
      state = null;
    }
  }

  resetBtn.addEventListener('click', () => {
    if (!state) return;
    const indices = getSelectedIndices();
    if (indices.length === 0) return;
    try {
      const beforeCount = getChosenMasteries(state.save).length;
      const removed = removeMasteries(state.save, indices);
      const outBytes = serializeSave(state.save);

      // Verify the freshly-produced bytes are themselves a valid, fully
      // re-parseable save, and that exactly the selected masteries are
      // gone, before ever offering them for download.
      const verify = parseSave(outBytes);
      const afterCount = getChosenMasteries(verify).length;
      if (afterCount !== beforeCount - removed.length) {
        throw new Error('Internal check failed: unexpected mastery count after removal.');
      }

      state.resultBytes = outBytes;
      window.__lastResultBytesForTest = outBytes; // hook for automated testing only

      renderMasteries(getChosenMasteries(state.save));
      setStatus(
        `Removed: ${removed.map(r => r.name).join(', ')}. ` +
        `Verified the new file re-parses cleanly. Download it below and replace the original ` +
        `Data_PlayerLocal.sav in your save folder (back up the original first!).`,
        'ok'
      );
      downloadBtn.disabled = false;
    } catch (e) {
      setStatus('Removal failed — the file was not modified.', 'error');
      detailsEl.textContent = String((e && e.stack) || e);
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (!state || !state.resultBytes) return;
    const blob = new Blob([state.resultBytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = state.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });

  fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) handleFile(e.target.files[0]);
  });

  ['dragenter', 'dragover'].forEach(evt => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-active');
    });
  });
  ['dragleave', 'drop'].forEach(evt => {
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-active');
    });
  });
  dropZone.addEventListener('drop', (e) => {
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFile(f);
  });
  dropZone.addEventListener('click', () => fileInput.click());

  document.querySelectorAll('.copy-btn').forEach((btn) => {
    const targetId = btn.dataset.copyTarget;
    const target = document.getElementById(targetId);
    if (!target) return;
    const originalLabel = btn.textContent;
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(target.textContent);
      } catch (e) {
        // Fallback for browsers/contexts without Clipboard API access.
        const range = document.createRange();
        range.selectNodeContents(target);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand('copy');
        sel.removeAllRanges();
      }
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = originalLabel; }, 1500);
    });
  });
})();
