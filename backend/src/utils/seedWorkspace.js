import {
  Deal,
  Touchpoint,
  WorkspaceProject,
  InboxThread,
  CalendarTask,
  OutreachSequence,
  OutreachTemplate,
  Playbook,
  SupportTicket,
  Notice,
  TeamMember,
  WorkspacePerson,
  WorkspaceCompany,
  CommissionPayout,
  DashboardMonthlyMetric
} from '../models/Workspace.js';

const TODAY = '2026-10-14';

const addDays = (dateStr, days) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
};

export const SEED_TEAM_MEMBERS = [
  { id: 'u1', name: 'Ines Okafor', role: 'Head of specification sales (Admin)', accessLevel: 'Admin', email: 'ines@caldermoss.co', region: 'National', quota: 1200000, tone: 'cobalt', status: 'online' },
  { id: 'u2', name: 'Tomás Reyes', role: 'Account executive · Hospitality (Staff)', accessLevel: 'Staff', email: 'tomas@caldermoss.co', region: 'South & Southwest', quota: 900000, tone: 'amber', status: 'online' },
  { id: 'u3', name: 'Priya Raman', role: 'Account executive · Architects (Staff)', accessLevel: 'Staff', email: 'priya@caldermoss.co', region: 'Northeast', quota: 950000, tone: 'teal', status: 'away' },
  { id: 'u4', name: 'Callum Fraser', role: 'Account executive · Residential (Staff)', accessLevel: 'Staff', email: 'callum@caldermoss.co', region: 'West', quota: 800000, tone: 'sky', status: 'online' },
  { id: 'u5', name: 'Mei Tanaka', role: 'Sales development (Staff)', accessLevel: 'Staff', email: 'mei@caldermoss.co', region: 'National', quota: 300000, tone: 'citron', status: 'online' },
  { id: 'u6', name: 'Yusuf Demir', role: 'Sales development (Staff)', accessLevel: 'Staff', email: 'yusuf@caldermoss.co', region: 'National', quota: 300000, tone: 'slate', status: 'off' },
  { id: 'u7', name: 'Hanna Lindqvist', role: 'Project coordinator (Manager)', accessLevel: 'Manager', email: 'hanna@caldermoss.co', region: 'National', quota: 0, tone: 'teal', status: 'online' },
  { id: 'u8', name: 'Rahul Sen', role: 'Branch Manager (Manager)', accessLevel: 'Manager', email: 'rahul.sen@aedentek.com', region: 'National', quota: 0, tone: 'cobalt', status: 'online' },
  { id: 'u9', name: 'Admin User', role: 'System Administrator (Admin)', accessLevel: 'Admin', email: 'admin@aedentek.com', region: 'National', quota: 0, tone: 'cobalt', status: 'online' }
];

export const SEED_COMPANIES = [
  { id: 'co1', name: 'The Arden Hotel', kind: 'Hotel', city: 'Chicago, IL', size: '220 rooms', site: 'ardenhotel.com', tone: 'cobalt' },
  { id: 'co2', name: 'Saltgrass Kitchen Group', kind: 'Restaurant group', city: 'Austin, TX', size: '9 venues', site: 'saltgrasskitchens.com', tone: 'amber' },
  { id: 'co3', name: 'Hale & Wren Architects', kind: 'Architecture studio', city: 'New York, NY', size: '64 staff', site: 'halewren.com', tone: 'slate' },
  { id: 'co4', name: 'Larkspur Residences', kind: 'Developer', city: 'Denver, CO', size: '3 towers', site: 'larkspurliving.com', tone: 'sky' },
  { id: 'co5', name: 'Marlow Spa & Baths', kind: 'Spa', city: 'Seattle, WA', size: '2 sites', site: 'marlowbaths.com', tone: 'teal' },
  { id: 'co6', name: 'Osei Interiors', kind: 'Interior design', city: 'Brooklyn, NY', size: '18 staff', site: 'oseiinteriors.com', tone: 'citron' },
  { id: 'co7', name: 'Cinder Coffee Co.', kind: 'Café chain', city: 'Portland, OR', size: '14 cafés', site: 'cindercoffee.com', tone: 'amber' },
  { id: 'co8', name: 'Brightwater Hospitality', kind: 'Hotel group', city: 'Miami, FL', size: '6 hotels', site: 'brightwaterhotels.com', tone: 'sky' },
  { id: 'co9', name: 'Fenwick Public Library', kind: 'Public building', city: 'Boston, MA', size: '1 branch', site: 'fenwicklibrary.org', tone: 'slate' },
  { id: 'co10', name: 'Juniper Clinics', kind: 'Healthcare', city: 'Los Angeles, CA', size: '7 clinics', site: 'juniperclinics.com', tone: 'teal' },
  { id: 'co11', name: 'Tidewell Developments', kind: 'Developer', city: 'Charleston, SC', size: '2 schemes', site: 'tidewell.dev', tone: 'cobalt' },
  { id: 'co12', name: 'Ottoline Bakery', kind: 'Restaurant', city: 'Philadelphia, PA', size: '3 shops', site: 'ottolinebakes.com', tone: 'citron' },
  { id: 'co13', name: 'Quayside Lofts', kind: 'Developer', city: 'Seattle, WA', size: '140 units', site: 'quaysidelofts.com', tone: 'sky' },
  { id: 'co14', name: 'Rowan & Pike Studio', kind: 'Architecture studio', city: 'Chicago, IL', size: '22 staff', site: 'rowanpike.studio', tone: 'amber' }
];

const mkPerson = (id, name, title, companyId, owner, stage, health, lastContact, lastTime, tags, tone, since, extra = {}) => {
  const first = name.split(' ')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const co = SEED_COMPANIES.find((c) => c.id === companyId);
  const num = Number(id.slice(1)) || 1;
  return {
    id,
    name,
    title,
    companyId,
    owner,
    stage,
    health,
    lastContact,
    lastTime,
    tags,
    tone,
    since,
    email: `${first}@${co?.site || 'example.com'}`,
    phone: `+1 ${(300 + num * 37) % 900 + 100} ${(410 + num * 53) % 900 + 100} ${String((1000 + num * 977) % 9000 + 1000)}`,
    city: co?.city || '',
    starred: false,
    ...extra
  };
};

