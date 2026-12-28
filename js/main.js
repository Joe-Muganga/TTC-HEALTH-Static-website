import { db } from './supabase.js';
const root = new URL('../', import.meta.url);
const page = location.pathname.split('/').pop().replace('.html', '');

// 1. One route table for the whole site
const services = ['reception-billing', 'consultation', 'pharmacy', 'laboratory', 'ultrasound-imaging', 'injection-room', 'ward', 'emergency'];
const files = { '': 'index', services: 'services', 'health-library': 'health-library', education: 'health-library', appointments: 'appointments/book',
  about: 'ecosystem', partnerships: 'partnerships', giving: 'giving', contact: 'utility-legal', legal: 'utility-legal', feedback: 'feedback', admin: 'admin' };
const views = { clinic: 'clinic', 'school-of-health': 'school', 'business-developers': 'developers', 'digi-health': 'digi-health' };

function resolve(route) {
  const [path, anchor] = route.split('#');
  const [, first, second, third] = path.split('/');
  if (!(first in files)) return null;
  let file = files[first], hash = '', section = anchor || '';
  if (first === 'about') { hash = views[second] || 'overview'; section = third || anchor || ''; }
  else if (first === 'services') { const i = services.indexOf(second); if (i > -1) hash = 'dept-' + i; }
  else if (first === 'giving') { hash = anchor || second || 'partner'; }
  else if (first === 'legal') hash = second;
  else if (first === 'education') hash = 'lifestyle';
  else if (first === 'health-library') {
    hash = second === 'symptoms' ? 'symptoms' : anchor === 'family-health' ? 'lifestyle' : 'conditions'; section = '';
  } else if (first === 'partnerships') section = anchor || second || '';
  else if (first === 'appointments') {
    if (second === 'patient-pathway') { file = 'services'; hash = 'pathway'; }
    if (second === 'prep-guides') section = 'faqs';
  }
  const url = new URL(file + '.html', root);
  if (section) url.searchParams.set('s', section);
  url.hash = hash;
  return url;
}
function routeOf(a) {
  if (a.dataset.route) return a.dataset.route;
  const href = a.getAttribute('href') || '';
  if (href.startsWith('/')) return href;
  const [path, hash] = href.split('#');
  if (!/^[\w./-]+\.html$/.test(path)) return null;
  const name = path.split('/').pop().toLowerCase().replace('.html', '').replace('appointments-book', 'book');
  const key = name === 'book' ? 'appointments' : name === 'index' ? '' : Object.keys(files).find(k => files[k] === name);
  return key === undefined ? null : '/' + key + (hash ? '#' + hash : '');
}
function fixLinks() {
  document.querySelectorAll('a[href]').forEach(a => {
    const route = routeOf(a), url = route && resolve(route);
    if (!url || a.href === url.href) return;
    a.dataset.route = route;
    a.href = url.href;
  });
}
// Runs before the pages' own preview handlers, which used to block navigation
window.addEventListener('click', event => {
  const a = event.target.closest('a[href]');
  if (!a || event.button || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const route = routeOf(a), url = route && resolve(route);
  if (!url) return;
  event.preventDefault();
  if (a.matches('[data-form], [data-way], [data-view], [data-prep]')) return; // handled on this page
  event.stopImmediatePropagation();
  const samePage = url.pathname === location.pathname;
  location.assign(url.href);
  if (samePage && url.search === location.search) location.reload();
}, true);
// Open the section or department that the link asked for
function arrive() {
  const dept = location.hash.match(/^#dept-(\d)$/);
  if (dept) document.querySelector(`[data-dept="${dept[1]}"]`)?.click();
  const section = new URLSearchParams(location.search).get('s');
  if (!section) return;
  const track = document.getElementById('track');
  if (track && ['affiliate', 'invest'].includes(section)) track.value = section;
  document.getElementById(section)?.scrollIntoView();
}

// 2. Which forms save where
const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max) || null;
const adapters = {
  book: f => ['appointments', {
    full_name: clean(f['Full name'] || f['Patient name']), phone: clean(f['Phone number'], 20),
    email: clean(f['Email (optional)']), service: clean(f.service), preferred_date: f['Preferred date'],
    note: clean(f.note, 1000),
    details: { date_of_birth: f['Date of birth'], patient_number: f['Patient number'], referrer: f['Your name'], facility: f['Facility name'] } }],
  feedback: (f, form) => {
    const anonymous = 'Anonymous' in f;
    const group = document.querySelector('[role=tab][aria-selected=true]')?.textContent;
    return ['feedback', { client_group: group, is_anonymous: anonymous,
      rating: f.Rating ? Number(f.Rating) : null, message: clean(f.Message, 2000),
      name: anonymous ? null : clean(f.Name), contact: anonymous ? null : clean(f.Contact),
      details: { department: f.Department, type: f['Type of feedback'] || f['Feedback type'], course: f['Course or workshop'],
        service_area: f['Service area'], product: f.Product, about: f['Feedback about'], organisation: f.Organisation,
        follow_up: !anonymous && !!form.querySelector('#follow')?.checked } }];
  },
  other: (f, form) => ['inquiries', {
    kind: { partnerships: f.track || 'affiliate', giving: 'ngo', 'utility-legal': 'contact' }[page] || 'ecosystem',
    name: clean(f.name || form.querySelector('#name')?.value),
    contact: clean(f.email || f.contact || form.querySelector('#reply')?.value),
    organisation: clean(f.org || f.facility),
    message: clean(f.msg || f.notes || f.message || form.querySelector('#message')?.value, 2000),
    details: { region: f.region, type: f.type, course: f.course, format: f.format,
      department: form.querySelector('#dept')?.value } }]
};
const isPublicForm = form => page !== 'admin' && !form.matches('[data-search], [method=dialog]');

// 3. Consent box and honeypot (book.html already has its own consent box)
function prepare() {
  fixLinks();
  document.querySelectorAll('form').forEach(form => {
    if (!isPublicForm(form) || form.querySelector('[name=website]')) return;
    form.insertAdjacentHTML('beforeend', `<label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="consent" required style="width:auto">
      <span>I consent to TTC Health storing these details, including on servers outside Uganda, to handle my request.</span></label>
      <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">`);
    const button = form.querySelector('button:not([type=button])');
    if (button) form.append(button);
  });
}
prepare();
setTimeout(arrive, 100);
new MutationObserver(prepare).observe(document.body, { childList: true, subtree: true });

// 4. Runs before each page's demo handler and replaces it
window.addEventListener('submit', async event => {
  const form = event.target;
  if (!isPublicForm(form)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (!form.reportValidity()) return;
  let status = form.querySelector('.ttc-status');
  if (!status) { form.insertAdjacentHTML('beforeend', '<p class="ttc-status" role="status"></p>'); status = form.lastElementChild; }
  const say = text => { status.textContent = text; };
  const f = Object.fromEntries(new FormData(form));
  if (f.website) return say('Thank you.');
  if (!db) return say('Not sent: the database is not connected yet.');
  const [table, row] = (adapters[page] || adapters.other)(f, form);
  const button = form.querySelector('button:not([type=button])');
  if (button) button.disabled = true;
  say('Sending…');
  try {
    const { error } = await db.from(table).insert({ ...row, consent: true });
    if (error) throw error;
    form.reset();
    say('Thank you. We have received your submission.');
  } catch (e) {
    say('Sorry, this was not sent. Check your details and try again, or call the clinic.');
  } finally {
    if (button) button.disabled = false;
  }
}, true);
