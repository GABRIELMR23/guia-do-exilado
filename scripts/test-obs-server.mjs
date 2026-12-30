// Usage: npm run test:obs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ObsServer } = require('../main/src/server/obs-server.cjs');

let errors = 0;
let checked = 0;
const test = async (name, fn) => {
  checked++;
  try {
    await fn();
  } catch (err) {
    errors++;
    console.log(`ERRO: ${name}\n  ${String(err.message).split('\n').join('\n  ')}`);
  }
};

const KEY = 'chave-de-teste-123';
const PORT = 47000 + Math.floor(Math.random() * 900);
const config = { obs: { enabled: true, key: KEY, port: PORT } };

function get(urlPath, { host = `127.0.0.1:${PORT}`, waitMs = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: urlPath, headers: { host } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      if (waitMs) setTimeout(() => (req.destroy(), resolve({ status: res.statusCode, body })), waitMs);
    });
    req.on('error', (err) => (err.code === 'ECONNRESET' ? null : reject(err)));
  });
}

const events = (body) =>
  body
    .split('\n\n')
    .filter((b) => b.startsWith('event:'))
    .map((b) => ({ event: /^event: (.*)$/m.exec(b)[1], data: JSON.parse(/^data: (.*)$/m.exec(b)[1]) }));

const appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gde-obs-'));
fs.writeFileSync(path.join(appDir, 'index.html'), '<html><head><base href="/"></head><body></body></html>');
for (const name of ['font.woff2', 'foto.jpg', 'leia.txt']) fs.writeFileSync(path.join(appDir, name), 'x');

const server = new ObsServer(() => config, () => {});
server.rendererDir = appDir;
server.start(PORT);
await new Promise((r) => setTimeout(r, 200));

await test('página do OBS sai sem chave e só reproduz as janelas gravadas', async () => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.match(r.body, /rrweb\.Replayer/);
  assert.match(r.body, /'drop'/, 'sem o aviso de janela fechada');
  assert.doesNotMatch(r.body, /createElement\('iframe'\)|GDE_OBS_BUS|obs-api\/layer\//, 'sobrou a remontagem de telas');
});

await test('lousa: só o desenho vai para a live, a barra de ferramentas fica de fora', async () => {
  const r = await get('/');
  assert.match(r.body, /app-whiteboard \.wb-bar \{ display: none !important; \}/);
});

await test('na live só o nome da conta fica escondido, e os números aparecem', async () => {
  const file = path.resolve(import.meta.dirname, '../renderer/src/web/background/obs-app-view.service.ts');
  const [, body] = /export const maskPrivate = \(.*?\): string => (.*);/.exec(fs.readFileSync(file, 'utf8'));
  const mask = vm.runInNewContext(`(text, el) => ${body}`);
  const field = (inside) => ({ closest: (sel) => (sel === '[data-obs-private]' && inside ? {} : null) });
  assert.equal(mask('10', field(false)), '10');
  assert.equal(mask('Minha tablet', null), 'Minha tablet');
  assert.equal(mask('Nome#1234', field(true)), '*********');
  const web = path.resolve(import.meta.dirname, '../renderer/src/web');
  const accounts = fs.readdirSync(web, { recursive: true }).filter((f) => /\.(html|component\.ts)$/.test(f)).flatMap((f) => fs.readFileSync(path.join(web, f), 'utf8').match(/<input[^>]*?(accountDraft|accountName|pat\.account\.placeholder|svc\.link\.account|castles\.account)[\s\S]*?>/g) ?? []);
  assert.ok(accounts.length >= 5, `só ${accounts.length} campos de conta`);
  for (const tag of accounts) assert.match(tag, /data-obs-private/, tag);
  assert.match((await get('/')).body, /\[data-obs-private\]::placeholder/);
});

