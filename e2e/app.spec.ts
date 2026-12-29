import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const sample = readFileSync(new URL('./fixtures/sample.mp4', import.meta.url));
const broken = readFileSync(new URL('./fixtures/not-a-video.mp4', import.meta.url));
const mp4 = (name: string, buffer = sample) => ({ name, mimeType: 'video/mp4', buffer });

async function signUp(page: Page) {
  const account = { email: `e2e-${randomUUID()}@example.test`, password: randomUUID() };
  await page.goto('/');
  await page.getByRole('link', { name: 'Criar conta' }).first().click();
  await page.getByLabel('Nome').fill('João Teste');
  await page.getByLabel('E-mail').fill(account.email);
  await page.getByLabel('Senha', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('João Teste')).toBeVisible();
  return account;
}

const send = (page: Page, ...files: ReturnType<typeof mp4>[]) => page.locator('input[type=file]').setInputFiles(files);
const row = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

test('sends several videos, follows them and downloads the images', async ({ page }) => {
  await signUp(page);
  await send(page, mp4('aula-1.mp4'), mp4('aula-2.mp4'), mp4('filme.mkv'), mp4('ruim.mp4', broken), mp4('notas.txt'));
  await expect(row(page, 'notas.txt')).toContainText('Formato não suportado');
  for (const name of ['aula-1.mp4', 'aula-2.mp4', 'filme.mkv']) {
    await expect(row(page, name)).toContainText('Pronto', { timeout: 40_000 });
  }
  await expect(row(page, 'ruim.mp4')).toContainText('corrompido', { timeout: 40_000 });

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar imagens de aula-1.mp4' }).click();
  expect((await download).suggestedFilename()).toBe('frames-aula-1.zip');
  expect(readFileSync(await (await download).path()).subarray(0, 2).toString()).toBe('PK');

  await page.getByRole('button', { name: 'Com falha' }).click();
  await expect(row(page, 'aula-1.mp4')).toBeHidden();
  await expect(row(page, 'ruim.mp4')).toBeVisible();
});