export const SEED_PEOPLE = [
  mkPerson('p1', 'Daniela Ferraz', 'Design director', 'co1', 'u1', 'active', 86, '2026-10-12', '14:20', ['Decision maker', 'Hospitality'], 'cobalt', '2024-03-11', { starred: true, birthday: 'Nov 2', note: 'Prefers calls before 11am Chicago time. Loves the honed Calacatta; dislikes high-gloss.' }),
  mkPerson('p2', 'Marcus Bell', 'Procurement lead', 'co1', 'u1', 'active', 72, '2026-10-09', '09:05', ['Procurement'], 'slate', '2024-05-02'),
  mkPerson('p3', 'Sofía Alvarado', 'Founder & chef', 'co2', 'u2', 'active', 81, '2026-10-13', '16:40', ['Decision maker', 'Restaurants'], 'amber', '2025-01-20', { starred: true }),
  mkPerson('p4', 'Jonah Whitfield', 'Partner', 'co3', 'u3', 'active', 77, '2026-10-08', '11:15', ['Architect', 'Specifier'], 'slate', '2023-09-14'),
  mkPerson('p5', 'Aiko Morimoto', 'Senior architect', 'co3', 'u3', 'active', 69, '2026-10-02', '15:30', ['Specifier'], 'teal', '2024-11-06'),
  mkPerson('p6', 'Rafael Costa', 'Development director', 'co4', 'u4', 'active', 64, '2026-10-06', '10:00', ['Decision maker', 'Residential'], 'sky', '2025-02-27'),
  mkPerson('p7', 'Greta Holm', 'Owner', 'co5', 'u2', 'active', 91, '2026-10-13', '13:10', ['Decision maker', 'Wellness'], 'teal', '2024-07-19', { starred: true }),
  mkPerson('p8', 'Kwame Osei', 'Principal designer', 'co6', 'u3', 'active', 88, '2026-10-11', '12:00', ['Designer', 'Specifier'], 'citron', '2023-04-03'),
  mkPerson('p9', 'Lena Park', 'Head of store design', 'co7', 'u4', 'lead', 48, '2026-09-29', '10:30', ['Retail'], 'amber', '2026-09-02'),
  mkPerson('p10', 'Hector Ruiz', 'VP, design & construction', 'co8', 'u2', 'active', 73, '2026-10-10', '17:20', ['Decision maker', 'Hospitality'], 'sky', '2025-06-12'),
  mkPerson('p11', 'Margaret Doyle', 'Facilities manager', 'co9', 'u3', 'lead', 41, '2026-09-24', '09:45', ['Public sector'], 'slate', '2026-08-18'),
  mkPerson('p12', 'Samir Haddad', 'Operations director', 'co10', 'u4', 'active', 58, '2026-10-01', '14:00', ['Healthcare'], 'teal', '2025-10-30'),
  mkPerson('p13', 'Claire Beaumont', 'Development manager', 'co11', 'u1', 'active', 67, '2026-10-07', '11:40', ['Residential'], 'cobalt', '2025-04-15'),
  mkPerson('p14', 'Nadia Ottoline', 'Owner', 'co12', 'u5', 'lead', 52, '2026-10-05', '08:30', ['Restaurants'], 'citron', '2026-09-21'),
  mkPerson('p15', 'Ben Adeyemi', 'Project manager', 'co13', 'u4', 'dormant', 23, '2026-07-30', '16:00', ['Residential'], 'sky', '2024-12-01'),
  mkPerson('p16', 'Olivia Pike', 'Co-founder', 'co14', 'u3', 'active', 79, '2026-10-09', '10:20', ['Architect', 'Decision maker'], 'amber', '2024-02-08'),
  mkPerson('p17', 'Theo Rowan', 'Associate', 'co14', 'u3', 'lead', 45, '2026-09-30', '15:00', ['Architect'], 'slate', '2026-09-12'),
  mkPerson('p18', 'Isabel Moreno', 'Interior lead', 'co8', 'u2', 'active', 70, '2026-10-12', '11:00', ['Designer', 'Hospitality'], 'amber', '2025-08-04'),
  mkPerson('p19', 'Dev Malhotra', 'Purchasing', 'co2', 'u2', 'active', 61, '2026-10-03', '10:10', ['Procurement'], 'cobalt', '2025-03-03'),
  mkPerson('p20', 'Chloe Nguyen', 'Brand manager', 'co7', 'u5', 'lead', 38, '2026-09-26', '13:30', ['Retail'], 'teal', '2026-09-26'),
  mkPerson('p21', 'Patrick O’Neill', 'Site manager', 'co4', 'u4', 'active', 55, '2026-10-06', '08:00', ['Site'], 'slate', '2025-05-22'),
  mkPerson('p22', 'Amara Nwosu', 'Spa director', 'co5', 'u2', 'active', 83, '2026-10-10', '09:30', ['Wellness'], 'citron', '2025-01-09'),
  mkPerson('p23', 'Felix Wagner', 'Architect', 'co3', 'u6', 'dormant', 29, '2026-06-18', '12:00', ['Specifier'], 'sky', '2023-11-27'),
  mkPerson('p24', 'Rosa Lindgren', 'Owner', 'co6', 'u3', 'active', 74, '2026-10-04', '16:15', ['Designer'], 'teal', '2024-06-30')
];

const mkDeal = (id, title, contactId, value, stage, close, line, sqm, created, tone, team, note = '') => {
  const person = SEED_PEOPLE.find((p) => p.id === contactId);
  return {
    id,
    title,
    contactId,
    companyId: person?.companyId || '',
    value,
    stage,
    forecastCategory: '',
    close,
    owner: person?.owner || 'u1',
    line,
    sqm,
    created,
    tone,
    team,
    note
  };
};

