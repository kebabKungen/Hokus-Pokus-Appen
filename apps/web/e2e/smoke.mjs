/**
 * Röktest av hela användarflödet i en riktig webbläsare.
 * Kräver: lokal Supabase (supabase start) och `next start` på BASE_URL.
 * Kör: node e2e/smoke.mjs   (SHOTS=katalog sparar skärmbilder)
 */
const { chromium } = await import(process.env.PLAYWRIGHT_PATH ?? 'playwright');
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SHOTS = process.env.SHOTS;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
const step = (msg) => console.log('•', msg);

step('startsida');
await page.goto(BASE);
await page.getByText('Kom igång').click();

step('registrering');
const email = `e2e-${Date.now()}@example.com`;
await page.getByLabel('E-post').fill(email);
await page.getByLabel('Lösenord').fill('hemligt-lösenord-123');
await page.getByRole('button', { name: 'Skapa konto' }).click();

step('onboarding');
await page.waitForURL('**/onboarding');
await page.getByLabel('Användarnamn').fill(`e2e_${Date.now() % 100000}`);
await page.getByRole('button', { name: 'Fortsätt' }).click();
await page.getByRole('button', { name: '1,60' }).click();
await page.getByRole('button', { name: 'Fortsätt' }).click();
await page.getByRole('button', { name: 'Hoppa över' }).click();
await page.getByRole('button', { name: /Lagom/ }).click();
await shot('01-onboarding');
await page.getByRole('button', { name: 'Börja träna' }).click();

step('hem');
await page.waitForURL('**/hem');
await page.getByText('DITT HP-ESTIMAT', { exact: true }).waitFor();
await shot('02-hem');

step('snabbträning');
await page.getByRole('button', { name: /Snabbträning – 10 frågor/ }).click();
await page.waitForURL(/\/pass\/[0-9a-f-]+$/);
for (let i = 0; i < 10; i++) {
  await page.getByRole('radio').first().waitFor();
  const options = page.getByRole('radio');
  await options.nth(i % (await options.count())).click();
  if (i === 0) await shot('03-fraga');
  await page.getByRole('button', { name: 'Kontrollera' }).click();
  await page.getByRole('button', { name: 'Fortsätt' }).waitFor();
  if (i === 0) await shot('04-feedback');
  await page.getByRole('button', { name: 'Fortsätt' }).click();
}

step('resultat');
await page.waitForURL('**/resultat');
await page.getByText('Per delprov').waitFor();
await shot('05-resultat');
if (process.env.EXPECT_AI === '1') {
  step('AI-knapp i genomgången');
  await page.getByRole('button', { expanded: false }).first().click();
  await page.getByRole('button', { name: /Förklara/ }).waitFor();
}

for (const [path, text, name] of [
  ['/statistik', 'Delprov', '06-statistik'],
  ['/progression', 'Achievements', '07-progression'],
  ['/profil', 'Senaste passen', '08-profil'],
  ['/traning', 'Välj delprov', '09-traning'],
  ['/prov', 'Hela prov', '10-prov'],
  ['/installningar', 'Byt lösenord', '11-installningar'],
  ['/hem', 'Dagens mål', '12-hem-efter'],
]) {
  step(path);
  await page.goto(BASE + path);
  await page.getByText(text).first().waitFor();
  await shot(name);
}

step('helt prov (testprov)');
await page.goto(BASE + '/prov');
await page.getByRole('button', { name: 'Starta provet' }).first().click();
await page.waitForURL(/\/pass\/[0-9a-f-]+$/);
page.on('dialog', (d) => d.accept());
for (let pass = 1; pass <= 2; pass++) {
  await page.getByRole('button', { name: `Starta provpass ${pass}` }).click();
  await page.getByRole('radio').first().click();
  if (pass === 1) await shot('13-prov');
  // Hoppa till sista uppgiften i provpasset och lämna in.
  await page.getByText(/Översikt/).click();
  const boxes = page.locator('details button');
  await boxes.nth((await boxes.count()) - 1).click();
  await page.getByRole('button', { name: 'Lämna in provpass' }).click();
}
await page.waitForURL('**/resultat', { timeout: 30000 });
await page.getByText('Provresultat').waitFor();
await shot('14-provresultat');

await browser.close();
const relevant = errors.filter((e) => !/favicon|Download the React DevTools/.test(e));
if (relevant.length) {
  console.error('Fel i webbläsaren:\n' + relevant.join('\n'));
  process.exit(1);
}
console.log('✓ Röktestet gick igenom');
