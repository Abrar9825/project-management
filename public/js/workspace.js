(() => {
    'use strict';

    const main = document.getElementById('main-content');
    const page = document.body.dataset.page;
    const query = new URLSearchParams(location.search);
    const state = { user: null, projects: [], project: null, tasks: [], clients: [], taskPerson: '', taskPersonMode: 'assignee', tab: query.get('tab') || 'overview', taskView: 'board', search: '', status: '' };
    const roles = ['Project Manager', 'Designer', 'Frontend Dev', 'Backend Dev', 'QA Engineer', 'DevOps'];
    const taskStatuses = ['pending', 'in-progress', 'review', 'completed'];
    const labels = { admin: 'Admin', subadmin: 'SubAdmin', developer: 'Developer', client: 'Client', pending: 'Pending', sent: 'Sent', sending: 'Sending', failed: 'Failed', 'in-progress': 'In progress', review: 'In review', completed: 'Done', blocked: 'Blocked', 'waiting-client': 'Waiting on client', active: 'Active', paused: 'Paused', archived: 'Archived', low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical', scheduled: 'Scheduled', rescheduled: 'Rescheduled', cancelled: 'Cancelled', received: 'Received', paid: 'Paid', new: 'New', contacted: 'Contacted', quoted: 'Quoted', converted: 'Converted', rejected: 'Rejected' };
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
    const getId = value => String(value?._id || value?.id || value || '');
    const date = value => value && !Number.isNaN(new Date(value).getTime()) ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: document.body.dataset.timezone || 'Asia/Kolkata' }).format(new Date(value)) : 'Not set';
    const businessDay = value => {
        if (!value || Number.isNaN(new Date(value).getTime())) return '';
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: document.body.dataset.timezone || 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value)).map(part => [part.type, part.value]));
        return parts.year + '-' + parts.month + '-' + parts.day;
    };
    const dateTime = value => value && !Number.isNaN(new Date(value).getTime()) ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: document.body.dataset.timezone || 'Asia/Kolkata' }).format(new Date(value)) : 'Not set';
    const inputDate = value => value ? new Date(value).toISOString().slice(0, 10) : '';
    const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0);
    const skillsFromInput = value => String(value || '').split(/,|\s{2,}/).map(skill => skill.trim()).filter(Boolean);
    const whatsappLink = (phone, message) => {
        const digits = String(phone || '').replace(/\D/g, '');
        const recipient = digits ? (digits.length === 10 ? '91' + digits : digits) : '';
        return `https://wa.me/${recipient}?text=${encodeURIComponent(message)}`;
    };
    const draftActions = (email, phone, subject, message) => `<span class="actions contact-actions"><a class="button small" href="mailto:${encodeURIComponent(email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}" aria-label="Draft email" title="Draft email">${icon('mail')}<span>Email</span></a><a class="button small" href="${escapeHtml(whatsappLink(phone, message))}" target="_blank" rel="noopener noreferrer" aria-label="Draft WhatsApp message" title="Draft WhatsApp message">${icon('whatsapp')}<span>WhatsApp</span></a></span>`;
    const whatsappAction = (phone, message) => `<a class="button small" href="${escapeHtml(whatsappLink(phone, message))}" target="_blank" rel="noopener noreferrer" aria-label="Draft WhatsApp message" title="Draft WhatsApp message">${icon('whatsapp')}<span>WhatsApp</span></a>`;
    const gcalStamp = value => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const googleCalendarUrl = ({ title, start, durationMinutes = 30, details = '', location = '' }) => {
        const startDate = new Date(start);
        if (!start || Number.isNaN(startDate.getTime())) return '';
        const endDate = new Date(startDate.getTime() + Math.max(5, Number(durationMinutes) || 30) * 60000);
        const params = new URLSearchParams({
            action: 'TEMPLATE',
            text: String(title || 'Project event'),
            dates: `${gcalStamp(startDate)}/${gcalStamp(endDate)}`,
            details: String(details || ''),
            ...(location ? { location: String(location) } : {})
        });
        return `https://calendar.google.com/calendar/render?${params.toString()}`;
    };
    const googleCalendarAction = (event, label = 'Add to Google Calendar', compact = false) => {
        const href = googleCalendarUrl(event);
        return href ? `<a class="button small${compact ? ' icon-action' : ''}" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${icon('calendar')}${compact ? '' : `<span>${escapeHtml(label)}</span>`}</a>` : '';
    };
    const initials = name => String(name || 'User').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
    const isAdmin = () => state.user?.role === 'admin';
    const isManager = () => !!state.project?.capabilities?.manageTasks;
    const canCreate = () => ['admin', 'subadmin'].includes(state.user?.role);
    const canCreateTask = () => state.user?.role !== 'client' && (page === 'my-work' || isManager() ||
        ['developer', 'subadmin'].includes(state.user?.role) && state.project?.isActive !== false &&
        (state.project?.team || []).some(member => getId(member.user) === getId(state.user)));
    const refreshTasks = async () => { if (page === 'my-work') return renderMyWork(); await loadTaskResults(); renderTasks(); };
    const taskRequestPath = (pageNumber = 1) => {
        const params = new URLSearchParams({ limit: state.taskView === 'calendar' ? '1000' : '100', page: String(pageNumber) });
        if (page !== 'my-work' && state.project) params.set('project', getId(state.project));
        if (state.user.role === 'developer') params.set('assignee', getId(state.user));
        if (state.taskPerson) params.set(state.taskPersonMode === 'creator' ? 'creator' : 'assignee', state.taskPerson);
        params.set('view', state.taskView === 'history' ? 'history' : 'active');
        if (state.taskView === 'calendar') {
            const month = state.calendarMonth || new Date(new Date().getFullYear(), new Date().getMonth(), 1);
            params.set('calendar', 'true');
            params.set('from', new Date(Date.UTC(month.getFullYear(), month.getMonth(), 0)).toISOString());
            params.set('to', new Date(Date.UTC(month.getFullYear(), month.getMonth() + 1, 2)).toISOString());
        }
        return '/tasks?' + params.toString();
    };
    let completedMoveTimer;
    const loadTaskResults = async () => {
        const result = await request(taskRequestPath());
        state.tasks = result.data;
        state.taskTotal = result.total;
        clearTimeout(completedMoveTimer);
        if (state.taskView !== 'history') {
            const nextMove = state.tasks.filter(task => task.status === 'completed' && task.completedAt)
                .map(task => new Date(task.completedAt).getTime() + 86400000).filter(time => time > Date.now())
                .sort((a, b) => a - b)[0];
            if (nextMove) completedMoveTimer = setTimeout(() => {
                loadTaskResults().then(() => renderTasks()).catch(error => toast(error.message));
            }, Math.min(nextMove - Date.now() + 1000, 2147483647));
        }
    };
    const icons = {
        projects: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M8 5V3h8v2"/>',
        tasks: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 9 2 2 4-4M8 16h8"/>',
        users: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5"/>',
        leads: '<path d="M3 3h18v4l-7 7v6l-4 1v-7L3 7z"/>',
        documents: '<path d="M14 2H5v20h14V7zM14 2v6h5M8 12h8m-8 4h8"/>',
        profile: '<circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        arrow: '<path d="m9 5 7 7-7 7"/>',
        empty: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 13h5l2 3h4l2-3h5"/>',
        edit: '<path d="m16 3 5 5L9 20l-6 1 1-6zM14 5l5 5"/>',
        trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
        download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
        archive: '<path d="M3 3h18v5H3zM5 8v13h14V8M9 12h6"/>',
        eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
        'eye-off': '<path d="m3 3 18 18M10.6 5.1 12 5c6 0 10 7 10 7s-1 1.8-3 3.7M6.3 6.3A23 23 0 0 0 2 12s4 7 10 7a12 12 0 0 0 5.7-1.5M10 10a3 3 0 0 0 4 4"/>',
        mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 7 9-7"/>',
        calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
        whatsapp: '<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.4-4.3A8 8 0 1 1 20 11.5Z"/><path d="M9 9c.5 2.1 2.2 3.8 4.3 4.4l1.4-.9 1.3 1.3c-.6 1.4-1.9 1.7-3.5 1.2-2.5-.8-4.5-2.7-5.3-5.1-.5-1.6-.2-2.9 1.2-3.5L9.7 8 9 9Z"/>'
    };
    const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.empty}</svg>`;
    const badge = status => {
        const color = ['completed', 'received', 'paid', 'converted', 'approved', 'active'].includes(status) ? 'green' : ['in-progress', 'scheduled', 'rescheduled', 'quoted'].includes(status) ? 'blue' : ['blocked', 'critical', 'cancelled', 'rejected', 'danger'].includes(status) ? 'red' : ['review', 'waiting-client', 'high', 'warning', 'paused'].includes(status) ? 'amber' : '';
        return `<span class="badge ${color}">${escapeHtml(labels[status] || status || 'Not set')}</span>`;
    };
    const button = (text, action, attributes = '', style = '') => {
        const actionIcon = action.startsWith('edit-') || action === 'payment-status' ? 'edit' : action.startsWith('archive-') ? 'archive' : /^(delete-|remove-)/.test(action) ? 'trash' : '';
        const iconOnly = actionIcon && style.split(' ').includes('small');
        return `<button type="button" class="button ${style}${iconOnly ? ' icon-action' : ''}" data-action="${action}" ${iconOnly ? `aria-label="${escapeHtml(text)}" title="${escapeHtml(text)}"` : ''} ${attributes}>${actionIcon ? icon(actionIcon) : ''}${iconOnly ? '' : escapeHtml(text)}</button>`;
    };
    const person = (name, subtitle = '') => `<span class="person"><span class="avatar small" aria-hidden="true">${escapeHtml(initials(name))}</span><span class="person-name">${escapeHtml(name || 'Unassigned')}${subtitle ? `<small>${escapeHtml(subtitle)}</small>` : ''}</span></span>`;
    const progress = value => `<div class="progress" role="progressbar" aria-label="Project completion" aria-valuenow="${Math.min(100, Math.max(0, Number(value) || 0))}" aria-valuemin="0" aria-valuemax="100"><span style="width:${Math.min(100, Math.max(0, Number(value) || 0))}%"></span></div>`;
    const empty = (title, text, action = '') => `<div class="empty-state"><span class="empty-icon">${icon('empty')}</span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${action}</div>`;
    const metric = (label, value, subtitle = '') => `<div class="metric"><span class="metric-label">${escapeHtml(label)}</span><strong class="metric-value">${escapeHtml(value)}</strong>${subtitle ? `<span class="metric-subtitle">${escapeHtml(subtitle)}</span>` : ''}</div>`;
    const detail = (label, value) => `<div class="detail-row"><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`;
    const panel = (title, content, action = '') => `<section class="panel"><header class="panel-header"><h2>${escapeHtml(title)}</h2>${action}</header><div class="panel-body">${content}</div></section>`;
    const heading = (title, subtitle = '', actions = '', breadcrumb = '') => `${breadcrumb ? `<div class="breadcrumb"><a href="/projects">Projects</a><span>/</span><span>${escapeHtml(breadcrumb)}</span></div>` : ''}<div class="page-heading"><div><h1>${escapeHtml(title)}</h1>${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}</div><div class="heading-actions">${actions}</div></div>`;
    const table = (headers, rows, emptyTitle = 'Nothing here yet', emptyText = 'Records will appear here when they are added.') => {
        const labeledRows = rows.map(row => { let column = 0; return row.replace(/<td(?=[ >])/g, () => '<td data-label="' + escapeHtml(headers[column++] || '') + '"'); });
        return `<div class="panel">${rows.length ? `<div class="table-wrap" tabindex="0" aria-label="Scrollable data table"><table><thead><tr>${headers.map(header => `<th scope="col">${escapeHtml(header)}</th>`).join('')}</tr></thead><tbody>${labeledRows.join('')}</tbody></table></div>` : empty(emptyTitle, emptyText)}</div>`;
    };
    const options = (items, selected, placeholder) => `${placeholder !== undefined ? `<option value="">${escapeHtml(placeholder)}</option>` : ''}${items.map(item => { const value = typeof item === 'object' ? item.value : item; const text = typeof item === 'object' ? item.label : labels[item] || item; return `<option value="${escapeHtml(value)}"${String(value) === String(selected) ? ' selected' : ''}>${escapeHtml(text)}</option>`; }).join('')}`;
    const field = (name, label, value = '', config = {}) => {
        const attributes = `${config.required ? 'required' : ''} ${config.min !== undefined ? `min="${config.min}"` : ''} ${config.max !== undefined ? `max="${config.max}"` : ''} ${config.type === 'number' ? 'step="0.01"' : ''} ${config.autocomplete ? `autocomplete="${config.autocomplete}"` : ''}`;
        let control = config.options ? `<select id="field-${name}" name="${name}" ${attributes}>${options(config.options, value, config.placeholder)}</select>` : config.type === 'textarea' ? `<textarea id="field-${name}" name="${name}" maxlength="${config.maxlength || 2000}" ${attributes}>${escapeHtml(value)}</textarea>` : `<input id="field-${name}" name="${name}" type="${config.type || 'text'}" value="${escapeHtml(value)}" ${attributes} ${config.type === 'password' && config.autocomplete === 'new-password' ? 'minlength="8"' : ''}>`;
        if (config.type === 'password') control = `<div class="password-input">${control}<button type="button" class="password-toggle" data-action="toggle-password" data-input="field-${name}" data-label="${escapeHtml(label)}" aria-label="Show ${escapeHtml(label)}" title="Show ${escapeHtml(label)}" aria-controls="field-${name}" aria-pressed="false">${icon('eye')}</button></div>`;
        return `<div class="field ${config.full ? 'full' : ''}"><label for="field-${name}">${escapeHtml(label)}${config.required ? ' *' : ''}</label>${control}${config.help ? `<small>${escapeHtml(config.help)}</small>` : ''}</div>`;
    };
    const skillField = skills => `${field('skills', 'Skills', (skills || []).join(', '), { full: true, help: 'Use a comma or two spaces to make a skill chip.' })}<div class="skill-chip-preview full" aria-live="polite">${(skills || []).map(skill => `<span class="skill-chip">${escapeHtml(skill)}</span>`).join('')}</div>`;

    async function request(endpoint, method = 'GET', data) {
        const response = await fetch('/api' + endpoint, { method, credentials: 'same-origin', signal: AbortSignal.timeout(method === 'GET' ? 20000 : 60000), headers: data instanceof FormData ? {} : { 'Content-Type': 'application/json' }, ...(data !== undefined ? { body: data instanceof FormData ? data : JSON.stringify(data) } : {}) }).catch(failure => {
            if (failure.name === 'TimeoutError') throw new Error('The connection is taking too long. Refresh before retrying changes.');
            throw failure;
        });
        const payload = await response.json().catch(() => ({ error: 'The server returned an unexpected response' }));
        if (response.status === 401 && page !== 'login') { localStorage.removeItem('token'); localStorage.removeItem('user'); location.assign('/login?next=' + encodeURIComponent(location.pathname + location.search)); throw new Error('Your session has expired'); }
        if (payload.code === 'PASSWORD_CHANGE_REQUIRED') { location.assign('/profile'); throw new Error(payload.error); }
        if (!response.ok || payload.success === false) throw new Error(payload.error || 'The request could not be completed');
        return payload;
    }

    function toast(message) {
        const element = document.createElement('div');
        element.className = 'toast';
        element.textContent = message;
        document.getElementById('toast-region').append(element);
        setTimeout(() => element.remove(), 5500);
    }

    let dialogSubmit;
    let dialogFocus;
    const dialog = document.getElementById('app-dialog');
    function openDialog(title, content, onSubmit, submitText = 'Save changes') {
        if (!dialog.open) dialogFocus = document.activeElement;
        document.getElementById('dialog-title').textContent = title;
        document.getElementById('dialog-body').innerHTML = content;
        document.getElementById('dialog-error').hidden = true;
        document.getElementById('dialog-submit').textContent = submitText;
        document.getElementById('dialog-submit').hidden = !onSubmit;
        dialogSubmit = onSubmit;
        if (!dialog.open) dialog.showModal();
        document.body.style.overflow = 'hidden';
        const first = dialog.querySelector('input:not([type="hidden"]),select,textarea') || dialog.querySelector('[data-action="close-dialog"]');
        if (first) first.focus();
    }
    function closeDialog() { dialog.close(); }
    dialog.addEventListener('close', () => { document.body.style.overflow = ''; dialogFocus?.focus(); });
    document.getElementById('dialog-form').addEventListener('submit', async event => {
        event.preventDefault();
        if (!dialogSubmit) return;
        const submit = document.getElementById('dialog-submit');
        const error = document.getElementById('dialog-error');
        error.hidden = true;
        submit.disabled = true;
        const originalText = submit.textContent;
        submit.textContent = 'Saving…';
        try { await dialogSubmit(Object.fromEntries(new FormData(event.currentTarget)), new FormData(event.currentTarget)); closeDialog(); }
        catch (failure) { error.textContent = failure.message; error.hidden = false; }
        finally { submit.disabled = false; submit.textContent = originalText; }
    });

    function navigation() {
        const navigationItems = [
            ...(state.user.role !== 'client' ? [{ href: '/dashboard', label: 'Dashboard', icon: 'projects', pages: ['dashboard'] }] : []),
            { href: '/projects', label: 'Projects', icon: 'projects', pages: ['projects', 'project-detail', 'add-project'] },
            ...(state.user.role !== 'client' ? [{ href: '/my-work', label: state.user.role === 'developer' ? 'My work' : 'Team work', icon: 'tasks', pages: ['my-work'] }] : []),
            ...(canCreate() ? [{ href: '/leads', label: 'Leads', icon: 'leads', pages: ['leads', 'lead-detail', 'create-lead'] }, { href: '/users', label: 'People', icon: 'users', pages: ['users', 'user-detail'] }] : []),
            { href: '/documents', label: 'Documents', icon: 'documents', pages: ['documents', 'document-center'] },
            ...(state.user.role !== 'client' ? [{ href: '/audit', label: 'Audit', icon: 'tasks', pages: ['audit'] }] : []),
            ...(isAdmin() ? [{ href: '/email-delivery', label: 'Email delivery', icon: 'documents', pages: ['email-delivery'] }] : []),
            { href: '/guide', label: 'Guide', icon: 'documents', pages: ['guide'] }
        ];
        document.getElementById('main-navigation').innerHTML = navigationItems.map(item => `<a class="nav-link" href="${item.href}" ${item.pages.includes(page) ? 'aria-current="page"' : ''}>${icon(item.icon)}${item.label}</a>`).join('');
        document.getElementById('viewer-role').textContent = labels[state.user.role] || state.user.role;
        document.getElementById('viewer-avatar').textContent = initials(state.user.name);
        document.getElementById('sidebar-profile').textContent = state.user.name;
        updateNavigationAccess();
    }

    const mobileNavigation = window.matchMedia('(max-width: 760px)');
    function updateNavigationAccess() {
        const sidebar = document.getElementById('sidebar');
        if (!sidebar) return;
        const opened = document.getElementById('app-layout').classList.contains('navigation-open');
        sidebar.inert = mobileNavigation.matches && !opened;
        sidebar.setAttribute('aria-hidden', String(mobileNavigation.matches && !opened));
        document.querySelector('.app-body').inert = mobileNavigation.matches && opened;
        document.getElementById('sidebar-backdrop').hidden = !mobileNavigation.matches || !opened;
    }
    mobileNavigation.addEventListener('change', updateNavigationAccess);

    function projectRows(projects) {
        if (state.user.role === 'client') return projects.map(project => `<tr><td class="primary-cell"><a href="/client-portal?id=${encodeURIComponent(getId(project))}">${escapeHtml(project.name)}</a><small>${escapeHtml(project.client)}</small></td><td>${badge(project.mode)}</td><td>${Number(project.progress) || 0}%${progress(project.progress)}</td><td>${escapeHtml(project.currentStage || 'Requirement')}</td><td>${date(project.dueDate)}</td></tr>`);
        return projects.map(project => `<tr><td class="primary-cell"><a href="/project-detail?id=${encodeURIComponent(getId(project))}">${escapeHtml(project.name)}</a><small>${escapeHtml(project.client)}</small></td><td>${badge(project.isActive === false ? 'archived' : project.mode)}</td><td>${badge(project.priority)}</td><td><span>${Number(project.progress) || 0}%</span>${progress(project.progress)}</td><td>${escapeHtml(project.currentStage || 'Requirement')}</td><td class="nowrap">${date(project.dueDate)}</td><td>${(project.team || []).length} members</td></tr>`);
    }

    const paginationBar = (meta, action, noun) => (!meta || meta.pages <= 1) ? '' :
        `<div class="toolbar pagination"><span class="muted">${meta.total} ${escapeHtml(noun)} · Page ${meta.page} of ${meta.pages}</span><div class="actions">${button('Previous', action, `data-page="${meta.page - 1}" ${meta.page <= 1 ? 'disabled' : ''}`)}${button('Next', action, `data-page="${meta.page + 1}" ${meta.page >= meta.pages ? 'disabled' : ''}`)}</div></div>`;
    async function loadProjectsPage(pageNumber = 1) {
        const params = new URLSearchParams({ page: String(pageNumber), limit: '25' });
        if (state.status === 'archived') params.set('archived', 'true');
        const result = await request('/projects?' + params.toString());
        state.projects = result.data;
        state.projectsMeta = { page: result.page || 1, pages: result.pages || 1, total: result.total ?? result.data.length };
        renderProjects();
    }
    function renderProjects() {
        const projects = state.projects.filter(project => (!state.search || `${project.name} ${project.client}`.toLowerCase().includes(state.search.toLowerCase())) && (!state.status || (state.status === 'archived' ? project.isActive === false : project.mode === state.status)));
        const meta = state.projectsMeta || { page: 1, pages: 1, total: projects.length };
        main.innerHTML = heading(state.user.role === 'client' ? 'Client portal' : 'Projects', state.user.role === 'client' ? 'Follow the latest progress across your projects.' : 'Plan, track and deliver work with your team.', (isAdmin() ? '<a class="button" href="/legacy-archive">Legacy records</a>' : '') + (canCreate() ? '<a class="button primary" href="/add-project">' + icon('plus') + 'Create project</a>' : '')) +
            `<div class="metrics">${metric('Active projects', state.projects.filter(project => project.mode === 'active').length)}${metric('In progress', state.projects.filter(project => project.progress > 0 && project.progress < 100).length)}${metric('Delivered', state.projects.filter(project => project.progress === 100).length)}${metric('Needs attention', state.projects.filter(project => project.mode === 'paused' || project.status === 'danger').length)}</div>` +
            `<div class="toolbar"><div class="toolbar-start"><input type="search" class="search-input" id="project-search" placeholder="Search projects or clients" aria-label="Search projects" value="${escapeHtml(state.search)}"><select id="project-status" aria-label="Project status">${options(['active', 'paused', ...(isAdmin() ? ['archived'] : [])], state.status, 'All active projects')}</select></div><span class="muted">${projects.length} of ${meta.total} projects</span></div>` +
            table(state.user.role === 'client' ? ['Project', 'Status', 'Progress', 'Current stage', 'Due date'] : ['Project', 'Status', 'Priority', 'Progress', 'Current stage', 'Due date', 'Team'], projectRows(projects), 'No projects found', canCreate() ? 'Create a project to organize your team and start planning work.' : 'Projects assigned to you will appear here.') +
            paginationBar(meta, 'projects-page', 'projects');
    }


    function latestTaskTable(tasks) {
        return table(['Task', 'Project', 'Created by', 'Assignee', 'Status', 'Created'], tasks.map(task => `<tr><td class="primary-cell"><a href="/project-detail?id=${escapeHtml(getId(task.project))}&tab=tasks">${escapeHtml(task.title)}</a></td><td>${escapeHtml(task.project?.name || task.projectName)}</td><td>${escapeHtml(task.createdBy?.name || 'Project team')}</td><td>${person(task.assigneeName)}</td><td>${badge(task.status)}</td><td>${dateTime(task.createdAt)}</td></tr>`), 'No tasks created yet', 'Your team’s latest reported work will appear here.');
    }

    async function renderLegacyArchive(archivePage = 1) {
        if (!isAdmin()) throw new Error('Legacy financial records are available to Admin only');
        const result = await request('/workspace/legacy-archive?page=' + archivePage);
        main.innerHTML = heading('Legacy financial archive', 'Original records preserved when their referenced projects no longer exist.', '<a class="button" href="/projects">Back to projects</a>') +
            '<div class="notice">Read-only preservation. Original IDs, values and missing project references remain unchanged. Do not assign these records to an unrelated project.</div>' +
            table(['Original record', 'Missing project reference', 'Label', 'Amount', 'Original status', 'Archived'], result.data.map(record => `<tr><td class="primary-cell">${escapeHtml(record.sourceCollection)}<small>${escapeHtml(getId(record.sourceId))}</small></td><td>${escapeHtml(getId(record.original.project))}</td><td>${escapeHtml(record.original.displayLabel || record.original.label)}</td><td>${money(record.original.amount)}</td><td>${badge(record.original.status)}</td><td>${dateTime(record.archivedAt)}</td></tr>`), 'No archived legacy records', 'Records appear here only after the backup-first archival migration is applied.') +
            `<div class="toolbar pagination"><span class="muted">${result.total} preserved records. Page ${result.page} of ${Math.max(1, result.pages)}</span><div class="actions">${button('Previous', 'archive-page', `data-page="${result.page - 1}" ${result.page <= 1 ? 'disabled' : ''}`)}${button('Next', 'archive-page', `data-page="${result.page + 1}" ${result.page >= result.pages ? 'disabled' : ''}`)}</div></div>`;
    }

    async function renderDashboard() {
        const data = (await request('/workspace/dashboard')).data;
        const open = Object.entries(data.statuses).filter(([status]) => status !== 'completed').reduce((sum, [, count]) => sum + count, 0);
        main.innerHTML = heading('Good to see you, ' + state.user.name.split(' ')[0], 'A clear picture of your projects and the work moving today.', '<a class="button primary" href="/my-work">Open my work</a>') +
            `<div class="metrics">${metric('Active projects', data.projects.length)}${metric('Open tasks', open)}${metric('Awaiting review', data.statuses.review || 0)}${metric('Time logged', (data.loggedSeconds / 3600).toFixed(1) + ' h')}</div><div class="stack">${panel('Projects in focus', table(['Project', 'Status', 'Progress', 'Current stage', 'Due date'], data.projects.slice(0, 5).map(project => `<tr><td class="primary-cell"><a href="/project-detail?id=${getId(project)}">${escapeHtml(project.name)}</a><small>${escapeHtml(project.client)}</small></td><td>${badge(project.mode)}</td><td>${project.progress || 0}%${progress(project.progress)}</td><td>${escapeHtml(project.currentStage)}</td><td>${date(project.dueDate)}</td></tr>`)), '<a class="button small" href="/projects">View all projects</a>')}${panel('Latest tasks created', latestTaskTable(data.latestTasks), '<a class="button small" href="/my-work">View my work</a>')}${panel('Recent activity', activityList(data.activities), '<a class="button small" href="/audit">View audit trail</a>')}</div>`;
    }

    async function renderHistory(historyPage = 1) {
        const params = new URLSearchParams({ page: historyPage, ...(query.get('user') ? { user: query.get('user') } : {}), ...(query.get('project') ? { project: query.get('project') } : {}), ...(state.historySearch ? { search: state.historySearch } : {}) });
        const result = await request('/workspace/history?' + params);
        state.historyPage = result.page;
        main.innerHTML = heading('Audit trail', 'A chronological record of changes in your permitted projects.') +
            `<form class="toolbar" data-form="history-search"><div class="toolbar-start"><input class="search-input" name="search" type="search" placeholder="Search activity" aria-label="Search activity" value="${escapeHtml(state.historySearch || '')}"><button class="button" type="submit">Search</button></div><p class="form-error" role="alert" hidden></p><span class="muted">${result.total} events</span></form>` +
            panel('Activity timeline', activityList(result.data)) +
            `<div class="toolbar pagination"><span class="muted">Page ${result.page} of ${Math.max(1, result.pages)}</span><div class="actions">${button('Previous', 'history-page', `data-page="${result.page - 1}" ${result.page <= 1 ? 'disabled' : ''}`)}${button('Next', 'history-page', `data-page="${result.page + 1}" ${result.page >= result.pages ? 'disabled' : ''}`)}</div></div>`;
    }

    async function loadProject() {
        const projectId = query.get('id');
        if (!projectId) { state.projects = (await request('/projects')).data; renderProjects(); return; }
        state.project = (await request('/projects/' + encodeURIComponent(projectId))).data;
        if (state.user.role === 'client') {
            state.clientView = (await request('/projects/' + projectId + '/client-view')).data;
            await renderClientProject();
            return;
        }
        await renderProject();
    }

    async function renderProject() {
        const project = state.project;
        const projectTabs = [{ id: 'overview', label: 'Overview' }, { id: 'tasks', label: 'Tasks' }, { id: 'stages', label: 'Stages' },
            ...(isAdmin() ? [{ id: 'client-pay', label: 'Client Pay' }, { id: 'dev-pay', label: 'Dev Pay' }] : []),
            { id: 'status', label: 'Status' }, { id: 'meetings', label: 'Meetings' }, { id: 'assets', label: 'Assets' },
            ...(isManager() ? [{ id: 'client-updates', label: 'Client updates' }] : []), { id: 'team', label: 'Team' }];
        if (!projectTabs.some(tab => tab.id === state.tab)) state.tab = 'overview';
        main.innerHTML = heading(project.name, `${project.client} · ${labels[project.type] || project.type} project`, `${badge(project.isActive === false ? 'archived' : project.mode)}${isManager() ? (project.clientAccess?.enabled ? button('Copy client portal link', 'copy-client-link') : button('Link client portal', 'edit-project')) + button('Edit project', 'edit-project') : ''}${isAdmin() ? button(project.isActive === false ? 'Restore project' : 'Delete / archive', project.isActive === false ? 'restore-project' : 'archive-project', '', project.isActive === false ? '' : 'danger') : ''}`, project.name) +
            `<div class="tabs" role="tablist" aria-label="Project sections">${projectTabs.map(tab => `<button class="tab" id="tab-${tab.id}" role="tab" aria-controls="project-panel" aria-selected="${state.tab === tab.id}" tabindex="${state.tab === tab.id ? '0' : '-1'}" data-action="project-tab" data-tab="${tab.id}">${tab.label}</button>`).join('')}</div><section id="project-panel" role="tabpanel" aria-labelledby="tab-${state.tab}" tabindex="0"></section>`;
        if (query.get('clientInvite') === 'queued') main.querySelector('.page-heading')?.insertAdjacentHTML('afterend', '<div class="notice" role="status">Client access is ready. The invitation email has been queued. An Admin can check its status in Email delivery.</div>');
        const content = document.getElementById('project-panel');
        content.innerHTML = '<div class="loading-state" role="status"><span class="spinner" aria-hidden="true"></span>Loading section…</div>';
        try {
            if (state.tab === 'overview') await projectOverview(content);
            if (state.tab === 'tasks') {
                const [, people] = await Promise.all([loadTaskResults(), request('/tasks/people?project=' + encodeURIComponent(getId(project)))]);
                state.taskPeople = people.data;
                renderTasks(content);
            }
            if (state.tab === 'stages') renderStages(content);
            if (state.tab === 'team') renderTeam(content);
            if (state.tab === 'status') await renderStatus(content);
            if (state.tab === 'meetings') await renderMeetings(content);
            if (state.tab === 'assets') await renderAssets(content);
            if (state.tab === 'client-updates') await renderClientUpdates(content);
            if (['client-pay', 'dev-pay'].includes(state.tab)) await renderPayments(content);
        } catch (failure) { content.innerHTML = `<div class="notice error" role="alert">${escapeHtml(failure.message)} ${button('Try again', 'refresh-project', '', 'small')}</div>`; }
    }

    async function projectOverview(content) {
        const [activityResult, statsResult] = await Promise.allSettled([
            request('/projects/' + getId(state.project) + '/activities'),
            request('/tasks/stats?project=' + getId(state.project))
        ]);
        const activities = activityResult.status === 'fulfilled' ? activityResult.value.data : [];
        const activityError = activityResult.status === 'rejected' ? activityResult.reason.message : '';
        const taskStats = statsResult.status === 'fulfilled' ? statsResult.value.data : null;
        const openTasks = taskStats ? taskStats.total - taskStats.completed : 'Unavailable';
        const project = state.project;
        content.innerHTML = `<div class="metrics">${metric('Overall progress', `${Number(project.progress) || 0}%`, `${(project.stages || []).filter(stage => stage.status === 'completed').length} of ${(project.stages || []).length} stages complete`)}${metric('Open tasks', openTasks, 'Across your visible work')}${metric('Team members', new Set((project.team || []).map(member => getId(member.user))).size)}${metric('Target delivery', date(project.dueDate), 'Project deadline')}</div>` +
            `<div class="grid-2"><div class="stack">${panel('About this project', `<p class="prose">${escapeHtml(project.description || 'No project description has been added yet.')}</p>${project.scopeOfWork ? `<h3>Scope of work</h3><p class="prose">${escapeHtml(project.scopeOfWork)}</p>` : ''}`)}${panel('Recent activity', activityError ? `<p class="notice error">${escapeHtml(activityError)}</p>` : activityList(activities.slice(0, 10)))}</div><div class="stack">${panel('Project details', `<dl class="detail-list">${detail('Client', escapeHtml(project.client))}${detail('Priority', badge(project.priority))}${detail('Project owner', escapeHtml(project.createdBy?.name || 'Not set'))}${detail('Start date', date(project.startDate))}${detail('Due date', date(project.dueDate))}${detail('Current stage', escapeHtml(project.currentStage || 'Requirement'))}${project.capabilities?.viewQuote ? detail('Quoted price', escapeHtml(money(project.totalAmount))) : ''}</dl>`)}${panel('Stage progress', `<div class="stack">${(project.stages || []).map(stage => `<div><div class="inline" style="justify-content:space-between"><strong>${escapeHtml(stage.name)}</strong>${badge(stage.status)}</div>${progress(stage.status === 'completed' ? 100 : stage.items?.length ? stage.items.filter(item => item.done).length / stage.items.length * 100 : 0)}</div>`).join('')}</div>`)}</div></div>`;
    }

    function activityList(activities) {
        return activities.length ? `<ul class="activity-list">${activities.map(activity => `<li><span class="avatar small" aria-hidden="true">${escapeHtml(initials(activity.userName))}</span><div><p><strong>${escapeHtml(activity.userName || (activity.type === 'payment' ? 'Payment update' : 'Project team'))}</strong> ${escapeHtml(activity.action || activity.note || activity.projectName || '')}</p><time datetime="${escapeHtml(activity.createdAt || activity.date)}">${dateTime(activity.createdAt || activity.date)}</time>${activity.project?.name ? `<a class="activity-project" href="/project-detail?id=${escapeHtml(getId(activity.project))}">${escapeHtml(activity.project.name)}</a>` : ''}</div></li>`).join('')}</ul>` : '<p class="muted">No activity yet. Project updates will appear here.</p>';
    }

    function filteredTasks() { return state.tasks.filter(task => (!state.search || `${task.title} ${task.assigneeName || ''} ${task.createdBy?.name || ''}`.toLowerCase().includes(state.search.toLowerCase())) && (!state.status || task.status === state.status) && (!state.taskPerson || getId(state.taskPersonMode === 'creator' ? task.createdBy : task.assignee) === state.taskPerson)); }
    function renderTasks(content = document.getElementById('project-panel') || document.getElementById('my-work-tasks')) {
        const tasks = filteredTasks();
        content.innerHTML = `<div class="toolbar task-toolbar"><div class="toolbar-start"><input id="task-search" class="search-input" type="search" aria-label="Search tasks" placeholder="Search task, assignee or creator" value="${escapeHtml(state.search)}"><select id="task-person-mode" aria-label="Filter person by"><option value="assignee"${state.taskPersonMode === 'assignee' ? ' selected' : ''}>Assigned to</option><option value="creator"${state.taskPersonMode === 'creator' ? ' selected' : ''}>Created by</option></select><select id="task-person" aria-label="Filter tasks by person">${options((state.taskPeople || []).map(user => ({ value: getId(user), label: user.name })), state.taskPerson, 'All people')}</select><select id="task-status" aria-label="Task status">${options(state.taskView === 'history' ? ['completed'] : taskStatuses, state.status, 'All statuses')}</select></div><div class="toolbar-end"><div class="segmented" aria-label="Task view"><button data-action="task-view" data-view="board" aria-pressed="${state.taskView === 'board'}">Board</button><button data-action="task-view" data-view="list" aria-pressed="${state.taskView === 'list'}">List</button><button data-action="task-view" data-view="calendar" aria-pressed="${state.taskView === 'calendar'}">Calendar</button><button data-action="task-view" data-view="history" aria-pressed="${state.taskView === 'history'}">Completed history</button></div>${canCreateTask() ? button('Create task', 'new-task', '', 'primary') : ''}</div></div>` +
            (state.taskTotal > state.tasks.length ? `<div class="notice">Showing ${state.tasks.length} of ${state.taskTotal} tasks. ${button('Load more', 'more-tasks', '', 'small')}</div>` : '') +
            (state.taskView === 'calendar' ? taskCalendar(tasks) : state.taskView === 'board' ? `<div class="board" aria-label="Task board">${taskStatuses.map(status => `<section class="board-column" data-drop-status="${status}" aria-label="${labels[status]}"><h3 class="column-heading"><span>${labels[status]}</span><span>${tasks.filter(task => task.status === status).length}</span></h3>${tasks.filter(task => task.status === status).map(task => `<button type="button" class="task-card" draggable="true" data-action="task-detail" data-id="${escapeHtml(getId(task))}"><span class="task-card-title">${escapeHtml(task.title)}</span><span class="muted" style="display:block;font-size:11px;margin-bottom:12px">${page === 'my-work' ? escapeHtml(task.project?.name || task.projectName) + ' / ' : ''}${escapeHtml(task.stageName || task.role || 'General task')}</span><span class="task-card-creator">Created by ${escapeHtml(task.createdBy?.name || 'Project team')}</span><span class="task-card-meta"><span class="inline"><span class="task-key">TASK-${escapeHtml(getId(task).slice(-5).toUpperCase())}</span>${badge(task.priority)}</span><span class="avatar small" aria-label="${escapeHtml(task.assigneeName || 'Unassigned')}">${escapeHtml(initials(task.assigneeName || 'Unassigned'))}</span></span></button>`).join('') || '<div class="board-empty">No tasks</div>'}</section>`).join('')}</div>` :
                table(['Task', 'Status', 'Priority', 'Assignee', 'Created by', 'Stage', 'Deadline', 'Actions'], tasks.map(task => `<tr><td class="primary-cell"><button class="button ghost small" data-action="task-detail" data-id="${escapeHtml(getId(task))}">${escapeHtml(task.title)}</button></td><td>${badge(task.status)}</td><td>${badge(task.priority)}</td><td>${person(task.assigneeName)}</td><td>${escapeHtml(task.createdBy?.name || 'Project team')}</td><td>${escapeHtml(task.stageName || '—')}</td><td>${date(task.deadline)}</td><td><div class="actions">${state.taskView === 'history' && (isAdmin() || isManager()) ? button('Reopen', 'task-reopen', `data-id="${escapeHtml(getId(task))}"`, 'small') : ''}${task.assignee ? whatsappAction(task.assignee.phone, `Task assigned: ${task.title}\nProject: ${task.project?.name || task.projectName}\nDeadline: ${date(task.deadline)}`) : ''}</div></td></tr>`), 'No matching tasks', 'Create a task or adjust your filters.'));
    }

    function taskCalendar(tasks) {
        if (!state.calendarMonth) state.calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        const month = state.calendarMonth;
        const year = month.getFullYear(), monthIndex = month.getMonth();
        const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(month);
        const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
        const days = new Date(year, monthIndex + 1, 0).getDate();
        const groupedTasks = new Map();
        const dayKey = day => year + '-' + String(monthIndex + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        for (const task of tasks.filter(task => task.deadline)) {
            const key = businessDay(task.deadline);
            if (!groupedTasks.has(key)) groupedTasks.set(key, []);
            groupedTasks.get(key).push(task);
        }
        const dayTasks = day => groupedTasks.get(dayKey(day)) || [];
        const today = businessDay(new Date());
        const taskLink = task => `<button class="calendar-task" type="button" data-action="task-detail" data-id="${escapeHtml(getId(task))}"><span>${escapeHtml(task.title)}<small>Created by ${escapeHtml(task.createdBy?.name || 'Project team')}</small></span>${badge(task.priority)}</button>`;
        return `<section class="panel calendar-panel"><header class="panel-header"><h2>${escapeHtml(monthLabel)}</h2><div class="actions">${button('Previous month', 'calendar-month', 'data-offset="-1"', 'small')}${button('Today', 'calendar-today', '', 'small')}${button('Next month', 'calendar-month', 'data-offset="1"', 'small')}</div></header><p class="calendar-hint muted">Tasks are placed by deadline in ${escapeHtml(document.body.dataset.timezone)}. Open a task to update it.</p><div class="calendar-grid">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => `<div class="calendar-weekday">${day}</div>`).join('')}${Array.from({ length: firstWeekday }, () => '<div class="calendar-day outside" aria-hidden="true"></div>').join('')}${Array.from({ length: days }, (_, index) => `<section class="calendar-day ${dayKey(index + 1) === today ? 'today' : ''}" aria-label="${escapeHtml(dayKey(index + 1))}"><h3>${index + 1}${dayKey(index + 1) === today ? ' · Today' : ''}</h3>${dayTasks(index + 1).map(taskLink).join('')}</section>`).join('')}</div><div class="calendar-agenda">${Array.from({ length: days }, (_, index) => dayTasks(index + 1).length ? `<section><h3>${index + 1} ${escapeHtml(monthLabel)}</h3>${dayTasks(index + 1).map(taskLink).join('')}</section>` : '').join('') || '<p class="muted">No task deadlines this month.</p>'}</div></section>`;
    }

    function taskForm(task = {}) {
        const selfOnly = state.user.role === 'developer' || state.user.role === 'subadmin' && !isManager();
        const availableRoles = selfOnly ? [...new Set((state.project.team || []).filter(member => getId(member.user) === getId(state.user)).map(member => member.role === 'QA' ? 'QA Engineer' : member.role))] : roles;
        const selectedRole = task.role === 'QA' ? 'QA Engineer' : task.role || availableRoles[0];
        const members = (state.project.team || []).filter(member => (member.role === 'QA' ? 'QA Engineer' : member.role) === selectedRole && (!selfOnly || getId(member.user) === getId(state.user))).map(member => ({ value: getId(member.user), label: member.user?.name || member.name }));
        return `<div class="notice task-project-context">Project: <strong>${escapeHtml(state.project.name)}</strong></div><div class="form-grid">${field('title', 'Task title', task.title, { required: true, full: true })}${field('description', 'Description', task.description, { type: 'textarea', full: true, maxlength: 1000 })}${field('type', 'Issue type', task.type || 'task', { options: ['task', 'bug', 'story'] })}${field('priority', 'Priority', task.priority || 'medium', { options: ['low', 'medium', 'high', 'critical'] })}${field('role', 'Discipline', selectedRole, { options: availableRoles, required: true })}${field('assignee', 'Assignee', selfOnly ? getId(state.user) : getId(task.assignee), { options: members, ...(selfOnly ? { required: true, help: 'This task will be assigned to you.' } : { placeholder: 'Unassigned', help: 'All project members in this discipline are available.' }) })}${field('stageName', 'Stage', task.stageName || state.project.currentStage || '', { options: (state.project.stages || []).map(stage => stage.name), placeholder: 'Select stage', required: true })}${field('deadline', 'Deadline', inputDate(task.deadline), { type: 'date' })}</div>`;
    }

    async function editTask(task) {
        if (task) state.project = (await request('/projects/' + getId(task.project))).data;
        if (!task && page === 'my-work') {
            const projects = (await request('/projects')).data.filter(project => project.isActive !== false &&
                (project.capabilities?.manageTasks || (project.team || []).some(member => getId(member.user) === getId(state.user))));
            if (!projects.length) { toast('You need an active project membership before creating a task.'); return; }
            openDialog('Choose a project', field('project', 'Project', '', { options: projects.map(project => ({ value: getId(project), label: project.name })), placeholder: 'Select project', required: true }), async data => {
                state.project = (await request('/projects/' + data.project)).data;
                setTimeout(() => openTaskEditor(), 0);
            }, 'Continue');
            return;
        }
        openTaskEditor(task);
    }

    function openTaskEditor(task) {
        const projectId = getId(state.project);
        openDialog(task ? 'Edit task' : 'Create task', taskForm(task), async data => {
            const payload = { ...data, assignee: data.assignee || null, deadline: data.deadline || null };
            if (!task) payload.project = projectId;
            await request(task ? '/tasks/' + getId(task) : '/tasks', task ? 'PUT' : 'POST', payload);
            await refreshTasks();
            toast(task ? 'Task updated' : payload.assignee ? 'Task created. Assignment email queued.' : 'Task created');
        }, task ? 'Save changes' : 'Create task');
    }

    function showTask(task) {
        const ownsTask = getId(task.assignee) === getId(state.user);
        const writable = state.project.isActive !== false;
        const actions = !writable ? '<p class="notice">This work is read-only because the project is archived.</p>' : `${(isManager() || ownsTask) && task.status === 'pending' ? button('Start work', 'task-transition', `data-id="${getId(task)}" data-transition="start"`, 'primary') : ''}${(isManager() || ownsTask) && ['in-progress', 'review'].includes(task.status) ? button(isManager() ? 'Mark done' : 'Submit for review', 'task-transition', `data-id="${getId(task)}" data-transition="complete"`, 'primary') : ''}${isManager() && task.status === 'completed' ? button('Reopen', 'task-transition', `data-id="${getId(task)}" data-transition="reopen"`) : ''}${isManager() ? button('Edit task', 'edit-task', `data-id="${getId(task)}"`) + button('Archive', 'archive-task', `data-id="${getId(task)}"`, 'danger') : ''}`;
        openDialog(task.title, `<div class="inline" style="margin-bottom:20px">${badge(task.status)}${badge(task.priority)}</div><p class="prose">${escapeHtml(task.description || 'No description provided.')}</p><dl class="detail-list" style="margin:24px 0">${detail('Assignee', person(task.assigneeName))}${detail('Project', `<a href="/project-detail?id=${escapeHtml(getId(task.project))}">${escapeHtml(task.projectName || task.project?.name || state.project?.name)}</a>`)}${detail('Created by', escapeHtml(task.createdBy?.name || 'Project team'))}${detail('Created', dateTime(task.createdAt))}${detail('Discipline', escapeHtml(task.role))}${detail('Stage', escapeHtml(task.stageName || 'Not set'))}${detail('Deadline', date(task.deadline))}${detail('Time logged', `${(Number(task.timeSpent || 0) / 3600).toFixed(1)} hours`)}</dl><div class="actions">${actions}</div>`, null);
        if (writable && (ownsTask || isManager()) && task.status !== 'completed') dialog.querySelector('.actions').insertAdjacentHTML('beforeend', button('Change status', 'task-status-change', `data-id="${getId(task)}"`));
        if (ownsTask) dialog.querySelector('.actions').insertAdjacentHTML('beforeend', button('Log time', 'log-time', `data-id="${getId(task)}"`));
        if (task.deadline) dialog.querySelector('.actions').insertAdjacentHTML('beforeend', googleCalendarAction({ title: `Task deadline: ${task.title}`, start: task.deadline, durationMinutes: 30, details: `Project: ${task.projectName || task.project?.name || state.project?.name || ''}\n${task.description || ''}` }, 'Google Calendar'));
    }

    function renderStages(content) {
        const stages = state.project.stages || [];
        if (!(state.openStages instanceof Set)) state.openStages = new Set(stages[0] ? [getId(stages[0])] : []);
        const completedCount = stages.filter(stage => stage.status === 'completed').length;
        const sharedCount = stages.filter(stage => stage.clientVisible).length;
        const strip = `<div class="stage-strip" aria-label="Stage overview">${stages.map((stage, index) => {
            const cls = stage.status === 'completed' ? 'done' : ['in-progress', 'active', 'review', 'waiting-client'].includes(stage.status) ? 'active' : '';
            return `<div class="stage-pill ${cls}"><span class="stage-pill-num">${stage.status === 'completed' ? '✓' : index + 1}</span><span>${escapeHtml(stage.name)}</span></div>`;
        }).join('')}</div>`;
        content.innerHTML = `<div class="toolbar"><p class="muted">${completedCount}/${stages.length} stages done · ${sharedCount} shared with client. Click any stage to update checklist, links, or visibility.</p></div>${strip}<div class="panel">${stages.map((stage, index) => {
            const stageId = getId(stage);
            const workflow = stage.approvalWorkflow || {};
            const totalItems = (stage.items || []).length;
            const doneItems = (stage.items || []).filter(item => item.done).length;
            const pct = totalItems ? Math.round((doneItems / totalItems) * 100) : (stage.status === 'completed' ? 100 : 0);
            const meta = [stage.deadline ? date(stage.deadline) : '', totalItems ? `${doneItems}/${totalItems} checklist (${pct}%)` : 'No checklist'].filter(Boolean).join(' · ');
            const controls = isManager() ? `${!stage.approved ? button('Edit stage', 'edit-stage', `data-stage="${stageId}"`, 'small') : ''}${!stage.approved ? button('Submit for review', 'stage-workflow', `data-stage="${stageId}" data-step="submit-approval"`, 'small') : ''}${workflow.submittedAt && !stage.approved ? button('Review', 'stage-review', `data-stage="${stageId}" data-step="subadmin-review"`, 'small') : ''}${isAdmin() && workflow.subadminReview?.status === 'approved' && !stage.approved ? button('Final approval', 'stage-review', `data-stage="${stageId}" data-step="admin-approve"`, 'small primary') : ''}` : '';
            return `<details class="stage-row" data-stage-id="${stageId}" ${state.openStages.has(stageId) ? 'open' : ''}><summary><span class="stage-title"><span class="stage-number ${stage.status === 'completed' ? 'done' : ''}">${stage.status === 'completed' ? '✓' : index + 1}</span><span><strong>${escapeHtml(stage.name)}</strong><small style="display:block">${escapeHtml(meta)}</small></span></span><span class="inline">${isAdmin() ? `<span class="badge ${stage.clientVisible ? 'blue' : ''}">${stage.clientVisible ? 'Shared' : 'Internal'}</span>` : ''}${badge(stage.status)}${icon('arrow')}</span></summary><div class="stage-content">${totalItems ? `<div class="progress" style="margin:0 0 14px" aria-label="${escapeHtml(stage.name)} checklist progress"><span style="width:${pct}%"></span></div>` : ''}<p class="prose">${escapeHtml(stage.summary || 'Add a summary, checklist and delivery links to keep everyone aligned.')}</p><div class="checklist">${(stage.items || []).map(item => `<label><input type="checkbox" data-stage="${stageId}" data-item="${getId(item)}" data-checklist="true" ${item.done ? 'checked' : ''} ${!isManager() || stage.approved ? 'disabled' : ''}><span>${escapeHtml(item.text)}</span></label>`).join('')}</div><dl class="detail-list">${[['Figma', stage.figmaUrl], ['Requirements', stage.requirementDocUrl], ['Repository', stage.repoUrl], ['Preview', stage.liveUrl], ['Client preview', stage.clientLiveUrl], ['Domain', stage.domainUrl]].filter(([, value]) => value).map(([label, value]) => detail(label, safeLink(value))).join('')}${workflow.submittedAt ? detail('Review', `${badge(workflow.subadminReview?.status || 'pending')} <small>${escapeHtml(workflow.subadminReview?.comment || '')}</small>`) : ''}</dl><div class="actions" style="margin-top:20px">${controls}${isAdmin() && state.project.isActive !== false ? button(stage.clientVisible ? 'Make internal' : 'Share stage', 'stage-visibility', `data-stage="${stageId}"`, stage.clientVisible ? 'small' : 'small primary') : ''}</div></div></details>`;
        }).join('')}</div>`;
    }

    function safeLink(value, text) {
        try { const url = new URL(value, location.origin); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? `<a href="${escapeHtml(url.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text || value)}</a>` : escapeHtml(text || 'Invalid link'); }
        catch { return escapeHtml(text || 'Invalid link'); }
    }

    function renderTeam(content) {
        const team = state.project.team || [];
        content.innerHTML = `<div class="toolbar"><p class="muted">Add multiple people to any discipline. Each task has its own assignee.</p>${isManager() ? button('Add people', 'add-team', '', 'primary') : ''}</div>` + table(['Person', 'Discipline', 'Email', 'Actions'], team.map(member => `<tr><td>${person(member.user?.name || member.name)}</td><td>${escapeHtml(member.role)}</td><td>${escapeHtml(member.user?.email || '—')}</td><td>${isManager() ? button('Remove', 'remove-team', `data-id="${escapeHtml(getId(member.user))}" data-role="${escapeHtml(member.role)}"`, 'small ghost') : '—'}</td></tr>`), 'Build your project team', 'Assign a project manager and add the people responsible for delivery.');
    }

    async function renderStatus(content) {
        const result = await request('/projects/' + getId(state.project) + '/client-overview');
        const overview = result.data;
        content.innerHTML = `<div class="metrics">${metric('Project progress', `${Number(overview.progress) || 0}%`)}${metric('Current stage', overview.currentStage || 'Requirement')}${metric('Waiting on client', `${overview.totalClientDelayDays || 0} days`)}${metric('Delivery date', date(overview.dueDate))}</div>` +
            table(['Stage', 'Status', 'Work owner', 'Waiting', 'Reason', 'Actions'], (overview.stageOverview || []).map(stage => `<tr><td><strong>${escapeHtml(stage.name)}</strong></td><td>${badge(stage.status)}</td><td>${escapeHtml(stage.currentHolder || 'agency')}</td><td>${Math.max(0, Number(stage.waitingHours) || 0)} hours</td><td>${escapeHtml(stage.holderReason || '—')}</td><td>${isManager() ? button('Change owner', 'stage-holder', `data-stage="${escapeHtml(stage.stageId)}"`, 'small') : '—'}</td></tr>`));
    }

    async function renderMeetings(content) {
        state.meetings = (await request('/meetings/project/' + getId(state.project))).data;
        content.innerHTML = `<div class="toolbar"><p class="muted">Times are shown in your local timezone. Invites use Asia/Kolkata.</p>${isManager() ? button('Schedule meeting', 'new-meeting', '', 'primary') : ''}</div>` + table(['Meeting', 'When', 'Duration', 'Attendees', 'Status', 'Actions'], state.meetings.map(meeting => {
            let joinBtn = '';
            if (meeting.meetingLink && meeting.status !== 'cancelled') {
                try { const u = new URL(meeting.meetingLink, location.origin); if (['http:', 'https:'].includes(u.protocol) && !u.username && !u.password) joinBtn = `<a class="button small primary" href="${escapeHtml(u.href)}" target="_blank" rel="noopener noreferrer">Join</a>`; } catch {}
            }
            return `<tr><td class="primary-cell"><strong>${escapeHtml(meeting.title)}</strong><small>${escapeHtml(meeting.stage || meeting.type)}</small></td><td class="nowrap">${dateTime(meeting.scheduledAt)}</td><td>${Number(meeting.duration)} min</td><td>${(meeting.attendees || []).length} people</td><td>${badge(meeting.status)}</td><td><div class="actions meeting-actions">${joinBtn}${meeting.status !== 'cancelled' ? googleCalendarAction({ title: meeting.title, start: meeting.scheduledAt, durationMinutes: meeting.duration, details: `Project: ${state.project.name}\n${meeting.agenda || ''}`, location: meeting.meetingLink || '' }, 'Add to Google Calendar', true) : ''}${whatsappAction(state.project.clientAccess?.clientPhone, `Meeting: ${meeting.title}\nProject: ${state.project.name}\nWhen: ${dateTime(meeting.scheduledAt)}\nAgenda: ${meeting.agenda || 'Discussion'}${meeting.meetingLink ? '\nJoin: ' + meeting.meetingLink : ''}`)}${isManager() ? button('Edit', 'edit-meeting', `data-id="${getId(meeting)}"`, 'small') : ''}${isManager() && meeting.status !== 'cancelled' ? button('Cancel', 'cancel-meeting', `data-id="${getId(meeting)}"`, 'small ghost') : ''}</div></td></tr>`;
        }), 'No meetings scheduled', 'Schedule a discussion with an agenda and email invitations for attendees.');
    }

    const assetStatusBadge = status => {
        const meta = {
            pending: { label: 'Pending', color: '' },
            received: { label: 'Under review', color: 'blue' },
            approved: { label: 'Done', color: 'green' },
            rejected: { label: 'Re-upload needed', color: 'red' }
        }[status] || { label: status || 'Pending', color: '' };
        return `<span class="badge ${meta.color}">${escapeHtml(meta.label)}</span>`;
    };
    async function renderAssets(content) {
        const assets = (state.project.stages || []).flatMap(stage => (stage.assetRequests || []).map(asset => ({ ...asset, stageId: getId(stage), stageName: stage.name })));
        const teamFiles = (await request('/projects/' + getId(state.project) + '/team-assets')).data;
        state.assets = assets;
        content.innerHTML = `<div class="stack asset-sections"><section><div class="toolbar"><div><h2>Team files</h2><p class="muted">Files uploaded by your project team. Visibility is set when uploading.</p></div>${state.project.isActive !== false ? button('Upload file', 'upload-team-file', '', 'primary') : ''}</div>${table(['File', 'Uploaded by', 'Visible to', 'Added', 'Actions'], teamFiles.map(file => `<tr><td class="primary-cell">${safeLink(file.fileUrl, file.title)}<small>${escapeHtml(file.note || file.fileName)}</small></td><td>${escapeHtml(file.uploadedByName)}</td><td>${escapeHtml(file.visibility === 'managers' ? 'Project managers' : file.visibility === 'client' ? 'Team and client' : 'Project team')}</td><td>${date(file.createdAt)}</td><td>${isManager() || getId(file.uploadedBy) === getId(state.user) ? button('Remove', 'delete-team-file', `data-id="${getId(file)}"`, 'small ghost') : '—'}</td></tr>`), 'No team files yet', 'Upload a file to keep project work together.')}</section><section><div class="toolbar"><div><h2>Client asset requests</h2><p class="muted">Files requested from the client and their review status.</p></div>${isManager() ? button('Request from client', 'new-asset') : ''}</div>${table(['Asset', 'Stage', 'Status', 'File', 'Requested', 'Actions'], assets.map(asset => `<tr><td class="primary-cell"><strong>${escapeHtml(asset.label)}</strong><small>${escapeHtml(asset.note || asset.type)}</small></td><td>${escapeHtml(asset.stageName)}</td><td>${assetStatusBadge(asset.status)}</td><td>${asset.fileUrl ? safeLink(asset.fileUrl, asset.fileName || 'Download file') : 'No file yet'}</td><td class="nowrap">${date(asset.requestedAt)}</td><td>${isManager() ? `<div class="actions">${button('Upload', 'upload-asset', `data-id="${getId(asset)}" data-stage="${asset.stageId}"`, 'small')}${button('Review', 'review-asset', `data-id="${getId(asset)}" data-stage="${asset.stageId}"`, 'small ghost')}</div>` : '—'}</td></tr>`), 'No client assets requested', 'Request a logo, content, brand guide or other project input.')}</section></div>`;
    }

    const updatesTimeline = updates => {
        if (!updates?.length) return '<p class="muted">No updates published yet.</p>';
        return `<ol class="update-timeline">${updates.map((update, index) => `<li class="update-item${index === 0 ? ' latest' : ''}"><span class="update-dot" aria-hidden="true">${escapeHtml(initials(update.authorName || 'T'))}</span><div class="update-card"><div class="update-meta"><strong>${escapeHtml(update.authorName || 'Project team')}</strong>${index === 0 ? '<span class="badge blue">Latest</span>' : ''}<time datetime="${escapeHtml(update.createdAt || '')}">${dateTime(update.createdAt)}</time></div><p class="update-message">${escapeHtml(update.message)}</p></div></li>`).join('')}</ol>`;
    };
    async function renderClientUpdates(content) {
        const updates = (await request('/projects/' + getId(state.project) + '/client-updates')).data;
        content.innerHTML = `<div class="toolbar"><p class="muted">Share a concise progress update with the client. Published updates appear in their portal timeline.</p>${button('Publish update', 'publish-client-update', '', 'primary')}</div>` + panel('Update timeline', updatesTimeline(updates), `<span class="muted">${updates.length} update${updates.length === 1 ? '' : 's'}</span>`);
    }

    function paymentContact(payment, client) {
        if (client) {
            const name = state.project.clientAccess?.clientName || state.project.client;
            const message = `Hello ${name},\nProject: ${state.project.name}\nMilestone: ${payment.displayLabel || payment.label}\nAmount: ${money(payment.amount)}\nStatus: ${payment.status}\nDue date: ${date(payment.dueDate)}\nPortal: ${location.origin}/client-portal?id=${getId(state.project)}`;
            return draftActions(state.project.clientAccess?.clientEmail, state.project.clientAccess?.clientPhone, `Project milestone: ${state.project.name}`, message);
        }
        const developerId = getId(payment.developer);
        const paidTotal = state.payments.filter(row => getId(row.developer) === developerId && row.status === 'paid').reduce((sum, row) => sum + Number(row.amount || 0), 0);
        const message = `Hello ${payment.developer?.name || payment.developerName},\nProject: ${state.project.name}\nThis payment: ${money(payment.amount)}\nTotal paid to you on this project: ${money(paidTotal)}`;
        return draftActions(payment.developer?.email, payment.developer?.phone, `Project payment: ${state.project.name}`, message);
    }

    async function renderPayments(content) {
        if (!isAdmin()) throw new Error('Payments are available to admins only');
        const client = state.tab === 'client-pay';
        state.payments = (await request(client ? '/payments/client/' + getId(state.project) : '/payments/developer/project/' + getId(state.project))).data;
        const settled = state.payments.filter(payment => payment.status === (client ? 'received' : 'paid')).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
        const pending = state.payments.filter(payment => payment.status === 'pending').reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
        content.innerHTML = `<div class="notice">Admin-only financial workspace. Cancelled entries are excluded from totals.</div>${client && state.payments.some(payment => payment.status === 'pending' && !payment.dueDate) ? '<div class="notice warning">Some unpaid milestones have no due date. Use Update to enter the agreed date with an audit reason. Reminders cannot determine whether these milestones are overdue.</div>' : ''}<div class="metrics">${metric(client ? 'Quoted project price' : 'Total paid', money(client ? state.project.totalAmount : settled))}${metric(client ? 'Received' : 'Pending payouts', money(client ? settled : pending))}${metric(client ? 'Pending collections' : 'Records', client ? money(pending) : state.payments.length)}${metric(client ? 'Overdue' : 'Cancelled', client ? money(state.payments.filter(payment => payment.status === 'pending' && payment.dueDate && businessDay(payment.dueDate) < businessDay(new Date())).reduce((sum, payment) => sum + Number(payment.amount), 0)) : state.payments.filter(payment => payment.status === 'cancelled').length)}</div><div class="toolbar"><p class="muted">${client ? 'Client receipts and scheduled milestones' : 'Developer payouts for this project'}</p><div class="actions">${client && state.project.isActive !== false && !state.payments.length ? button('Generate schedule', 'generate-schedule') : ''}${state.payments.length > 5 ? button(state.showAllPayments ? 'Show recent' : 'View all (' + state.payments.length + ')', 'all-payments') : ''}${button('Audit history', 'financial-audit')}${state.project.isActive !== false ? button(client ? 'Record receipt' : 'Record payout', 'new-payment', '', 'primary') : ''}</div></div>` +
            table([client ? 'Milestone' : 'Developer', 'Amount', 'Status', client ? 'Due date' : 'Discipline', 'Paid on', 'Actions'], (state.showAllPayments ? state.payments : state.payments.slice(0, 5)).map(payment => `<tr><td class="primary-cell"><strong>${escapeHtml(client ? payment.displayLabel || payment.label : payment.developer?.name || payment.developerName)}</strong><small>${escapeHtml(payment.note || '')}</small></td><td>${money(payment.amount)}</td><td>${badge(payment.status)}</td><td>${client ? date(payment.dueDate) : escapeHtml(payment.role || '—')}</td><td>${payment.status === 'received' || payment.status === 'paid' ? date(payment.date) : '—'}</td><td><div class="actions">${state.project.isActive !== false ? button('Update status', 'payment-status', `data-id="${getId(payment)}"`, 'small') : ''}${paymentContact(payment, client)}</div></td></tr>`), 'No payment records', client ? 'Generate the agreed schedule or record a client receipt.' : 'Record a payout after confirming the developer and amount.');
    }

    function financialConfig(project = {}) {
        return `<div class="field full"><h3>Payment schedule · Admin only</h3><small>Amounts use INR. Advance plus custom milestone percentages must total 100%.</small></div>${field('advancePercent', 'Advance (%)', project.advancePercent ?? 25, { type: 'number', min: 0, max: 100 })}${field('milestones', 'Milestone count', project.milestones || 3, { type: 'number', min: 1, max: 12 })}${field('advanceDueDate', 'Advance due after (days)', project.advanceDueDate ?? 1, { type: 'number', min: 0, max: 365 })}${field('milestoneDueDate', 'Milestone grace period (days)', project.milestoneDueDate ?? 15, { type: 'number', min: 0, max: 365 })}${field('milestonePercentages', 'Custom milestone percentages (optional)', (project.milestonesData || []).map(milestone => milestone.percentage).filter(value => value !== undefined).join(', '), { full: true, help: 'For example: advance 25%, milestones 25, 25, 25. Leave blank to split the remainder evenly.' })}`;
    }
    function scheduleInput(data) {
        for (const name of ['totalAmount', 'advancePercent', 'milestones', 'advanceDueDate', 'milestoneDueDate']) if (data[name] !== undefined) data[name] = Number(data[name]);
        if (data.milestonePercentages !== undefined) {
            data.milestonesData = data.milestonePercentages.trim() ? data.milestonePercentages.split(',').map((value, index) => ({ title: `Milestone ${index + 1}`, percentage: Number(value.trim()) })) : [];
            if (data.milestonesData.length) data.milestones = data.milestonesData.length;
            delete data.milestonePercentages;
        }
        return data;
    }
    function projectForm(project = {}) {
        const quote = !project._id || project.capabilities?.viewQuote;
        const projectFields = `${field('name', 'Project name', project.name, { required: true })}${field('client', 'Client company', project.client, { required: true })}${field('type', 'Project type', project.type || 'web', { options: ['web', 'mobile', 'desktop', 'ecommerce', 'crm', 'api', 'other'] })}${field('priority', 'Priority', project.priority || 'medium', { options: ['low', 'medium', 'high', 'critical'] })}${field('startDate', 'Start date', inputDate(project.startDate || new Date()), { type: 'date', required: true })}${field('dueDate', 'Target delivery', inputDate(project.dueDate), { type: 'date', required: true })}${field('description', 'Description', project.description, { type: 'textarea', full: true })}`;
        const selectedId = getId(project.clientAccess?.users?.[0]);
        const clientFields = `${field('clientId', 'Existing client (or choose New client)', selectedId, { options: [{ value: '', label: 'New client' }, ...state.clients.map(user => ({ value: getId(user), label: `${user.name} — ${user.email}` }))] })}${field('clientName', 'Client contact name', project.clientAccess?.clientName || '', { required: !selectedId })}${field('clientEmail', 'Client email', project.clientAccess?.clientEmail || '', { type: 'email', required: !selectedId })}${field('clientPhone', 'Client phone (optional)', project.clientAccess?.clientPhone || '', { type: 'tel' })}<p class="muted full">New clients receive a password setup email. Existing clients receive this project in their portal.</p>`;
        return `<div class="project-form-sections"><section class="project-form-section"><header><span class="section-number">1</span><div><h2>Project information</h2><p>What are we building, and when is it due?</p></div></header><div class="form-grid">${projectFields}</div></section><section class="project-form-section"><header><span class="section-number">2</span><div><h2>Payment</h2><p>Record the agreed value and schedule.</p></div></header><div class="form-grid">${state.paymentLocked ? `<p class="notice full">Payment records exist. The agreed quote and schedule are locked to preserve financial history. Current quote: ${escapeHtml(money(project.totalAmount))}.</p>` : `${quote ? field('totalAmount', 'Quoted project price (INR)', project.totalAmount || 0, { type: 'number', min: 0, required: true }) : ''}${isAdmin() ? financialConfig(project) : '<p class="muted full">An Admin can configure the payment schedule.</p>'}`}</div></section><section class="project-form-section"><header><span class="section-number">3</span><div><h2>Client access</h2><p>Choose an existing client or add a new one.</p></div></header><div class="form-grid">${clientFields}</div></section></div>`;
    }

    function syncClientFields(form) {
        const selected = state.clients.find(client => getId(client) === form.querySelector('[name="clientId"]')?.value);
        const clearedSelection = !selected && !!form.dataset.previousClient;
        for (const name of ['clientName', 'clientEmail', 'clientPhone']) {
            const input = form.querySelector(`[name="${name}"]`);
            if (!input) continue;
            if (selected) input.value = name === 'clientName' ? selected.name : name === 'clientEmail' ? selected.email : selected.phone || '';
            else if (clearedSelection) input.value = '';
            input.readOnly = !!selected;
            if (name !== 'clientPhone') input.required = !selected;
        }
        form.dataset.previousClient = selected ? getId(selected) : '';
    }

    async function renderProjectForm() {
        if (!canCreate()) throw new Error('Only Admin and SubAdmin can create projects');
        state.paymentLocked = false;
        state.clients = (await request('/projects/clients')).data;
        main.innerHTML = heading('Create project', 'Add the project, payment plan and client contact in one place.', '', 'Create project') + `<form class="project-create-form" data-form="create-project">${projectForm()}<div class="form-actions"><a class="button" href="/projects">Cancel</a><button type="submit" class="button primary">Create project and invite client</button></div><p class="form-error" role="alert" hidden></p></form>`;
        syncClientFields(main.querySelector('[data-form="create-project"]'));
    }

    function meetingForm(meeting = {}) {
        const localDate = meeting.scheduledAt ? new Date(new Date(meeting.scheduledAt).getTime() - new Date(meeting.scheduledAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
        return `<div class="form-grid">${field('title', 'Meeting title', meeting.title, { full: true, required: true })}${field('scheduledAt', 'Date and time (your local timezone)', localDate, { type: 'datetime-local', required: true })}${field('duration', 'Duration (minutes)', meeting.duration || 30, { type: 'number', min: 5, max: 1440, required: true })}${field('type', 'Meeting type', meeting.type || 'google-meet', { options: ['google-meet', 'zoom', 'teams', 'phone-call', 'in-person', 'other'] })}${field('stage', 'Stage', meeting.stage, { options: (state.project.stages || []).map(stage => stage.name), placeholder: 'General meeting' })}${field('meetingLink', 'Meeting link', meeting.meetingLink, { type: 'url', full: true })}${field('attendeeEmails', 'Attendee emails', (meeting._id ? meeting.attendees || [] : [{ email: state.project.clientAccess?.clientEmail }]).map(attendee => attendee.email).filter(Boolean).join(', '), { full: true, help: 'Separate email addresses with commas. Only these people receive the invitation.' })}${field('agenda', 'Agenda', meeting.agenda, { type: 'textarea', full: true })}${meeting._id ? field('status', 'Status', meeting.status, { options: ['scheduled', 'rescheduled', 'completed', 'cancelled'] }) : ''}</div>`;
    }

    function editMeeting(meeting) {
        openDialog(meeting ? 'Edit meeting' : 'Schedule meeting', meetingForm(meeting), async data => {
            const attendees = data.attendeeEmails.split(',').map(email => email.trim()).filter(Boolean).map(email => ({ email, name: email.split('@')[0], role: email.toLowerCase() === state.project.clientAccess?.clientEmail?.toLowerCase() ? 'client' : 'developer' }));
            delete data.attendeeEmails;
            data.attendees = attendees; data.scheduledAt = new Date(data.scheduledAt).toISOString(); data.duration = Number(data.duration);
            if (!meeting) data.project = getId(state.project);
            const result = await request(meeting ? '/meetings/' + getId(meeting) : '/meetings', meeting ? 'PUT' : 'POST', data);
            toast(result.notifications?.failed ? 'Meeting saved, but some notifications could not be queued. Update to retry.' : 'Meeting saved. Invitations queued for delivery.');
            await renderProject();
        }, meeting ? 'Save and notify' : 'Schedule meeting');
    }

    async function renderMyWork() {
        const statsQuery = new URLSearchParams();
        if (state.user.role === 'developer') statsQuery.set('assignee', getId(state.user));
        if (state.taskPerson) statsQuery.set(state.taskPersonMode === 'creator' ? 'creator' : 'assignee', state.taskPerson);
        state.project = null;
        const [, stats, people] = await Promise.all([loadTaskResults(), request('/tasks/stats?' + statsQuery),
            state.taskPeople?.length ? Promise.resolve({ data: state.taskPeople }) : request('/tasks/people')]);
        state.taskPeople = people.data;
        main.innerHTML = heading(state.user.role === 'developer' ? 'My work' : 'Team work', state.user.role === 'developer' ? 'Your assigned tasks, priorities and delivery commitments.' : state.user.role === 'subadmin' ? 'Team tasks where you manage the project, plus your own developer assignments.' : 'All tasks across active projects.') + `<div class="metrics">${metric(state.user.role === 'developer' ? 'Assigned to you' : 'Tasks in scope', stats.data.total)}${metric('In progress', stats.data['in-progress'])}${metric('In review', stats.data.review)}${metric('Completed history', stats.data.completedHistory)}</div><div id="my-work-tasks"></div>`;
        renderTasks(document.getElementById('my-work-tasks'));
    }

    function renderLogin() {
        document.title = 'Sign in · Kinnovance';
        document.getElementById('app-layout').innerHTML = `<div class="login-layout"><section class="login-story"><div class="login-brand"><img src="/images/kinnovance.png" alt="" width="44" height="44"><span>Kinnovance</span></div><div class="login-story-copy"><h1>Every project.<br>A clearer next step.</h1><p>Plan work, track progress and keep your team aligned in one focused workspace.</p><ul class="login-highlights"><li>${icon('projects')}Projects with a shared direction</li><li>${icon('tasks')}Tasks that move work forward</li><li>${icon('users')}The right people, connected</li></ul></div><p class="login-story-note">The Kinnovance project workspace</p></section><main id="main-content" class="login-form-area" tabindex="-1"><form class="login-form" data-form="login"><div class="login-brand"><img src="/images/kinnovance.png" alt="" width="44" height="44"><span>Kinnovance</span></div><h2>Welcome back</h2><p>Sign in to your project workspace.</p><p class="form-error" role="alert" hidden></p>${field('email', 'Email address', '', { type: 'email', required: true, autocomplete: 'username' })}${field('password', 'Password', '', { type: 'password', required: true, autocomplete: 'current-password' })}<div class="login-links"><a href="/forgot-password">Forgot password?</a></div><button class="button primary" type="submit">Sign in</button><p class="login-note">Need access? Contact your workspace administrator.</p></form></main></div>`;
        if (query.get('reset') === 'success') document.querySelector('.login-form h2').insertAdjacentHTML('afterend', '<div class="notice">Password reset complete. Sign in with your new password.</div>');
    }

    function renderAccountRecovery() {
        const reset = page === 'reset-password';
        document.title = (reset ? 'Reset password' : 'Forgot password') + ' · Kinnovance';
        document.getElementById('app-layout').innerHTML = `<div class="login-layout" style="grid-column:1/-1"><section class="login-story"><div class="login-brand"><img src="/images/kinnovance.png" alt=""><span>KINNOVANCE</span></div><h1>Your workspace.<br>Secure by default.</h1><p>Recover your account with a private, single-use password reset link.</p></section><main class="login-form-area"><form class="login-form" data-form="${reset ? 'reset-password' : 'forgot-password'}"><div class="login-brand"><img src="/images/kinnovance.png" alt=""><span>KINNOVANCE</span></div><h2>${reset ? 'Choose a new password' : 'Forgot your password?'}</h2><p>${reset ? 'Use at least 8 characters. Resetting signs out previous sessions.' : 'Enter your work email to request a reset link.'}</p><p class="form-error" role="alert" hidden></p>${reset ? field('newPassword', 'New password', '', { type: 'password', required: true, autocomplete: 'new-password' }) + field('confirmPassword', 'Confirm new password', '', { type: 'password', required: true, autocomplete: 'new-password' }) : field('email', 'Email address', '', { type: 'email', required: true, autocomplete: 'username' })}<button type="submit" class="button primary">${reset ? 'Reset password' : 'Request reset link'}</button><p class="login-note"><a href="/login">Back to sign in</a></p></form></main></div>`;
    }

    async function renderProfile() {
        const user = state.user;
        if (user.mustChangePassword) {
            main.innerHTML = heading('Set your personal password', 'Replace your temporary password to unlock your workspace.') + `<form class="panel panel-body" data-form="password" style="max-width:540px"><div class="notice">Your account is protected until you complete this step.</div><div class="stack">${field('currentPassword', 'Temporary password', '', { type: 'password', required: true, autocomplete: 'current-password' })}${field('newPassword', 'New personal password', '', { type: 'password', required: true, autocomplete: 'new-password' })}${field('confirmPassword', 'Confirm new password', '', { type: 'password', required: true, autocomplete: 'new-password' })}</div><p class="form-error" role="alert" hidden></p><div class="form-actions"><button type="submit" class="button primary">Set password and continue</button></div></form>`;
            return;
        }
        if (user.role === 'client') {
            const projects = (await request('/projects')).data;
            main.innerHTML = heading('My profile', 'Manage your contact details and account security.') +
                `<div class="grid-2"><form class="panel panel-body" data-form="profile"><h2>Contact details</h2><p class="muted">Project notices and meeting invitations use this email address.</p><div class="form-grid">${field('name', 'Full name', user.name, { required: true })}${field('email', 'Email address', user.email, { type: 'email', required: true })}${field('phone', 'Phone number', user.phone, { type: 'tel' })}${field('currentPassword', 'Current password (only when changing email)', '', { type: 'password', full: true, autocomplete: 'current-password' })}</div><p class="form-error" role="alert" hidden></p><div class="form-actions"><button type="submit" class="button primary">Save details</button></div></form><div class="stack">${panel('Your projects', projects.length ? `<ul class="client-project-links">${projects.map(project => `<li><a href="/client-portal?id=${encodeURIComponent(getId(project))}">${escapeHtml(project.name)}</a><span>${badge(project.mode)}</span></li>`).join('')}</ul>` : '<p class="muted">No projects are linked to your account yet.</p>')}${panel('Account', `<dl class="detail-list">${detail('Email', escapeHtml(user.email))}${detail('Joined', date(user.createdAt))}</dl>`)}</div></div>` +
                `<form class="panel panel-body profile-sections" data-form="password"><h2>Change password</h2><div class="form-grid">${field('currentPassword', 'Current password', '', { type: 'password', required: true, autocomplete: 'current-password' })}${field('newPassword', 'New password', '', { type: 'password', required: true, autocomplete: 'new-password' })}</div><p class="form-error" role="alert" hidden></p><div class="form-actions"><button type="submit" class="button">Update password</button></div></form>`;
            return;
        }
        const settings = `<div class="grid-2"><form class="panel panel-body" data-form="profile"><h2>Personal information</h2><div class="form-grid">${field('name', 'Full name', user.name, { required: true })}${field('email', 'Email address', user.email, { required: true, type: 'email' })}${field('phone', 'Phone number', user.phone, { type: 'tel' })}${field('designation', 'Job title', user.designation)}${skillField(user.skills)}</div><p class="form-error" role="alert" hidden></p><div class="form-actions"><button type="submit" class="button primary">Save profile</button></div></form><div class="stack">${panel('Account', `<dl class="detail-list">${detail('Role', badge(labels[user.role]))}${detail('Status', badge(user.isActive ? 'active' : 'archived'))}${detail('Joined', date(user.createdAt))}</dl>`)}<form class="panel panel-body" data-form="password"><h2>Change password</h2><p class="muted">Changing your password signs out your other sessions.</p><div class="stack">${field('currentPassword', 'Current password', '', { type: 'password', required: true, autocomplete: 'current-password' })}${field('newPassword', 'New password', '', { type: 'password', required: true, autocomplete: 'new-password', help: 'Use at least 8 characters.' })}</div><p class="form-error" role="alert" hidden></p><div class="form-actions"><button type="submit" class="button">Update password</button></div></form></div></div>`;
        await renderUserDetail(true);
        main.insertAdjacentHTML('beforeend', `<section id="account-security" class="panel profile-sections"><header class="panel-header"><h2>Edit profile & account security</h2></header><div class="panel-body">${settings}</div></section>`);

    }

    async function renderUsers(usersPage = 1) {
        if (!canCreate()) throw new Error('You do not have access to the people directory');
        const params = new URLSearchParams({ page: String(usersPage), limit: '25' });
        if (state.status) params.set('role', state.status);
        if (state.search) params.set('search', state.search);
        const result = await request('/users?' + params.toString());
        state.users = result.data;
        state.usersMeta = { page: result.page || 1, pages: result.pages || 1, total: result.total ?? result.data.length };
        drawUsers();
    }
    function drawUsers() {
        const users = state.users.filter(user => (!state.search || `${user.name} ${user.email} ${user.designation || ''}`.toLowerCase().includes(state.search.toLowerCase())) && (!state.status || user.role === state.status));
        const meta = state.usersMeta || { page: 1, pages: 1, total: users.length };
        main.innerHTML = heading('People', isAdmin() ? 'Your workspace directory, profiles and access controls.' : 'People you created and manage in this workspace.', button('Add person', 'new-user', '', 'primary')) + `<div class="metrics">${metric('People', meta.total)}${metric('Active accounts', state.users.filter(user => user.isActive).length)}${metric('Developers', state.users.filter(user => user.role === 'developer').length)}${metric('Project managers', state.users.filter(user => user.role === 'subadmin').length)}</div><div class="toolbar"><div class="toolbar-start"><input type="search" id="user-search" class="search-input" placeholder="Search people" aria-label="Search people" value="${escapeHtml(state.search)}"><select id="user-role" aria-label="Filter by role">${options(isAdmin() ? ['admin', 'subadmin', 'developer', 'client'] : ['developer'], state.status, 'All roles')}</select></div><span class="muted">${users.length} of ${meta.total} people</span></div>` + table(['Person', 'Role', 'Job title', 'Projects', 'Status', 'Joined'], users.map(user => `<tr><td class="primary-cell"><a href="/user-detail?id=${getId(user)}">${person(user.name, user.email)}</a></td><td>${escapeHtml(labels[user.role])}</td><td>${escapeHtml(user.designation || '—')}</td><td>${Number(user.projectCount) || 0}</td><td>${badge(user.isActive ? 'active' : 'archived')}</td><td>${date(user.createdAt)}</td></tr>`), 'No people found', 'Add a person or adjust your search.') + paginationBar(meta, 'users-page', 'people');
    }

    async function renderUserDetail(self = false) {
        const userId = self ? getId(state.user) : query.get('id');
        state.userDetail = (await request('/users/' + encodeURIComponent(userId) + '/detail' + (query.get('project') ? '?project=' + encodeURIComponent(query.get('project')) + '&workPage=' + (query.get('workPage') || 1) : ''))).data;
        const { user, stats, projects, payments, timeline, permissions, createdTasks, timelinePagination, workTasks, workLogs, workPagination } = state.userDetail;
        main.innerHTML = (self ? '' : `<div class="breadcrumb"><a href="${permissions.self ? '/profile' : '/users'}">${permissions.self ? 'Your profile' : 'People'}</a><span>/</span><span>${escapeHtml(user.name)}</span></div>`) + heading(user.name, user.designation || labels[user.role], permissions.canEdit ? button('Edit person', 'edit-user') : '') + `<div class="profile-hero"><span class="avatar large" aria-hidden="true">${escapeHtml(initials(user.name))}</span><div><p>${escapeHtml(user.email)}</p><div class="inline" style="margin-top:8px">${badge(labels[user.role])}${badge(user.isActive ? 'active' : 'archived')}</div></div></div><div class="metrics">${metric('Projects', stats.projectCount || 0)}${metric('Tasks completed', stats.tasksCompleted || 0)}${metric('Time logged', `${(Number(stats.totalHoursSeconds || 0) / 3600).toFixed(1)} h`)}${isAdmin() ? metric('Confirmed payouts', money(stats.totalPaid)) : metric('Member since', date(user.createdAt))}</div><div class="grid-2"><div class="stack">${panel('Contact & professional details', `<dl class="detail-list">${detail('Email', escapeHtml(user.email))}${detail('Phone', escapeHtml(user.phone || 'Not added'))}${detail('Job title', escapeHtml(user.designation || 'Not added'))}${detail('Skills', escapeHtml((user.skills || []).join(', ') || 'Not added'))}${detail('Created by', escapeHtml(user.createdBy?.name || 'Workspace administrator'))}${detail('Joined', date(user.createdAt))}${isAdmin() ? detail('Hourly rate', escapeHtml(money(user.hourRate || user.hourlyRate))) : ''}</dl>`)}${panel('Project memberships', projects?.length ? table(['Project', 'Status', 'Progress', 'Due date'], projects.slice(0, 6).map(project => `<tr><td><a href="/user-detail?id=${escapeHtml(getId(user))}&project=${getId(project)}">${escapeHtml(project.name)}</a><small>${escapeHtml(project.joinedRole || 'Project owner / client')}</small></td><td>${badge(project.isActive === false ? 'archived' : project.mode)}</td><td>${Number(project.progress) || 0}%</td><td>${date(project.dueDate)}</td></tr>`)) : '<p class="muted">No visible project memberships.</p>', projects.length > 6 ? button('View all projects (' + projects.length + ')', 'all-profile-projects', '', 'small') : '')}</div><div class="stack">${panel('Activity timeline', `<div id="profile-timeline">${activityList((timeline || []).slice(0, 5))}</div>${state.user.role !== 'client' ? `<a class="button small" href="/audit?user=${escapeHtml(getId(user))}">View all activity (${Number(timelinePagination.total) || 0})</a>` : ''}`)}${isAdmin() ? panel('Recent payouts', (payments || []).length ? table(['Project', 'Amount', 'Status'], payments.slice(0, 5).map(payment => `<tr><td>${escapeHtml(payment.projectName)}</td><td>${money(payment.amount)}</td><td>${badge(payment.status || 'paid')}</td></tr>`)) : '<p class="muted">No payouts recorded.</p>', (payments || []).length ? button('View payment timeline', 'profile-payments', '', 'small') : '') : ''}</div></div>`;
        main.insertAdjacentHTML('beforeend', '<div class="profile-sections">' + panel('Latest tasks created', table(['Task', 'Project', 'Assignee', 'Status', 'Created'], (createdTasks || []).slice(0, 5).map(task => `<tr><td class="primary-cell"><a href="/project-detail?id=${escapeHtml(getId(task.project))}&tab=tasks">${escapeHtml(task.title)}</a></td><td>${escapeHtml(task.projectName || task.project?.name)}</td><td>${escapeHtml(task.assigneeName || 'Unassigned')}</td><td>${badge(task.status)}</td><td>${dateTime(task.createdAt)}</td></tr>`)), (createdTasks || []).length > 5 ? button('View all created tasks', 'profile-created-tasks', '', 'small') : '') + '</div>');

        if (query.get('project')) main.insertAdjacentHTML('beforeend', '<div class="stack profile-sections">' + panel('Work in ' + (projects[0]?.name || 'project'), table(['Task', 'Status', 'Stage', 'Assignee', 'Time logged', 'Completed'], (workTasks || []).map(task => `<tr><td class="primary-cell">${escapeHtml(task.title)}<small>${task.isActive === false ? 'Archived task' : 'Active task record'}</small></td><td>${badge(task.status)}</td><td>${escapeHtml(task.stageName)}</td><td>${escapeHtml(task.assigneeName || 'Unassigned')}</td><td>${(Number(task.timeSpent || 0) / 3600).toFixed(1)} h</td><td>${date(task.completedAt)}</td></tr>`)), '<a class="button small" href="/project-detail?id=' + escapeHtml(query.get('project')) + '">Open project workspace</a>') + `<div class="toolbar"><span class="muted">${workPagination.total} connected tasks. Page ${workPagination.page} of ${Math.max(1, workPagination.pages)}</span><div class="actions">${workPagination.page > 1 ? `<a class="button small" href="/user-detail?id=${getId(user)}&project=${escapeHtml(query.get('project'))}&workPage=${workPagination.page - 1}">Previous</a>` : ''}${workPagination.page < workPagination.pages ? `<a class="button small" href="/user-detail?id=${getId(user)}&project=${escapeHtml(query.get('project'))}&workPage=${workPagination.page + 1}">Next</a>` : ''}</div></div>` + panel('Latest work logs', table(['Date', 'Task', 'Work summary', 'Duration'], (workLogs || []).map(log => `<tr><td>${date(log.date)}</td><td>${escapeHtml(log.taskName)}</td><td class="primary-cell">${escapeHtml(log.description || 'No description')}</td><td>${(log.duration / 3600).toFixed(2)} h</td></tr>`))) + '</div>');

        if (query.get('project')) {
            const contribution = main.lastElementChild;
            main.querySelector('.grid-2').before(contribution);
        }

    }

    function userForm(user = {}) {
        return `<div class="form-grid">${field('name', 'Full name', user.name, { required: true })}${field('email', 'Email address', user.email, { type: 'email', required: true })}${!user._id ? '<p class="notice full">A temporary password is generated securely. The user must set their own password on first sign-in. A private setup link is emailed, valid for 48 hours.</p>' : ''}${field('role', 'Role', user.role || 'developer', { options: isAdmin() ? ['admin', 'subadmin', 'developer', 'client'] : ['developer'] })}${field('phone', 'Phone number', user.phone, { type: 'tel' })}${field('designation', 'Job title', user.designation)}${skillField(user.skills)}${isAdmin() ? field('hourlyRate', 'Hourly rate (INR)', user.hourRate || user.hourlyRate || 0, { type: 'number', min: 0 }) : ''}${user._id ? field('isActive', 'Account status', String(user.isActive), { options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Deactivated' }] }) : ''}</div>`;
    }

    async function renderLeadsPage(leadsPage = 1) {
        if (!canCreate()) throw new Error('You do not have access to leads');
        if (page === 'create-lead') { main.innerHTML = heading('Create lead', 'Capture client requirements and the expected project value.') + `<form class="panel panel-body" data-form="create-lead" style="max-width:900px">${leadForm()}<p class="form-error" role="alert" hidden></p><div class="form-actions"><a class="button" href="/leads">Cancel</a><button type="submit" class="button primary">Create lead</button></div></form>`; return; }
        if (page === 'lead-detail') { await renderLeadDetail(); return; }
        const params = new URLSearchParams({ page: String(leadsPage), limit: '25' });
        if (state.status) params.set('status', state.status);
        if (state.search) params.set('search', state.search);
        const result = await request('/leads?' + params.toString());
        state.leads = result.data;
        state.leadsMeta = { page: result.page || 1, pages: result.pages || 1, total: result.total ?? result.data.length };
        drawLeads();
    }
    function drawLeads() {
        const leads = state.leads.filter(lead => (!state.search || `${lead.firstName} ${lead.lastName || ''} ${lead.company} ${lead.email}`.toLowerCase().includes(state.search.toLowerCase())) && (!state.status || lead.status === state.status));
        const meta = state.leadsMeta || { page: 1, pages: 1, total: leads.length };
        main.innerHTML = heading('Leads', 'Manage opportunities from the first conversation to project kickoff.', '<a class="button primary" href="/create-lead">Create lead</a>') + `<div class="metrics">${metric('Leads', meta.total)}${metric('New', state.leads.filter(lead => lead.status === 'new').length)}${metric('In conversation', state.leads.filter(lead => ['contacted', 'quoted'].includes(lead.status)).length)}${metric('Converted', state.leads.filter(lead => lead.status === 'converted').length)}</div><div class="toolbar"><div class="toolbar-start"><input type="search" id="lead-search" class="search-input" placeholder="Search leads" aria-label="Search leads" value="${escapeHtml(state.search)}"><select id="lead-status" aria-label="Lead status">${options(['new', 'contacted', 'quoted', 'converted', 'rejected'], state.status, 'All statuses')}</select></div><span class="muted">${leads.length} of ${meta.total} leads</span></div>` + table(['Lead', 'Company', 'Status', 'Type', 'Budget', 'Created'], leads.map(lead => `<tr><td class="primary-cell"><a href="/lead-detail?id=${getId(lead)}">${escapeHtml([lead.firstName, lead.lastName].filter(Boolean).join(' '))}</a><small>${escapeHtml(lead.email)}</small></td><td>${escapeHtml(lead.company)}</td><td>${badge(lead.status)}</td><td>${escapeHtml(lead.projectType)}</td><td>${lead.budget !== undefined ? money(lead.budget) : 'Restricted'}</td><td>${date(lead.createdAt)}</td></tr>`), 'No leads found', 'Create an opportunity or adjust your filters.') + (meta.pages > 1 ? `<div class="toolbar pagination"><span class="muted">${meta.total} leads · Page ${meta.page} of ${meta.pages}</span><div class="actions">${button('Previous', 'leads-page', `data-page="${meta.page - 1}" ${meta.page <= 1 ? 'disabled' : ''}`)}${button('Next', 'leads-page', `data-page="${meta.page + 1}" ${meta.page >= meta.pages ? 'disabled' : ''}`)}</div></div>` : '');
    }
    function leadForm(lead = {}) {
        return `<div class="form-grid">${field('firstName', 'First name', lead.firstName, { required: true })}${field('lastName', 'Last name', lead.lastName)}${field('company', 'Company', lead.company, { required: true })}${field('email', 'Email address', lead.email, { required: true, type: 'email' })}${field('phone', 'Phone number', lead.phone, { type: 'tel' })}${field('projectType', 'Project type', lead.projectType || 'web', { options: ['web', 'mobile', 'desktop', 'ecommerce', 'crm', 'api', 'other'] })}${field('budget', 'Expected budget (INR)', lead.budget || 0, { type: 'number', min: 0 })}${field('leadSource', 'Source', lead.leadSource || 'manual', { options: ['manual', 'form', 'email', 'phone', 'referral', 'other'] })}${lead._id ? field('status', 'Status', lead.status, { options: ['new', 'contacted', 'quoted', 'rejected'] }) : ''}${field('description', 'Requirements', lead.description, { type: 'textarea', full: true })}</div>`;
    }
    const formatBytes = bytes => {
        const value = Number(bytes) || 0;
        if (value < 1024) return value + ' B';
        if (value < 1048576) return (value / 1024).toFixed(1) + ' KB';
        return (value / 1048576).toFixed(1) + ' MB';
    };
    const leadDocType = attachment => {
        const name = String(attachment?.originalName || attachment?.filename || '').toLowerCase();
        const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
        if (['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext)) return { kind: 'image', label: ext.slice(1).toUpperCase(), cls: 'img' };
        if (ext === '.pdf') return { kind: 'pdf', label: 'PDF', cls: 'pdf' };
        if (ext === '.docx' || ext === '.doc') return { kind: 'doc', label: ext.slice(1).toUpperCase(), cls: 'doc' };
        if (ext === '.txt') return { kind: 'txt', label: 'TXT', cls: 'txt' };
        return { kind: 'other', label: (ext.slice(1) || 'FILE').toUpperCase(), cls: '' };
    };
    const leadDocUrl = (leadId, docId, mode) => `/api/leads/${encodeURIComponent(leadId)}/documents/${encodeURIComponent(docId)}/${mode}`;
    const leadDocumentsHtml = lead => {
        const items = lead.attachments || [];
        if (!items.length) return '<p class="muted">No documents uploaded.</p>';
        return `<ul class="doc-list">${items.map(attachment => {
            const docId = getId(attachment);
            const info = leadDocType(attachment);
            const name = attachment.originalName || attachment.filename || 'Document';
            return `<li class="doc-row"><button type="button" class="doc-row-main" data-action="lead-doc-preview" data-id="${escapeHtml(docId)}" title="Preview ${escapeHtml(name)}"><span class="file-type-badge ${info.cls}">${escapeHtml(info.label)}</span><span class="doc-row-info"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(formatBytes(attachment.size))} · ${date(attachment.uploadedAt)}</small></span></button><div class="doc-row-actions"><button type="button" class="button small icon-action" data-action="lead-doc-preview" data-id="${escapeHtml(docId)}" aria-label="Preview ${escapeHtml(name)}" title="Preview">${icon('eye')}</button><a class="button small icon-action" href="${escapeHtml(leadDocUrl(getId(lead), docId, 'download'))}" aria-label="Download ${escapeHtml(name)}" title="Download">${icon('download')}</a>${button('Edit document', 'edit-lead-doc', `data-id="${escapeHtml(docId)}"`, 'small')}${button('Delete document', 'delete-lead-doc', `data-id="${escapeHtml(docId)}"`, 'small danger')}</div></li>`;
        }).join('')}</ul>`;
    };
    const fileViewer = document.getElementById('file-viewer-dialog');
    let viewerState = { docId: null, zoom: 1 };
    const applyViewerZoom = () => {
        const image = fileViewer.querySelector('.file-viewer-image');
        const label = document.getElementById('file-viewer-zoom-label');
        if (image) image.style.transform = `scale(${viewerState.zoom})`;
        if (label) label.textContent = Math.round(viewerState.zoom * 100) + '%';
    };
    async function openLeadDocViewer(docId) {
        const docs = state.lead?.attachments || [];
        const index = docs.findIndex(item => getId(item) === docId);
        if (index === -1) return;
        const attachment = docs[index];
        const leadId = getId(state.lead);
        const info = leadDocType(attachment);
        const name = attachment.originalName || attachment.filename || 'Document';
        const downloadUrl = leadDocUrl(leadId, docId, 'download');
        const previewUrl = leadDocUrl(leadId, docId, 'preview');
        viewerState = { docId, zoom: 1 };

        document.getElementById('file-viewer-title').textContent = name;
        document.getElementById('file-viewer-subtitle').textContent = `${formatBytes(attachment.size)} · Uploaded ${date(attachment.uploadedAt)}`;
        const badgeEl = document.getElementById('file-viewer-badge');
        badgeEl.textContent = info.label;
        badgeEl.className = 'file-type-badge ' + info.cls;
        document.getElementById('file-viewer-download').href = downloadUrl;
        document.getElementById('file-viewer-zoom').hidden = info.kind !== 'image';
        document.getElementById('file-viewer-prev').hidden = docs.length < 2;
        document.getElementById('file-viewer-next').hidden = docs.length < 2;

        const stage = document.getElementById('file-viewer-stage');
        stage.className = 'file-viewer-stage';
        if (!fileViewer.open) fileViewer.showModal();
        document.body.style.overflow = 'hidden';

        if (info.kind === 'image') {
            stage.innerHTML = `<img class="file-viewer-image" src="${escapeHtml(previewUrl)}" alt="${escapeHtml(name)}">`;
            applyViewerZoom();
        } else if (info.kind === 'pdf') {
            stage.classList.add('pdf-mode');
            stage.innerHTML = `<iframe src="${escapeHtml(previewUrl)}" title="${escapeHtml(name)}"></iframe>`;
        } else if (info.kind === 'txt' || info.kind === 'doc') {
            stage.innerHTML = '<div class="loading-state" role="status"><span class="spinner" aria-hidden="true"></span>Loading preview…</div>';
            try {
                const result = await request('/leads/' + encodeURIComponent(leadId) + '/documents/' + encodeURIComponent(docId) + '/preview-text');
                if (viewerState.docId !== docId) return;
                const text = result.data?.text || '';
                if (!text.trim()) {
                    stage.innerHTML = `<div class="file-viewer-fallback"><h3>Preview unavailable</h3><p>This ${escapeHtml(info.label)} file could not be rendered inline. Download it to view the full document.</p><a class="viewer-btn viewer-btn-primary" href="${escapeHtml(downloadUrl)}">Download ${escapeHtml(info.label)}</a></div>`;
                } else {
                    const note = info.label === 'DOC' ? '<small style="display:block;color:#64748b;margin-bottom:16px">Extracted text preview — download for full formatting.</small>' : '';
                    stage.innerHTML = `<pre class="file-viewer-paper ${info.kind === 'txt' ? 'txt' : ''}">${note}${escapeHtml(text)}</pre>`;
                }
            } catch (failure) {
                if (viewerState.docId !== docId) return;
                stage.innerHTML = `<div class="file-viewer-fallback"><h3>Preview unavailable</h3><p>${escapeHtml(failure.message)}</p><a class="viewer-btn viewer-btn-primary" href="${escapeHtml(downloadUrl)}">Download</a></div>`;
            }
        } else {
            stage.innerHTML = `<div class="file-viewer-fallback"><h3>No inline preview</h3><p>Download this file to open it on your device.</p><a class="viewer-btn viewer-btn-primary" href="${escapeHtml(downloadUrl)}">Download</a></div>`;
        }
    }
    const stepLeadDocViewer = direction => {
        const docs = state.lead?.attachments || [];
        if (docs.length < 2) return;
        const current = docs.findIndex(item => getId(item) === viewerState.docId);
        const next = (current + direction + docs.length) % docs.length;
        openLeadDocViewer(getId(docs[next]));
    };
    fileViewer.addEventListener('close', () => {
        document.getElementById('file-viewer-stage').innerHTML = '';
        if (!dialog.open) document.body.style.overflow = '';
    });

    async function renderLeadDetail() {
        const lead = (await request('/leads/' + encodeURIComponent(query.get('id')))).data;
        state.lead = lead;
        main.innerHTML = `<div class="breadcrumb"><a href="/leads">Leads</a><span>/</span><span>${escapeHtml(lead.company)}</span></div>` + heading(lead.company, [lead.firstName, lead.lastName].filter(Boolean).join(' '), `${badge(lead.status)}${lead.status !== 'converted' ? button('Edit lead', 'edit-lead') + button('Convert to project', 'convert-lead', '', 'primary') : `<a class="button primary" href="/project-detail?id=${escapeHtml(getId(lead.convertedToProjectId))}">Open project</a>`}`) + `<div class="grid-2"><div class="stack">${panel('Requirements', `<p class="prose">${escapeHtml(lead.description || 'No requirements added yet.')}</p>`)}${panel('Documents', leadDocumentsHtml(lead), button('Upload', 'lead-upload', '', 'small'))}</div>${panel('Lead details', `<dl class="detail-list">${detail('Contact', escapeHtml([lead.firstName, lead.lastName].filter(Boolean).join(' ')))}${detail('Email', escapeHtml(lead.email))}${detail('Phone', escapeHtml(lead.phone || 'Not added'))}${detail('Project type', escapeHtml(lead.projectType))}${detail('Expected budget', lead.budget !== undefined ? money(lead.budget) : 'Restricted')}${detail('Source', escapeHtml(lead.leadSource))}${detail('Created by', escapeHtml(lead.createdBy?.name || 'Workspace team'))}${detail('Created', date(lead.createdAt))}</dl>`)}</div>`;
    }

    async function renderDocuments() {
        state.projects = (await request('/projects')).data;
        const projectId = query.get('id') || state.projects[0]?._id;
        main.innerHTML = heading('Documents', 'Project documentation, review and controlled client sharing.') + `<div class="toolbar"><div class="toolbar-start"><label for="document-project" class="muted">Project</label><select id="document-project" style="max-width:360px" aria-label="Select document project">${options(state.projects.map(project => ({ value: getId(project), label: project.name })), projectId, state.projects.length ? undefined : 'No projects available')}</select></div><div class="actions">${canCreate() && projectId ? button('Create document', 'new-document', '', 'primary') : ''}</div></div><div id="document-list"></div>`;
        if (!projectId) { document.getElementById('document-list').innerHTML = empty('No projects available', 'Your project documents will appear here once you have access to a project.'); return; }
        await loadDocuments(projectId);
    }
    async function loadDocuments(projectId) {
        state.documentProject = projectId;
        state.documents = (await request('/documents/project/' + projectId)).data;
        document.getElementById('document-list').innerHTML = table(['Document', 'Type', 'Status', 'Visibility', 'Updated', 'Actions'], state.documents.map(document => `<tr><td class="primary-cell"><button class="button ghost small" data-action="document-detail" data-id="${getId(document)}">${escapeHtml(document.title)}</button></td><td>${escapeHtml(document.type)}</td><td>${badge(document.status)}</td><td>${document.visibility === 'client' ? 'Client shared' : 'Internal'}</td><td>${date(document.updatedAt)}</td><td><div class="actions">${isAdmin() && document.status === 'draft' ? button('Approve', 'approve-document', `data-id="${getId(document)}"`, 'small') : ''}${isAdmin() && document.status === 'approved' && ['requirement', 'design-brief', 'stage-summary', 'fulfillment-plan', 'tracking-sheet', 'feedback-request'].includes(document.type) ? button('Share with client', 'share-document', `data-id="${getId(document)}"`, 'small') : ''}</div></td></tr>`), 'No documents yet', 'Create project documentation and submit it for review before sharing.');
    }
    function documentContent(content) {
        let text = String(content || 'This document is empty.');
        try { text = JSON.stringify(JSON.parse(text), null, 2); } catch {
            if (/<[a-z][\s\S]*>/i.test(text)) { const parsed = new DOMParser().parseFromString(text, 'text/html'); parsed.querySelectorAll('script,style,iframe,object').forEach(element => element.remove()); text = parsed.body.textContent; }
        }
        return `<pre class="prose" style="font-family:inherit;margin:0">${escapeHtml(text)}</pre>`;
    }

    function renderGuide() {
        const role = state.user?.role;
        const emailRow = ([event, trigger, recipient]) => `<tr><td><strong>${event}</strong></td><td>${trigger}</td><td>${recipient}</td></tr>`;
        const sectionList = items => `<div class="panel">${items.map((section, index) => `<details class="stage-row" ${index === 0 ? 'open' : ''}><summary><span class="stage-title"><span class="stage-number">${index + 1}</span><strong>${escapeHtml(section.title)}</strong></span>${icon('arrow')}</summary><div class="stage-content">${section.body}</div></details>`).join('')}</div>`;

        if (role === 'client') {
            const clientSections = [
                {
                    title: 'Welcome to your Client Portal',
                    body: '<p class="prose">Open your project from <strong>Projects</strong> to see everything organized cleanly into tabs: <strong>Overview, Stages, Requests, Assets, Meetings, and Documents</strong>. Your progress bar and target delivery date always stay at the top.</p>'
                },
                {
                    title: 'Overview & Team Updates',
                    body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li>Shows the current active stage shared by your project team.</li><li>Shows the latest progress update and earlier updates published for you.</li></ul>'
                },
                {
                    title: 'Stages (What happens when a stage is shared or completed)',
                    body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li><strong>Shared stage:</strong> Once your team clicks <em>Share stage</em>, it appears in your <strong>Stages</strong> tab with status, completion %, and deadline.</li><li><strong>Stage completed:</strong> When your project Admin gives final approval, the stage turns <strong>Done</strong>, you receive a <strong>Stage completed email</strong>, and the next stage moves to <strong>In progress</strong>.</li></ul>'
                },
                {
                    title: 'Assets (Upload, Review & Re-upload)',
                    body: table(['Status', 'What it means', 'What you do'], [
                        ['Pending', 'Your team requested a file or content from you.', 'Click Upload and submit your file (PDF, image, DOC, DOCX, TXT up to 10 MB).'],
                        ['Under review', 'Your file is uploaded and our team is checking it.', 'No action needed — we will email you once reviewed.'],
                        ['Done', 'Your file is approved by the team.', 'Complete! No further action needed.'],
                        ['Re-upload needed', 'The team requested changes (note shown under the title).', 'Read the note and click Re-upload to send the updated file.']
                    ].map(([s, m, a]) => `<tr><td><strong>${s}</strong></td><td>${m}</td><td>${a}</td></tr>`)) + '<p class="muted" style="margin-top:12px">Files shared by your team appear right below under <strong>Files shared with you</strong>.</p>'
                },
                {
                    title: 'Requests & Feedback',
                    body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li>Click <strong>New request</strong> in the <strong>Requests</strong> tab to send feedback or ask for anything.</li><li>If the project team assigns a request to you, you can click <strong>Start</strong> and <strong>Complete</strong> once done.</li></ul>'
                },
                {
                    title: 'Meetings & Shared Documents',
                    body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li><strong>Meetings & Google Calendar:</strong> Only meetings you are invited to appear here with the <strong>Join</strong> button and a one-click <strong>Add to Google Calendar</strong> icon (pre-fills title, time, duration, agenda, and join link). Meeting emails also include a <code>.ics</code> calendar invite.</li><li><strong>Documents:</strong> Approved documents shared with you appear here in read-only mode.</li></ul>'
                },
                {
                    title: 'When you will receive an email',
                    body: table(['Event', 'When it happens', 'Recipient'], [
                        ['Portal ready / Setup link', 'When your project account is created or linked.', 'You'],
                        ['Asset requested', 'When the team asks you for a file, logo, content, or keys.', 'You'],
                        ['Asset under review', 'When the team marks your uploaded file as under review.', 'You'],
                        ['Asset approved (Done)', 'When your submitted asset is approved.', 'You'],
                        ['Re-upload needed', 'When the team requests changes on an asset (includes note).', 'You'],
                        ['Stage completed', 'When a stage gets final Admin approval.', 'You'],
                        ['Document shared', 'When an approved document is shared with you.', 'You'],
                        ['Meeting invite / update / cancel', 'When a meeting is scheduled, updated, or cancelled (includes calendar .ics).', 'You'],
                        ['Request from team', 'When the project team needs your input on a request.', 'You'],
                        ['Payment reminder', 'Automated daily check (09:00) for overdue milestones.', 'You']
                    ].map(emailRow))
                }
            ];
            main.innerHTML = heading('Client guide', 'Everything you can do in your portal and exactly when you will receive emails.') + sectionList(clientSections);
            return;
        }

        if (role === 'developer') {
            const devSections = [
                {
                    title: 'My Work & Tasks',
                    body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li>Open <strong>My work</strong> to see tasks assigned to you across active projects.</li><li>Use <strong>Board</strong> (drag & drop), <strong>List</strong>, <strong>Calendar</strong>, or <strong>Completed history</strong>.</li><li><strong>Status flow:</strong> Pending → In progress → In review. Once reviewed, your PM/Admin marks it <strong>Done</strong>.</li><li>Completed tasks stay visible for 24 hours, then move to Completed history.</li></ul>'
                },
                {
                    title: 'Time Logs, Meetings & Team Files',
                    body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li>Open any assigned task and click <strong>Log time</strong> to record your hours.</li><li><strong>Google Calendar:</strong> Tasks with deadlines and project meetings have a one-click <strong>Google Calendar</strong> button to add them straight to your calendar (meeting emails also attach <code>.ics</code> invites).</li><li>Upload shared work files under <strong>Project → Assets → Team files</strong>.</li></ul>'
                },
                {
                    title: 'When you will receive an email',
                    body: table(['Event', 'When it happens', 'Recipient'], [
                        ['Account setup', 'When Admin creates your account (48h link).', 'You'],
                        ['Task assigned', 'When a task is created or reassigned to you.', 'You'],
                        ['Meeting invite / update / cancel', 'When you are added to a project meeting (with .ics calendar file).', 'You'],
                        ['Payout recorded', 'When Admin records a developer payout (shows amount & project total).', 'You']
                    ].map(emailRow))
                }
            ];
            main.innerHTML = heading('Developer guide', 'Your daily task workflow, time logging, and email notifications.') + sectionList(devSections);
            return;
        }

        const sections = [
            {
                title: 'Roles & Permissions',
                body: table(['Role', 'What they can do'], [
                    ['Admin', 'Full access: Leads, People, Projects, Payments, Stage Final Approval, Email Delivery, Legacy Archive, Audit Trail, Approve & Share Documents.'],
                    ['SubAdmin (PM)', 'Manage assigned/created projects, own Leads, Tasks, Stages (Submit & Review), Assets, Team files, Meetings, Client Updates, Draft Documents.'],
                    ['Developer', 'View assigned projects, work on own Tasks (My work), log time, upload team files, view meetings & audit for permitted projects.'],
                    ['Client', 'Clean tab-wise Client Portal: Overview, shared Stages, Requests & Feedback, Assets (upload/re-upload + shared files), Meetings, Shared Documents.']
                ].map(([r, desc]) => `<tr><td><strong>${r}</strong></td><td>${desc}</td></tr>`))
            },
            {
                title: 'Complete Email Notification Map (Every Section)',
                body: table(['Event', 'Trigger / Condition', 'Email sent to'], [
                    ['New account setup', 'Admin creates a user or binds a new client to a project.', 'User / Client (48h link)'],
                    ['Project created', 'New project is created with client email enabled.', 'Client'],
                    ['Task assigned', 'Task is created with an assignee or reassigned.', 'Assignee (Developer / PM)'],
                    ['Asset requested', 'Admin/PM creates an asset request (even on internal stages).', 'Client'],
                    ['Asset uploaded', 'Client uploads a requested file.', 'Project Creator & PMs'],
                    ['Asset under review', 'Admin/PM sets asset status to Under review.', 'Client'],
                    ['Asset approved (Done)', 'Admin/PM marks asset as Done (Approved).', 'Client'],
                    ['Asset re-upload needed', 'Admin/PM marks asset as Re-upload needed (includes note).', 'Client'],
                    ['Stage completed', 'Admin gives final approval to a stage.', 'Client'],
                    ['Document shared', 'Admin shares an approved document with client.', 'Client'],
                    ['Meeting scheduled / updated / cancelled', 'Meeting saved (attaches .ics calendar invitation).', 'Invited team & Client'],
                    ['Client request', 'Admin sends input request or client submits feedback.', 'Client / Team'],
                    ['Developer payout', 'Admin records a payout in Dev Pay.', 'Developer'],
                    ['Payment reminder', 'Automated daily check at 09:00 for overdue milestones.', 'Client']
                ].map(emailRow))
            },
            {
                title: 'Leads & Google Drive-style Documents',
                body: '<p class="prose">Track opportunities from first conversation to project kickoff. Open any lead to manage uploaded documents.</p><ul style="margin:12px 0 0;padding-left:20px;line-height:1.9"><li><strong>Allowed files:</strong> Images (JPG, PNG, GIF, WEBP), PDF, DOC, DOCX, TXT (up to 5 MB each).</li><li><strong>Live Preview:</strong> Full-screen Google Drive-style viewer with image zoom (25%–300%), embedded PDF iframe, paper view for TXT/DOCX/DOC, and Prev/Next keyboard shortcuts (← → Esc).</li><li><strong>Edit / Rename / Replace:</strong> Rename display name or replace the file (old file is cleaned up). Download preserves renamed filename.</li><li><strong>Convert to Project:</strong> Creates one linked project with lead details pre-filled.</li></ul>'
            },
            {
                title: 'Tasks & Board Flow',
                body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li><strong>4 columns:</strong> Pending → In progress → In review → Done (Completed). Legacy <code>blocked</code> status removed.</li><li><strong>Allowed moves:</strong> Pending → In progress; In progress → Pending / In review / Done; In review → In progress / Done; Done → In progress (PM/Admin only).</li><li><strong>Responsive filters:</strong> Search, Assigned to / Created by, person & status filters, Board (drag & drop), List, Calendar, and Completed history.</li><li><strong>24-hour rule:</strong> Completed tasks stay on the active board for 24 hours, then move automatically to Completed history.</li><li><strong>No approved-stage lock:</strong> Tasks can be created, edited, and moved even on approved stages (only archived projects are read-only).</li></ul>'
            },
            {
                title: 'Stages & Approval Workflow',
                body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li><strong>Client visibility:</strong> Stages start as <em>Internal only</em>. Click <strong>Share stage</strong> in Project → Stages to show it on the Client Portal.</li><li><strong>3 checks before Submit for review:</strong> (1) All checklist items checked, (2) All requested assets in <em>Under review</em> or <em>Done</em>, (3) All stage tasks completed.</li><li><strong>3-step approval:</strong> SubAdmin/Admin submits & reviews → <strong>Admin only</strong> gives Final approval (stage becomes Done, next stage starts, Client receives completion email).</li></ul>'
            },
            {
                title: 'Assets, Documents, Payments & People',
                body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li><strong>Team files:</strong> Upload under Project → Assets with visibility (Project managers / Project team / Team and client).</li><li><strong>Client asset requests:</strong> Request → Client uploads → PM/Admin reviews (Under review / Done / Re-upload needed).</li><li><strong>Documents:</strong> Draft → Admin approves → Admin shares with client. Editing resets approval.</li><li><strong>Payments (Admin):</strong> Client Pay schedules & receipts, Dev Pay payouts, immutable Financial Audit history.</li><li><strong>People & Auth:</strong> New users receive a 48h setup link; first login requires password change; logout revokes all sessions.</li></ul>'
            },
            {
                title: 'Meetings & Google Calendar',
                body: '<ul style="margin:0;padding-left:20px;line-height:1.9"><li><strong>One-click Google Calendar:</strong> Every non-cancelled meeting (on both Project → Meetings and Client Portal) and every task with a deadline includes a compact <strong>Google Calendar</strong> icon button that opens Google Calendar pre-filled with title, date/time, duration, agenda, and join link.</li><li><strong>Email calendar invites:</strong> Scheduling, updating, or cancelling a meeting automatically emails invited team members and the client with a <code>.ics</code> calendar attachment.</li></ul>'
            },
            {
                title: 'Client Portal View',
                body: '<p class="prose">Clients see a clean tab-wise portal: <strong>Overview</strong> (current work, waiting reason & update timeline), <strong>Stages</strong> (shared stages with links, progress & status reason), <strong>Requests</strong> (requests & feedback + New request), <strong>Assets</strong> (all requested assets with live status + shared files), <strong>Meetings</strong> (invited meetings with Google Calendar button), and <strong>Documents</strong> (shared read-only docs).</p>'
            }
        ];
        main.innerHTML = heading('Workspace guide', 'Complete role-based reference for every module, workflow, Google Calendar integration, and email trigger.') + sectionList(sections);
    }

    async function renderEmailDelivery(mailPage = 1) {
        if (!isAdmin()) throw new Error('Email delivery is available to admins only');
        const result = await request('/notifications/mail?page=' + mailPage + '&limit=25');
        state.mailPage = result.page || 1;
        const pages = result.pages || 1;
        const total = result.total ?? result.data.length;
        main.innerHTML = heading('Email delivery', 'Monitor queued workflow notifications and retry failed deliveries.', button('Refresh', 'refresh-mail')) +
            (!result.configured || !result.deliveryEnabled ? `<div class="notice">${!result.configured ? 'SMTP is not configured. Set verified sender credentials in the server environment.' : 'Delivery is paused. Notifications remain safely queued until email delivery is enabled.'}</div>` : '') +
            `<div class="metrics">${metric('Queued', result.counts.pending || 0)}${metric('Sending', result.counts.sending || 0)}${metric('SMTP accepted', result.counts.sent || 0)}${metric('Needs attention', result.counts.failed || 0)}</div><p class="muted">SMTP acceptance is not confirmation of inbox delivery. Transient failures retry automatically, up to six attempts.</p>` +
            table(['Notification', 'Recipient', 'Status', 'Attempts', 'Created', 'Actions'], result.data.map(job => `<tr><td class="primary-cell"><strong>${escapeHtml(job.subject)}</strong><small>${escapeHtml(job.lastError || '')}</small></td><td>${escapeHtml(job.to)}</td><td>${badge(job.status)}</td><td>${Number(job.attempts) || 0}/6</td><td>${dateTime(job.createdAt)}</td><td>${job.status === 'failed' ? button('Retry', 'retry-mail', `data-id="${getId(job)}"`, 'small') : '—'}</td></tr>`), 'No notifications yet', 'Task assignments, meeting updates and other workflow events will appear here.') +
            (pages > 1 ? `<div class="toolbar pagination"><span class="muted">${total} notifications · Page ${state.mailPage} of ${pages}</span><div class="actions">${button('Previous', 'mail-page', `data-page="${state.mailPage - 1}" ${state.mailPage <= 1 ? 'disabled' : ''}`)}${button('Next', 'mail-page', `data-page="${state.mailPage + 1}" ${state.mailPage >= pages ? 'disabled' : ''}`)}</div></div>` : '');
    }

    async function renderClientProject() {
        const project = state.project;
        const view = state.clientView;
        const [requestsResult, meetingsResult, documentsResult, filesResult, updatesResult] = await Promise.all([request('/client-tasks/' + getId(project)), request('/meetings/project/' + getId(project)), request('/documents/project/' + getId(project)), request('/projects/' + getId(project) + '/team-assets'), request('/projects/' + getId(project) + '/client-updates')]);
        state.clientMeetings = meetingsResult.data || [];
        state.documents = documentsResult.data || [];
        state.clientRequests = requestsResult.data || [];
        state.clientUpdates = updatesResult.data || [];
        state.clientSharedFiles = filesResult.data || [];
        drawClientProject();
    }
    function drawClientProject() {
        const project = state.project;
        const view = state.clientView;
        const requests = state.clientRequests || [];
        const clientUpdates = state.clientUpdates || [];
        const sharedFiles = state.clientSharedFiles || [];
        const requestedAssets = view.assetRequests || view.pendingFromClient || [];
        const visibleStages = view.phases || [];
        const currentWork = visibleStages.find(stage => ['in-progress', 'active', 'waiting-client', 'blocked', 'review'].includes(stage.status)) || visibleStages.find(stage => stage.status !== 'pending' && stage.status !== 'completed');
        const openRequests = requests.filter(task => task.assignedBy === 'admin' && task.status !== 'completed').length;
        const clientTabs = [
            { id: 'overview', label: 'Overview' },
            { id: 'stages', label: `Stages (${visibleStages.length})` },
            { id: 'requests', label: `Requests (${requests.length})` },
            { id: 'assets', label: `Assets (${requestedAssets.length + sharedFiles.length})` },
            { id: 'meetings', label: `Meetings (${state.clientMeetings.length})` },
            { id: 'documents', label: `Documents (${state.documents.length})` }
        ];
        if (!clientTabs.some(tab => tab.id === state.clientTab)) state.clientTab = query.get('tab') && clientTabs.some(tab => tab.id === query.get('tab')) ? query.get('tab') : 'overview';

        const effectiveHolder = stage => stage.currentHolder === 'client' || stage.status === 'waiting-client' ? 'client' : stage.currentHolder || (stage.status === 'completed' ? 'completed' : stage.status === 'review' ? 'review' : 'agency');
        const holderBadge = stageOrHolder => {
            const holder = typeof stageOrHolder === 'string' ? stageOrHolder : effectiveHolder(stageOrHolder);
            if (holder === 'client') return '<span class="badge amber">Waiting on you</span>';
            if (holder === 'review') return '<span class="badge blue">In review</span>';
            if (holder === 'completed') return '<span class="badge green">Completed</span>';
            return '<span class="badge">Team working</span>';
        };
        const stageReason = stage => stage.waitingReason || (stage.status === 'completed' ? 'Stage completed' : effectiveHolder(stage) === 'client' ? 'Client action required' : stage.status === 'in-progress' ? 'Work in progress by team' : stage.status === 'review' ? 'In review' : 'Not started yet');
        const waitingOnClientStages = visibleStages.filter(stage => effectiveHolder(stage) === 'client' && stage.status !== 'completed');

        let tabContent = '';
        if (state.clientTab === 'overview') {
            const waitingBanner = waitingOnClientStages.length
                ? `<div class="notice" style="margin-bottom:18px;border-left:4px solid var(--warning)"><strong>Action needed from you:</strong> ${waitingOnClientStages.map(stage => `${escapeHtml(stage.name)} — ${escapeHtml(stageReason(stage))}`).join(' · ')}</div>`
                : '';
            tabContent = waitingBanner + `<div class="client-focus"><section class="panel client-now"><div class="panel-body"><span class="muted">Current work</span><h2>${escapeHtml(currentWork?.name || 'No shared stage in progress')}</h2><p>${currentWork ? escapeHtml(stageReason(currentWork)) : 'Your project team will share the next stage here.'}</p>${currentWork ? `<div class="inline">${badge(currentWork.status)}${holderBadge(currentWork)}<span class="muted">${Number(currentWork.completionRate) || 0}% complete</span></div>` : ''}</div></section><section class="panel"><header class="panel-header"><h2>Project updates</h2><span class="muted">${clientUpdates.length} update${clientUpdates.length === 1 ? '' : 's'}</span></header><div class="panel-body">${updatesTimeline(clientUpdates.slice(0, 8))}</div></section></div>`;
        } else if (state.clientTab === 'stages') {
            if (!visibleStages.length) {
                tabContent = panel('Delivery stages', empty('No shared stages yet', 'Stages shared by your project team will appear here.'));
            } else {
                const strip = `<div class="stage-strip" aria-label="Stage overview">${visibleStages.map((stage, index) => {
                    const cls = stage.status === 'completed' ? 'done' : effectiveHolder(stage) === 'client' ? 'waiting' : ['in-progress', 'active', 'review', 'waiting-client'].includes(stage.status) ? 'active' : '';
                    return `<div class="stage-pill ${cls}"><span class="stage-pill-num">${stage.status === 'completed' ? '✓' : index + 1}</span><span>${escapeHtml(stage.name)}</span></div>`;
                }).join('')}</div>`;
                tabContent = strip + `<div class="panel">${visibleStages.map((stage, index) => {
                    const links = [['Figma', stage.figmaUrl], ['Requirements', stage.requirementDocUrl], ['Repository', stage.repoUrl], ['Preview', stage.liveUrl], ['Client preview', stage.clientLiveUrl], ['Domain', stage.domainUrl]].filter(([, value]) => value);
                    const pct = Number(stage.completionRate) || 0;
                    const meta = [stage.deadline ? date(stage.deadline) : '', stage.totalItems ? `${stage.doneItems}/${stage.totalItems} checklist (${pct}%)` : `${pct}%`].filter(Boolean).join(' · ');
                    return `<details class="stage-row" ${effectiveHolder(stage) === 'client' || stage.status === 'in-progress' || index === 0 ? 'open' : ''}><summary><span class="stage-title"><span class="stage-number ${stage.status === 'completed' ? 'done' : ''}">${stage.status === 'completed' ? '✓' : index + 1}</span><span><strong>${escapeHtml(stage.name)}</strong><small style="display:block">${escapeHtml(meta)}</small></span></span><span class="inline">${holderBadge(stage)}${badge(stage.status)}${icon('arrow')}</span></summary><div class="stage-content"><div class="progress" style="margin:0 0 14px" aria-label="${escapeHtml(stage.name)} progress"><span style="width:${pct}%"></span></div>${effectiveHolder(stage) === 'client' && stage.status !== 'completed' ? `<div class="notice" style="margin-bottom:14px;border-left:4px solid var(--warning)"><strong>Waiting on you:</strong> ${escapeHtml(stageReason(stage))}</div>` : ''}<dl class="detail-list">${detail('Status reason', escapeHtml(stageReason(stage)))}${detail('Work owner', holderBadge(stage))}${stage.summary ? detail('Summary', `<span class="prose">${escapeHtml(stage.summary)}</span>`) : ''}${links.map(([label, value]) => detail(label, safeLink(value))).join('')}</dl></div></details>`;
                }).join('')}</div>`;
            }
        } else if (state.clientTab === 'requests') {
            tabContent = panel('Requests & feedback', table(['Stage', 'Request', 'From', 'Status', 'Actions'], requests.map(task => `<tr><td>${escapeHtml(task.phase)}</td><td class="primary-cell">${escapeHtml(task.description)}</td><td>${task.assignedBy === 'client' ? 'You' : 'Project team'}</td><td>${badge(task.status)}</td><td>${task.assignedBy === 'admin' && task.status !== 'completed' ? button(task.status === 'pending' ? 'Start' : 'Complete', 'client-request-status', `data-id="${getId(task)}" data-step="${task.status === 'pending' ? 'start' : 'complete'}"`, 'small') : '—'}</td></tr>`), 'No requests yet', 'Use New request to send feedback or ask your team a question.'), button('New request', 'new-client-request', '', 'small primary'));
        } else if (state.clientTab === 'assets') {
            tabContent = `<div class="stack">${panel('Assets requested from you', table(['Asset', 'Stage', 'Status', 'File', 'Action'], requestedAssets.map(asset => `<tr><td class="primary-cell"><strong>${escapeHtml(asset.label)}</strong>${asset.note ? `<small>${escapeHtml(asset.note)}</small>` : ''}</td><td>${escapeHtml(asset.stageName)}</td><td>${assetStatusBadge(asset.status)}</td><td>${asset.fileUrl ? safeLink(asset.fileUrl, asset.fileName || 'Download file') : 'No file yet'}</td><td>${['pending', 'rejected'].includes(asset.status) ? button(asset.status === 'rejected' ? 'Re-upload' : 'Upload', 'upload-asset', `data-id="${escapeHtml(asset.assetId)}" data-stage="${escapeHtml(asset.stageId)}"`, 'small primary') : asset.status === 'received' ? '<span class="muted">Under review</span>' : '<span class="muted">Completed</span>'}</td></tr>`), 'No assets requested', 'When your project team needs a file or asset from you, it will appear here.'))}${panel('Files shared with you', table(['File', 'Description', 'Shared by', 'Added'], sharedFiles.map(file => `<tr><td class="primary-cell">${safeLink(file.fileUrl, file.title)}<small>${escapeHtml(file.fileName)}</small></td><td>${escapeHtml(file.note || '—')}</td><td>${escapeHtml(file.uploadedByName)}</td><td>${date(file.createdAt)}</td></tr>`), 'No files shared yet', 'Files your project team shares will appear here.'))}</div>`;
        } else if (state.clientTab === 'meetings') {
            tabContent = panel('Your meetings', table(['Meeting', 'When', 'Status', 'Actions'], state.clientMeetings.map(meeting => {
                let joinBtn = '';
                if (meeting.meetingLink && meeting.status !== 'cancelled') {
                    try { const u = new URL(meeting.meetingLink, location.origin); if (['http:', 'https:'].includes(u.protocol) && !u.username && !u.password) joinBtn = `<a class="button small primary" href="${escapeHtml(u.href)}" target="_blank" rel="noopener noreferrer">Join</a>`; } catch {}
                }
                return `<tr><td class="primary-cell"><strong>${escapeHtml(meeting.title)}</strong><small>${escapeHtml(meeting.agenda || '')}</small></td><td>${dateTime(meeting.scheduledAt)}<small>${Number(meeting.duration)} min</small></td><td>${badge(meeting.status)}</td><td><div class="actions meeting-actions">${joinBtn}${meeting.status !== 'cancelled' ? googleCalendarAction({ title: meeting.title, start: meeting.scheduledAt, durationMinutes: meeting.duration, details: `Project: ${project.name}\n${meeting.agenda || ''}`, location: meeting.meetingLink || '' }, 'Add to Google Calendar', true) : '<span class="muted">Cancelled</span>'}</div></td></tr>`;
            }), 'No meetings scheduled', 'Only meetings you are invited to appear here.'), '<span class="muted">Only meetings you are invited to</span>');
        } else if (state.clientTab === 'documents') {
            tabContent = panel('Shared documents', table(['Document', 'Updated', 'Action'], state.documents.map(document => `<tr><td class="primary-cell">${escapeHtml(document.title)}</td><td>${date(document.updatedAt)}</td><td>${button('Read document', 'document-detail', `data-id="${getId(document)}"`, 'small')}</td></tr>`), 'No shared documents yet', 'Approved documents shared by your project team will appear here.'));
        }

        main.innerHTML = heading(project.name, 'Your project progress and collaboration space.', `${badge(project.mode)}<a class="button" href="/profile">My profile</a>`, project.name) +
            `<div class="metrics">${metric('Overall progress', `${Number(project.progress) || 0}%`)}${metric('Current stage', project.currentStage || 'Requirement')}${metric('Target delivery', date(project.dueDate))}${metric('Your open requests', openRequests)}</div>` +
            `<div class="tabs" role="tablist" aria-label="Client portal sections">${clientTabs.map(tab => `<button class="tab" id="client-tab-${tab.id}" role="tab" aria-controls="client-portal-panel" aria-selected="${state.clientTab === tab.id}" tabindex="${state.clientTab === tab.id ? '0' : '-1'}" data-action="client-tab" data-tab="${tab.id}">${escapeHtml(tab.label)}</button>`).join('')}</div>` +
            `<section id="client-portal-panel" role="tabpanel" aria-labelledby="client-tab-${state.clientTab}" tabindex="0">${tabContent}</section>`;
    }

    const actions = {};
    document.addEventListener('click', async event => {
        const target = event.target.closest('[data-action]');
        if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
        const action = actions[target.dataset.action];
        if (!action) return;
        target.setAttribute('aria-disabled', 'true');
        target.setAttribute('aria-busy', 'true');
        try { await action(target); } catch (failure) { toast(failure.message); } finally { if (target.isConnected) { target.removeAttribute('aria-disabled'); target.removeAttribute('aria-busy'); } }
    });

    actions['more-profile-history'] = async target => {
        const pagination = state.userDetail.timelinePagination;
        const result = (await request('/users/' + getId(state.userDetail.user) + '/detail?timelinePage=' + (pagination.page + 1))).data;
        state.userDetail.timelinePagination = result.timelinePagination;
        document.getElementById('profile-timeline').insertAdjacentHTML('beforeend', activityList(result.timeline));
        if (result.timelinePagination.page >= result.timelinePagination.pages) target.remove();
    };
    document.addEventListener('click', event => {
        if (event.target.closest('a, button, input, select, textarea, label')) return;
        const row = event.target.closest('tbody tr');
        const link = row?.querySelector('td:first-child a[href], td:first-child button[data-action]');
        if (link) link.click();
    });

    actions['all-profile-projects'] = () => {
        const { user, projects } = state.userDetail;
        openDialog('All connected projects', table(['Project', 'Your connection', 'Progress'], projects.map(project => `<tr><td class="primary-cell"><a href="/user-detail?id=${getId(user)}&project=${getId(project)}">${escapeHtml(project.name)}</a></td><td>${escapeHtml(project.joinedRole || 'Project owner / client')}</td><td>${project.progress || 0}%</td></tr>`)), null);
    };
    async function showCreatedTasks(createdPage = 1) {
        const params = new URLSearchParams({ createdPage, ...(query.get('project') ? { project: query.get('project') } : {}) });
        const data = (await request('/users/' + getId(state.userDetail.user) + '/detail?' + params)).data;
        const pagination = data.createdPagination;
        openDialog('Tasks created by ' + data.user.name, latestTaskTable(data.createdTasks.map(task => ({ ...task, createdBy: { name: data.user.name } }))) +
            `<div class="toolbar pagination"><span class="muted">${pagination.total} tasks. Page ${pagination.page} of ${Math.max(1, pagination.pages)}</span><div class="actions">${button('Previous', 'profile-created-page', `data-page="${pagination.page - 1}" ${pagination.page <= 1 ? 'disabled' : ''}`)}${button('Next', 'profile-created-page', `data-page="${pagination.page + 1}" ${pagination.page >= pagination.pages ? 'disabled' : ''}`)}</div></div>`, null);
    }
    actions['profile-created-tasks'] = () => showCreatedTasks();
    actions['profile-created-page'] = target => showCreatedTasks(Number(target.dataset.page));
    actions['profile-payments'] = () => {
        if (!isAdmin()) return;
        const { payments, paymentBreakdown } = state.userDetail;
        openDialog('Payment history', panel('Confirmed payouts by project', table(['Project', 'Total paid', 'Payments'], paymentBreakdown.map(entry => `<tr><td>${escapeHtml(entry.projectName)}</td><td>${money(entry.totalAmount)}</td><td>${entry.count}</td></tr>`))) + '<div class="profile-sections">' + panel('Payment timeline', payments.map(payment => `<article class="payment-timeline-entry"><div><strong>${escapeHtml(payment.projectName)}</strong><p class="muted">${escapeHtml(payment.note || payment.role || 'Developer payout')}</p><time>${date(payment.date || payment.createdAt)}</time></div><div><strong>${money(payment.amount)}</strong>${badge(payment.status)}</div></article>`).join('')) + '</div>', null);
    };
    actions['calendar-month'] = async target => { state.calendarMonth = new Date(state.calendarMonth.getFullYear(), state.calendarMonth.getMonth() + Number(target.dataset.offset), 1); await loadTaskResults(); renderTasks(); };
    actions['calendar-today'] = async () => { state.calendarMonth = null; await loadTaskResults(); renderTasks(); };
    actions['archive-page'] = target => renderLegacyArchive(Number(target.dataset.page));
    actions['history-page'] = target => renderHistory(Number(target.dataset.page));
    actions['toggle-password'] = target => {
        const input = document.getElementById(target.dataset.input);
        const visible = input.type === 'password';
        input.type = visible ? 'text' : 'password';
        target.setAttribute('aria-pressed', String(visible));
        const label = (visible ? 'Hide ' : 'Show ') + target.dataset.label;
        target.setAttribute('aria-label', label);
        target.title = label;
        target.innerHTML = icon(visible ? 'eye-off' : 'eye');
    };
    actions['close-dialog'] = closeDialog;
    actions['toggle-navigation'] = () => {
        const open = document.getElementById('app-layout').classList.toggle('navigation-open');
        document.getElementById('sidebar-backdrop').hidden = !open;
        document.querySelector('[aria-controls="sidebar"]').setAttribute('aria-expanded', String(open));
        updateNavigationAccess();
        if (open) document.querySelector('#sidebar a')?.focus(); else document.querySelector('[aria-controls="sidebar"]')?.focus();
    };
    document.getElementById('sidebar-backdrop').addEventListener('click', actions['toggle-navigation']);
    actions.logout = async () => { await request('/auth/logout', 'POST'); localStorage.removeItem('token'); localStorage.removeItem('user'); location.assign('/login'); };
    actions['client-tab'] = target => {
        state.clientTab = target.dataset.tab;
        const url = new URL(location.href); url.searchParams.set('tab', state.clientTab); history.replaceState(null, '', url);
        drawClientProject(); document.getElementById('client-tab-' + state.clientTab)?.focus();
    };
    actions['project-tab'] = async target => {
        state.tab = target.dataset.tab; state.search = ''; state.status = ''; state.showAllPayments = false;
        const url = new URL(location.href); url.searchParams.set('tab', state.tab); history.replaceState(null, '', url);
        await renderProject(); document.getElementById('tab-' + state.tab)?.focus();
    };
    actions['archive-project'] = () => openDialog('Remove project from active work?', `<p>Tasks, files, receipts, payouts and history are preserved. An Admin can restore this project from the Archived filter.</p>${field('confirmation', 'Type the project name to confirm', '', { required: true })}`, async data => {
        if (data.confirmation !== state.project.name) throw new Error('The project name does not match');
        await request('/projects/' + getId(state.project), 'DELETE');
        await loadProject(); toast('Project archived. All records preserved.');
    }, 'Archive project');
    actions['restore-project'] = async () => { await request('/projects/' + getId(state.project) + '/restore', 'PUT', {}); await loadProject(); toast('Project restored'); };
    actions['refresh-project'] = loadProject;
    actions['task-view'] = async target => { state.taskView = target.dataset.view; state.status = ''; await loadTaskResults(); renderTasks(); };
    actions['new-task'] = () => editTask();
    actions['task-status-change'] = target => {
        const task = state.tasks.find(task => getId(task) === target.dataset.id);
        const transitions = { pending: ['in-progress', 'blocked'], 'in-progress': ['pending', 'blocked', 'review', ...(isManager() ? ['completed'] : [])], review: ['in-progress', 'blocked', ...(isManager() ? ['completed'] : [])], blocked: ['pending', 'in-progress'] };
        openDialog('Change task status', field('status', 'Move task to', '', { options: transitions[task.status] || [], required: true }), async data => {
            await request('/tasks/' + target.dataset.id + '/status', 'PUT', data); await refreshTasks(); toast('Task status updated');
        });
    };
    actions['log-time'] = target => openDialog('Log work time', `<div class="form-grid">${field('minutes', 'Time spent (minutes)', '', { type: 'number', min: 1, max: 1440, required: true })}${field('date', 'Work date', inputDate(new Date()), { type: 'date', required: true })}${field('description', 'What did you work on?', '', { type: 'textarea', full: true, maxlength: 500 })}</div>`, async data => {
        await request('/timelogs', 'POST', { task: target.dataset.id, duration: Math.round(Number(data.minutes) * 60), date: data.date, description: data.description }); await refreshTasks(); toast('Work time logged');
    }, 'Log time');
    actions['edit-task'] = target => editTask(state.tasks.find(task => getId(task) === target.dataset.id));
    actions['task-detail'] = async target => { const task = state.tasks.find(task => getId(task) === target.dataset.id); if (page === 'my-work') state.project = (await request('/projects/' + getId(task.project))).data; showTask(task); };
    actions['task-transition'] = async target => { await request('/tasks/' + target.dataset.id + '/' + target.dataset.transition, 'PUT', {}); closeDialog(); await refreshTasks(); toast('Task status updated'); };
    actions['task-reopen'] = async target => { await request('/tasks/' + target.dataset.id + '/reopen', 'PUT', {}); await refreshTasks(); toast('Task reopened'); };
    actions['archive-task'] = target => openDialog('Archive task?', '<p>The task will leave the active board. Its history and time logs are preserved.</p>', async () => { await request('/tasks/' + target.dataset.id, 'DELETE'); await refreshTasks(); toast('Task archived'); }, 'Archive task');
    actions['more-tasks'] = async () => {
        const response = await request(taskRequestPath(Math.floor(state.tasks.length / (state.taskView === 'calendar' ? 1000 : 100)) + 1));
        state.tasks.push(...response.data); renderTasks();
    };

    actions['edit-project'] = async () => {
        const [clients, payments] = await Promise.all([request('/projects/clients'), isAdmin() ? request('/payments/client/' + getId(state.project)) : Promise.resolve({ data: [] })]);
        state.clients = clients.data;
        state.paymentLocked = payments.data.length > 0;
        openDialog('Edit project', projectForm(state.project), async data => {
        data = scheduleInput(data);
        await request('/projects/' + getId(state.project), 'PUT', data); await loadProject(); toast('Project updated');
        });
        syncClientFields(dialog.querySelector('form'));
    };
    actions['edit-stage'] = target => {
        const stage = state.project.stages.find(stage => getId(stage) === target.dataset.stage);
        openDialog('Edit ' + stage.name, `<div class="form-grid">${field('status', 'Status', stage.status, { options: ['pending', 'in-progress', 'blocked', 'waiting-client'] })}${field('deadline', 'Deadline', inputDate(stage.deadline), { type: 'date' })}${field('summary', 'Stage summary', stage.summary, { type: 'textarea', full: true })}${field('figmaUrl', 'Figma URL', stage.figmaUrl, { type: 'url' })}${field('requirementDocUrl', 'Requirements URL', stage.requirementDocUrl, { type: 'url' })}${field('repoUrl', 'Repository URL', stage.repoUrl, { type: 'url' })}${field('liveUrl', 'Preview URL', stage.liveUrl, { type: 'url' })}${field('clientLiveUrl', 'Client preview URL', stage.clientLiveUrl, { type: 'url' })}${field('domainUrl', 'Domain URL', stage.domainUrl, { type: 'url' })}</div>`, async data => {
            await request('/projects/' + getId(state.project) + '/stages/' + getId(stage), 'PUT', { ...data, deadline: data.deadline || null }); await loadProject(); toast('Stage updated');
        });
    };
    actions['stage-workflow'] = async target => { await request('/projects/' + getId(state.project) + '/stages/' + target.dataset.stage + '/' + target.dataset.step, 'PUT', {}); await loadProject(); toast('Stage submitted for review'); };
    actions['stage-review'] = target => openDialog(target.dataset.step === 'admin-approve' ? 'Final stage approval' : 'Review stage', `<div class="form-grid">${field('status', 'Decision', 'approved', { options: ['approved', 'rejected'] })}${field('comment', 'Review comment', '', { type: 'textarea', full: true })}</div>`, async data => { await request('/projects/' + getId(state.project) + '/stages/' + target.dataset.stage + '/' + target.dataset.step, 'PUT', data); await loadProject(); toast('Review saved'); });
    actions['stage-visibility'] = async target => { const stage = state.project.stages.find(stage => getId(stage) === target.dataset.stage); await request('/projects/' + getId(state.project) + '/stages/' + getId(stage) + '/visibility', 'PUT', { clientVisible: !stage.clientVisible }); await loadProject(); toast('Client visibility updated'); };
    actions['stage-holder'] = target => openDialog('Change work owner', `<div class="form-grid">${field('holder', 'Work is waiting with', 'agency', { options: [{ value: 'agency', label: 'Project team' }, { value: 'client', label: 'Client' }, { value: 'testing', label: 'QA team' }, { value: 'review', label: 'Reviewer' }] })}${field('reason', 'Reason', '', { type: 'textarea', full: true, required: true })}</div>`, async data => { await request('/projects/' + getId(state.project) + '/stages/' + target.dataset.stage + '/holder', 'PUT', data); await loadProject(); toast('Work owner updated'); });
    actions['add-team'] = async () => {
        const users = (await request('/users')).data.filter(user => user.isActive && user.role !== 'client');
        openDialog('Add people to this project', `${field('teamRole', 'Discipline', 'Frontend Dev', { options: roles })}<p class="muted" style="margin-top:16px">Select one or more people. A discipline can have multiple team members.</p><div class="selection-list">${users.map(user => `<label><input type="checkbox" name="members" value="${getId(user)}" data-user-role="${escapeHtml(user.role)}">${person(user.name, user.email)}</label>`).join('')}</div>`, async (data, formData) => {
            const members = formData.getAll('members'); if (!members.length) throw new Error('Select at least one person');
            const team = [...state.project.team.map(member => ({ user: getId(member.user), role: member.role })), ...members.filter(userId => !state.project.team.some(member => getId(member.user) === userId && member.role === data.teamRole)).map(userId => ({ user: userId, role: data.teamRole }))];
            await request('/projects/' + getId(state.project), 'PUT', { team }); await loadProject(); toast('Project team updated');
        }, 'Add to project');
    };
    actions['client-access'] = async () => {
        const clients = (await request('/users')).data.filter(user => user.role === 'client' && user.isActive);
        if (!clients.length) { openDialog('Client access', '<p>Create an active client account in People before enabling project access.</p><a class="button" href="/users">Open People</a>', null); return; }
        const access = state.project.clientAccess || {};
        const selected = (access.users || []).map(getId);
        openDialog('Client project access', `<div class="form-grid">${field('enabled', 'Access status', String(!!access.enabled), { options: [{ value: 'true', label: 'Enabled' }, { value: 'false', label: 'Disabled' }] })}${field('clientName', 'Client contact name', access.clientName || state.project.client)}${field('clientEmail', 'Primary notification recipient', access.clientEmail || clients[0].email, { options: clients.map(client => ({ value: client.email, label: client.email })), full: true })}</div><p class="muted" style="margin-top:18px">Only selected client accounts can open this project. Internal financial and credential documents remain private.</p><div class="selection-list">${clients.map(client => `<label><input type="checkbox" name="clients" value="${getId(client)}" ${selected.includes(getId(client)) ? 'checked' : ''}>${person(client.name, client.email)}</label>`).join('')}</div>`, async (data, formData) => {
            const users = formData.getAll('clients'); const enabled = data.enabled === 'true';
            await request('/projects/' + getId(state.project), 'PUT', { clientAccess: { enabled, users, clientName: data.clientName, clientEmail: users.length ? data.clientEmail : '' } });
            await loadProject(); toast('Client account access updated');
        });
    };
    actions['copy-client-link'] = async () => {
        if (!state.project?.clientAccess?.enabled) throw new Error('Enable client access before sharing the portal link');
        const url = new URL('/client-portal?id=' + encodeURIComponent(getId(state.project)), location.origin).href;
        try {
            await navigator.clipboard.writeText(url);
            toast('Client portal link copied. The client must sign in with an invited account.');
        } catch {
            openDialog('Client portal link', `<p>Copy this link and send it to a client account invited to this project.</p>${field('portalLink', 'Portal URL', url, { full: true })}`, null);
        }
    };
    actions['remove-team'] = target => openDialog('Remove project membership?', '<p>Existing task assignments must be reassigned before removing a person from their discipline.</p>', async () => {
        await request('/projects/' + getId(state.project), 'PUT', { team: state.project.team.filter(member => !(getId(member.user) === target.dataset.id && member.role === target.dataset.role)).map(member => ({ user: getId(member.user), role: member.role })) }); await loadProject(); toast('Project membership removed');
    }, 'Remove membership');
    actions['new-meeting'] = () => editMeeting();
    actions['edit-meeting'] = target => editMeeting(state.meetings.find(meeting => getId(meeting) === target.dataset.id));
    actions['cancel-meeting'] = target => openDialog('Cancel meeting?', '<p>Attendees will receive a cancellation notification and calendar update. The meeting history is preserved.</p>', async () => { await request('/meetings/' + target.dataset.id, 'DELETE'); await renderProject(); toast('Meeting cancelled. Notifications queued.'); }, 'Cancel meeting');
    actions['new-asset'] = () => openDialog('Request an asset', `<div class="form-grid">${field('stageId', 'Stage', '', { options: state.project.stages.map(stage => ({ value: getId(stage), label: stage.name })), required: true })}${field('type', 'Asset type', 'content', { options: ['logo', 'content', 'brand-guide', 'api-keys', 'approval', 'other'] })}${field('label', 'What do you need?', '', { required: true, full: true })}${field('note', 'Instructions', '', { type: 'textarea', full: true })}</div>`, async data => { const stageId = data.stageId; delete data.stageId; await request('/projects/' + getId(state.project) + '/stages/' + stageId + '/asset-requests', 'POST', data); await loadProject(); toast('Asset requested. Client notification queued if configured.'); }, 'Create request');
    actions['upload-team-file'] = () => openDialog('Upload team file', `<div class="form-grid">${field('title', 'File title', '', { required: true, full: true })}${field('note', 'Short description', '', { type: 'textarea', full: true })}${isManager() ? `<div class="field full"><span>Visibility</span><label class="check-row"><input name="showToDevelopers" type="checkbox" checked> Show to project developers</label>${state.project.clientAccess?.enabled ? '<label class="check-row"><input name="shareWithClient" type="checkbox"> Also share with client</label>' : ''}<small>Project managers can always see every team file.</small></div>` : '<p class="muted">Your file will be visible to this project team.</p>'}<div class="field full"><label for="team-file">File *</label><input id="team-file" name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx" required><small>Maximum 10 MB. Shared files remain private to this project.</small></div></div>`, async (data, formData) => { if (isManager()) formData.set('visibility', data.shareWithClient ? 'client' : data.showToDevelopers ? 'team' : 'managers'); await request('/projects/' + getId(state.project) + '/team-assets', 'POST', formData); await renderProject(); toast('File uploaded'); }, 'Upload file');
    actions['delete-team-file'] = target => openDialog('Remove this file?', '<p>The file will no longer be available to project members.</p>', async () => { await request('/projects/' + getId(state.project) + '/team-assets/' + target.dataset.id, 'DELETE'); await renderProject(); toast('File removed'); }, 'Remove file');
    actions['publish-client-update'] = () => openDialog('Publish client update', field('message', 'What should the client know?', '', { type: 'textarea', full: true, required: true, maxlength: 1000 }), async data => { await request('/projects/' + getId(state.project) + '/client-updates', 'POST', data); await renderClientUpdates(document.getElementById('project-panel')); toast('Update published to client portal'); }, 'Publish update');
    actions['upload-asset'] = target => openDialog('Upload requested asset', '<div class="field"><label for="asset-file">Select a file (up to 10 MB)</label><input id="asset-file" name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx" required><small>Files are private and require project access to download.</small></div>', async (data, formData) => { await request('/projects/' + getId(state.project) + '/stages/' + target.dataset.stage + '/asset-requests/' + target.dataset.id, 'PUT', formData); await loadProject(); toast('Asset uploaded'); }, 'Upload');
    actions['review-asset'] = target => openDialog('Review asset', `<div class="form-grid">${field('status', 'Status', 'approved', { options: [{ value: 'received', label: 'Under review' }, { value: 'approved', label: 'Done (Approved)' }, { value: 'rejected', label: 'Re-upload needed' }, { value: 'pending', label: 'Pending' }] })}${field('note', 'Review note (emailed to client)', '', { type: 'textarea', full: true })}</div>`, async data => { await request('/projects/' + getId(state.project) + '/stages/' + target.dataset.stage + '/asset-requests/' + target.dataset.id, 'PUT', data); await loadProject(); toast('Asset review saved & email queued'); });
    actions['all-payments'] = async () => { state.showAllPayments = !state.showAllPayments; await renderProject(); };
    actions['generate-schedule'] = () => openDialog('Generate payment schedule', `<div class="form-grid">${financialConfig(state.project)}</div><p class="muted" style="margin-top:18px">The agreed price is ${money(state.project.totalAmount)}. Existing financial records are never replaced.</p>`, async data => { await request('/payments/client/generate/' + getId(state.project), 'POST', scheduleInput(data)); await loadProject(); toast('Payment schedule generated'); }, 'Generate schedule');
    actions['new-payment'] = () => {
        const client = state.tab === 'client-pay';
        const pending = state.payments.filter(payment => payment.status === 'pending');
        const recipient = client ? pending.length
            ? field('paymentId', 'Unpaid milestone', '', { options: pending.map(payment => ({ value: getId(payment), label: `${payment.displayLabel || payment.label} · ${money(payment.amount)}` })), placeholder: 'Select a milestone', required: true })
            : field('label', 'Receipt label', 'Other', { options: ['Advance Payment', 'Final Payment', 'Other'] })
            : field('developer', 'Developer', '', { options: [...new Map(state.project.team.map(member => [getId(member.user), { value: getId(member.user), label: member.user?.name || member.name }])).values()], required: true, placeholder: 'Select a person' });
        openDialog(client ? 'Record client receipt' : 'Record developer payout', `<div class="form-grid">${recipient}${field('amount', 'Amount (INR)', '', { type: 'number', min: 0.01, required: true, help: client && pending.length ? 'Record the full selected milestone; do not create a duplicate receipt.' : '' })}${field('date', 'Payment date', inputDate(new Date()), { type: 'date', required: true })}${field('note', 'Reference or note', '', { type: 'textarea', full: true, maxlength: 500 })}</div>`, async data => {
            await request(client ? '/payments/client' : '/payments/developer', 'POST', { ...data, amount: Number(data.amount), project: getId(state.project) }); await renderProject(); toast('Payment recorded');
        }, 'Record payment');
    };
    actions['financial-audit'] = async () => {
        const events = (await request('/notifications/financial-audit/' + getId(state.project))).data;
        openDialog('Financial audit history', events.length ? events.map(event => `<details class="stage-row"><summary><span><strong>${escapeHtml(event.kind.replace(/-/g, ' '))}</strong><small style="display:block">${escapeHtml(event.actor?.name || 'Admin')} · ${dateTime(event.createdAt)}</small></span>${icon('arrow')}</summary><div class="panel-body"><p>${escapeHtml(event.reason || 'No reason recorded')}</p><h3>Before</h3>${documentContent(JSON.stringify(event.before || null, null, 2))}<h3 style="margin-top:20px">After</h3>${documentContent(JSON.stringify(event.after || null, null, 2))}</div></details>`).join('') : '<p class="muted">No financial events have been recorded for this project yet.</p>', null);
    };
    actions['payment-status'] = target => {
        const client = state.tab === 'client-pay'; const payment = state.payments.find(payment => getId(payment) === target.dataset.id);
        openDialog('Update payment status', `<div class="form-grid">${field('status', 'Status', payment.status, { options: client ? ['pending', 'received', 'cancelled'] : ['pending', 'paid', 'cancelled'] })}${field('date', 'Payment date', inputDate(payment.date || new Date()), { type: 'date' })}${client && payment.status === 'pending' ? field('dueDate', 'Milestone due date', inputDate(payment.dueDate), { type: 'date', help: 'Correct the agreed due date; the original value stays in audit history.' }) : ''}${field('note', 'Reason or reference', payment.note, { type: 'textarea', full: true, required: true, maxlength: 500 })}</div>`, async data => { if (!data.dueDate) delete data.dueDate; await request('/payments/' + (client ? 'client' : 'developer') + '/' + getId(payment), 'PUT', data); await renderProject(); toast('Payment status updated'); });
    };

    actions['new-user'] = () => openDialog('Add person', userForm(), async data => { data.skills = skillsFromInput(data.skills); const result = await request('/users', 'POST', data); await renderUsers(); setTimeout(() => openDialog('Account created', `<p>The password-setup email is queued for <strong>${escapeHtml(result.data.email)}</strong>.</p><p>If you deliver the temporary credential directly, share it privately. It expires in 48 hours and is shown only now.</p>${field('temporaryPassword', 'Temporary password', result.onboarding.temporaryPassword, { autocomplete: 'off' })}<p class="muted">The user must change it before accessing workspace data.</p>`, null), 0); }, 'Create account');
    actions['edit-user'] = () => openDialog('Edit person', userForm(state.userDetail.user), async data => { data.skills = skillsFromInput(data.skills); data.isActive = data.isActive === 'true'; await request('/users/' + getId(state.userDetail.user), 'PUT', data); await renderUserDetail(); toast('Account updated'); });
    actions['edit-lead'] = () => openDialog('Edit lead', leadForm(state.lead), async data => { delete data.leadSource; await request('/leads/' + getId(state.lead), 'PUT', data); await renderLeadDetail(); toast('Lead updated'); });
    actions['convert-lead'] = () => openDialog('Convert lead to project', `<div class="form-grid">${field('projectName', 'Project name', state.lead.company + ' project', { required: true, full: true })}${field('totalAmount', 'Quoted project price (INR)', state.lead.budget || 0, { type: 'number', min: 0 })}${field('dueDate', 'Target delivery', '', { type: 'date', required: true })}${field('priority', 'Priority', 'medium', { options: ['low', 'medium', 'high', 'critical'] })}</div><p class="muted" style="margin-top:16px">This creates one linked project. Retrying conversion opens the same project.</p>`, async data => { const result = await request('/leads/' + getId(state.lead) + '/convert-to-project', 'POST', data); location.assign('/project-detail?id=' + getId(result.data.project)); }, 'Convert to project');
    actions['lead-upload'] = () => openDialog('Upload lead documents', '<div class="field"><label for="lead-documents">Images, PDF, DOC, DOCX, or TXT (up to 5 MB each)</label><input type="file" id="lead-documents" name="documents" accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.txt" multiple required></div>', async (data, formData) => { await request('/leads/' + getId(state.lead) + '/upload', 'POST', formData); await renderLeadDetail(); toast('Documents uploaded'); }, 'Upload');
    actions['lead-doc-preview'] = target => openLeadDocViewer(target.dataset.id);
    actions['close-file-viewer'] = () => fileViewer.close();
    actions['viewer-prev'] = () => stepLeadDocViewer(-1);
    actions['viewer-next'] = () => stepLeadDocViewer(1);
    actions['viewer-zoom-in'] = () => { viewerState.zoom = Math.min(3, +(viewerState.zoom + 0.25).toFixed(2)); applyViewerZoom(); };
    actions['viewer-zoom-out'] = () => { viewerState.zoom = Math.max(0.25, +(viewerState.zoom - 0.25).toFixed(2)); applyViewerZoom(); };
    const openEditLeadDoc = docId => {
        const attachment = (state.lead?.attachments || []).find(item => getId(item) === docId);
        if (!attachment) return;
        const wasViewerOpen = fileViewer.open;
        if (wasViewerOpen) fileViewer.close();
        openDialog('Edit document', `<div class="form-grid">${field('originalName', 'Document name', attachment.originalName || attachment.filename || '', { required: true, full: true })}<div class="field full"><label for="lead-doc-replace">Replace file (optional)</label><input type="file" id="lead-doc-replace" name="document" accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.txt"><small>Leave empty to only rename. Images, PDF, DOC, DOCX, or TXT up to 5 MB.</small></div></div>`, async (data, formData) => {
            if (!formData.get('document')?.size) formData.delete('document');
            await request('/leads/' + getId(state.lead) + '/documents/' + encodeURIComponent(docId), 'PUT', formData);
            await renderLeadDetail();
            toast('Document updated');
            if (wasViewerOpen) openLeadDocViewer(docId);
        }, 'Save changes');
    };
    actions['viewer-edit'] = () => openEditLeadDoc(viewerState.docId);
    actions['edit-lead-doc'] = target => openEditLeadDoc(target.dataset.id);
    actions['delete-lead-doc'] = target => {
        const docId = target.dataset.id;
        const attachment = (state.lead?.attachments || []).find(item => getId(item) === docId);
        openDialog('Delete document?', `<p>Remove <strong>${escapeHtml(attachment?.originalName || attachment?.filename || 'this document')}</strong> from this lead? This cannot be undone.</p>`, async () => {
            await request('/leads/' + getId(state.lead) + '/documents/' + encodeURIComponent(docId), 'DELETE');
            await renderLeadDetail();
            toast('Document deleted');
        }, 'Delete');
    };
    actions['new-document'] = () => openDialog('Create document', `<div class="form-grid">${field('title', 'Document title', '', { required: true, full: true })}${field('type', 'Document type', 'requirement', { options: isAdmin() ? ['requirement', 'quotation', 'agreement', 'design-brief', 'handover'] : ['requirement', 'design-brief'] })}${field('content', 'Content', '', { type: 'textarea', required: true, full: true, maxlength: 20000 })}</div>`, async data => { await request('/documents', 'POST', { ...data, project: state.documentProject }); await loadDocuments(state.documentProject); toast('Draft document created'); }, 'Create draft');
    actions['document-detail'] = target => { const document = state.documents.find(document => getId(document) === target.dataset.id); openDialog(document.title, `<div class="inline" style="margin-bottom:20px">${badge(document.status)}<span class="muted">${escapeHtml(document.type)}</span></div>${documentContent(document.content)}`, null); };
    actions['approve-document'] = target => openDialog('Approve document?', '<p>Confirm that the content is accurate and ready to share. Editing it again resets approval.</p>', async () => { await request('/documents/' + target.dataset.id + '/approve', 'PUT', {}); await loadDocuments(state.documentProject); toast('Document approved'); }, 'Approve');
    actions['share-document'] = target => openDialog('Share with client?', '<p>The approved document becomes visible to the bound client account. An email notification is queued.</p>', async () => { await request('/generator/documents/' + target.dataset.id + '/send-to-client', 'PUT', {}); await loadDocuments(state.documentProject); toast('Document shared. Notification queued.'); }, 'Share document');
    actions['new-client-request'] = () => openDialog('New project request', `<div class="form-grid">${field('phase', 'Stage', 'Requirement', { options: ['Requirement', 'Design', 'Frontend', 'Backend', 'QA', 'Hosting', 'Delivery'] })}${field('description', 'What do you need?', '', { type: 'textarea', required: true, full: true })}</div>`, async data => { await request('/client-tasks/' + getId(state.project), 'POST', data); await loadProject(); toast('Request submitted'); }, 'Submit request');
    actions['client-request-status'] = async target => { await request('/client-tasks/' + target.dataset.id + '/' + target.dataset.step, 'PUT', {}); await loadProject(); toast('Request updated'); };
    actions['projects-page'] = target => loadProjectsPage(Number(target.dataset.page));
    actions['users-page'] = target => renderUsers(Number(target.dataset.page));
    actions['leads-page'] = target => renderLeadsPage(Number(target.dataset.page));
    actions['mail-page'] = target => renderEmailDelivery(Number(target.dataset.page));
    actions['refresh-mail'] = () => renderEmailDelivery(state.mailPage || 1);
    actions['retry-mail'] = async target => { await request('/notifications/mail/' + target.dataset.id + '/retry', 'POST', {}); await renderEmailDelivery(state.mailPage || 1); toast('Notification queued for another delivery attempt'); };

    document.addEventListener('submit', async event => {
        const form = event.target.closest('[data-form]'); if (!form) return;
        event.preventDefault(); const submit = form.querySelector('[type="submit"]'); const error = form.querySelector('.form-error');
        const originalText = submit.textContent;
        const pendingLabels = { login: 'Signing in…', 'forgot-password': 'Sending link…', 'reset-password': 'Resetting…', 'history-search': 'Searching…', password: 'Updating…' };
        submit.textContent = pendingLabels[form.dataset.form] || 'Saving…';
        submit.setAttribute('aria-busy', 'true');
        submit.disabled = true; if (error) error.hidden = true;
        const data = Object.fromEntries(new FormData(form));
        try {
            if (form.dataset.form === 'login') {
                const result = await request('/auth/login', 'POST', data); localStorage.removeItem('token'); localStorage.removeItem('user');
                if (result.data.mustChangePassword) { location.assign('/profile'); return; }
                const next = query.get('next'); location.assign(next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/projects');
            }
            if (form.dataset.form === 'forgot-password') {
                const result = await request('/auth/forgot-password', 'POST', data);
                form.innerHTML = `<h2>Check your email</h2><p>${escapeHtml(result.message)}</p><a class="button" href="/login">Back to sign in</a>`;
            }
            if (form.dataset.form === 'reset-password') {
                if (data.newPassword !== data.confirmPassword) throw new Error('The passwords do not match');
                await request('/auth/reset-password', 'POST', { token: query.get('token'), newPassword: data.newPassword });
                const next = query.get('next');
                location.assign('/login?reset=success' + (next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? '&next=' + encodeURIComponent(next) : ''));
            }
            if (form.dataset.form === 'history-search') { state.historySearch = data.search; await renderHistory(); }
            if (form.dataset.form === 'create-project') { const result = await request('/projects', 'POST', scheduleInput(data)); location.assign('/project-detail?id=' + getId(result.data) + '&clientInvite=queued'); }
            if (form.dataset.form === 'profile') { if (typeof data.skills === 'string') data.skills = skillsFromInput(data.skills); await request('/auth/updatedetails', 'PUT', data); state.user = (await request('/auth/me')).data; navigation(); await renderProfile(); toast('Profile updated'); }
            if (form.dataset.form === 'password') { if (data.confirmPassword !== undefined && data.newPassword !== data.confirmPassword) throw new Error('The passwords do not match'); await request('/auth/updatepassword', 'PUT', { currentPassword: data.currentPassword, newPassword: data.newPassword }); form.reset(); if (state.user.mustChangePassword) { location.assign('/projects'); return; } toast('Password updated. Other sessions have been signed out.'); }
            if (form.dataset.form === 'create-lead') { const result = await request('/leads', 'POST', { ...data, budget: Number(data.budget || 0) }); location.assign('/lead-detail?id=' + getId(result.data)); }
        } catch (failure) { if (error) { error.textContent = failure.message; error.hidden = false; } else toast(failure.message); }
        finally { submit.disabled = false; submit.textContent = originalText; submit.removeAttribute('aria-busy'); }
    });

    document.addEventListener('keydown', event => {
        if (fileViewer.open && !dialog.open) {
            if (event.key === 'ArrowLeft') { event.preventDefault(); stepLeadDocViewer(-1); return; }
            if (event.key === 'ArrowRight') { event.preventDefault(); stepLeadDocViewer(1); return; }
        }
        if (event.key === 'Escape' && document.getElementById('app-layout').classList.contains('navigation-open')) actions['toggle-navigation']();
        if (event.key === 'Tab' && mobileNavigation.matches && !dialog.open && document.getElementById('app-layout').classList.contains('navigation-open')) {
            const focusable = [...document.querySelectorAll('#sidebar a, #sidebar button')];
            if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable.at(-1).focus(); }
            else if (!event.shiftKey && document.activeElement === focusable.at(-1)) { event.preventDefault(); focusable[0].focus(); }
        }
        if (!event.target.matches('[role="tab"]') || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const tabs = [...document.querySelectorAll('[role="tab"]')];
        const current = tabs.indexOf(event.target);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        event.preventDefault(); tabs[next].click();
    });

    document.addEventListener('toggle', event => {
        const details = event.target;
        if (!details.matches?.('.stage-row[data-stage-id]')) return;
        if (!(state.openStages instanceof Set)) state.openStages = new Set();
        if (details.open) state.openStages.add(details.dataset.stageId);
        else state.openStages.delete(details.dataset.stageId);
    }, true);

    document.addEventListener('change', event => {
        if (event.target.dataset.checklist) {
            const checkbox = event.target; checkbox.disabled = true;
            if (!(state.openStages instanceof Set)) state.openStages = new Set();
            state.openStages.add(checkbox.dataset.stage);
            request('/projects/' + getId(state.project) + '/stages/' + checkbox.dataset.stage + '/items/' + checkbox.dataset.item, 'PUT', { done: checkbox.checked }).then(loadProject).catch(failure => { checkbox.checked = !checkbox.checked; toast(failure.message); }).finally(() => { checkbox.disabled = false; });
        }
        if (event.target.id === 'project-status') { state.status = event.target.value; loadProjectsPage(1).catch(failure => toast(failure.message)); }
        if (event.target.id === 'task-status') { state.status = event.target.value; renderTasks(); }
        if (event.target.id === 'user-role') { state.status = event.target.value; renderUsers(1).catch(failure => toast(failure.message)); }
        if (event.target.id === 'lead-status') { state.status = event.target.value; renderLeadsPage(1).catch(failure => toast(failure.message)); }
        if (event.target.id === 'document-project') loadDocuments(event.target.value).catch(failure => toast(failure.message));
        if (event.target.id === 'field-paymentId') {
            const payment = state.payments.find(payment => getId(payment) === event.target.value);
            if (payment) document.getElementById('field-amount').value = payment.amount;
        }
        if (event.target.id === 'field-teamRole') document.querySelectorAll('[data-user-role]').forEach(checkbox => {
            checkbox.disabled = event.target.value === 'Project Manager' && !['admin', 'subadmin'].includes(checkbox.dataset.userRole);
            if (checkbox.disabled) checkbox.checked = false;
        });
        if (event.target.id === 'field-role' && dialog.querySelector('#field-assignee')) {
            const selfOnly = state.user.role === 'developer';
            dialog.querySelector('#field-assignee').innerHTML = options((state.project?.team || []).filter(member => (member.role === 'QA' ? 'QA Engineer' : member.role) === event.target.value && (!selfOnly || getId(member.user) === getId(state.user))).map(member => ({ value: getId(member.user), label: member.user?.name || member.name })), selfOnly ? getId(state.user) : '', selfOnly ? undefined : 'Unassigned');
        }
    });
    let draggingTaskId = null;
    let boardSaving = false;
    document.addEventListener('dragstart', event => {
        const card = event.target.closest('.task-card');
        if (!card || boardSaving) { event.preventDefault(); return; }
        draggingTaskId = card.dataset.id;
        event.dataTransfer.setData('text/plain', draggingTaskId);
        event.dataTransfer.effectAllowed = 'move';
        card.classList.add('dragging');
    });
    document.addEventListener('dragover', event => {
        const column = event.target.closest('[data-drop-status]');
        if (!column || !draggingTaskId || boardSaving) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        document.querySelectorAll('.drop-target').forEach(element => element.classList.remove('drop-target'));
        column.classList.add('drop-target');
    });
    document.addEventListener('dragend', () => {
        draggingTaskId = null;
        document.querySelectorAll('.dragging, .drop-target').forEach(element => element.classList.remove('dragging', 'drop-target'));
    });
    document.addEventListener('drop', async event => {
        const column = event.target.closest('[data-drop-status]');
        const taskId = draggingTaskId;
        if (!column || !taskId || boardSaving) return;
        event.preventDefault();
        const task = state.tasks.find(task => getId(task) === taskId);
        draggingTaskId = null;
        document.querySelectorAll('.dragging, .drop-target').forEach(element => element.classList.remove('dragging', 'drop-target'));
        if (!task || task.status === column.dataset.dropStatus) return;
        boardSaving = true;
        column.setAttribute('aria-busy', 'true');
        try {
            await request('/tasks/' + taskId + '/status', 'PUT', { status: column.dataset.dropStatus });
            await refreshTasks();
            toast('Task moved to ' + labels[column.dataset.dropStatus]);
        } catch (failure) { toast(failure.message); }
        finally { boardSaving = false; column.removeAttribute('aria-busy'); }
    });

    document.addEventListener('input', event => {
        if (event.target.name === 'skills') {
            const input = event.target;
            if (/\s{2,}$/.test(input.value)) input.value = skillsFromInput(input.value).join(', ') + ', ';
            const preview = input.closest('.field')?.nextElementSibling;
            if (preview?.classList.contains('skill-chip-preview')) preview.innerHTML = skillsFromInput(input.value).map(skill => `<span class="skill-chip">${escapeHtml(skill)}</span>`).join('');
            return;
        }
        if (!['project-search', 'task-search', 'user-search', 'lead-search'].includes(event.target.id)) return;
        const inputId = event.target.id; const cursor = event.target.selectionStart;
        state.search = event.target.value;
        if (inputId === 'project-search') renderProjects(); else if (inputId === 'user-search') drawUsers(); else if (inputId === 'lead-search') drawLeads(); else renderTasks();
        const input = document.getElementById(inputId); input.focus(); input.setSelectionRange(cursor, cursor);
    });
    document.addEventListener('change', event => {
        if (event.target.name === 'clientId') syncClientFields(event.target.form);
        if (event.target.id === 'task-person') {
            state.taskPerson = event.target.value;
            (page === 'my-work' ? renderMyWork() : loadTaskResults().then(() => renderTasks())).catch(error => toast(error.message));
        }
        if (event.target.id === 'task-person-mode') {
            state.taskPersonMode = event.target.value;
            (page === 'my-work' ? renderMyWork() : loadTaskResults().then(() => renderTasks())).catch(error => toast(error.message));
        }
    });

    async function bootstrap() {
        if (page === 'login') { renderLogin(); return; }
        if (['forgot-password', 'reset-password'].includes(page)) { renderAccountRecovery(); return; }
        state.user = (await request('/auth/me')).data;
        navigation();
        if (state.user.mustChangePassword) { await renderProfile(); return; }
        document.title = 'Kinnovance · ' + ({ 'my-work': 'My work', 'project-detail': 'Project', projects: 'Projects', users: 'People', profile: 'Your profile', audit: 'Audit' }[page] || 'Workspace');
        if (page === 'projects') await loadProjectsPage(1);
        else if (page === 'project-detail' || page === 'client-portal' || page === 'client-panel') await loadProject();
        else if (page === 'my-work') await renderMyWork();
        else if (page === 'dashboard') await renderDashboard();
        else if (page === 'audit') await renderHistory();
        else if (page === 'legacy-archive') await renderLegacyArchive();
        else if (page === 'add-project') await renderProjectForm();
        else if (page === 'profile') await renderProfile();
        else if (page === 'users') await renderUsers();
        else if (page === 'user-detail') await renderUserDetail();
        else if (['leads', 'lead-detail', 'create-lead'].includes(page)) await renderLeadsPage();
        else if (['documents', 'document-center'].includes(page)) await renderDocuments();
        else if (page === 'email-delivery') await renderEmailDelivery();
        else if (page === 'guide') renderGuide();
        else throw new Error('This workspace page is not available');
    }

    bootstrap().catch(failure => { main.innerHTML = heading('Unable to load this page') + `<div class="notice error" role="alert">${escapeHtml(failure.message)}</div><a class="button" href="/projects">Back to projects</a>`; });
})();