export const SEED_DEALS = [
  mkDeal('d1', 'Lobby terrazzo floor', 'p1', 23250, 'negotiate', '2026-10-30', 'Terrazzo', 310, '2026-07-02', 'cobalt', ['u1', 'u7', 'u5'], 'Custom aggregate: brass chips in a warm grey matrix.'),
  mkDeal('d2', 'Guest-bath marble vanities', 'p1', 42250, 'proposal', '2026-11-18', 'Marble', 180, '2026-08-21', 'citron', ['u1', 'u4']),
  mkDeal('d3', 'Rooftop bar zellige', 'p1', 15250, 'sample', '2026-12-05', 'Zellige', 96, '2026-09-15', 'sky', ['u1', 'u5']),
  mkDeal('d4', 'Ballroom foyer limestone', 'p2', 32250, 'qualify', '2027-01-20', 'Limestone', 420, '2026-10-01', 'slate', ['u1']),
  mkDeal('d5', 'Saltgrass flagship counters', 'p3', 18900, 'won', '2026-09-26', 'Marble', 64, '2026-06-10', 'amber', ['u2', 'u7']),
  mkDeal('d6', 'Nine-venue floor rollout', 'p3', 126400, 'proposal', '2026-12-12', 'Porcelain', 2140, '2026-08-02', 'amber', ['u2', 'u1']),
  mkDeal('d7', 'Gallery atrium terrazzo', 'p4', 88600, 'negotiate', '2026-11-04', 'Terrazzo', 760, '2026-05-28', 'slate', ['u3', 'u1']),
  mkDeal('d8', 'Studio material library', 'p5', 6400, 'won', '2026-10-06', 'Encaustic', 40, '2026-09-01', 'teal', ['u3']),
  mkDeal('d9', 'Tower B lobby + amenity', 'p6', 74300, 'sample', '2026-12-18', 'Limestone', 980, '2026-09-08', 'sky', ['u4', 'u5']),
  mkDeal('d10', 'Hammam steam room', 'p7', 51800, 'won', '2026-10-09', 'Zellige', 210, '2026-06-30', 'teal', ['u2', 'u7']),
  mkDeal('d11', 'Second site plunge pools', 'p22', 38750, 'negotiate', '2026-10-28', 'Zellige', 160, '2026-08-14', 'teal', ['u2']),
  mkDeal('d12', 'Brownstone kitchens ×6', 'p8', 21900, 'proposal', '2026-11-08', 'Encaustic', 130, '2026-09-04', 'citron', ['u3']),
  mkDeal('d13', 'Café counter refresh', 'p9', 33600, 'qualify', '2027-02-01', 'Terrazzo', 220, '2026-09-29', 'amber', ['u4', 'u5']),
  mkDeal('d14', 'Brightwater Key West lobby', 'p10', 97500, 'proposal', '2026-12-01', 'Marble', 640, '2026-07-19', 'sky', ['u2', 'u1']),
  mkDeal('d15', 'Reading room floor', 'p11', 44800, 'qualify', '2027-03-10', 'Limestone', 520, '2026-09-24', 'slate', ['u3', 'u6']),
  mkDeal('d16', 'Clinic waiting areas', 'p12', 27350, 'lost', '2026-09-30', 'Porcelain', 610, '2026-06-05', 'teal', ['u4'], 'Lost on price to a vinyl spec.'),
  mkDeal('d17', 'Harbour Row townhomes', 'p13', 58200, 'sample', '2026-12-20', 'Porcelain', 1230, '2026-08-28', 'cobalt', ['u1', 'u4']),
  mkDeal('d18', 'Bakery shopfront tile', 'p14', 9800, 'qualify', '2026-11-30', 'Encaustic', 48, '2026-10-05', 'citron', ['u5']),
  mkDeal('d19', 'Loft bathrooms phase 2', 'p15', 46000, 'lost', '2026-08-15', 'Porcelain', 900, '2026-03-12', 'sky', ['u4']),
  mkDeal('d20', 'Pike residence courtyard', 'p16', 19650, 'won', '2026-10-02', 'Limestone', 150, '2026-08-01', 'amber', ['u3']),
  mkDeal('d21', 'Brightwater spa refit', 'p18', 36400, 'sample', '2026-12-09', 'Zellige', 190, '2026-09-18', 'amber', ['u2']),
  mkDeal('d22', 'Saltgrass bar tops', 'p19', 12750, 'won', '2026-10-11', 'Marble', 22, '2026-09-10', 'cobalt', ['u2']),
  mkDeal('d23', 'Osei showroom wall', 'p24', 7800, 'negotiate', '2026-10-24', 'Zellige', 36, '2026-09-20', 'teal', ['u3']),
  mkDeal('d24', 'Cinder pilot café', 'p20', 11200, 'qualify', '2026-12-15', 'Terrazzo', 70, '2026-09-26', 'teal', ['u5'])
];

const buildSeedTouches = () => {
  const list = [
    { id: 't1', contactId: 'p1', kind: 'meeting', at: '2026-10-12', time: '14:20', title: 'Walked the lobby with the GC — confirmed 310 m² and the brass divider strips', by: 'u1', dealId: 'd1' },
    { id: 't2', contactId: 'p1', kind: 'sample', at: '2026-10-07', time: '10:00', title: 'Sent three zellige glazes for the rooftop bar (Sea Glass, Ember, Bone)', by: 'u5', dealId: 'd3' },
    { id: 't3', contactId: 'p1', kind: 'email', at: '2026-10-05', time: '09:12', title: 'Revised vanity quote: honed Calacatta, mitred edges, 14 units', by: 'u1', dealId: 'd2' },
    { id: 't4', contactId: 'p1', kind: 'call', at: '2026-09-30', time: '10:30', title: 'Price check on the terrazzo — asked for a 4% volume break', by: 'u1', dealId: 'd1' },
    { id: 't5', contactId: 'p1', kind: 'visit', at: '2026-09-22', time: '13:00', title: 'Showroom visit with her team, picked the warm grey matrix', by: 'u1', dealId: 'd1' },
    { id: 't6', contactId: 'p1', kind: 'email', at: '2026-09-15', time: '16:45', title: 'Intro to the rooftop bar brief from the hotel’s F&B lead', by: 'u5', dealId: 'd3' },
    { id: 't7', contactId: 'p1', kind: 'note', at: '2026-09-09', time: '11:00', title: 'Budget for Q4 approved by the owners — lobby goes first', by: 'u1', dealId: '' },
    { id: 't8', contactId: 'p1', kind: 'meeting', at: '2026-08-28', time: '15:00', title: 'Design review at Hale & Wren — vanity spec moved to marble', by: 'u1', dealId: 'd2' },
    { id: 't9', contactId: 'p1', kind: 'call', at: '2026-08-21', time: '09:40', title: 'First call about the guest-bath vanities', by: 'u1', dealId: 'd2' }
  ];
  const kinds = ['call', 'email', 'meeting', 'sample', 'visit', 'note'];
  const titles = {
    call: ['Check-in call about timelines', 'Call: walked through the quote', 'Call about lead times'],
    email: ['Sent the updated price list', 'Followed up on samples', 'Shared install photos from a similar job'],
    meeting: ['Design review on site', 'Spec meeting with the architect', 'Lunch meeting at the showroom'],
    sample: ['Sample box shipped', 'Sent finish samples', 'Couriered a slab offcut'],
    visit: ['Showroom visit', 'Site visit with the installer', 'Visited the mock-up room'],
    note: ['Note: budget under review', 'Note: decision after board meeting', 'Note: prefers matte finishes']
  };
  let seq = 10;
  SEED_PEOPLE.slice(1).forEach((person, idx) => {
    const count = 3 + (idx % 3);
    for (let o = 0; o < count; o++) {
      const kind = kinds[(idx + o * 2) % kinds.length];
      const at = o === 0 ? person.lastContact : addDays(person.lastContact, -(o * 9 + (idx % 5)));
      list.push({
        id: `t${seq++}`,
        contactId: person.id,
        kind,
        at,
        time: o === 0 ? person.lastTime : `${9 + ((idx + o) % 8)}:${o % 2 ? '30' : '00'}`,
        title: titles[kind][(idx + o) % 3],
        by: person.owner,
        dealId: SEED_DEALS.find((d) => d.contactId === person.id)?.id || ''
      });
    }
  });
  return list;
};

