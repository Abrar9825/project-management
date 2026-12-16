const defaultStages = [
    { name: 'Requirement', status: 'pending', type: 'checklist', icon: '📋', order: 1, gradient: 'stage-gradient-1', items: [
        { text: 'Gather client requirements', done: false },
        { text: 'Create requirement document', done: false },
        { text: 'Get client approval', done: false },
        { text: 'Define technical specifications', done: false }
    ]},
    { name: 'Design', status: 'pending', type: 'checklist', icon: '🎨', order: 2, gradient: 'stage-gradient-2', items: [
        { text: 'Create wireframes', done: false },
        { text: 'Design UI mockups', done: false },
        { text: 'Create design system', done: false },
        { text: 'Get design approval', done: false }
    ]},
    { name: 'Frontend', status: 'pending', type: 'development', icon: '💻', order: 3, gradient: 'stage-gradient-3' },
    { name: 'Backend', status: 'pending', type: 'development', icon: '⚙️', order: 4, gradient: 'stage-gradient-4' },
    { name: 'QA Testing', status: 'pending', type: 'checklist', icon: '🔍', order: 5, gradient: 'stage-gradient-5', items: [
        { text: 'Create test cases', done: false },
        { text: 'Functional testing', done: false },
        { text: 'Performance testing', done: false },
        { text: 'Security testing', done: false },
        { text: 'UAT with client', done: false }
    ]},
    { name: 'Hosting & Deployment', status: 'pending', type: 'hosting', icon: '☁️', order: 6, gradient: 'stage-gradient-6' },
    { name: 'Delivery', status: 'pending', type: 'delivery', icon: '🚀', order: 7, gradient: 'stage-gradient-7', deliveries: [
        { name: 'Beta Release', approved: false },
        { name: 'Final Release', approved: false },
        { name: 'Production Deploy', approved: false }
    ]}
];

module.exports = defaultStages;