await test('mouse na live: realce, dica e balões são refeitos na página do OBS', async () => {
  const { body } = await get('/');
  assert.match(body, /classList\.add\(':hover'\)/);
  assert.match(body, /showPopover\(\)/);
  assert.match(body, /'\.obs-frame \{ display: block !important; \}'/, 'desenho da árvore não aparece');
  const shell = fs.readFileSync(path.resolve(import.meta.dirname, '../renderer/src/web/shell/shell.component.scss'), 'utf8');
  assert.doesNotMatch(shell, /\.side[^{]*:hover[^{]*\{|:not\(:hover\)/, 'menu voltou a abrir só com :hover');
});

await test('caixa do item de um pedido de compra nunca vai para a live', async () => {
  const read = (f) => fs.readFileSync(path.resolve(import.meta.dirname, '..', f), 'utf8');
  assert.match(read('main/src/server/obs-mirror.cjs'), /win === shared\.treqWin \|\| priceTip\.isTreqTip\(win\)\) return null/);
  assert.match(read('renderer/src/web/trade-requests/requests-tip.ts'), /offStream: true/);
  assert.match(read('renderer/src/web/price-check/trade/price-tip.component.ts'), /@if \(t\.offStream\) \{\s*<app-item-box class="tip rr-block"/);
});

await test('nome da conta vira asterisco em qualquer texto da live, e só ele', async () => {
  const { accountNames, hideNames } = createRequire(import.meta.url)('../main/src/server/obs-names.cjs');
  const names = accountNames({ price: { accountName: ' Lobo#4004 ' }, castles: { account: 'Lobo#4004' } });
  assert.deepEqual(names, ['Lobo#4004'], 'a mesma conta nas duas configurações conta uma vez');
  const hide = (v, n = names) => JSON.parse(hideNames(JSON.stringify(v), n));
  const node = { tagName: 'b', attributes: { title: 'Dono: lobo#4004', class: 'Lobo#4004', src: 'data:image/webp;base64,Lobo' }, childNodes: [{ textContent: '\nLobo#4004, "3" castelos' }] };
  assert.deepEqual(hide(node), { tagName: 'b', attributes: { title: 'Dono: *********', class: 'Lobo#4004', src: 'data:image/webp;base64,Lobo' }, childNodes: [{ textContent: '\n*********, "3" castelos' }] });
  assert.deepEqual(hide({ texts: [{ id: 1, value: 'Lobo#4004' }], text: 'Lobo#4004' }), { texts: [{ id: 1, value: '*********' }], text: '*********' });
  assert.deepEqual(hide({ textContent: 'GrandeLobo#4004 Lobo#40045 Lobo' }), { textContent: 'GrandeLobo#4004 Lobo#40045 Lobo' }, 'outra conta parecida continua');
  assert.deepEqual(hide({ textContent: 'José (x)#1234' }, ['José (x)#1234']), { textContent: '*************' }, 'acento e sinais no nome');
  assert.deepEqual(hide({ textContent: 'Lobo#4004' }, accountNames({})), { textContent: 'Lobo#4004' }, 'sem conta salva nada muda');
  const sent = [];
  ObsServer.prototype.publishApp.call({ clients: new Set([1]), getConfig: () => ({ price: { accountName: 'Lobo#4004' } }), broadcast: (t) => sent.push(t) }, 'main', '', { data: { textContent: 'Conta Lobo#4004' } });
  assert.match(sent[0], /Conta \*{9}/);
});

await test('caminho mostrado na tela não leva a pasta do usuário do Windows', async () => {
  const { shortPath } = await import('../renderer/src/web/settings/short-path.ts');
  const { shortenPath } = createRequire(import.meta.url)('../main/src/pob/pob-discovery.cjs');
  assert.equal(shortPath('C:\\Users\\Fulano\\Desktop\\PoB'), '…\\Desktop\\PoB');
  assert.equal(shortPath('C:\\Users\\Fulano\\PoB'), '…\\PoB');
  assert.equal(shortPath('D:\\Jogos\\PoE2\\logs\\Client.txt'), '…\\PoE2\\logs\\Client.txt');
  for (const p of ['C:\\Users\\Fulano\\PoB', 'C:/Users/Fulano/AppData/Roaming/' + 'x'.repeat(60) + '/PoB']) assert.doesNotMatch(shortenPath(p), /Fulano/);
  assert.equal(shortenPath('D:\\PoB'), 'D:\\PoB');
});

await test('regra de estilo que o navegador devolve vazia vai com o texto original', async () => {
  const { restoreCss, absoluteUrls, focusRules } = await import('../renderer/src/web/background/obs-css.ts');
  const good = '.a { color: red; }';
  const page = { id: 1, childNodes: [{ id: 2, tagName: 'style', attributes: { _cssText: '.b { font-size: ; font-weight: ; }' } }, { id: 3, tagName: 'style', attributes: { _cssText: good } }, { id: 4, attributes: { _cssText: '.c { margin: ; }' } }] };
  restoreCss(page, (id) => (id === 2 ? '.b{font:700 var(--x) serif}' : ''));
  assert.deepEqual(page.childNodes.map((n) => n.attributes._cssText), ['.b{font:700 var(--x) serif}', good, '.c { margin: ; }']);
  const base = 'gde://hud/index.html';
  assert.equal(absoluteUrls('a{b:url(media/x.png) url("./y.png")}', base), 'a{b:url("gde://hud/media/x.png") url("gde://hud/y.png")}');
  const grain = `a{b:url("data:image/svg+xml,%3Csvg filter='url(%23n)'/%3E")}`;
  assert.equal(absoluteUrls(grain, base), grain);
  assert.equal(focusRules('a:focus,b:focus-visible,c:focus-within,.focus-x{}'), 'a[data-obs-focus],b[data-obs-focus="key"],c:is([data-obs-focus], :has([data-obs-focus])),.focus-x{}');
  assert.equal(absoluteUrls('a{b:url(data:x) url(#m) url("https://w.x/y")}', base), 'a{b:url(data:x) url(#m) url("https://w.x/y")}');
});

await test('link antigo de fonte individual (&only=) não desenha nada', async () => {
  const r = await get('/');
  assert.match(r.body, /if \(qs\.get\('only'\)\) return;[\s\S]*new EventSource/);
});

await test('dados exigem a chave', async () => {
  assert.equal((await get('/obs-api/events')).status, 401);
  assert.equal((await get('/obs-api/rrweb.js?key=errada-errada-errad')).status, 401);
});

await test('Host diferente é recusado (DNS rebinding)', async () => {
  assert.equal((await get('/', { host: 'example.com' })).status, 403);
});

await test('fluxo manda a versão e cada janela com ordem, canto e fundo', async () => {
  server.setLayer('main', { x: 10, y: 20, w: 1320, h: 822 }, 1, { round: 8, bg: '#181613' });
  server.setLayer('w7', { x: 5, y: 5, w: 338, h: 360 }, 3, { round: 0, bg: '' });
  server.setLayer('w9', { x: 0, y: 0, w: 100, h: 50 }, 2, { round: 0, bg: '' });
  server.hideLayer('w9');
  const ev = events((await get(`/obs-api/events?key=${KEY}`, { waitMs: 300 })).body);
  assert.deepEqual(ev[0], { event: 'ver', data: 18 });
  const main = ev.find((e) => e.event === 'layer' && e.data.name === 'main').data;
  assert.deepEqual(main, { name: 'main', x: 10, y: 20, w: 1320, h: 822, z: 1, round: 8, bg: '#181613' });
  const item = ev.find((e) => e.event === 'layer' && e.data.name === 'w7').data;
  assert.equal(item.bg, '', 'janela transparente veio com fundo');
  assert.ok(ev.some((e) => e.event === 'hide' && e.data.name === 'w9'), 'janela escondida não veio escondida');
  assert.equal(ev.some((e) => e.event === 'ov'), false, 'ainda manda dados de overlay para remontar telas');
});

await test('janela fechada sai do OBS e não volta para quem conecta depois', async () => {
  server.removeLayer('w7');
  const ev = events((await get(`/obs-api/events?key=${KEY}`, { waitMs: 300 })).body);
  assert.equal(ev.some((e) => e.event === 'layer' && e.data.name === 'w7'), false);
  assert.equal(server.layers.has('w7'), false);
});

await test('app fechado ou OBS desligado nas Configurações: as janelas saem da live, e voltam quando ele conecta de novo', async () => {
  // Runs the page's own script over the few pieces of a browser that it uses.
  const element = () => ({
    style: {},
    kids: [],
    appendChild(kid) {
      this.kids.push(kid);
      kid.remove = () => this.kids.splice(this.kids.indexOf(kid), 1);
    },
  });
  const screen = element();
  const page = { reloads: 0 };
  class EventSource {
    heard = {};
    constructor() {
      page.source = this;
    }
    addEventListener(type, fn) {
      this.heard[type] = fn;
    }
    get(type, data) {
      this.heard[type]?.({ data: JSON.stringify(data) });
    }
    fail() {
      this.onerror?.({});
      this.heard.error?.({});
    }
  }
  const [, script] = /<script>([\s\S]*)<\/script>/.exec((await get('/')).body);
  const document = { getElementById: () => screen, createElement: element, head: element() };
  vm.runInNewContext(script, { window: {}, document, location: { search: '?key=x', reload: () => page.reloads++ }, URLSearchParams, EventSource, setTimeout() {}, clearTimeout() {}, addEventListener() {}, innerWidth: 1600, innerHeight: 900 });
  const connect = async () => {
    for (const e of events((await get(`/obs-api/events?key=${KEY}`, { waitMs: 300 })).body)) page.source.get(e.event, e.data);
  };
  await connect();
  assert.ok(screen.kids.length > 0, 'nenhuma janela na live');
  const open = screen.kids.length;
  page.source.fail();
  assert.equal(screen.kids.length, 0, 'a última imagem do app fica parada na live');
  page.source.fail();
  await connect();
  assert.equal(screen.kids.length, open, 'as janelas não voltam sozinhas');
  assert.equal(page.reloads, 0, 'a página recarrega sem precisar');
});

await test('dica com caminho de pasta (nome do Windows) não vai para a live', () => {
  const web = path.resolve(import.meta.dirname, '../renderer/src/web');
  const hints = fs.readdirSync(web, { recursive: true }).filter((f) => /\.(html|component\.ts)$/.test(f)).flatMap((f) => fs.readFileSync(path.join(web, f), 'utf8').match(/<[^>]*\[title\]="[^"]*(log\.file\(\)|pobPath)[^>]*>/g) ?? []);
  assert.ok(hints.length >= 3, 'não achou as dicas');
  for (const h of hints) assert.match(h, /data-obs-private/, h);
});

await test('a live não congela quando uma mudança chega atrasada, e janela fechada sai na hora', async () => {
  const r = await get('/');
  assert.match(r.body, /new rrweb\.Replayer\([^\n]*useVirtualDom: false/, 'mudança atrasada para a live na tela antiga');
  assert.match(fs.readFileSync(path.resolve(import.meta.dirname, '../main/src/server/obs-mirror.cjs'), 'utf8'), /win\.on\('hide', \(\) => obsMirrorTick\(\)\)/);
});

await test('o que o jogador digita aparece na live antes do Enter', () => {
  const file = path.resolve(import.meta.dirname, '../renderer/src/web/background/obs-app-view.service.ts');
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /input: 'last'/);
});

await test('página troca o reprodutor a cada quadro completo (memória não cresce sem fim)', async () => {
  const r = await get('/');
  assert.match(r.body, /m\.type === 4 && rec\.ready\) swap\(/, 'quadro novo não troca o reprodutor');
  assert.match(r.body, /r\.destroy\(\)/, 'reprodutor antigo não é destruído');
  assert.match(r.body, /fullsnapshot-rebuilded/, 'troca sem esperar o quadro novo ficar pronto');
  assert.match(r.body, /style\.display === 'none'\) \{\s*kill\(rec\.shown\);/, 'janela reaberta pode mostrar a tela anterior');
});

await test('OBS travado (não lê) é desligado em vez de acumular dados', async () => {
  const sock = net.connect(PORT, '127.0.0.1');
  await new Promise((r) => sock.once('connect', r));
  sock.write(`GET /obs-api/events?key=${KEY} HTTP/1.1\r\nHost: 127.0.0.1:${PORT}\r\n\r\n`);
  sock.pause();
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(server.clients.size, 1);
  const chunk = 'x'.repeat(1024 * 1024);
  for (let i = 0; i < 80 && server.clients.size; i++) server.publishApp('main', '', { type: 3, data: chunk });
  assert.equal(server.clients.size, 0, 'cliente parado continua recebendo');
  sock.destroy();
});

await test('endereços antigos não existem mais', async () => {
  for (const p of ['/obs-api/shim.js', '/obs-api/config', '/obs-api/layer/main.png']) assert.equal((await get(`${p}?key=${KEY}`)).status, 404, p);
});

await test('arquivos do app saem como estão, só de dentro da pasta do app', async () => {
  const page = await get('/app/index.html');
  assert.equal(page.status, 200);
  assert.doesNotMatch(page.body, /<script/, 'o app ainda recebe o shim');
  const font = await get('/app/font.woff2');
  assert.equal(font.status, 200);
  assert.match(String(font.headers['cache-control']), /max-age=\d+/, 'ícones e fontes sem cache no OBS');
  assert.equal((await get('/app/%2e%2e%2fsegredo.txt')).status, 404);
});

await test('fotos, fontes e textos do app saem com o tipo certo', async () => {
  const types = { 'index.html': 'text/html; charset=utf-8', 'font.woff2': 'font/woff2', 'foto.jpg': 'image/jpeg', 'leia.txt': 'text/plain; charset=utf-8' };
  for (const [name, type] of Object.entries(types)) assert.equal((await get('/app/' + name)).headers['content-type'], type, name);
});

server.stop();
fs.rmSync(appDir, { recursive: true, force: true });
console.log(errors ? `\n${errors} de ${checked} testes falharam.` : `OBS: ${checked} testes ok.`);
process.exit(errors ? 1 : 0);
