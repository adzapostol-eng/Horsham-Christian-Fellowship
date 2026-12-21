// Loads the sample church (ministries, volunteers, shifts around today) into the database.
// Usage: npm run seed            (adds sample data)
//        npm run seed -- --reset (deletes all ministries, volunteers and shifts first)
const path = require('node:path');
require(path.join(__dirname, '..', 'admin', 'sample.js'));
const { docs } = require('../lib/db');
const pad = n => String(n).padStart(2, '0');
const d = new Date(), today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const data = globalThis.flockSample(today);
docs.tx(() => {
  if (process.argv.includes('--reset')) for (const c of ['units', 'people', 'slots']) for (const o of docs.all(c)) docs.del(c, o.id);
  for (const c of ['units', 'people', 'slots']) for (const o of data[c]) docs.put(c, o);
});
console.log(`Loaded ${data.units.length} ministries and groups, ${data.people.length} volunteers and ${data.slots.length} shifts.`);
