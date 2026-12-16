const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const {
    getMeetings,
    getUpcomingMeetings,
    getMyMeetings,
    getMeeting,
    createMeeting,
    updateMeeting,
    deleteMeeting
} = require('../controllers/meeting.controller');

const { protect, adminOnly, adminSubadminOnly } = require('../middleware/auth.middleware');
const { handleValidation } = require('../middleware/validation.middleware');
const Meeting = require('../models/Meeting.model');
const { projectParam, projectBody, manageProject, resourceParam, internalOnly } = require('../middleware/projectAccess.middleware');
const { fail } = require('../services/accessPolicy');

const createMeetingValidation = [
    body('project').notEmpty().withMessage('Project is required'),
    body('title').trim().notEmpty().withMessage('Meeting title is required'),
    body('scheduledAt').notEmpty().withMessage('Meeting date/time is required')
];

router.use(protect);
router.param('projectId', projectParam);
router.param('id', resourceParam(Meeting, { clientAllowed: true, check: (req, meeting) => {
    if (req.user.role === 'client' && !meeting.attendees.some(attendee => attendee.email?.toLowerCase() === req.user.email.toLowerCase())) {
        fail(403, 'You are not invited to this meeting');
    }
} }));

router.get('/my', getMyMeetings);
router.get('/project/:projectId', getMeetings);
router.get('/project/:projectId/upcoming', getUpcomingMeetings);

router.route('/')
    .post(adminSubadminOnly, createMeetingValidation, handleValidation, projectBody, manageProject, createMeeting);

router.route('/:id')
    .get(getMeeting)
    .put(adminSubadminOnly, updateMeeting)
    .delete(adminSubadminOnly, deleteMeeting);

module.exports = router;