test('an upload survives dropped connections and a failing confirmation', async ({ page }) => {
  await signUp(page);
  let puts = 0;
  let confirmations = 0;
  await page.route(/:9000\//, (r) => (r.request().method() === 'PUT' && ++puts === 1 ? r.abort() : r.continue()));
  await page.route('**/upload-complete', (r) => (++confirmations === 1 ? r.fulfill({ status: 503 }) : r.continue()));
  await send(page, mp4('queda.mp4'));
  await expect(row(page, 'queda.mp4')).toContainText('Pronto', { timeout: 40_000 });
  expect([puts, confirmations]).toEqual([2, 2]);
});

test('an upload survives the session expiring', async ({ page }) => {
  const { password } = await signUp(page);
  let expired = true;
  await page.route('**/upload-complete', (r) => (expired ? r.fulfill({ status: 401 }) : r.continue()));
  await send(page, mp4('longo.mp4'));
  const dialog = page.getByRole('dialog', { name: 'Sua sessão expirou' });
  await dialog.getByLabel('Senha', { exact: true }).fill('errada-123');
  await dialog.getByRole('button', { name: 'Continuar' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  expired = false;
  await dialog.getByLabel('Senha', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: 'Continuar' }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, 'longo.mp4')).toContainText('Pronto', { timeout: 40_000 });
});

test('a failed upload can be retried and a running one cancelled', async ({ page }) => {
  await signUp(page);
  let refuse = true;
  await page.route(/:9000\//, (r) => (refuse ? r.fulfill({ status: 403, headers: { 'Access-Control-Allow-Origin': '*' } }) : r.continue()));
  await send(page, mp4('recusado.mp4'));
  await expect(row(page, 'recusado.mp4').getByRole('alert')).toBeVisible();
  refuse = false;
  await page.getByRole('button', { name: 'Tentar enviar recusado.mp4 de novo' }).click();
  await expect(row(page, 'recusado.mp4').filter({ hasText: 'Pronto' })).toBeVisible({ timeout: 40_000 });

  await page.unroute(/:9000\//);
  await page.route(/:9000\//, () => {}); // never answers
  await send(page, mp4('cancelado.mp4'));
  await page.getByRole('button', { name: 'Cancelar envio de cancelado.mp4' }).click();
  await expect(page.getByRole('button', { name: /cancelado/ })).toBeHidden();
});

test('signs in with the wrong password, then keeps the session on reload', async ({ page }) => {
  const { email, password } = await signUp(page);
  await page.getByRole('button', { name: 'Sair' }).click();
  await page.getByRole('link', { name: 'Entrar' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('errada-123');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.');
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('João Teste')).toBeVisible();
  await page.reload();
  await expect(page.getByText('João Teste')).toBeVisible();
});

test('nothing overflows on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await page.goto('/');
  expect(await fits()).toBe(true);
  await signUp(page);
  await send(page, mp4(`${'nome-muito-longo-'.repeat(8)}.mp4`));
  await expect(page.getByText('Pronto', { exact: true })).toBeVisible({ timeout: 40_000 });
  expect(await fits()).toBe(true);
});

test('opens the images of a video and saves one', async ({ page }) => {
  await signUp(page);
  await send(page, mp4('galeria.mp4'));
  await page.getByRole('link', { name: 'Ver imagens de galeria.mp4' }).click({ timeout: 40_000 });
  await expect(page.getByRole('heading', { name: 'galeria.mp4' })).toBeVisible();
  await expect(page.getByText('3 imagens, uma por segundo')).toBeVisible();
  await expect(page.locator('.frames img')).toHaveCount(3);

  await page.getByRole('button', { name: 'Abrir a imagem de 0:01' }).click();
  const viewer = page.getByRole('dialog', { name: 'Imagem do vídeo' });
  await expect(viewer.getByAltText('Vídeo em 0:01')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(viewer.getByAltText('Vídeo em 0:02')).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'Próxima' })).toBeDisabled();
  const download = page.waitForEvent('download');
  await viewer.getByRole('link', { name: 'Salvar imagem' }).click();
  expect((await download).suggestedFilename()).toBe('frame_0003.png');
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();

  await page.reload(); // the address opens the same video
  await expect(page.getByRole('heading', { name: 'galeria.mp4' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para Meus vídeos' }).click();
  await expect(row(page, 'galeria.mp4').locator('img')).toBeVisible();
});

test('an upload goes on while the images of another video are open', async ({ page }) => {
  await signUp(page);
  await send(page, mp4('primeiro.mp4'));
  const first = page.getByRole('link', { name: 'Ver imagens de primeiro.mp4' });
  await expect(first).toBeVisible({ timeout: 40_000 });
  let release = () => {};
  const held = new Promise<void>((go) => (release = go));
  await page.route(/:9000\//, async (r) => {
    if (r.request().method() === 'PUT') await held;
    await r.continue();
  });
  await send(page, mp4('segundo.mp4'));
  await first.click();
  release();
  await expect(page.getByText('segundo.mp4 está pronto para baixar.')).toBeVisible({ timeout: 40_000 });
});

test('the landing page opens the sample', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Abrir a imagem do segundo 1' }).click();
  await expect(page.getByAltText('Vídeo em 0:01')).toBeVisible();
});

test('starts dark and remembers the chosen theme', async ({ page }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  await page.goto('/');
  expect(await background()).toBe('rgb(13, 13, 15)');
  await page.getByRole('button', { name: 'Usar tema claro' }).click();
  expect(await background()).toBe('rgb(247, 247, 248)');
  await page.goto('/#entrar');
  await page.reload();
  expect(await background()).toBe('rgb(247, 247, 248)');
  await page.getByRole('button', { name: 'Usar tema escuro' }).click();
  expect(await background()).toBe('rgb(13, 13, 15)');
});
