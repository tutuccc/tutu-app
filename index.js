const http=require('http');const net=require('net');const {WebSocketServer}=require('ws');
const UUID='064e4f81-8c6d-47a2-9ce2-6061768edcb6';
const COUNTRY_NAMES={US:'美国',KR:'韩国',JP:'日本',GB:'英国',DE:'德国',CA:'加拿大',AU:'澳大利亚'};
let homeCache=null;
let homeCacheTime=0;
async function handleHome(req,res){
  const send=(status,body)=>{res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8'});res.end(body);};
  if(homeCache&&Date.now()-homeCacheTime<10*60*1000){send(200,homeCache);return;}
  try{
    const response=await fetch('https://api.proxyscrape.com/v4/free-proxy-list/get?request=display_proxies&proxy_format=protocolipport&format=json');
    if(!response.ok)throw new Error('ProxyScrape request failed: '+response.status);
    const data=await response.json();
    const proxies=Array.isArray(data)?data:(data.proxies||[]);
    const links=proxies
      .filter((p)=>p&&p.protocol==='socks5'&&p.ip_data&&p.ip_data.hosting===false&&Object.prototype.hasOwnProperty.call(COUNTRY_NAMES,p.ip_data.countryCode)&&p.uptime>50&&p.ip&&p.port)
      .sort((a,b)=>b.uptime-a.uptime)
      .slice(0,30)
      .map((p)=>{
        const city=String(p.ip_data.city||'').replace(/\s+/g,'');
        const remark=COUNTRY_NAMES[p.ip_data.countryCode]+city+'家宽';
        const auth=Buffer.from(p.ip+':'+p.port).toString('base64');
        return 'socks://'+auth+'#'+remark;
      });
    if(!links.length)throw new Error('No matching proxies');
    homeCache=Buffer.from(links.join('\n'),'utf8').toString('base64');
    homeCacheTime=Date.now();
    send(200,homeCache);
  }catch(error){
    if(homeCache){send(200,homeCache);return;}
    send(502,'Bad Gateway');
  }
}
const server=http.createServer((req,res)=>{
  const host=req.headers.host;
  if(req.url.split('?')[0]==='/home'){handleHome(req,res);return;}
  if(req.url==='/sub'){const nodes=[['tutu-app-production-468f28b9.up.railway.app','美国加利福尼亚机房'],['tutu-sg-production.up.railway.app','新加坡机房'],['tutu-jp.javer.pro','日本东京机房']];const links=nodes.map(([h,remark])=>`vless://${UUID}@${h}:443?encryption=none&security=tls&type=ws&host=${h}&path=%2Fws#${encodeURIComponent(remark)}`);res.end(Buffer.from(links.join('\n'),'utf8').toString('base64'));return;}
  res.end('ok');
});
const wss=new WebSocketServer({server,path:'/ws'});
wss.on('connection',(ws)=>{
  let tcp=null;
  ws.on('message',(msg)=>{
    const data=Buffer.from(msg);
    if(!tcp){
      let i=1+16;const addon=data[i];i+=1+addon;i+=1;
      const port=data.readUInt16BE(i);i+=2;
      const atype=data[i];i+=1;let host='';
      if(atype===1){host=[...data.slice(i,i+4)].join('.');i+=4;}
      else if(atype===2){const len=data[i];i+=1;host=data.slice(i,i+len).toString();i+=len;}
      else if(atype===3){const p=[];for(let j=0;j<8;j++)p.push(data.readUInt16BE(i+j*2).toString(16));host=p.join(':');i+=16;}
      const payload=data.slice(i);
      tcp=net.connect(port,host,()=>{
        ws.send(Buffer.from([data[0],0]));
        if(payload.length)tcp.write(payload);
      });
      tcp.on('data',(d)=>{if(ws.readyState===1)ws.send(d);});
      tcp.on('error',()=>{try{ws.close();}catch{}});
      tcp.on('close',()=>{try{ws.close();}catch{}});
    }else{tcp.write(data);}
  });
  ws.on('close',()=>{try{tcp&&tcp.destroy();}catch{}});
});
server.listen(process.env.PORT||3000);
