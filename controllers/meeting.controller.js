const Meeting = require('../models/Meeting.model');
const Project = require('../models/Project.model');
const { Activity } = require('../models/Activity.model');
const { sendMeetingScheduledEmail } = require('../services/emailService');
const { projectScope, pick, fail } = require('../services/accessPolicy');
const { safeUrl } = require('../config/publicUrl');
const meetingView = (meeting, user) => user.role === 'client'
    ? pick(meeting.toObject(), ['_id', 'project', 'projectName', 'title', 'type', 'meetingLink', 'scheduledAt', 'duration', 'agenda', 'stage', 'status'])
    : meeting;

const handle = action => async (req, res, next) => {
    try { await action(req, res); } catch (error) { next(error); }
};

const validateMeeting = data => {
    if (data.meetingLink && !safeUrl(data.meetingLink)) fail(400, 'Meeting links must use HTTP or HTTPS');
    if (data.scheduledAt !== undefined && Number.isNaN(new Date(data.scheduledAt).getTime())) fail(400, 'A valid meeting date is required');
    if (data.duration !== undefined && (!Number.isInteger(Number(data.duration)) || Number(data.duration) < 5 || Number(data.duration) > 1440)) {
        fail(400, 'Meeting duration must be between 5 and 1440 minutes');
    }
    if (data.attendees !== undefined) {
        if (!Array.isArray(data.attendees) || data.attendees.length > 50) fail(400, 'A meeting can have up to 50 attendees');
        data.attendees = data.attendees.map(attendee => {
            if (attendee.email && !/^[^\s@<>\r\n,;]+@[^\s@<>\r\n,;]+\.[^\s@<>\r\n,;]+$/.test(attendee.email)) fail(400, 'An attendee email address is invalid');
            return pick(attendee, ['name', 'email', 'role']);
        });
    }
    if (data.recurring?.enabled) fail(400, 'Create individual meetings until recurring scheduling is available');
    return data;
};

const notifyAttendees = async (meeting, removedAttendees = []) => {
    const data = meeting.toObject();
    const recipients = new Map();
    for (const attendee of meeting.attendees || []) {
        if (attendee.email?.trim()) recipients.set(attendee.email.trim().toLowerCase(), attendee);
    }
    const results = await Promise.allSettled([
        ...[...recipients.values()].map(attendee => sendMeetingScheduledEmail(attendee.email.trim(), attendee.name || 'Attendee',
            { ...data, recipientRole: attendee.role }, !!meeting.wasUpdated)),
        ...removedAttendees.filter(attendee => attendee.email && !recipients.has(attendee.email.trim().toLowerCase()))
            .map(attendee => sendMeetingScheduledEmail(attendee.email.trim(), attendee.name || 'Attendee',
                { ...data, status: 'cancelled', recipientRole: attendee.role }, true))
    ]);
    return {
        queued: results.filter(result => result.status === 'fulfilled' && result.value.queued).length,
        alreadySent: results.filter(result => result.status === 'fulfilled' && result.value.status === 'sent').length,
        failed: results.filter(result => result.status === 'rejected').length
    };
};

exports.getMeetings = handle(async (req, res) => {
    const query = { project: req.params.projectId };
    if (req.user.role === 'client') query['attendees.email'] = req.user.email;
    if (req.query.status) query.status = req.query.status;
    const meetings = await Meeting.find(query).populate('createdBy', 'name').sort({ scheduledAt: -1 }).limit(200);
    res.json({ success: true, count: meetings.length, data: meetings.map(meeting => meetingView(meeting, req.user)) });
});

exports.getUpcomingMeetings = handle(async (req, res) => {
    const meetings = await Meeting.find({
        project: req.params.projectId, status: { $in: ['scheduled', 'rescheduled'] }, scheduledAt: { $gte: new Date() },
        ...(req.user.role === 'client' ? { 'attendees.email': req.user.email } : {})
    }).sort({ scheduledAt: 1 }).limit(5);
    res.json({ success: true, count: meetings.length, data: meetings.map(meeting => meetingView(meeting, req.user)) });
});

exports.getMeeting = handle(async (req, res) => {
    res.json({ success: true, data: meetingView(req.resource, req.user) });
});

exports.getMyMeetings = handle(async (req, res) => {
    const projectIds = await Project.distinct('_id', { $and: [projectScope(req.user), { isActive: { $ne: false } }] });
    const meetings = await Meeting.find({
        project: { $in: projectIds }, status: { $in: ['scheduled', 'rescheduled'] },
        scheduledAt: { $gte: new Date(Date.now() - 86400000) },
        ...(req.user.role === 'client' ? { 'attendees.email': req.user.email } : {})
    }).populate('createdBy', 'name').sort({ scheduledAt: 1 }).limit(100);
    res.json({ success: true, count: meetings.length, data: meetings.map(meeting => meetingView(meeting, req.user)) });
});

const editableFields = ['title', 'type', 'meetingLink', 'scheduledAt', 'duration', 'recurring', 'attendees', 'agenda', 'stage', 'notes', 'status'];

exports.createMeeting = handle(async (req, res) => {
    const data = validateMeeting(pick(req.body, editableFields.filter(field => field !== 'status')));
    const meeting = await Meeting.create({ ...data, project: req.project._id, projectName: req.project.name,
        createdBy: req.user.id, createdByName: req.user.name });
    await Activity.create({ project: req.project._id, user: req.user.id, userName: req.user.name,
        action: 'scheduled meeting: ' + meeting.title, type: 'general' });
    const notifications = await notifyAttendees(meeting);
    res.status(201).json({ success: true, data: meeting, notifications });
});

exports.updateMeeting = handle(async (req, res) => {
    const unsupported = Object.keys(req.body).filter(field => !editableFields.includes(field));
    if (unsupported.length) fail(400, 'Unsupported meeting fields: ' + unsupported.join(', '));
    const data = validateMeeting(pick(req.body, editableFields));
    const meeting = req.resource;
    const previousAttendees = meeting.attendees.map(attendee => attendee.toObject());
    Object.assign(meeting, data);
    meeting.calendarSequence = Number(meeting.calendarSequence || 0) + 1;
    await meeting.save();
    meeting.wasUpdated = true;
    await Activity.create({ project: meeting.project, user: req.user.id, userName: req.user.name,
        action: 'updated meeting: ' + meeting.title, type: 'general' });
    const notifications = await notifyAttendees(meeting, previousAttendees);
    res.json({ success: true, data: meeting, notifications });
});

exports.deleteMeeting = handle(async (req, res) => {
    const meeting = req.resource;
    meeting.status = 'cancelled';
    meeting.calendarSequence = Number(meeting.calendarSequence || 0) + 1;
    await meeting.save();
    const notifications = await notifyAttendees(meeting);
    await Activity.create({ project: meeting.project, user: req.user.id, userName: req.user.name,
        action: 'cancelled meeting: ' + meeting.title, type: 'general' });
    res.json({ success: true, data: meeting, notifications });
});