export const SEED_TASKS = [
  { id: 'k1', title: 'Send Daniela the final terrazzo contract', due: '2026-10-14', kind: 'email', owner: 'u1', done: false, time: '11:30', contactId: 'p1', dealId: 'd1' },
  { id: 'k2', title: 'Call Marcus about the ballroom foyer budget', due: '2026-10-14', kind: 'call', owner: 'u1', done: false, time: '14:00', contactId: 'p2', dealId: 'd4' },
  { id: 'k3', title: 'Hale & Wren atrium mock-up review', due: '2026-10-14', kind: 'meeting', owner: 'u3', done: false, time: '16:00', contactId: 'p4', dealId: 'd7' },
  { id: 'k4', title: 'Prep sample box for Larkspur Tower B', due: '2026-10-14', kind: 'todo', owner: 'u5', done: false, time: '', contactId: 'p6', dealId: 'd9' },
  { id: 'k5', title: 'Brightwater Key West proposal walkthrough', due: '2026-10-15', kind: 'meeting', owner: 'u2', done: false, time: '10:00', contactId: 'p10', dealId: 'd14' },
  { id: 'k6', title: 'Follow up Sofía on the nine-venue rollout', due: '2026-10-15', kind: 'call', owner: 'u2', done: false, time: '15:30', contactId: 'p3', dealId: 'd6' },
  { id: 'k7', title: 'Rooftop bar glaze decision', due: '2026-10-16', kind: 'call', owner: 'u1', done: false, time: '10:00', contactId: 'p1', dealId: 'd3' },
  { id: 'k8', title: 'Site visit: Harbour Row show home', due: '2026-10-16', kind: 'visit', owner: 'u1', done: false, time: '13:00', contactId: 'p13', dealId: 'd17' },
  { id: 'k9', title: 'Send Osei showroom wall drawings', due: '2026-10-13', kind: 'email', owner: 'u3', done: true, time: '', contactId: 'p24', dealId: 'd23' },
  { id: 'k10', title: 'Marlow plunge pools — revised quote', due: '2026-10-13', kind: 'email', owner: 'u2', done: true, time: '', contactId: 'p22', dealId: 'd11' },
  { id: 'k11', title: 'Book installer for Hammam steam room', due: '2026-10-12', kind: 'todo', owner: 'u7', done: true, time: '', contactId: 'p7', dealId: 'd10' },
  { id: 'k12', title: 'Library reading room discovery call', due: '2026-10-19', kind: 'call', owner: 'u3', done: false, time: '09:30', contactId: 'p11', dealId: 'd15' },
  { id: 'k13', title: 'Cinder pilot café concept boards', due: '2026-10-20', kind: 'todo', owner: 'u5', done: false, time: '', contactId: 'p20', dealId: 'd24' },
  { id: 'k14', title: 'Vanity proposal review with Daniela', due: '2026-10-21', kind: 'meeting', owner: 'u1', done: false, time: '11:00', contactId: 'p1', dealId: 'd2' },
  { id: 'k15', title: 'Quarter forecast call with the owners', due: '2026-10-22', kind: 'meeting', owner: 'u1', done: false, time: '09:00', contactId: '', dealId: '' },
  { id: 'k16', title: 'Ottoline shopfront measure-up', due: '2026-10-23', kind: 'visit', owner: 'u5', done: false, time: '08:30', contactId: 'p14', dealId: 'd18' },
  { id: 'k17', title: 'Brownstone kitchens: send encaustic catalogue', due: '2026-10-09', kind: 'email', owner: 'u3', done: true, time: '', contactId: 'p8', dealId: 'd12' },
  { id: 'k18', title: 'Rowan & Pike lunch & learn', due: '2026-10-27', kind: 'meeting', owner: 'u3', done: false, time: '12:30', contactId: 'p17', dealId: '' },
  { id: 'k19', title: 'Brightwater spa sample feedback', due: '2026-10-28', kind: 'call', owner: 'u2', done: false, time: '14:30', contactId: 'p18', dealId: 'd21' },
  { id: 'k20', title: 'Juniper Clinics win-back email', due: '2026-10-30', kind: 'email', owner: 'u4', done: false, time: '', contactId: 'p12', dealId: '' },
  { id: 'k21', title: 'Arden lobby install kickoff', due: '2026-11-03', kind: 'meeting', owner: 'u7', done: false, time: '09:00', contactId: 'p1', dealId: 'd1' },
  { id: 'k22', title: 'Update Quayside on the new porcelain range', due: '2026-10-08', kind: 'email', owner: 'u4', done: true, time: '', contactId: 'p15', dealId: '' },
  { id: 'k23', title: 'Pike courtyard photos for the case study', due: '2026-10-06', kind: 'todo', owner: 'u3', done: true, time: '', contactId: 'p16', dealId: '' },
  { id: 'k24', title: 'Saltgrass bar tops delivery check', due: '2026-10-02', kind: 'call', owner: 'u2', done: true, time: '', contactId: 'p19', dealId: '' }
];

