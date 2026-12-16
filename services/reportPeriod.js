const { fail } = require('./accessPolicy');

const monthStart = (year, month, timezone) => {
    const target = Date.UTC(year, month - 1, 1);
    let instant = target;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezone,
            year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
        }).formatToParts(new Date(instant)).map(part => [part.type, part.value]));
        const local = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
        instant = target - (local - instant);
    }
    return new Date(instant);
};

module.exports = (month, year) => {
    const timezone = process.env.APP_TIMEZONE || 'Asia/Kolkata';
    const now = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, month: 'numeric', year: 'numeric' })
        .formatToParts(new Date()).map(part => [part.type, part.value]));
    const reportMonth = Number(month ?? now.month);
    const reportYear = Number(year ?? now.year);
    if (!Number.isInteger(reportMonth) || reportMonth < 1 || reportMonth > 12 || !Number.isInteger(reportYear) || reportYear < 2000 || reportYear > 2100) {
        fail(400, 'Choose a valid report month and year');
    }
    const startDate = monthStart(reportYear, reportMonth, timezone);
    const endDate = monthStart(reportMonth === 12 ? reportYear + 1 : reportYear, reportMonth === 12 ? 1 : reportMonth + 1, timezone);
    return { month: reportMonth, year: reportYear, startDate, endDate, timezone };
};
