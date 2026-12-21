const { enqueue } = require('./mailQueue');
const { publicOrigin, projectUrl, safeUrl } = require('../config/publicUrl');
const { businessDate } = require('./businessDate');

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

const formatDate = value => {
    if (!value || Number.isNaN(new Date(value).getTime())) return 'Not set';
    return new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata'
    }).format(new Date(value));
};

const notification = (to, name, title, message, details = {}, link = publicOrigin(), options = {}) => {
    const url = safeUrl(link) || publicOrigin();
    const entries = Object.entries(details).filter(([, value]) => value !== undefined && value !== null && value !== '');
    const rows = entries.map(([label, value]) => '<tr><th style="padding:10px;text-align:left;vertical-align:top;color:#64748b;font-weight:500">' +
        escapeHtml(label) + '</th><td style="padding:10px;color:#172b4d">' + escapeHtml(value) + '</td></tr>').join('');
    const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
        '<body style="margin:0;background:#f4f5f7;font:15px/1.6 Arial,sans-serif;color:#172b4d">' +
        '<main style="max-width:600px;margin:24px auto;background:#fff;border:1px solid #dfe1e6;border-radius:8px;overflow:hidden">' +
        '<header style="padding:24px 32px;border-bottom:1px solid #dfe1e6"><strong style="color:#0c66e4">KINNOVANCE</strong></header>' +
        '<section style="padding:24px 32px"><h1 style="font-size:22px;line-height:1.3;margin:0 0 20px">' + escapeHtml(title) + '</h1>' +
        '<p>Hi ' + escapeHtml(name || 'there') + ',</p><p style="white-space:pre-wrap">' + escapeHtml(message) + '</p>' +
        (rows ? '<table style="width:100%;border-collapse:collapse;background:#f7f8f9;margin:20px 0">' + rows + '</table>' : '') +
        '<p><a style="display:inline-block;padding:10px 18px;border-radius:4px;background:#0c66e4;color:#fff;text-decoration:none" href="' +
        escapeHtml(url) + '">' + escapeHtml(options.linkText || 'View project') + '</a></p>' +
        '</section><footer style="padding:18px 32px;border-top:1px solid #dfe1e6;color:#626f86;font-size:12px">' +
        'Kinnovance Projects · Times shown in ' + escapeHtml(process.env.APP_TIMEZONE || 'Asia/Kolkata') +
        '. Contact your project manager if you need help.</footer></main></body></html>';
    const text = [title, 'Hi ' + (name || 'there') + ',', message,
        ...entries.map(([label, value]) => label + ': ' + value), url,
        'Timezone: ' + (process.env.APP_TIMEZONE || 'Asia/Kolkata')].join('\n\n');
    return enqueue({ to, subject: String(options.subject || title).replace(/[\r\n]/g, ' ').slice(0, 200), html, text,
        ...(options.eventKey ? { eventKey: options.eventKey } : {}),
        ...(options.icalEvent ? { icalEvent: options.icalEvent } : {}),
        ...(options.expiresAt ? { expiresAt: options.expiresAt } : {}) }, options.session);
};

const sendTaskAssignedEmail = (email, name, task, options = {}) => notification(email, name, 'Task assigned: ' + task.title,
    'A task has been assigned to you. Review the requirements and update its status as work progresses.', {
        Task: task.title, Project: task.projectName, Role: task.role, Priority: task.priority,
        Deadline: formatDate(task.deadline), Stage: task.stageName, Description: task.description
    }, projectUrl(task.project || task.projectId), { ...options, linkText: 'View task' });

const sendDocumentSharedEmail = (email, name, document) => notification(email, name, 'Document shared: ' + (document.title || document.name || 'Project document'),
    'A document has been shared with you. Sign in to review it.', {
        Document: document.title || document.name, Project: document.projectName, Type: document.type, Message: document.message
    }, document.project ? projectUrl(document.project) : publicOrigin() + '/documents', { linkText: 'View document' });

const sendNotificationEmail = (email, name, data) => notification(email, name, data.title || 'Project notification',
    data.message || '', data.details || {}, data.link || publicOrigin(), { subject: data.subject, linkText: data.linkText, expiresAt: data.expiresAt, session: data.session, eventKey: data.eventKey });

const sendProjectCreatedEmail = (email, name, project) => notification(email, name, 'Project created: ' + project.name,
    'Your project workspace is ready. Sign in with your project account to follow progress and collaborate.', {
        Project: project.name, Type: project.type, Deadline: formatDate(project.dueDate), Description: project.description
    }, projectUrl(project.id || project._id, true));

const sendClientTaskEmail = (email, name, direction, task, project) => notification(email, name,
    direction === 'admin-to-client' ? 'Your input is needed: ' + project.name : 'Client request: ' + project.name,
    direction === 'admin-to-client' ? 'The project team needs your input to continue.' : 'A new client request needs your attention.',
    { Project: project.name, Stage: task.phase, Request: task.description, From: task.adminName || task.assignedByName },
    projectUrl(project.id || project._id, direction === 'admin-to-client'));