export const SEED_PROJECTS = [
  { id: 'j1', name: 'Saltgrass flagship counters', companyId: 'co2', dealId: 'd5', contactId: 'p3', stage: 'installed', start: '2026-09-26', end: '2026-10-10', sqm: 64, value: 18900, lines: ['Marble'], site: '1104 E 6th St, Austin', owner: 'u7', progress: 100, tone: 'amber' },
  { id: 'j2', name: 'Hale & Wren material library', companyId: 'co3', dealId: 'd8', contactId: 'p5', stage: 'delivery', start: '2026-10-06', end: '2026-10-20', sqm: 40, value: 6400, lines: ['Encaustic'], site: '88 Greene St, New York', owner: 'u7', progress: 70, tone: 'teal' },
  { id: 'j3', name: 'Marlow hammam steam room', companyId: 'co5', dealId: 'd10', contactId: 'p7', stage: 'ordered', start: '2026-10-09', end: '2026-11-21', sqm: 210, value: 51800, lines: ['Zellige'], site: '410 Pike St, Seattle', owner: 'u7', progress: 35, tone: 'teal' },
  { id: 'j4', name: 'Pike residence courtyard', companyId: 'co14', dealId: 'd20', contactId: 'p16', stage: 'delivery', start: '2026-10-02', end: '2026-10-24', sqm: 150, value: 19650, lines: ['Limestone'], site: '2215 N Seminary Ave, Chicago', owner: 'u7', progress: 62, tone: 'amber' },
  { id: 'j5', name: 'Saltgrass bar tops', companyId: 'co2', dealId: 'd22', contactId: 'p19', stage: 'ordered', start: '2026-10-11', end: '2026-11-06', sqm: 22, value: 12750, lines: ['Marble'], site: '78 Rainey St, Austin', owner: 'u2', progress: 25, tone: 'cobalt' },
  { id: 'j6', name: 'Arden lobby terrazzo', companyId: 'co1', dealId: 'd1', contactId: 'p1', stage: 'samples', start: '2026-10-30', end: '2026-12-18', sqm: 310, value: 23250, lines: ['Terrazzo'], site: '600 N Michigan Ave, Chicago', owner: 'u7', progress: 15, tone: 'cobalt' },
  { id: 'j7', name: 'Hale & Wren gallery atrium', companyId: 'co3', dealId: 'd7', contactId: 'p4', stage: 'spec', start: '2026-11-04', end: '2027-02-12', sqm: 760, value: 88600, lines: ['Terrazzo'], site: '19 Hudson Yards Plaza, New York', owner: 'u3', progress: 5, tone: 'slate' },
  { id: 'j8', name: 'Marlow plunge pools', companyId: 'co5', dealId: 'd11', contactId: 'p22', stage: 'spec', start: '2026-10-28', end: '2026-12-22', sqm: 160, value: 38750, lines: ['Zellige'], site: '77 Ballard Ave, Seattle', owner: 'u2', progress: 8, tone: 'teal' },
  { id: 'j9', name: 'Osei showroom wall', companyId: 'co6', dealId: 'd23', contactId: 'p24', stage: 'samples', start: '2026-10-24', end: '2026-11-14', sqm: 36, value: 7800, lines: ['Zellige'], site: '241 Wythe Ave, Brooklyn', owner: 'u3', progress: 18, tone: 'citron' }
];

export const SEED_PAYOUTS = [
  { id: 'po1', userId: 'u2', period: 'Sep 2026', amount: 4185, status: 'paid', on: '2026-10-05' },
  { id: 'po2', userId: 'u3', period: 'Sep 2026', amount: 1960, status: 'paid', on: '2026-10-05' },
  { id: 'po3', userId: 'u1', period: 'Sep 2026', amount: 2240, status: 'paid', on: '2026-10-05' },
  { id: 'po4', userId: 'u4', period: 'Sep 2026', amount: 880, status: 'paid', on: '2026-10-05' },
  { id: 'po5', userId: 'u2', period: 'Oct 2026', amount: 5308, status: 'scheduled', on: '2026-11-05' },
  { id: 'po6', userId: 'u3', period: 'Oct 2026', amount: 1301, status: 'scheduled', on: '2026-11-05' }
];

export const SEED_SEQUENCES = [
  { id: 's1', name: 'New hotel openings', audience: 'Hotel design directors', owner: 'u5', active: true, enrolled: 84, replied: 23, booked: 9, tone: 'cobalt', steps: [{ day: 0, kind: 'email', subject: 'Lobby floors that outlast the brand refresh' }, { day: 3, kind: 'linkedin', subject: 'Connect + share the Arden mock-up' }, { day: 6, kind: 'sample', subject: 'Terrazzo chip box' }, { day: 10, kind: 'call', subject: 'Did the chips land?' }, { day: 16, kind: 'email', subject: 'Case study: 220 rooms, 9 weeks' }] },
  { id: 's2', name: 'Architect specifier intro', audience: 'Architecture studios, 10–80 staff', owner: 'u3', active: true, enrolled: 132, replied: 41, booked: 17, tone: 'slate', steps: [{ day: 0, kind: 'email', subject: 'A material library your juniors will use' }, { day: 4, kind: 'email', subject: 'CPD lunch & learn: terrazzo specs' }, { day: 9, kind: 'call', subject: 'Book the lunch & learn' }, { day: 14, kind: 'sample', subject: 'Library starter set' }] },
  { id: 's3', name: 'Restaurant refits', audience: 'Owners & group ops', owner: 'u2', active: true, enrolled: 57, replied: 12, booked: 5, tone: 'amber', steps: [{ day: 0, kind: 'email', subject: 'Counters that survive a Saturday service' }, { day: 5, kind: 'call', subject: 'Quick call on your next refit' }, { day: 12, kind: 'email', subject: 'Before/after: Saltgrass flagship' }] },
  { id: 's4', name: 'Win-back: quiet accounts', audience: 'No touch in 90 days', owner: 'u4', active: false, enrolled: 29, replied: 4, booked: 1, tone: 'sky', steps: [{ day: 0, kind: 'email', subject: 'New porcelain range, half the lead time' }, { day: 7, kind: 'call', subject: 'Check-in' }] },
  { id: 's5', name: 'Wellness & spa', audience: 'Spa owners and directors', owner: 'u2', active: true, enrolled: 38, replied: 14, booked: 6, tone: 'teal', steps: [{ day: 0, kind: 'email', subject: 'Steam-rated zellige, glazed in-house' }, { day: 4, kind: 'sample', subject: 'Glaze set: Sea Glass, Ember, Bone' }, { day: 9, kind: 'call', subject: 'Which glaze won?' }, { day: 15, kind: 'email', subject: 'The Marlow hammam, start to finish' }] }
];

