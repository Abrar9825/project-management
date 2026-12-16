const { fail } = require('./accessPolicy');

const minorUnits = value => {
    if (!/^\d+(\.\d{1,2})?$/.test(String(value))) fail(400, 'Amounts must be non-negative with at most two decimal places');
    const [whole, fraction = ''] = String(value).split('.');
    const units = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
    if (units > 100000000000000n) fail(400, 'Amount exceeds the supported range');
    return units;
};

const percentagePoints = value => {
    const points = Number(minorUnits(value));
    if (points > 10000) fail(400, 'Percentages must be between 0 and 100');
    return points;
};

const addDays = (date, days) => new Date(new Date(date).getTime() + days * 86400000);

const buildSchedule = (project, actorId) => {
    const total = minorUnits(project.totalAmount || 0);
    if (total === 0n) fail(400, 'Set a positive project price before generating a schedule');
    const advance = percentagePoints(project.advancePercent ?? 25);
    const custom = (project.milestonesData || []).filter(milestone => milestone.percentage !== undefined && milestone.percentage !== null);
    const count = custom.length || Number(project.milestones ?? 3);
    if (!Number.isInteger(count) || count < 1 || count > 12) fail(400, 'Choose 1–12 milestones');
    if (custom.length && custom.length !== project.milestonesData.length) fail(400, 'Provide a percentage for every custom milestone');
    if (custom.length && custom.reduce((sum, milestone) => sum + percentagePoints(milestone.percentage), advance) !== 10000) {
        fail(400, 'Advance and milestone percentages must add up to 100');
    }
    const advanceUnits = (total * BigInt(advance) + 5000n) / 10000n;
    const remaining = total - advanceUnits;
    const start = project.startDate || new Date();
    const duration = Math.max(1, Math.ceil((new Date(project.dueDate || addDays(start, 90)) - new Date(start)) / 86400000));
    const rows = [];
    const common = { project: project._id, projectName: project.name, status: 'pending', createdBy: actorId };
    if (advanceUnits > 0n) rows.push({ ...common, label: 'Advance Payment', amount: Number(advanceUnits) / 100,
        dueDate: addDays(start, Number(project.advanceDueDate ?? 1)), scheduleKey: 'advance' });
    let allocated = 0n;
    const milestoneLabels = ['1st Milestone', '2nd Milestone', '3rd Milestone', '4th Milestone', '5th Milestone'];
    for (let index = 0; index < count; index += 1) {
        const units = index === count - 1 ? remaining - allocated : custom.length
            ? total * BigInt(percentagePoints(custom[index].percentage)) / 10000n : remaining / BigInt(count);
        if (units < 0n) fail(400, 'Milestone allocations exceed the project price');
        allocated += units;
        if (units === 0n) continue;
        const dueDate = custom[index]?.dueDate || addDays(start, Math.ceil(duration * (index + 1) / count) + Number(project.milestoneDueDate ?? 15));
        if (Number.isNaN(new Date(dueDate).getTime())) fail(400, 'A milestone due date is invalid');
        rows.push({ ...common, label: index === count - 1 ? 'Final Payment' : milestoneLabels[index] || 'Other',
            displayLabel: custom[index]?.title || milestoneLabels[index] || `Milestone ${index + 1}`, amount: Number(units) / 100,
            dueDate, scheduleKey: 'milestone-' + (index + 1) });
    }
    if (rows.reduce((sum, row) => sum + minorUnits(row.amount), 0n) !== total) fail(400, 'The payment schedule must match the project price');
    return rows;
};

module.exports = { minorUnits, buildSchedule };
