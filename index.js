const http=require('http');const net=require('net');const {WebSocketServer}=require('ws');
const UUID='064e4f81-8c6d-47a2-9ce2-6061768edcb6';
const server=http.createServer((req,res)=>{
  const host=req.headers.host;
  if(req.url==='/sub'){const link=`vless://${UUID}@${host}:443?encryption=none&security=tls&type=ws&host=${host}&path=%2Fws#node`;res.end(Buffer.from(link).toString('base64'));return;}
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