export const SEED_TEMPLATES = [
  { id: 'tp1', name: 'Warm intro after an event', category: 'Intro', subject: 'Great to meet you at {{event}}', body: 'Hi {{first_name}},\n\nGood to meet you at {{event}}. You mentioned {{project}} — we did something close for The Arden Hotel last spring. Happy to send a chip box so your team can hold the material.\n\nInes', uses: 142, replyRate: 34, updated: '2026-10-02' },
  { id: 'tp2', name: 'Samples are on the way', category: 'Samples', subject: 'Your samples ship today', body: 'Hi {{first_name}},\n\nYour {{line}} samples left the studio this morning — tracking below. I’ve added a care card so the team can test stains.\n\nInes', uses: 268, replyRate: 41, updated: '2026-09-21' },
  { id: 'tp3', name: 'Nudge after samples', category: 'Follow-up', subject: 'Which one made the cut?', body: 'Hi {{first_name}},\n\nDid a favourite emerge from the samples? If it helps, I can bring two finishes to your next design review.\n\nInes', uses: 211, replyRate: 29, updated: '2026-10-08' },
  { id: 'tp4', name: 'Proposal cover note', category: 'Proposal', subject: 'Proposal: {{deal}}', body: 'Hi {{first_name}},\n\nAttached is the proposal for {{deal}} — {{sqm}} m², lead time {{weeks}} weeks. The price holds until {{date}}.\n\nInes', uses: 96, replyRate: 52, updated: '2026-09-30' },
  { id: 'tp5', name: 'Thanks after install', category: 'Thanks', subject: 'It looks wonderful', body: 'Hi {{first_name}},\n\nThe photos from site are lovely. Thank you for trusting us with it. Could we feature it as a case study?\n\nInes', uses: 58, replyRate: 63, updated: '2026-08-14' },
  { id: 'tp6', name: 'Specifier CPD invite', category: 'Intro', subject: 'Lunch & learn for your studio', body: 'Hi {{first_name}},\n\nWe run a 45-minute CPD on specifying terrazzo and zellige — lunch included, at your studio. Any Thursday in {{month}} work?\n\nPriya', uses: 77, replyRate: 38, updated: '2026-09-11' },
  { id: 'tp7', name: 'Lead-time heads-up', category: 'Follow-up', subject: 'A note on lead times', body: 'Hi {{first_name}},\n\nQuick heads-up: {{line}} is running at {{weeks}} weeks. Locking the order this month keeps your install date.\n\nInes', uses: 39, replyRate: 27, updated: '2026-10-10' },
  { id: 'tp8', name: 'Negotiation: volume break', category: 'Proposal', subject: 'Revised pricing for {{deal}}', body: 'Hi {{first_name}},\n\nWe can offer {{discount}}% on the full area if the order lands by {{date}}. Everything else in the proposal stays the same.\n\nInes', uses: 44, replyRate: 57, updated: '2026-10-01' }
];

export const SEED_THREADS = [
  { id: 'th1', contactId: 'p1', channel: 'email', subject: 'Terrazzo contract — final', unread: 2, starred: true, archived: false, messages: [{ from: 'me', text: 'Hi Daniela — the revised contract is attached with the 4% volume break on the full 310 m².', at: '2026-10-12', time: '16:05' }, { from: 'them', text: 'Thank you! Marcus is reviewing the payment terms today.', at: '2026-10-13', time: '09:20' }, { from: 'them', text: 'One question: can the brass strips be 3mm instead of 5mm at the bar end?', at: '2026-10-14', time: '08:47' }] },
  { id: 'th2', contactId: 'p3', channel: 'whatsapp', subject: 'Nine venues', unread: 1, starred: false, archived: false, messages: [{ from: 'them', text: 'Loved the porcelain at the flagship. Can we see it in a darker tone for the bars?', at: '2026-10-13', time: '16:40' }, { from: 'me', text: 'Yes — I’ll bring Basalt and Smoke on Thursday.', at: '2026-10-13', time: '17:02' }, { from: 'them', text: 'Perfect. Also need pricing for 2,140 m² across all nine.', at: '2026-10-14', time: '07:55' }] },
  { id: 'th3', contactId: 'p7', channel: 'email', subject: 'Hammam install dates', unread: 0, starred: false, archived: false, messages: [{ from: 'them', text: 'The installer can start November 2. Does that work for delivery?', at: '2026-10-12', time: '12:10' }, { from: 'me', text: 'Delivery lands Oct 30, so yes. Hanna will confirm the crate count.', at: '2026-10-12', time: '13:40' }] },
  { id: 'th4', contactId: 'p10', channel: 'email', subject: 'Key West lobby proposal', unread: 1, starred: true, archived: false, messages: [{ from: 'me', text: 'Proposal attached: 640 m² of Calacatta Viola alternative in honed finish.', at: '2026-10-09', time: '15:00' }, { from: 'them', text: 'Board meets on the 15th. Can you join for ten minutes?', at: '2026-10-14', time: '09:31' }] },
  { id: 'th5', contactId: 'p4', channel: 'email', subject: 'Atrium mock-up', unread: 0, starred: false, archived: false, messages: [{ from: 'them', text: 'The mock-up panel looks great in daylight. Client wants a bit more contrast in the chips.', at: '2026-10-08', time: '11:15' }, { from: 'me', text: 'We can push the black chips from 12% to 18%. New panel by Friday.', at: '2026-10-08', time: '12:40' }] },
  { id: 'th6', contactId: 'p6', channel: 'whatsapp', subject: 'Tower B samples', unread: 0, starred: false, archived: false, messages: [{ from: 'them', text: 'Samples arrived. The flamed limestone is the favourite.', at: '2026-10-06', time: '10:00' }] },
  { id: 'th7', contactId: 'p14', channel: 'email', subject: 'Shopfront tile', unread: 0, starred: false, archived: false, messages: [{ from: 'me', text: 'Hi Nadia, I can measure up on the 23rd at 8:30 before you open.', at: '2026-10-05', time: '08:30' }, { from: 'them', text: 'Great, see you then!', at: '2026-10-05', time: '09:12' }] },
  { id: 'th8', contactId: 'p22', channel: 'email', subject: 'Plunge pool quote', unread: 0, starred: false, archived: false, messages: [{ from: 'me', text: 'Revised quote attached — we kept the hand-glazed edge tiles.', at: '2026-10-13', time: '10:30' }, { from: 'them', text: 'Thanks Tomás, reviewing with Greta tonight.', at: '2026-10-13', time: '18:02' }] }
];

