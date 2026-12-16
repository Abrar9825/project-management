const businessDate = (value = new Date()) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
        year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(date).map(part => [part.type, part.value]));
    return parts.year + '-' + parts.month + '-' + parts.day;
};

const isOverdue = (dueDate, now = new Date()) => !!dueDate && !!businessDate(dueDate) && businessDate(dueDate) < businessDate(now);

module.exports = { businessDate, isOverdue };
