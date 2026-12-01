// Which castle am I in? Phone viewport 390×844. Serve this folder on :8765 first.
const { chromium } = require(process.env.PW || 'playwright-core');
const assert = require('assert'), fs = require('fs');
const SH = '/opt/cursor/artifacts/';
const U = 'http://localhost:8765/';
const sr = (due) => ({ level: 0, due: due, interval: 1, lapses: 0, reviews: 1, last: '2020-01-01' });
const mk = (id, stop, text, image, due) => ({ id: id, stop: stop, text: text, image: image, sr: sr(due || '2020-01-01') });
const SEED = {
  prefs: { introSkipped: true },
  castles: [
    { id: 'house', title: 'King Street house', route: 'Childhood home', built: true, chunks: [
      mk('h1', 'Front door', 'Milk', 'A giant milk bottle is stuck in the front door, glugging cold milk over the step.'),
      mk('h2', 'Kitchen', 'Bread', 'The kitchen table is one warm loaf, and the toaster is buttering it.'),
      mk('h3', 'Back garden', 'Soap', 'A bar of soap the size of a car skids across the lawn.')
    ] },
    { id: 'cathedral', title: "St Patrick's Cathedral", route: 'West door to the high altar', built: true, chunks: [
      mk('c1', 'Front door', 'Welcome', 'The west door bows as you come in and hands you a huge golden key.'),
      mk('c2', 'Nave', 'The reading', 'The pews are open books, flapping their pages like wings.'),
      mk('c3', 'Lady chapel', 'The blessing', 'Candles in the chapel spell the blessing in tall bright letters.')
    ] },
    { id: 'same', title: 'Parish hall', route: 'Parish hall', built: true, chunks: [
      mk('p1', 'Side door', 'Notices', 'The noticeboard is shouting the notices through a megaphone.', '2099-01-01')
    ] }
  ]
};