export const SEED_PLAYBOOKS = [
  { id: 'b1', title: 'The first call with a hotel design director', author: 'Ines Okafor', minutes: 6, category: 'Hospitality', progress: 100, saved: true, tone: 'cobalt', branch: 'Bandra', summary: 'Hotels buy floors for twenty years and brands for five. Sell the twenty.', points: ['Open with their opening date, not your range.', 'Ask who signs off: design, procurement or the owner — usually all three.', 'Offer a mock-up panel before a price.', 'Leave with a date for the sample review.'] },
  { id: 'b2', title: 'Specifying terrazzo without surprises', author: 'Priya Raman', minutes: 9, category: 'Specification', progress: 60, saved: true, tone: 'slate', branch: 'Andheri', summary: 'Most terrazzo complaints start in the spec, not on site.', points: ['Name the matrix colour and chip size range.', 'Write divider strip metal and thickness into the spec.', 'Specify sealer and maintenance in the same document.', 'Ask for a 1 m² mock-up in the actual light.'] },
  { id: 'b3', title: 'Volume breaks that don’t eat margin', author: 'Ines Okafor', minutes: 5, category: 'Negotiation', progress: 0, saved: false, tone: 'amber', branch: 'All Branches', summary: 'Trade a discount for something you want: a date, a case study, a second site.', points: ['Never discount the first ask.', 'Tie every percent to a deadline.', 'Offer delivery terms before price.', 'Put the give-get in writing.'] },
  { id: 'b4', title: 'Zellige: what to tell clients about variation', author: 'Hanna Lindqvist', minutes: 4, category: 'Product', progress: 100, saved: false, tone: 'teal', branch: 'Bandra', summary: 'Hand-made tiles vary. Say it early and it becomes the charm.', points: ['Show a whole box, not one tile.', 'Explain lippage and why it is normal.', 'Recommend a 10% overage.', 'Photograph the dry lay before grout.'] },
  { id: 'b5', title: 'Discovery questions that find the budget', author: 'Tomás Reyes', minutes: 7, category: 'Discovery', progress: 30, saved: true, tone: 'citron', branch: 'Andheri', summary: 'People rarely say the number. They say the date, the brand and the last supplier.', points: ['What did you use last time, and what went wrong?', 'When must guests walk on it?', 'Who else is quoting?', 'What happens if it slips a month?'] },
  { id: 'b6', title: 'Restaurant counters: the Saturday test', author: 'Tomás Reyes', minutes: 5, category: 'Hospitality', progress: 0, saved: false, tone: 'amber', branch: 'Bandra', summary: 'Lemon, wine and hot pans. Choose the stone that survives all three.', points: ['Quartzite and honed granite before marble for bars.', 'Seal before handover, again at 90 days.', 'Show a stain test on their own sample.'] },
  { id: 'b7', title: 'Reading an architect’s drawing set fast', author: 'Priya Raman', minutes: 11, category: 'Specification', progress: 10, saved: false, tone: 'slate', branch: 'All Branches', summary: 'Find the finishes schedule first; everything else follows.', points: ['Finishes schedule → room data sheets → details.', 'Note substrate and underfloor heating.', 'Check movement joints against tile size.'] },
  { id: 'b8', title: 'Limestone outdoors: freeze, slip and salt', author: 'Callum Fraser', minutes: 6, category: 'Product', progress: 0, saved: false, tone: 'sky', branch: 'Andheri', summary: 'Outdoor stone fails at the edges of the climate. Ask where it will live.', points: ['Flamed or bush-hammered for slip.', 'Check frost rating for the region.', 'Avoid de-icing salts on soft stone.'] },
  { id: 'b9', title: 'Closing the quarter without discounting', author: 'Ines Okafor', minutes: 8, category: 'Negotiation', progress: 0, saved: false, tone: 'cobalt', branch: 'All Branches', summary: 'Pull dates forward with service, not with price.', points: ['Offer to hold a production slot.', 'Bring the install date forward as the reason.', 'Ask for a deposit instead of a discount.'] }
];

export const SEED_NOTICES = [
  { id: 'n1', text: 'Daniela Ferraz replied about the brass strips', at: TODAY, time: '08:47', read: false, route: '/inbox/th1', kind: 'message' },
  { id: 'n2', text: 'Invoice CM-2044 to Rowan & Pike is 5 days overdue', at: TODAY, time: '08:00', read: false, route: '/finance/invoices', kind: 'invoice' },
  { id: 'n3', text: 'Hector Ruiz asked you to join the Brightwater board call', at: TODAY, time: '09:31', read: false, route: '/inbox/th4', kind: 'message' },
  { id: 'n4', text: 'Saltgrass bar tops moved to Won — $12,750', at: '2026-10-11', time: '15:20', read: true, route: '/deals/board', kind: 'deal' },
  { id: 'n5', text: '3 tasks due today', at: TODAY, time: '07:00', read: true, route: '/calendar', kind: 'task' },
  { id: 'n6', text: 'Weekly digest is ready', at: '2026-10-12', time: '07:00', read: true, route: '/reports', kind: 'system' }
];

