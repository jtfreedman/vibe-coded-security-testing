/**
 * NoteVault — frontend application JS
 * Handles API calls, note rendering, auth state, UI helpers
 */

const NoteVault = (() => {
  let currentUser = null;
  let feedPage    = 1;
  let noteModal   = null;

  // ── Auth helpers ─────────────────────────────────────────────────────────

  function getToken() {
    return localStorage.getItem('nv_token');
  }

  function authHeaders() {
    const token = getToken();
    return token
      ? { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }
      : { 'Content-Type': 'application/json' };
  }

  async function init() {
    const stored = localStorage.getItem('nv_user');
    if (!stored) return null;
    try {
      currentUser = JSON.parse(stored);
    } catch (_) { return null; }

    // Refresh user data from server
    try {
      const r = await fetch('/api/me', {
        headers: authHeaders(),
        credentials: 'include'
      });
      if (r.status === 401) {
        localStorage.removeItem('nv_token');
        localStorage.removeItem('nv_user');
        return null;
      }
      if (r.ok) {
        const data = await r.json();
        currentUser = data.user;
        localStorage.setItem('nv_user', JSON.stringify(currentUser));
      }
    } catch (_) { /* use cached */ }

    return currentUser;
  }

  async function apiGet(path) {
    try {
      const r = await fetch(path, { headers: authHeaders(), credentials: 'include' });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        showToast(d.error || `Request failed (${r.status})`, 'danger');
        return null;
      }
      return await r.json();
    } catch (e) {
      showToast('Network error', 'danger');
      return null;
    }
  }

  // ── Note rendering ────────────────────────────────────────────────────────

  function renderNoteCard(note, editable = false) {
    const date = note.created_at
      ? new Date(note.created_at * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '';

    const tags = note.tags
      ? note.tags.split(',').filter(t => t.trim()).map(t =>
          `<span class="tag-pill me-1">${t.trim()}</span>`
        ).join('')
      : '';

    const avatarHtml = note.avatar
      ? `<img src="${note.avatar}" alt="" class="avatar-sm me-1" />`
      : `<span class="avatar-placeholder me-1">${(note.username || '?').charAt(0).toUpperCase()}</span>`;

    const privateTag = !note.is_public
      ? `<span class="badge bg-secondary private-badge ms-1"><i class="bi bi-lock-fill"></i></span>`
      : '';

    const actions = editable
      ? `<div class="mt-2 d-flex gap-1">
           <button class="btn btn-xs btn-outline-secondary btn-sm py-0 px-2" onclick="openEditNote(${note.id})"><i class="bi bi-pencil"></i></button>
           <button class="btn btn-xs btn-outline-danger btn-sm py-0 px-2" onclick="deleteNote(${note.id})"><i class="bi bi-trash"></i></button>
         </div>`
      : '';

    return `
      <div class="col-md-6 col-lg-4">
        <div class="card note-card h-100" onclick="viewNote(${note.id}, event)">
          <div class="card-body">
            <div class="card-title">
              ${note.title}${privateTag}
            </div>
            <div class="note-preview mb-2">${note.content}</div>
            ${tags ? `<div class="mb-2">${tags}</div>` : ''}
            <div class="d-flex align-items-center justify-content-between mt-auto">
              <div class="d-flex align-items-center text-muted small">
                ${avatarHtml}
                <span>${note.username || 'unknown'}</span>
              </div>
              <div class="text-muted small d-flex align-items-center gap-2">
                <span><i class="bi bi-eye me-1"></i>${note.views || 0}</span>
                <span>${date}</span>
              </div>
            </div>
            ${actions}
          </div>
        </div>
      </div>
    `;
  }

  // ── Feed ──────────────────────────────────────────────────────────────────

  async function loadFeed(reset = true) {
    if (reset) feedPage = 1;
    const data = await apiGet(`/api/feed?page=${feedPage}`);
    if (!data) return;

    const grid = document.getElementById('feedGrid');
    if (!grid) return;

    if (reset) grid.innerHTML = '';

    if (data.notes.length === 0 && feedPage === 1) {
      grid.innerHTML = '<div class="col-12 text-center text-muted py-5"><i class="bi bi-journal-x fs-2 d-block mb-2"></i>No notes yet.</div>';
      return;
    }

    grid.innerHTML += data.notes.map(n => renderNoteCard(n)).join('');

    const loadMoreBtn = document.getElementById('feedLoadMore');
    if (loadMoreBtn) {
      loadMoreBtn.style.display = feedPage < data.pages ? '' : 'none';
    }
  }

  async function loadMoreFeed() {
    feedPage++;
    await loadFeed(false);
  }

  async function loadMyNotes() {
    const data = await apiGet('/api/me/notes');
    if (!data) return;

    const grid = document.getElementById('myNotesGrid');
    if (!grid) return;

    if (data.notes.length === 0) {
      grid.innerHTML = '<div class="col-12 text-center text-muted py-5"><i class="bi bi-journal-plus fs-2 d-block mb-2"></i>You haven\'t written any notes yet.</div>';
      return;
    }

    grid.innerHTML = data.notes.map(n => renderNoteCard(n, true)).join('');
  }

  // ── Search ────────────────────────────────────────────────────────────────

  async function doSearch() {
    const q = document.getElementById('searchInput')?.value.trim();
    if (!q) { await loadFeed(); return; }

    const data = await apiGet(`/notes?q=${encodeURIComponent(q)}`);
    if (!data) return;

    const grid = document.getElementById('feedGrid');
    if (!grid) return;

    grid.innerHTML = '';
    if (data.notes.length === 0) {
      grid.innerHTML = `<div class="col-12 text-muted py-4 text-center">No results for "<em>${q}</em>"</div>`;
      return;
    }
    grid.innerHTML = data.notes.map(n => renderNoteCard(n)).join('');
    showToast(`Found ${data.notes.length} result(s)`, 'info');
  }

  // ── Note CRUD ─────────────────────────────────────────────────────────────

  function openNoteModal() {
    document.getElementById('noteModalTitle').textContent = 'New Note';
    document.getElementById('editNoteId').value  = '';
    document.getElementById('noteTitle').value   = '';
    document.getElementById('noteContent').value = '';
    document.getElementById('noteTags').value    = '';
    document.getElementById('noteVisibility').value = '1';
    noteModal = noteModal || new bootstrap.Modal(document.getElementById('noteModal'));
    noteModal.show();
  }

  async function openEditNote(noteId) {
    const data = await apiGet(`/api/notes/${noteId}`);
    if (!data) return;
    const n = data.note;
    document.getElementById('noteModalTitle').textContent = 'Edit Note';
    document.getElementById('editNoteId').value  = n.id;
    document.getElementById('noteTitle').value   = n.title;
    document.getElementById('noteContent').value = n.content;
    document.getElementById('noteTags').value    = n.tags || '';
    document.getElementById('noteVisibility').value = n.is_public ? '1' : '0';
    noteModal = noteModal || new bootstrap.Modal(document.getElementById('noteModal'));
    noteModal.show();
  }

  async function saveNote() {
    const editId   = document.getElementById('editNoteId').value;
    const title    = document.getElementById('noteTitle').value.trim();
    const content  = document.getElementById('noteContent').value.trim();
    const tags     = document.getElementById('noteTags').value.trim();
    const is_public = document.getElementById('noteVisibility').value === '1';

    if (!title || !content) { showToast('Title and content are required', 'warning'); return; }

    const btn = document.getElementById('saveNoteBtn');
    btn.disabled = true;

    try {
      const method = editId ? 'PUT' : 'POST';
      const url    = editId ? `/notes/${editId}` : '/notes';

      const r = await fetch(url, {
        method,
        headers: authHeaders(),
        credentials: 'include',
        body: JSON.stringify({ title, content, tags, is_public })
      });
      const data = await r.json();
      if (r.ok) {
        showToast(editId ? 'Note updated!' : 'Note created!', 'success');
        bootstrap.Modal.getInstance(document.getElementById('noteModal')).hide();
        // Refresh whichever section is active
        const mySection = document.getElementById('section-my-notes');
        if (mySection && mySection.style.display !== 'none') await loadMyNotes();
        else await loadFeed();
      } else {
        showToast(data.error || 'Save failed', 'danger');
      }
    } catch (e) {
      showToast('Network error', 'danger');
    } finally {
      btn.disabled = false;
    }
  }

  async function deleteNote(noteId) {
    if (!confirm('Delete this note? This cannot be undone.')) return;
    const r = await fetch(`/notes/${noteId}`, {
      method: 'DELETE',
      headers: authHeaders(),
      credentials: 'include'
    });
    const data = await r.json();
    if (r.ok) {
      showToast('Note deleted', 'success');
      await loadMyNotes();
    } else {
      showToast(data.error || 'Delete failed', 'danger');
    }
  }

  function viewNote(noteId, event) {
    // Don't navigate if clicking action buttons
    if (event && event.target.closest('button')) return;
    window.open(`/notes/${noteId}`, '_blank');
  }

  // ── Profile ───────────────────────────────────────────────────────────────

  async function loadProfile() {
    const data = await apiGet('/users/me/profile');
    if (!data) return;
    const u = data.user;

    document.getElementById('profileDisplayName').textContent = u.username;
    document.getElementById('profileEmail').textContent       = u.email;
    document.getElementById('profileUsername').value          = u.username;
    document.getElementById('profileEmailInput').value        = u.email;
    document.getElementById('profileBio').value               = u.bio || '';

    if (u.avatar) {
      const img = document.getElementById('profileAvatar');
      img.src = u.avatar; img.style.display = '';
      document.getElementById('profileAvatarPlaceholder').style.display = 'none';
    } else {
      document.getElementById('profileAvatarPlaceholder').textContent = u.username.charAt(0).toUpperCase();
    }
  }

  async function saveProfile() {
    const username = document.getElementById('profileUsername').value.trim();
    const email    = document.getElementById('profileEmailInput').value.trim();
    const bio      = document.getElementById('profileBio').value.trim();

    const r = await fetch('/users/me/profile', {
      method: 'PUT',
      headers: authHeaders(),
      credentials: 'include',
      body: JSON.stringify({ username, email, bio })
    });
    const data = await r.json();
    if (r.ok) {
      currentUser = { ...currentUser, ...data.user };
      localStorage.setItem('nv_user', JSON.stringify(currentUser));
      showToast('Profile saved!', 'success');
    } else {
      showToast(data.error || 'Save failed', 'danger');
    }
  }

  async function uploadAvatar() {
    const input = document.getElementById('avatarInput');
    if (!input.files.length) return;
    const formData = new FormData();
    formData.append('avatar', input.files[0]);

    const token = getToken();
    const headers = token ? { Authorization: 'Bearer ' + token } : {};

    try {
      const r = await fetch('/users/me/avatar', {
        method: 'POST', headers, credentials: 'include', body: formData
      });
      const data = await r.json();
      if (r.ok) {
        showToast('Avatar updated!', 'success');
        const img = document.getElementById('profileAvatar');
        img.src = data.avatar + '?t=' + Date.now();
        img.style.display = '';
        document.getElementById('profileAvatarPlaceholder').style.display = 'none';
      } else {
        showToast(data.error || 'Upload failed', 'danger');
      }
    } catch (e) {
      showToast('Upload error', 'danger');
    }
  }

  // ── Section navigation ────────────────────────────────────────────────────

  function showSection(name) {
    ['feed','my-notes','profile'].forEach(s => {
      const el = document.getElementById('section-' + s);
      if (el) el.style.display = s === name ? '' : 'none';
    });
    document.querySelectorAll('.sidebar .nav-link').forEach(el => {
      el.classList.toggle('active', el.getAttribute('onclick') && el.getAttribute('onclick').includes(name));
    });
    if (name === 'feed')     loadFeed();
    if (name === 'my-notes') loadMyNotes();
    if (name === 'profile')  loadProfile();
  }

  // ── Auth ──────────────────────────────────────────────────────────────────

  async function doLogout() {
    await fetch('/auth/logout', { method: 'POST', credentials: 'include' });
    localStorage.removeItem('nv_token');
    localStorage.removeItem('nv_user');
    window.location = '/index.html';
  }

  // ── Toast notifications ───────────────────────────────────────────────────

  function showToast(message, type = 'secondary') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const id = 'toast_' + Date.now();
    const html = `
      <div id="${id}" class="toast align-items-center text-bg-${type} border-0 show" role="alert">
        <div class="d-flex">
          <div class="toast-body">${message}</div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
        </div>
      </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) el.remove();
    }, 4000);
  }

  // ── Public API ────────────────────────────────────────────────────────────

  return {
    init,
    apiGet,
    authHeaders,
    loadFeed,
    loadMoreFeed,
    loadMyNotes,
    loadProfile,
    saveProfile,
    uploadAvatar,
    openNoteModal,
    openEditNote,
    saveNote,
    deleteNote,
    viewNote,
    doSearch,
    showSection,
    doLogout,
    showToast,
    getToken,
    get user() { return currentUser; }
  };
})();

// Expose globals for inline onclick handlers
function showSection(n) { NoteVault.showSection(n); }
function openNoteModal()  { NoteVault.openNoteModal(); }
function saveNote()       { NoteVault.saveNote(); }
function deleteNote(id)   { NoteVault.deleteNote(id); }
function openEditNote(id) { NoteVault.openEditNote(id); }
function viewNote(id, e)  { NoteVault.viewNote(id, e); }
function doSearch()       { NoteVault.doSearch(); }
function doLogout()       { NoteVault.doLogout(); }
function saveProfile()    { NoteVault.saveProfile(); }
function uploadAvatar()   { NoteVault.uploadAvatar(); }
function loadMoreFeed()   { NoteVault.loadMoreFeed(); }
function showAdminSection(n) { /* defined in admin.html */ }
