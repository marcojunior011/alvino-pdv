'use strict';
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

// Pasta dos dados: %APPDATA%\Alvino PDV\Dados\alvino.db (definida antes de qualquer outra coisa).
app.setPath('userData', path.join(app.getPath('appData'), 'Alvino PDV'));
const pastaDados = path.join(app.getPath('userData'), 'Dados');

const { abrirBanco, redefinirSenhaAdmin } = require('./db');
const { iniciarServidor } = require('./server');

let janela = null;
let servidor = null;
let banco = null;

async function iniciar() {
  const aberto = abrirBanco(pastaDados);
  banco = aberto.db;
  servidor = await iniciarServidor({ db: banco, pastaFront: path.join(__dirname, 'renderer') });
  const origem = `http://127.0.0.1:${servidor.port}`;

  janela = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 600,
    title: 'Alvino PDV',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  janela.webContents.on('will-navigate', (evento, url) => {
    if (!url.startsWith(origem)) evento.preventDefault();
  });
  janela.on('closed', () => { janela = null; });

  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Arquivo', submenu: [
      { label: 'Fazer cópia de segurança...', click: fazerBackup },
      { label: 'Abrir pasta dos dados', click: () => shell.openPath(pastaDados) },
      { label: 'Verificar atualizações...', click: () => procurarAtualizacoes(true) },
      { label: 'Redefinir senha do administrador...', click: redefinirSenha },
      { type: 'separator' },
      { role: 'quit', label: 'Sair' }
    ] },
    { label: 'Exibir', submenu: [
      { role: 'reload', label: 'Recarregar' },
      { role: 'togglefullscreen', label: 'Tela cheia' },
      { role: 'zoomIn', label: 'Aumentar' },
      { role: 'zoomOut', label: 'Diminuir' },
      { role: 'resetZoom', label: 'Tamanho normal' },
      { type: 'separator' },
      { role: 'toggleDevTools', label: 'Console (F12)' }
    ] },
    { label: 'Ajuda', submenu: [
      { label: 'Sobre o Alvino PDV', click: () => dialog.showMessageBox(janela, {
        type: 'info', title: 'Sobre', message: 'Alvino PDV',
        detail: `Versão ${app.getVersion()}\nOs dados ficam em:\n${pastaDados}`
      }) }
    ] }
  ]));

  await janela.loadURL(`${origem}/index2.html`);

  configurarAtualizacoes();
  procurarAtualizacoes(false);
  setInterval(() => procurarAtualizacoes(false), 4 * 60 * 60 * 1000);

  if (aberto.senhaInicial) {
    await dialog.showMessageBox(janela, {
      type: 'info', title: 'Primeiro acesso', message: 'Seu acesso de administrador foi criado',
      detail: `Usuário: admin\nSenha: ${aberto.senhaInicial}\n\nAnote a senha. Se perder, use Arquivo > Redefinir senha do administrador.`
    });
  }
}

/* ---------- atualizações automáticas (GitHub Releases) ---------- */
let verificacaoManual = false;
const avisar = (mensagem) => dialog.showMessageBox(janela, { type: 'info', title: 'Atualização', message: mensagem });

function configurarAtualizacoes() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (info) => {
    if (verificacaoManual) avisar(`Baixando a versão ${info.version}. Avisaremos quando estiver pronta.`);
  });
  autoUpdater.on('update-not-available', () => {
    if (verificacaoManual) { verificacaoManual = false; avisar('Você já está na versão mais recente.'); }
  });
  autoUpdater.on('error', (erro) => {
    console.error('Atualização:', erro);
    if (verificacaoManual) {
      verificacaoManual = false;
      dialog.showErrorBox('Atualização', 'Não foi possível verificar atualizações agora. Confira a internet e tente de novo.');
    }
  });
  autoUpdater.on('update-downloaded', async (info) => {
    verificacaoManual = false;
    const r = await dialog.showMessageBox(janela, {
      type: 'info', buttons: ['Reiniciar agora', 'Depois'], defaultId: 1, cancelId: 1,
      title: 'Atualização pronta', message: `A versão ${info.version} está pronta para instalar.`,
      detail: 'Termine a venda em andamento antes de reiniciar. Seus dados são preservados. Se você escolher "Depois", ela é instalada ao fechar o programa.'
    });
    if (r.response === 0) autoUpdater.quitAndInstall();
  });
}

function procurarAtualizacoes(manual) {
  if (!app.isPackaged) {
    if (manual) avisar('A busca de atualizações funciona só no programa instalado.');
    return;
  }
  verificacaoManual = manual;
  autoUpdater.checkForUpdates().catch(() => {});
}

async function fazerBackup() {
  const nome = `alvino-backup-${new Date().toISOString().slice(0, 10)}.db`;
  const r = await dialog.showSaveDialog(janela, {
    title: 'Salvar cópia de segurança',
    defaultPath: path.join(app.getPath('documents'), nome),
    filters: [{ name: 'Banco do Alvino PDV', extensions: ['db'] }]
  });
  if (r.canceled || !r.filePath) return;
  try {
    await banco.backup(r.filePath);
    dialog.showMessageBox(janela, { type: 'info', title: 'Cópia de segurança', message: 'Cópia salva com sucesso.', detail: r.filePath });
  } catch (erro) {
    dialog.showErrorBox('Cópia de segurança', `Não foi possível salvar: ${erro.message}`);
  }
}

async function redefinirSenha() {
  const c = await dialog.showMessageBox(janela, {
    type: 'warning', buttons: ['Cancelar', 'Redefinir'], defaultId: 0, cancelId: 0,
    title: 'Redefinir senha', message: 'Gerar uma nova senha para o administrador?',
    detail: 'A senha atual deixará de funcionar.'
  });
  if (c.response !== 1) return;
  const nova = redefinirSenhaAdmin(banco);
  if (!nova) return dialog.showErrorBox('Redefinir senha', 'Administrador não encontrado.');
  dialog.showMessageBox(janela, {
    type: 'info', title: 'Nova senha', message: 'Senha redefinida',
    detail: `Usuário: ${nova.usuario}\nSenha: ${nova.senha}\n\nAnote a senha.`
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (janela) { if (janela.isMinimized()) janela.restore(); janela.focus(); }
  });
  app.whenReady().then(iniciar).catch((erro) => {
    dialog.showErrorBox('Alvino PDV', `Não foi possível iniciar: ${erro.message}`);
    app.quit();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => {
    try { if (servidor) servidor.close(); } catch (_) {}
    try { if (banco) banco.close(); } catch (_) {}
  });
}