export const SEED_TICKETS = [
  { id: 'tk1', subject: 'Export to our accounting tool', topic: 'Billing', body: 'Can invoices sync to our ledger?', at: '2026-10-02', status: 'answered', createdBy: 'ines@caldermoss.co' }
];

export const SEED_DASHBOARD_METRICS = [
  { id: 'dm1', order: 1, monthKey: '2025-11', label: 'Nov', wonHistorical: 148400, pipelineHistorical: 262000, targetRevenue: 140000, ytdPriorWon: 0 },
  { id: 'dm2', order: 2, monthKey: '2025-12', label: 'Dec', wonHistorical: 121250, pipelineHistorical: 214500, targetRevenue: 140000, ytdPriorWon: 0 },
  { id: 'dm3', order: 3, monthKey: '2026-01', label: 'Jan', wonHistorical: 96800, pipelineHistorical: 248900, targetRevenue: 120000, ytdPriorWon: 0 },
  { id: 'dm4', order: 4, monthKey: '2026-02', label: 'Feb', wonHistorical: 133900, pipelineHistorical: 301400, targetRevenue: 140000, ytdPriorWon: 0 },
  { id: 'dm5', order: 5, monthKey: '2026-03', label: 'Mar', wonHistorical: 158350, pipelineHistorical: 288200, targetRevenue: 150000, ytdPriorWon: 0 },
  { id: 'dm6', order: 6, monthKey: '2026-04', label: 'Apr', wonHistorical: 171200, pipelineHistorical: 336750, targetRevenue: 160000, ytdPriorWon: 0 },
  { id: 'dm7', order: 7, monthKey: '2026-05', label: 'May', wonHistorical: 149650, pipelineHistorical: 354100, targetRevenue: 160000, ytdPriorWon: 0 },
  { id: 'dm8', order: 8, monthKey: '2026-06', label: 'Jun', wonHistorical: 186300, pipelineHistorical: 341600, targetRevenue: 170000, ytdPriorWon: 0 },
  { id: 'dm9', order: 9, monthKey: '2026-07', label: 'Jul', wonHistorical: 203450, pipelineHistorical: 389300, targetRevenue: 180000, ytdPriorWon: 0 },
  { id: 'dm10', order: 10, monthKey: '2026-08', label: 'Aug', wonHistorical: 177900, pipelineHistorical: 402850, targetRevenue: 180000, ytdPriorWon: 0 },
  { id: 'dm11', order: 11, monthKey: '2026-09', label: 'Sep', wonHistorical: 194120, pipelineHistorical: 431900, targetRevenue: 190000, ytdPriorWon: 0 },
  { id: 'dm12', order: 12, monthKey: '2026-10', label: 'Oct', wonHistorical: 0, pipelineHistorical: 0, targetRevenue: 200000, ytdPriorWon: 812400 }
];

export const seedWorkspaceData = async ({ force = false } = {}) => {
  const companyBranch = new Map(
    SEED_COMPANIES.map((c, idx) => [c.id, idx % 2 === 0 ? 'Bandra' : 'Andheri'])
  );
  const ownerBranch = { u1: 'Bandra', u2: 'Bandra', u3: 'Andheri', u4: 'Andheri', u5: 'Andheri', u6: 'Andheri', u7: 'Bandra', u8: 'Bandra', u9: 'Bandra' };
  const teamDocs = SEED_TEAM_MEMBERS.map((m) => ({ ...m, branch: ownerBranch[m.id] || 'Bandra' }));
  const companyDocs = SEED_COMPANIES.map((c) => ({ ...c, branch: companyBranch.get(c.id) || 'Bandra' }));
  const peopleDocs = SEED_PEOPLE.map((p) => ({ ...p, branch: companyBranch.get(p.companyId) || ownerBranch[p.owner] || 'Bandra' }));
  const dealDocs = SEED_DEALS.map((d) => ({ ...d, branch: companyBranch.get(d.companyId) || ownerBranch[d.owner] || 'Bandra' }));
  const personBranch = new Map(peopleDocs.map((p) => [p.id, p.branch]));
  const dealBranch = new Map(dealDocs.map((d) => [d.id, d.branch]));
  const touchDocs = buildSeedTouches().map((t) => ({ ...t, branch: dealBranch.get(t.dealId) || personBranch.get(t.contactId) || ownerBranch[t.by] || 'Bandra' }));
  const taskDocs = SEED_TASKS.map((k) => ({ ...k, branch: dealBranch.get(k.dealId) || personBranch.get(k.contactId) || ownerBranch[k.owner] || 'Bandra' }));
  const projectDocs = SEED_PROJECTS.map((p) => ({ ...p, branch: companyBranch.get(p.companyId) || dealBranch.get(p.dealId) || ownerBranch[p.owner] || 'Bandra' }));
  const seqDocs = SEED_SEQUENCES.map((s) => ({ ...s, branch: ownerBranch[s.owner] || 'Bandra' }));
  const tplDocs = SEED_TEMPLATES.map((t, idx) => ({ ...t, branch: idx % 2 === 0 ? 'Bandra' : 'Andheri' }));
  const threadDocs = SEED_THREADS.map((th) => ({ ...th, branch: personBranch.get(th.contactId) || 'Bandra' }));
  const ticketDocs = SEED_TICKETS.map((tk) => ({ ...tk, branch: 'Bandra' }));

  const entries = [
    [TeamMember, teamDocs],
    [WorkspaceCompany, companyDocs],
    [WorkspacePerson, peopleDocs],
    [Deal, dealDocs],
    [Touchpoint, touchDocs],
    [CalendarTask, taskDocs],
    [WorkspaceProject, projectDocs],
    [CommissionPayout, SEED_PAYOUTS],
    [OutreachSequence, seqDocs],
    [OutreachTemplate, tplDocs],
    [InboxThread, threadDocs],
    [Playbook, SEED_PLAYBOOKS],
    [Notice, SEED_NOTICES],
    [SupportTicket, ticketDocs],
    [DashboardMonthlyMetric, SEED_DASHBOARD_METRICS]
  ];

  for (const [Model, docs] of entries) {
    if (force) {
      await Model.deleteMany({});
      if (docs.length) await Model.insertMany(docs, { ordered: false });
    } else {
      const count = await Model.countDocuments();
      if (count === 0 && docs.length) {
        await Model.insertMany(docs, { ordered: false });
      }
    }
  }
};