(async () => {
  fs.mkdirSync(SH, { recursive: true });
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/126.0.2592.87 Version/17.0 Mobile/15E148 Safari/604.1',
    acceptDownloads: true
  });
  await ctx.addInitScript((seed) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('memoryCastle.v1', JSON.stringify(seed));
  }, SEED);
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const st = () => p.evaluate(() => JSON.parse(localStorage.getItem('memoryCastle.v1')));
  fs.mkdirSync('/tmp/mc-shots', { recursive: true });
  const shot = (name) => p.screenshot({ path: (/^(recall_|due_today_)/.test(name) ? SH : '/tmp/mc-shots/') + name });
  const aboveFold = async (sel) => {
    const box = await p.locator(sel).boundingBox();
    assert.ok(box, sel + ' missing');
    assert.ok(box.y >= 0 && box.y + box.height <= 844, sel + ' not fully on screen at 844px: y=' + box.y + ' h=' + box.height);
    return box;
  };

  await p.goto(U);
  await p.waitForSelector('text=Your castles');
  assert.equal((await p.textContent('.big')).trim(), '6');
  assert.ok((await p.textContent('body')).includes('Prototype v0.4.2'));
  assert.equal((await st()).castles.length, 3);

  // ----- single-castle walk: castle is named before the first place, and still named later -----
  await p.click('text=King Street house');
  await p.click('text=Walk through my castle');
  await p.waitForSelector('text=You are in');
  assert.equal(await p.textContent('#bartitle'), 'King Street house');
  assert.equal(await p.textContent('#barsub'), 'Childhood home · Walk through');
  assert.equal(await p.getAttribute('.castlehere', 'data-where'), 'start');
  assert.equal(await p.textContent('.cname'), 'King Street house');
  assert.equal(await p.textContent('.croute'), 'along Childhood home');
  assert.equal(await p.textContent('.stop'), 'Front door');
  assert.equal(await p.locator('.image').count(), 1, 'walk through still shows the picture');
  assert.equal(await p.locator('[data-act=showHint]').count(), 0);
  const castleBox = await aboveFold('.castlehere');
  const stopBox = await aboveFold('.stop');
  assert.ok(castleBox.y < stopBox.y, 'castle heading sits above the first stop');
  await aboveFold('text=Tap to show the words');
  await shot('walk_first_stop.png');
  // scroll the opening card away: the sticky bar keeps the castle name, and the stop is still there
  await p.evaluate(() => {
    const barH = document.querySelector('#bar').getBoundingClientRect().height;
    const bottom = document.querySelector('.castlehere').getBoundingClientRect().bottom;
    const s = document.createElement('div'); s.style.height = '700px'; document.getElementById('app').appendChild(s);
    window.scrollTo(0, bottom - barH + 6);
  });
  await p.waitForTimeout(80);
  const barBox = await p.locator('#bar').boundingBox();
  assert.ok(barBox.y <= 1, 'bar stays stuck to the top');
  assert.ok(await p.evaluate(() => window.scrollY) > 40, 'page actually scrolled');
  assert.equal(await p.textContent('#bartitle'), 'King Street house');
  const bannerY = (await p.locator('.castlehere').boundingBox()).y;
  assert.ok(bannerY < 0, 'heading scrolled away, bar is what remains');
  await aboveFold('.stop');
  await shot('walk_scrolled_bar.png');
  await p.click('text=Next stop');
  await p.waitForSelector('text=Still in');
  assert.equal(await p.getAttribute('.castlestay', 'data-where'), 'stay');
  assert.ok((await p.textContent('.castlestay')).includes('King Street house'));
  assert.ok((await p.textContent('.castlestay')).includes('Childhood home'));
  assert.equal(await p.textContent('.stop'), 'Kitchen');
  assert.equal(await p.textContent('#bartitle'), 'King Street house');
  await aboveFold('.castlestay');
  await aboveFold('.stop');
  await shot('walk_later_stop.png');

  // ----- due today across castles, before any ratings: first castle, then a clear change -----
  await p.goto(U + '#/home');
  await p.click('text=Start today');
  await p.waitForSelector('text=You are in');
  assert.equal(await p.textContent('#bartitle'), 'King Street house');
  assert.equal(await p.textContent('#barsub'), 'Childhood home \u00b7 Today\u2019s practice');
  assert.equal(await p.textContent('.stop'), 'Front door');
  assert.equal(await p.locator('.image').count(), 0, 'due today hides the picture');
  assert.equal(await p.locator('[data-act=showHint]').count(), 1);
  assert.equal((await p.locator('p.soft.small').first().textContent()), '1 of 6');
  await aboveFold('.castlehere');
  await aboveFold('text=Show me the words');
  await shot('due_today_hidden.png');
  for (let i = 0; i < 3; i++) {
    if (i) await p.waitForSelector('.castlestay');
    assert.equal(await p.textContent('#bartitle'), 'King Street house');
    await p.click('text=Show me the words');
    await p.click('.rate .btn:has-text("Good")');
  }
  await p.waitForSelector('text=Now you are in');
  assert.equal(await p.getAttribute('.castlehere', 'data-where'), 'change');
  assert.equal(await p.textContent('.cname'), "St Patrick's Cathedral");
  assert.equal(await p.textContent('.croute'), 'along West door to the high altar');
  assert.equal(await p.textContent('.stop'), 'Front door', 'same place name, different castle');
  assert.equal(await p.textContent('#bartitle'), "St Patrick's Cathedral");
  assert.ok((await p.textContent('#barsub')).includes('Today\u2019s practice'));
  assert.equal(await p.locator('.image').count(), 0, 'the next castle also hides the picture');
  await aboveFold('.castlehere');
  await aboveFold('.stop');
  await shot('due_today_changed.png');

  // ----- single-castle recall, including backwards (starts at the last place) -----
  await p.goto(U + '#/castle/cathedral');
  await p.click('text=In order (first to last)');
  await p.waitForSelector('text=You are in');
  assert.equal(await p.textContent('#bartitle'), "St Patrick's Cathedral");
  assert.equal(await p.textContent('#barsub'), 'West door to the high altar · In order');
  assert.equal(await p.textContent('.cname'), "St Patrick's Cathedral");
  assert.equal(await p.textContent('.stop'), 'Front door');
  assert.equal(await p.locator('.image').count(), 0, 'recall starts with the picture hidden');
  assert.equal(await p.locator('.reveal').count(), 0);
  assert.ok((await p.textContent('body')).includes('Picture your image at this place'));
  assert.equal(await p.locator('[data-act=showHint]').count(), 1);
  await aboveFold('.castlehere');
  await aboveFold('.stop');
  await aboveFold('[data-act=showHint]');
  await aboveFold('text=Show me the words');
  await shot('recall_initial.png');
  await p.click('[data-act=showHint]');
  await p.waitForSelector('.image');
  assert.equal(await p.locator('.reveal').count(), 0, 'the hint does not show the words');
  assert.ok((await p.textContent('.image')).includes('huge golden key'));
  assert.equal(await p.locator('[data-act=showHint]').count(), 0);
  assert.ok((await p.textContent('body')).includes('Now try the words'));
  await shot('recall_hint.png');
  await p.click('text=Show me the words');
  await p.waitForSelector('.reveal');
  assert.ok((await p.textContent('.reveal')).includes('Welcome'));
  assert.equal(await p.locator('.image').count(), 1, 'the words bring the picture back too');
  assert.equal(await p.locator('.hintnote').count(), 1);
  await shot('recall_revealed.png');
  const hinted = JSON.stringify(await st());
  assert.ok(!hinted.includes('imageHint'), 'the hint is not stored on the castle');
  await p.click('.rate .btn:has-text("Good")');
  await p.waitForSelector('text=Still in');
  assert.equal(await p.textContent('.stop'), 'Nave');
  assert.ok((await p.textContent('.castlestay')).includes("St Patrick's Cathedral"));
  await p.goto(U + '#/castle/cathedral');
  await p.click('text=Backwards (last to first)');
  await p.waitForSelector('text=You are in');
  assert.equal(await p.textContent('.stop'), 'Lady chapel', 'backwards still opens by naming the castle');
  assert.equal(await p.locator('.image').count(), 0, 'backwards also hides the picture');
  assert.equal(await p.locator('[data-act=showHint]').count(), 1);
  assert.equal(await p.textContent('#bartitle'), "St Patrick's Cathedral");
  assert.ok((await p.textContent('#barsub')).includes('Backwards'));

  // route identical to the title is not repeated
  await p.goto(U + '#/castle/same');
  await p.click('text=Walk through my castle');
  await p.waitForSelector('text=You are in');
  assert.equal(await p.textContent('.cname'), 'Parish hall');
  assert.equal(await p.locator('.croute').count(), 0, 'same route is not repeated under the title');
  assert.equal(await p.textContent('#barsub'), 'Walk through');

  // one castle's own due list (Front door was just rated Good, so two stops remain)
  await p.goto(U + '#/castle/cathedral');
  await p.click('text=Practise what is due');
  await p.waitForSelector('text=You are in');
  assert.equal(await p.textContent('#bartitle'), "St Patrick's Cathedral");
  assert.ok((await p.textContent('#barsub')).includes('Due today'));
  assert.equal((await p.locator('p.soft.small').first().textContent()), '1 of 2');
  await shot('due_one_castle.png');

  // stored castles are the same records; only rated pieces moved on
  const after = await st();
  assert.equal(after.castles.map(c => c.id).join(), 'house,cathedral,same');
  assert.equal(after.castles[0].title, 'King Street house');
  assert.equal(after.castles[0].route, 'Childhood home');
  assert.equal(after.castles[0].chunks.length, 3);
  assert.ok(after.castles[0].chunks.every(k => k.sr && k.sr.reviews >= 1));
  assert.equal(after.castles[2].chunks[0].text, 'Notices');
  assert.equal(after.castles[2].chunks[0].sr.due, '2099-01-01', 'unpractised castle untouched');
  const raw = await p.evaluate(() => localStorage.getItem('memoryCastle.v1'));
  assert.ok(raw && raw.includes('"castles"'), 'still memoryCastle.v1');

  // merge keeps what is on the phone and adds the rest
  await p.goto(U + '#/backup');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("Save a backup")')]);
  await dl.saveAs('/tmp/where-backup.json');
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('memoryCastle.v1'));
    d.castles = d.castles.filter(c => c.id !== 'cathedral');
    d.castles[0].title = 'Kept local title';
    localStorage.setItem('memoryCastle.v1', JSON.stringify(d));
  });
  await p.reload();
  await p.goto(U + '#/backup');
  await p.setInputFiles('#file', '/tmp/where-backup.json');
  await p.waitForSelector('#rm');
  await p.click('#rm');
  await p.waitForSelector('text=Your castles');
  const merged = await st();
  assert.equal(merged.castles.find(c => c.id === 'house').title, 'Kept local title', 'merge keeps this phone');
  assert.ok(merged.castles.find(c => c.id === 'cathedral'), 'merge adds the missing castle');
  assert.equal(merged.castles.length, 3);

  // practice-castle walk names the practice house before the first stop
  await p.goto(U + '#/home');
  await p.click('text=Practice castle: how it works');
  await p.click('.sticky >> text=Next');
  await p.click('.sticky >> text=Next');
  await p.click('text=Walk the house');
  await p.waitForFunction(() => !document.querySelector('#toast.show'));
  await p.waitForSelector('text=You are in');
  assert.equal(await p.textContent('#bartitle'), 'Practice castle');
  assert.equal(await p.textContent('#barsub'), 'A simple house');
  assert.equal(await p.textContent('.cname'), 'Practice castle');
  assert.equal(await p.textContent('.croute'), 'along A simple house');
  assert.equal(await p.textContent('.stop'), 'Front gate');
  await aboveFold('.castlehere');
  await aboveFold('.stop');
  await shot('intro_walk_first_stop.png');
  await p.click('text=Next stop');
  await p.waitForSelector('text=Still in');
  assert.ok((await p.textContent('.castlestay')).includes('Practice castle'));
  assert.equal(await p.textContent('.stop'), 'Front door');

  // offline shell still loads, and the new cache replaced the old one
  await p.goto(U);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  const keys = await p.evaluate(() => caches.keys());
  assert.ok(keys.indexOf('memory-castle-v8') >= 0, 'cache ' + keys.join(','));
  assert.ok(keys.indexOf('memory-castle-v7') < 0, 'old cache gone');
  await ctx.setOffline(true);
  await p.reload();
  await p.waitForSelector('text=Your castles');
  await ctx.setOffline(false);

  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(ov <= 1, 'horizontal overflow ' + ov);
  assert.deepEqual(errs, []);
  await b.close();
  console.log('WHERE CHECKS PASSED');
})().catch(e => { console.error('WHERE FAILED', e); process.exit(1); });
