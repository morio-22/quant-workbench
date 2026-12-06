import {app,BrowserWindow,dialog,Menu,protocol,safeStorage,session} from 'electron'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {appOrigin,desktopHandler,internalURL} from './protocol.mjs'

app.setName('QuantLab')
app.setAppUserModelId('org.quantlab.workbench')
const profile=app.commandLine.getSwitchValue('user-data-dir')
app.setPath('userData',profile?resolve(profile):join(app.getPath('appData'),'QuantLab'))
protocol.registerSchemesAsPrivileged([{
  scheme:'quantlab',
  privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}
}])

let mainWindow
function focusWindow(){
  if(!mainWindow||mainWindow.isDestroyed())return
  if(mainWindow.isMinimized())mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

async function start(){
  const workspace=join(app.getPath('userData'),'workspace')
  // The distributed app never reads a developer checkout's database or .env.
  if(app.isPackaged)process.env.ARCHIVE_DB=join(workspace,'market.sqlite')
  const local=session.defaultSession
  local.setPermissionRequestHandler((_contents,_permission,reply)=>reply(false))
  local.setPermissionCheckHandler(()=>false)
  local.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','file://*/*','ws://*/*','wss://*/*']},
    (_request,reply)=>reply({cancel:true}))
  local.protocol.handle('quantlab',desktopHandler({dataDir:workspace,secretStore:safeStorage}))
  local.on('will-download',(event,item,contents)=>{
    if(contents!==mainWindow?.webContents || !internalURL(contents.getURL()) ||
       !item.getURL().startsWith('blob:'+appOrigin+'/') || !/^QuantLab-[a-z0-9-]+\.(csv|json)$/i.test(item.getFilename())){
      event.preventDefault()
    }
  })
  Menu.setApplicationMenu(null)
  const win=new BrowserWindow({
    title:'QuantLab',width:1400,height:940,minWidth:760,minHeight:570,
    backgroundColor:'#f5f7fa',show:false,
    icon:fileURLToPath(new URL('./quantlab.ico',import.meta.url)),
    webPreferences:{
      sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false,
      webSecurity:true,devTools:!app.isPackaged,spellcheck:false
    }
  })
  mainWindow=win
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-attach-webview',event=>event.preventDefault())
  win.webContents.on('will-navigate',(event,url)=>{if(!internalURL(url))event.preventDefault()})
  win.webContents.on('will-redirect',event=>event.preventDefault())
  win.once('ready-to-show',()=>win.show())
  win.on('closed',()=>{mainWindow=null})
  await win.loadURL(appOrigin+'/')
}

if(!app.requestSingleInstanceLock())app.quit()
else{
  app.on('second-instance',focusWindow)
  app.on('window-all-closed',()=>app.quit())
  app.whenReady().then(start).catch(error=>{
    if(!app.isPackaged)console.error(error.name,error.code||'startup error')
    const credential=error.message?.startsWith('无法解密桌面版接口设置')
    dialog.showErrorBox('QuantLab',credential
      ? '无法解密接口配置，请使用原 Windows 账户打开。已有文件未被修改。\nUse the original Windows account to unlock your settings. Files are unchanged.'
      : '无法打开工作台。请检查当前用户的数据目录权限和安装文件。\nUnable to start. Check your profile permissions and application files.')
    app.quit()
  })
}
