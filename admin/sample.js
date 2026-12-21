// Sample church data: ministries, sub-ministries, groups, volunteers and shifts around a given date.
(function (g) {
  function sample(anchor) {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pad = n => String(n).padStart(2, '0');
    const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
    const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const add = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };

    const units = [], people = [], slots = [];
    const U = (key, name, kind, parent, color, description) => {
      units.push({ id: 'u-' + key, name, kind, parentId: parent ? 'u-' + parent : null, color: color || null, leaderId: null, description: description || '', sample: true });
    };
    U('worship', 'Worship & Arts', 'ministry', null, '#c2412d', 'Leads the church in sung worship and runs everything seen and heard on Sundays.');
    U('band', 'Worship Band', 'group', 'worship', null, 'Vocalists and musicians for weekend services.');
    U('choir', 'Choir', 'group', 'worship', null, 'Seasonal choir for Christmas and Easter services.');
    U('production', 'Production', 'ministry', 'worship', null, 'Sound, lights and livestream.');
    U('sound', 'Sound', 'group', 'production');
    U('stream', 'Livestream', 'group', 'production');
    U('lights', 'Lighting', 'group', 'production');
    U('kids', 'Kids Ministry', 'ministry', null, '#2f6fd6', 'Safe, joyful classrooms for birth through 5th grade.');
    U('nursery', 'Nursery', 'group', 'kids', null, 'Birth to 2 years.');
    U('preschool', 'Preschool', 'group', 'kids', null, 'Ages 3 to 5.');
    U('elem', 'Elementary', 'group', 'kids', null, 'Kindergarten to 5th grade.');
    U('students', 'Students', 'ministry', null, '#7a3db8', 'Wednesday nights for middle and high schoolers.');
    U('ms', 'Middle School', 'group', 'students');
    U('hs', 'High School', 'group', 'students');
    U('hosp', 'Hospitality', 'ministry', null, '#d18a00', 'The first faces guests meet.');
    U('greet', 'Greeters', 'group', 'hosp');
    U('ushers', 'Ushers', 'group', 'hosp');
    U('cafe', 'Café', 'group', 'hosp');
    U('outreach', 'Outreach', 'ministry', null, '#1f8a70', 'Serving neighbors beyond our walls.');
    U('pantry', 'Food Pantry', 'group', 'outreach', null, 'Distribution every other Saturday.');
    U('visit', 'Visitation', 'group', 'outreach', null, 'Hospital and home visits.');
    U('prayer', 'Prayer Team', 'ministry', null, '#b0306a', 'Prays with anyone after services.');

    const names = ['Grace Okafor', 'Daniel Reyes', 'Hannah Lindqvist', 'Marcus Bell', 'Priya Nair', 'Samuel Ortiz', 'Ruth Adeyemi', 'Caleb Turner',
      'Esther Kim', 'Jonah Whitfield', 'Lydia Moreau', 'Isaac Mensah', 'Naomi Brooks', 'Elijah Carter', 'Miriam Haddad', 'Gabriel Santos',
      'Abigail Novak', 'Nathan Price', 'Leah Fischer', 'Tobias Grant', 'Chloe Delgado', 'Micah Oyelaran', 'Phoebe Larsen', 'Andrew Choi',
      'Rebecca Stone', 'Josiah Patel', 'Joy Ramirez', 'Peter Walsh', 'Deborah Yusuf', 'Silas Moreno'];
    names.forEach((n, i) => people.push({
      id: 'p-' + (i + 1), name: n, email: n.toLowerCase().replace(/[^a-z]+/g, '.') + '@example.org',
      phone: '555-01' + pad(i + 10), unitIds: [], blackouts: [], sample: true
    }));
    const quota = { band: 7, choir: 6, sound: 3, stream: 3, lights: 2, nursery: 4, preschool: 4, elem: 4, ms: 4, hs: 4, greet: 6, ushers: 4, cafe: 4, pantry: 6, visit: 3, prayer: 4 };
    let k = 0;
    const order = people.map(p => p).sort(() => rnd() - 0.5);
    for (const [key, n] of Object.entries(quota)) {
      for (let i = 0; i < n; i++) {
        let p = order[k++ % order.length], guard = 0;
        while (p.unitIds.includes('u-' + key) && guard++ < 30) p = order[k++ % order.length];
        p.unitIds.push('u-' + key);
      }
    }
    for (const u of units) {
      const ids = new Set(units.filter(x => x.id === u.id || x.parentId === u.id || units.find(y => y.id === x.parentId)?.parentId === u.id).map(x => x.id));
      const m = people.filter(p => p.unitIds.some(id => ids.has(id)));
      if (m.length) u.leaderId = m[Math.floor(rnd() * m.length)].id;
    }
    people[3].blackouts.push(add(anchor, 7));
    people[8].blackouts.push(add(anchor, 7), add(anchor, 14));
    people[15].blackouts.push(anchor);

    const sun = (() => { const d = parse(anchor); d.setDate(d.getDate() - d.getDay()); return iso(d); })();
    let sid = 0;
    const S = (date, start, end, title, unit, role, needed) => slots.push({ id: 's-' + (++sid), date, start, end, title, unitId: 'u-' + unit, role, needed, notes: '', assigned: [], sample: true });
    for (let w = -1; w <= 4; w++) {
      const d = add(sun, w * 7);
      for (const [st, en] of [['09:00', '10:15'], ['11:00', '12:15']]) {
        const t = `Sunday ${st === '09:00' ? '9:00' : '11:00'} service`;
        S(d, st, en, t, 'band', 'Worship leader', 1);
        S(d, st, en, t, 'band', 'Vocals', 2);
        S(d, st, en, t, 'band', 'Musicians', 3);
        S(d, st, en, t, 'sound', 'Sound engineer', 1);
        S(d, st, en, t, 'stream', 'Camera & stream', 2);
        if (st === '11:00') S(d, st, en, t, 'lights', 'Lighting', 1);
        S(d, st, en, t, 'nursery', 'Nursery care', 2);
        S(d, st, en, t, 'preschool', 'Teacher', 2);
        S(d, st, en, t, 'elem', 'Small group leader', 2);
        S(d, st, en, t, 'greet', 'Door greeter', 3);
        S(d, st, en, t, 'ushers', 'Usher', 2);
        if (st === '09:00') S(d, st, en, t, 'cafe', 'Barista', 2);
        if (st === '11:00') S(d, st, en, t, 'prayer', 'Prayer partner', 2);
      }
      const wed = add(d, 3);
      S(wed, '18:30', '20:00', 'Student night', 'ms', 'Small group leader', 3);
      S(wed, '18:30', '20:00', 'Student night', 'hs', 'Small group leader', 3);
      if (w % 2 === 0) S(add(d, 6), '09:00', '12:00', 'Food pantry Saturday', 'pantry', 'Distribution', 6);
      S(add(d, 4), '14:00', '16:00', 'Care visits', 'visit', 'Visitor', 2);
    }
    const y = parse(sun).getFullYear();
    for (const yy of [y, y + 1]) {
      const eve = `${yy}-12-24`;
      if (eve >= add(sun, -7) && eve <= add(sun, 34)) {
        const t = 'Christmas Eve candlelight';
        S(eve, '19:00', '20:30', t, 'choir', 'Choir', 6);
        S(eve, '19:00', '20:30', t, 'band', 'Musicians', 3);
        S(eve, '19:00', '20:30', t, 'sound', 'Sound engineer', 1);
        S(eve, '19:00', '20:30', t, 'stream', 'Camera & stream', 2);
        S(eve, '19:00', '20:30', t, 'greet', 'Door greeter', 4);
        S(eve, '19:00', '20:30', t, 'ushers', 'Usher', 3);
        S(eve, '19:00', '20:30', t, 'nursery', 'Nursery care', 2);
      }
    }

    const busy = new Map();
    for (const s of slots) {
      const pool = people.filter(p => p.unitIds.includes(s.unitId) && !p.blackouts.includes(s.date)).sort(() => rnd() - 0.5);
      const days = (parse(s.date) - parse(anchor)) / 864e5;
      let want = s.needed;
      if (days > 0 && rnd() < Math.min(0.75, 0.2 + days / 40)) want -= rnd() < 0.5 ? 1 : 2;
      for (const p of pool) {
        if (s.assigned.length >= Math.max(0, want)) break;
        const key = p.id + s.date + s.start;
        if (busy.has(key)) continue;
        busy.set(key, 1);
        const r = rnd();
        const st = days < 0 ? 'confirmed' : days === 0 ? (r < 0.9 ? 'confirmed' : 'pending') : r < 0.6 ? 'confirmed' : r < 0.92 ? 'pending' : 'declined';
        s.assigned.push({ p: p.id, st });
      }
    }
    return { units, people, slots };
  }
  g.flockSample = sample;
})(typeof window !== 'undefined' ? window : globalThis);
