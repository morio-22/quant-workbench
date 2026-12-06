import {createApp} from './app.mjs';
const port=Number(process.env.PORT||4317);
const app=await createApp({dataDir:process.env.DATA_DIR});
app.on('error',error=>{console.error(error.code==='EADDRINUSE'?'端口已占用，请修改 .env 中的 PORT 或关闭旧服务。':error.message);process.exitCode=1});
app.listen(port,'127.0.0.1',()=>console.log('QuantLab 已启动  http://127.0.0.1:'+port));
