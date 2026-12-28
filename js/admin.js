// Uses the globals in admin.html: data, signedIn, render, toast
import { db } from './supabase.js';
const $ = id => document.getElementById(id);
const note = $('loginForm').querySelector('.muted');
note.textContent = 'Staff sign-in.';
data.subs = [];
window.save = () => { render(); toast('Preview only: this change is not saved to the database'); };
render();

const sources = { feedback: 'Patient Feedback', appointments: 'Appointment Request', inquiries: 'Partnership Inquiry' };
async function loadInbox() {
  const results = await Promise.all(Object.keys(sources).map(t =>
    db.from(t).select('*').order('created_at', { ascending: false }).limit(200)));
  if (results.some(r => r.error)) return toast('Could not load submissions');
  data.subs = Object.keys(sources).flatMap((table, i) => results[i].data.map(r => ({
    id: r.id, table, type: sources[table], status: r.status, at: r.created_at,
    from: r.is_anonymous ? 'Anonymous' : [r.full_name || r.name, r.phone || r.contact].filter(Boolean).join(', ') || 'Not given',
    text: [r.service, r.preferred_date, r.note, r.message].filter(Boolean).join(' | ')
  }))).sort((a, b) => b.at.localeCompare(a.at));
  render();
}
async function enter() {
  const { data: staff } = await db.from('staff_profiles').select('role').maybeSingle();
  if (!staff) { await db.auth.signOut(); note.textContent = 'This account has no staff access.'; return; }
  signedIn = true;
  $('login').close();
  await loadInbox();
}
window.addEventListener('submit', async e => {
  if (e.target.id !== 'loginForm') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!db) { note.textContent = 'Add your Supabase keys in js/config.js first.'; return; }
  const { error } = await db.auth.signInWithPassword({
    email: e.target.querySelector('[type=email]').value, password: e.target.querySelector('[type=password]').value });
  if (error) { note.textContent = 'Sign-in failed.'; return; }
  e.target.reset();
  await enter();
}, true);
window.addEventListener('change', async e => {
  const index = e.target.dataset.status;
  if (index === undefined) return;
  e.stopImmediatePropagation();
  const row = data.subs[index];
  const { error } = await db.from(row.table).update({ status: e.target.value }).eq('id', row.id);
  if (!error) row.status = e.target.value;
  render();
  toast(error ? 'Update failed' : 'Status updated');
}, true);
$('signout').addEventListener('click', async () => { await db?.auth.signOut(); location.reload(); });
if (db && (await db.auth.getSession()).data.session) await enter();
