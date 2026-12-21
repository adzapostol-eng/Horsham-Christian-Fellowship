// Staff roles. Each role is a set of capabilities; the server checks them on every admin request,
// so hiding a menu item in the browser is a convenience, never the protection.
const ROLES = {
  owner: { label: 'Owner', desc: 'Full control. The only role that can add or remove administrators or hand over ownership. There is always exactly one.', caps: ['schedule', 'people', 'giving', 'analytics', 'settings', 'team', 'desk'] },
  admin: { label: 'Administrator', desc: 'Everything, including team accounts, website details and data.', caps: ['schedule', 'people', 'giving', 'analytics', 'settings', 'team', 'desk'] },
  pastor: { label: 'Pastor / staff', desc: 'Scheduling, people, groups, events, messages, giving and analytics. Cannot edit the website or manage team accounts.', caps: ['schedule', 'people', 'giving', 'analytics', 'desk'] },
  coordinator: { label: 'Volunteer coordinator', desc: 'Ministries, volunteers, shifts and volunteer check-in. Cannot see the people directory or giving.', caps: ['schedule'] },
  treasurer: { label: 'Treasurer', desc: 'Giving records and analytics only.', caps: ['giving', 'analytics'] },
  desk: { label: 'Welcome desk', desc: 'Attendance and check-in on Sundays. Can add visitors. Cannot edit people or see giving.', caps: ['desk'] }
};
// Which capability lets you read / write each collection of documents.
const READ = { units: ['schedule', 'people', 'desk'], people: ['schedule', 'people', 'desk'], slots: ['schedule', 'people', 'desk'], members: ['people', 'desk'], families: ['people', 'desk'], groups: ['people', 'desk'], events: ['people', 'desk'], attendance: ['people', 'desk'], settings: ['schedule', 'people', 'giving', 'analytics', 'settings', 'desk', 'team'] };
const WRITE = { units: ['schedule'], people: ['schedule'], slots: ['schedule'], members: ['people', 'desk'], families: ['people', 'desk'], groups: ['people'], events: ['people'], attendance: ['people', 'desk'], settings: ['settings'] };
const caps = role => (ROLES[role] || ROLES.coordinator).caps; // an unknown role gets the least access that still works
const can = (role, ...need) => need.some(c => caps(role).includes(c));
const canRead = (role, col) => can(role, ...(READ[col] || []));
const canWrite = (role, col) => can(role, ...(WRITE[col] || []));
const valid = role => Object.prototype.hasOwnProperty.call(ROLES, role);
module.exports = { ROLES, can, canRead, canWrite, caps, valid };