const sendStageCompletionEmail = (email, name, stage, project, options = {}) => notification(email, name, 'Stage completed: ' + stage.name,
    'A project stage has been reviewed and approved.', { Project: project.name, Stage: stage.name, Summary: stage.summary },
    projectUrl(project.id || project._id, true), options);

const sendPaymentOverdueEmail = (email, name, payment, project) => notification(email, name, 'Project payment reminder',
    'A payment milestone needs attention. Please contact your project manager for the invoice and payment details.',
    { Project: project.name, Milestone: payment.label, 'Due date': formatDate(payment.dueDate) }, projectUrl(project.id || project._id, true),
    { eventKey: payment.eventKey || (payment._id ? 'payment-reminder:' + payment._id + ':' + businessDate() : undefined) });

const icalText = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
const icalDate = value => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

const foldCalendarLine = line => {
    const chunks = [];
    let chunk = '';
    for (const character of line) {
        if (Buffer.byteLength(chunk + character, 'utf8') > 74) {
            chunks.push(chunk);
            chunk = ' ';
        }
        chunk += character;
    }
    chunks.push(chunk);
    return chunks.join('\r\n');
};

const meetingCalendar = (meeting, email) => {
    if (!meeting._id || !meeting.scheduledAt || Number.isNaN(new Date(meeting.scheduledAt).getTime())) return undefined;
    const cancelled = meeting.status === 'cancelled';
    const method = cancelled ? 'CANCEL' : 'REQUEST';
    const organizer = process.env.FROM_EMAIL || process.env.SMTP_USER || process.env.SMTP_EMAIL || process.env.EMAIL_USER || 'calendar@' + new URL(publicOrigin()).hostname;
    if (!/^[^\s@<>\r\n,;]+@[^\s@<>\r\n,;]+\.[^\s@<>\r\n,;]+$/.test(email) || /[\r\n]/.test(organizer)) return undefined;
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kinnovance//Projects//EN', 'METHOD:' + method, 'BEGIN:VEVENT',
        'UID:' + meeting._id + '@' + new URL(publicOrigin()).hostname,
        'DTSTAMP:' + icalDate(meeting.updatedAt || new Date()),
        'SEQUENCE:' + Number(meeting.calendarSequence || 0),
        'ORGANIZER:mailto:' + organizer,
        'ATTENDEE;RSVP=TRUE:mailto:' + email,
        'DTSTART:' + icalDate(meeting.scheduledAt),
        'DTEND:' + icalDate(new Date(new Date(meeting.scheduledAt).getTime() + Number(meeting.duration || 30) * 60000)),
        'SUMMARY:' + icalText(meeting.title), 'DESCRIPTION:' + icalText(meeting.agenda),
        'URL:' + projectUrl(meeting.project), 'STATUS:' + (cancelled ? 'CANCELLED' : 'CONFIRMED'),
        'END:VEVENT', 'END:VCALENDAR'];
    return { method, content: lines.map(foldCalendarLine).join('\r\n') + '\r\n' };
};

const sendMeetingScheduledEmail = (email, name, meeting, isUpdate = false) => {
    const cancelled = meeting.status === 'cancelled';
    const title = cancelled ? 'Meeting cancelled' : isUpdate ? 'Meeting updated' : 'Meeting scheduled';
    const client = meeting.recipientRole === 'client';
    const link = projectUrl(meeting.project, client);
    return notification(email, name, title + ': ' + meeting.title,
        cancelled ? 'This meeting has been cancelled. Your calendar invitation is attached.' :
            'Please review the meeting details. A calendar invitation is attached.', {
            Meeting: meeting.title, Project: meeting.projectName, When: formatDate(meeting.scheduledAt),
            Duration: String(meeting.duration || 30) + ' minutes', Agenda: meeting.agenda,
            'Join link': cancelled ? undefined : safeUrl(meeting.meetingLink) || undefined
        }, link, {
            icalEvent: meetingCalendar(meeting, email),
            eventKey: meeting._id && meeting.updatedAt
                ? 'meeting:' + meeting._id + ':' + new Date(meeting.updatedAt).toISOString() + ':' + email.toLowerCase() + ':' + meeting.status
                : undefined
        });
};

const sendAssetRequestEmail = (email, name, asset, stage, project, options = {}) => notification(email, name, 'Asset requested: ' + asset.label,
    'Please provide the requested asset so the project team can continue.', {
        Project: project.name, Stage: stage.name, Asset: asset.label, Type: asset.type, Instructions: asset.description || asset.note
    }, projectUrl(project.id || project._id, true), options);

module.exports = { sendTaskAssignedEmail, sendDocumentSharedEmail, sendNotificationEmail, sendProjectCreatedEmail,
    sendClientTaskEmail, sendStageCompletionEmail, sendPaymentOverdueEmail, sendMeetingScheduledEmail, sendAssetRequestEmail };
