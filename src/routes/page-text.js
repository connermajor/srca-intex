// =====================================================================================================
// src/routes/page-text.js: "Page Text" in the admin area: staff edit the words of the pillar pages with drafts, publishing and history.
// Mounted at /admin/page-text by src/routes/admin.js, so every route here already has a signed-in user whose role was re-read on this request.
//
//   GET  /admin/page-text                       the pages, whether each has a draft waiting, and what is live
//   GET  /admin/page-text/:key                  edit one page (the form starts from the draft, else the live text, else the built-in text)
//   POST /admin/page-text/:key/save             save into the draft                       (editor, admin)
//   POST /admin/page-text/:key/publish          save, then make the draft live            (editor, admin)
//   POST /admin/page-text/:key/discard          throw the draft away                      (editor, admin)
//   GET  /admin/page-text/:key/history          every version: who, when, what changed
//   POST /admin/page-text/:key/restore/:vid     copy an old version into the draft        (editor, admin)
// Every change is written to the audit log. The rules themselves are in src/lib/site-pages.js.
// =====================================================================================================
const express = require('express');
const { PAGE_TEXT_ACCESS } = require('../lib/tables');
const { audit } = require('../lib/audit');
const { renderBody } = require('../lib/format');
const sp = require('../lib/site-pages');

const UNIQUE_VIOLATION = '23505';
const notFound = () => Object.assign(new Error('That page could not be found.'), { status: 404 });
const forbidden = () => Object.assign(new Error('Your role does not allow that. Ask an admin if you need it.'), { status: 403 });

function pageTextRoutes(pool) {
  const router = express.Router();

  router.use((req, res, next) => {
    const role = req.session.user.role;
    if (!PAGE_TEXT_ACCESS.read.includes(role)) return next(forbidden());
    req.can = { write: PAGE_TEXT_ACCESS.write.includes(role) };
    Object.assign(res.locals, { can: req.can, renderBody });
    return next();
  });
  const need = (permission) => (req, res, next) => (req.can[permission] ? next() : next(forbidden()));
  // An unknown key is a 404 before any query runs. Keys are only ever the ones in src/lib/site-pages.js.
  router.param('key', (req, res, next, value) => (sp.pageByKey(value) ? next() : next(notFound())));
  router.param('vid', (req, res, next, value) => (/^\d{1,9}$/.test(value) ? next() : next(notFound())));

  const userId = (req) => req.session.user.id;

  /** The edit form: what the editor sees, with the saved state beside it. */
  async function renderEdit(res, key, values, errors = {}, status = 200) {
    const state = await sp.getPageState(pool, key);
    const start = state.draft ? { summary: state.draft.page_summary, lead: state.draft.page_lead, body: state.draft.page_body, note: state.draft.version_note || '' }
      : state.published ? { summary: state.published.page_summary, lead: state.published.page_lead, body: state.published.page_body, note: '' }
        : { ...state.page.defaults, note: '' };
    res.status(status).render('admin/page-text/edit', { title: `Edit ${state.page.title}`, state, values: values || start, errors, LIMITS: sp.LIMITS });
  }

  router.get('/', async (req, res) => res.render('admin/page-text/list', { title: 'Page Text', rows: await sp.listPages(pool) }));

  router.get('/:key', (req, res) => renderEdit(res, req.params.key, null));

  /** Save (and optionally publish). One handler so the two buttons cannot disagree about validation. */
  async function saveAndMaybePublish(req, res, publish) {
    const key = req.params.key;
    const { values, errors } = sp.validatePageText(req.body);
    if (Object.keys(errors).length) return renderEdit(res, key, values, errors, 422);
    let number;
    try {
      number = await sp.saveDraft(pool, key, values, userId(req));
    } catch (err) {
      // Two editors started the first draft of the same page at the same moment: one of them gets this.
      if (err.code === UNIQUE_VIOLATION) return renderEdit(res, key, values, { body: 'Someone else saved a draft of this page at the same moment. Open the page again to see their version, then make your changes.' }, 409);
      throw err;
    }
    const title = sp.pageByKey(key).title;
    if (!publish) {
      await audit(pool, req, 'page_draft_saved', `${title} (${key}, draft version ${number})`);
      req.flash('success', `Saved the draft of "${title}". Visitors still see the live text until you publish.`);
      return res.redirect(`/admin/page-text/${key}`);
    }
    const live = await sp.publishDraft(pool, key, userId(req));
    await audit(pool, req, 'page_published', `${title} (${key}, version ${live})`);
    req.flash('success', `Published "${title}" (version ${live}). Visitors now see it.`);
    return res.redirect(`/admin/page-text/${key}`);
  }
  router.post('/:key/save', need('write'), (req, res) => saveAndMaybePublish(req, res, false));
  router.post('/:key/publish', need('write'), (req, res) => saveAndMaybePublish(req, res, true));

  router.post('/:key/discard', need('write'), async (req, res) => {
    const title = sp.pageByKey(req.params.key).title;
    const had = await sp.discardDraft(pool, req.params.key);
    if (had) await audit(pool, req, 'page_draft_discarded', `${title} (${req.params.key})`);
    req.flash(had ? 'success' : 'error', had ? `Discarded the draft of "${title}". The live text is unchanged.` : 'There was no draft to discard.');
    return res.redirect(`/admin/page-text/${req.params.key}`);
  });

  router.get('/:key/history', async (req, res) => {
    const state = await sp.getPageState(pool, req.params.key);
    res.render('admin/page-text/history', { title: `History: ${state.page.title}`, state });
  });

  router.post('/:key/restore/:vid', need('write'), async (req, res) => {
    const number = await sp.restoreVersion(pool, req.params.key, Number(req.params.vid), userId(req));
    if (number === null) throw notFound();
    const title = sp.pageByKey(req.params.key).title;
    await audit(pool, req, 'page_version_restored', `${title} (${req.params.key}) into draft version ${number}`);
    req.flash('success', `Copied that version into the draft of "${title}". Read it, then publish when you are ready.`);
    return res.redirect(`/admin/page-text/${req.params.key}`);
  });

  return router;
}

module.exports = { pageTextRoutes };
