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
const CAPS = {
  schedule: ['Ministries, volunteers and shifts', 'Create ministries, add volunteers, schedule and check in shifts.'],
  people: ['People, groups, events and messages', 'The member directory, households, groups, events and messages.'],
  giving: ['Giving', 'See and record gifts.'],
  analytics: ['Analytics', 'Website and volunteer reports.'],
  settings: ['Website and settings', 'Edit the website, services, giving details and settings.'],
  team: ['Team accounts', 'Add and remove staff sign-ins (only the owner can manage administrators).'],
  desk: ['Welcome desk', 'Attendance and check-in desk.']
};
const DEFAULTS = JSON.parse(JSON.stringify(ROLES));
const LOCKED = ['owner', 'admin']; // these always keep full access
// Apply the owner's edits: { edited: {pastor: {label, desc, caps}}, custom: {c1: {label, desc, caps}} }
function configure(cfg) {
  for (const k of Object.keys(ROLES)) delete ROLES[k];
  Object.assign(ROLES, JSON.parse(JSON.stringify(DEFAULTS)));
  const fix = o => ({ label: String(o.label || '').trim().slice(0, 40) || 'Role', desc: String(o.desc || '').trim().slice(0, 240), caps: [...new Set((o.caps || []).filter(c => CAPS[c]))] });
  for (const [k, v] of Object.entries((cfg && cfg.edited) || {})) if (DEFAULTS[k] && !LOCKED.includes(k)) ROLES[k] = fix(v);
  for (const [k, v] of Object.entries((cfg && cfg.custom) || {})) if (/^c[a-z0-9]{4,12}$/.test(k)) ROLES[k] = { ...fix(v), custom: true };
}
// Which capability lets you read / write each collection of documents.
const READ = { units: ['schedule', 'people', 'desk'], people: ['schedule', 'people', 'desk'], slots: ['schedule', 'people', 'desk'], members: ['people', 'desk'], families: ['people', 'desk'], groups: ['people', 'desk'], events: ['people', 'desk'], attendance: ['people', 'desk'], settings: ['schedule', 'people', 'giving', 'analytics', 'settings', 'desk', 'team'] };
const WRITE = { units: ['schedule'], people: ['schedule'], slots: ['schedule'], members: ['people', 'desk'], families: ['people', 'desk'], groups: ['people'], events: ['people'], attendance: ['people', 'desk'], settings: ['settings'] };
const caps = role => (ROLES[role] || ROLES.coordinator).caps; // an unknown role gets the least access that still works
const can = (role, ...need) => need.some(c => caps(role).includes(c));
const canRead = (role, col) => can(role, ...(READ[col] || []));
const canWrite = (role, col) => can(role, ...(WRITE[col] || []));
const valid = role => Object.prototype.hasOwnProperty.call(ROLES, role);
module.exports = { CAPS, DEFAULTS, LOCKED, configure, ROLES, can, canRead, canWrite, caps, valid };
